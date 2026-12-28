/**
 * Ferret's guards for Vendure at the moment money moves. Wraps any payment handler, so the checks run inside the store's own
 * payment and refund calls. What is left of the order is priced again by Vendure's own calculator:
 * if a guarded promotion is no longer earned, its discount comes out of the refund. If the rest comes back later,
 * the shopper gets that discount's worth back.
 */
import {
  Order, OrderCalculator, OrderLine, PaymentMethodHandler, PromotionService, RefundLine, TransactionalConnection,
  type Injector, type RequestContext,
} from '@vendure/core';
import { floorOf, usedElsewhere } from './checkout-guards.ts';

export interface RefundGuard {
  promotion: string;
  /** Take the deal out of the refund when what is left no longer earns it. */
  takeBack: boolean;
  /** Refuse the refund when it is too small to cover the lost deal. */
  mustCover: boolean;
}

/** Everything the shop has installed. */
export interface Installed {
  deals: RefundGuard[];
  /** The most anyone gets off what they keep, in percent. */
  limit: number | null;
  /** Accounts that pay with the same bank card count as one shopper. */
  oneCard: boolean;
}

type Handler = PaymentMethodHandler<any>;

export function withGuards(inner: Handler, installed: Installed): Handler {
  let injector: Injector;
  const inside = inner as unknown as { options: any; createPaymentFn: any; settlePaymentFn: any; cancelPaymentFn: any; createRefundFn: any };
  return new PaymentMethodHandler({
    ...(inner as any).options,
    init: async (i: Injector) => { injector = i; await (inner as any).init?.(i); },
    createPayment: async (ctx: RequestContext, order: Order, amount: number, args: any, metadata: any, method: any) => {
      const used = installed.oneCard ? await usedElsewhere(ctx, injector, order, String(metadata?.card ?? '')) : [];
      if (used.length) return { amount, state: 'Declined' as const, errorMessage: `This card already used ${used.join(' and ')}.`, metadata: { used } };
      return inside.createPaymentFn(ctx, order, amount, args, metadata, method);
    },
    settlePayment: inside.settlePaymentFn,
    cancelPayment: inside.cancelPaymentFn,
    createRefund: async (ctx: RequestContext, input: any, amount: number, order: Order, payment: any, args: any, method: any) => {
      const right = await rightAmount(ctx, injector, input, order, payment, installed);
      // Staff may choose to send less. If Vendure worked the amount out itself, being short by more than rounding
      // means an earlier return was cut for a deal that no longer matters, and the shopper is owed the rest.
      const short = input.amount === undefined && right.amount - amount > ROUNDING;
      if (right.refuse || amount > right.amount || short) {
        return { state: 'Failed' as const, metadata: { reason: right.reason, rightAmount: right.refuse ? 0 : right.amount } };
      }
      return inside.createRefundFn(ctx, input, amount, order, payment, args, method);
    },
  } as any);
}

/** Cents that rounding line by line can add up to. */
const ROUNDING = 3;

async function rightAmount(ctx: RequestContext, injector: Injector, input: any, { id }: Order, payment: any, { deals: guards, limit }: Installed) {
  const db = injector.get(TransactionalConnection);
  const order = await db.getEntityOrThrow(ctx, Order, id, {
    relations: ['lines', 'lines.productVariant', 'lines.productVariant.product', 'payments', 'payments.refunds', 'surcharges', 'shippingLines', 'customer'],
  });
  const earlier = await db.getRepository(ctx, RefundLine).find({ where: { refund: { payment: { order: { id } } } }, relations: ['refund'] });
  const back = new Map<string, number>();
  for (const l of earlier) if (l.refund.state !== 'Failed') back.set(String(l.orderLineId), (back.get(String(l.orderLineId)) ?? 0) + l.quantity);
  for (const l of input.lines ?? []) back.set(String(l.orderLineId), (back.get(String(l.orderLineId)) ?? 0) + l.quantity);

  const settled = order.payments.filter((p) => p.state === 'Settled');
  const held = settled.reduce((n, p) => n + p.amount - (p.refunds ?? []).filter((r) => r.state !== 'Failed').reduce((m, r) => m + r.total, 0), 0);
  const kept = order.lines.map((line) => ({ line, qty: line.orderPlacedQuantity - (back.get(String(line.id)) ?? 0) })).filter((k) => k.qty > 0);
  const paidForKept = kept.reduce((n, k) => n + Math.round((k.line.proratedLinePriceWithTax * k.qty) / k.line.orderPlacedQuantity), 0);
  const shipping = kept.length ? order.shippingWithTax : 0;
  const withoutGuards = held - paidForKept - shipping;
  if (kept.length === 0) return { amount: withoutGuards, refuse: false, reason: `Everything came back. Refund the ${(withoutGuards / 100).toFixed(2)} that is left.` };

  const promotions = await injector.get(PromotionService).getActivePromotionsInChannel(ctx);
  // Vendure doesn't count a code as used when it took nothing off, so such a code can't make what is kept cheaper either.
  const didSomething = new Set(order.lines.flatMap((l) => l.adjustments.map((a) => a.adjustmentSource)));
  const working = order.couponCodes.filter((code) => promotions.some((p) => p.couponCode === code && didSomething.has(p.getSourceId())));
  const again = new Order({
    id: order.id, code: order.code, customer: order.customer, shippingAddress: order.shippingAddress, currencyCode: order.currencyCode, state: 'AddingItems',
    shippingLines: [], surcharges: [], couponCodes: working, subTotal: 0, subTotalWithTax: 0, shipping: 0, shippingWithTax: 0,
    lines: kept.map(({ line, qty }) => new OrderLine({
      id: line.id, quantity: qty, orderPlacedQuantity: 0, adjustments: [], taxLines: line.taxLines, listPrice: line.listPrice, listPriceIncludesTax: line.listPriceIncludesTax,
      productVariant: line.productVariant, productVariantId: line.productVariantId, taxCategoryId: line.taxCategoryId,
    })),
  } as any);
  await injector.get(OrderCalculator).applyPriceAdjustments(ctx, again, promotions, again.lines, { recalculateShipping: false, recalculateShippingPromotions: false } as any);

  const sourceOf = (name: string) => promotions.filter((p) => p.name === name).map((p) => p.getSourceId());
  const taken = (adjustments: { adjustmentSource: string; amount: number }[] | undefined, sources: string[]) =>
    (adjustments ?? []).filter((a) => sources.includes(a.adjustmentSource)).reduce((n, a) => n - a.amount, 0);
  const lost = guards.map((g) => {
    const sources = sourceOf(g.promotion);
    const before = kept.reduce((n, k) => n + Math.round((taken(k.line.adjustments, sources) * k.qty) / k.line.orderPlacedQuantity), 0);
    const after = again.lines.reduce((n, l) => n + taken(l.adjustments, sources), 0);
    return { g, amount: Math.max(0, before - after) };
  });
  const names = lost.filter((l) => l.amount > 0).map((l) => `"${l.g.promotion}"`).join(' and ');
  const all = lost.reduce((n, l) => n + (l.g.takeBack ? l.amount : 0), 0);
  if (lost.some((l) => l.g.mustCover && l.amount > 0 && Math.max(l.amount, all) > withoutGuards)) {
    return { amount: 0, refuse: true, reason: `This return breaks ${names}, and the refund can't cover it. Send the rest back too.` };
  }
  const repriced = again.lines.reduce((n, l) => n + l.proratedLinePriceWithTax, 0);
  // What is kept may not slip below the limit either, whichever of the two asks for more.
  const list = kept.reduce((n, k) => n + k.line.listPrice * k.qty, 0);
  const underLimit = limit === null ? 0 : Math.max(0, floorOf(list, limit) - paidForKept);
  const deal = Math.min(all, Math.max(0, repriced - paidForKept));
  const takeBack = Math.max(deal, underLimit);
  if (underLimit > deal) return { amount: Math.max(0, withoutGuards - takeBack), refuse: false, reason: `Nobody gets more than ${limit}% off what they keep. Refund at most ${(Math.max(0, withoutGuards - takeBack) / 100).toFixed(2)}.` };
  return { amount: Math.max(0, withoutGuards - takeBack), refuse: false, reason: `What is left no longer earns ${names}. Refund at most ${((withoutGuards - takeBack) / 100).toFixed(2)}.` };
}
