/**
 * Ferret's checkout guards for Vendure.
 *   The limit: a promotion of its own that always runs last. If the deals together go below the owner's limit, it gives part of the
 *   last ones back, so every deal on the order still says what it really took off.
 *   One card, one shopper: a code meant for once per customer is refused when the same bank card already used it from another account.
 */
import { LanguageCode, Order, Payment, PromotionOrderAction, PromotionService, TransactionalConnection, type Injector, type RequestContext } from '@vendure/core';

/** What the goods must cost at least when nobody may get more than `percent` off. */
export const floorOf = (list: number, percent: number) => list - Math.floor((list * percent) / 100);

export const LIMIT_CODE = 'ferret_limit';

export const limitAction = new PromotionOrderAction({
  code: LIMIT_CODE,
  description: [{ languageCode: LanguageCode.en, value: 'Never more than { percent }% off in total' }],
  args: { percent: { type: 'int' } },
  // Promotions run from the lowest priority to the highest.
  priorityValue: 1_000_000,
  execute(_ctx, order, { percent }) {
    const list = order.lines.reduce((n, l) => n + l.listPrice * l.quantity, 0);
    let short = floorOf(list, percent) - order.lines.reduce((n, l) => n + l.proratedLinePriceWithTax, 0);
    const deals = [...new Set(order.lines.flatMap((l) => l.adjustments.map((a) => a.adjustmentSource)))];
    const lastFirst = order.promotions.map((p) => p.getSourceId()).reverse();
    for (const deal of [...lastFirst, ...deals.filter((d) => !lastFirst.includes(d))]) {
      if (short <= 0) break;
      const given = order.lines.map((l) => l.adjustments.filter((a) => a.adjustmentSource === deal).reduce((n, a) => n - a.amount, 0));
      const all = given.reduce((a, b) => a + b, 0);
      const cut = Math.min(short, all);
      if (cut <= 0) continue;
      let seen = 0, taken = 0;
      order.lines.forEach((l, i) => {
        seen += given[i]!;
        const part = Math.round((cut * seen) / all) - taken;
        taken += part;
        let left = part;
        l.adjustments = l.adjustments.map((a) => {
          if (a.adjustmentSource !== deal || left === 0) return a;
          const back = Math.min(left, -a.amount);
          left -= back;
          return { ...a, amount: a.amount + back };
        });
      });
      short -= cut;
    }
    return 0;
  },
});

/** The codes on this order that the same bank card already used from another account. */
export async function usedElsewhere(ctx: RequestContext, injector: Injector, order: Order, card: string): Promise<string[]> {
  if (!order.couponCodes.length || !card) return [];
  const once = (await injector.get(PromotionService).getActivePromotionsInChannel(ctx)).filter((p) => p.couponCode && p.perCustomerUsageLimit === 1 && order.couponCodes.includes(p.couponCode)).map((p) => p.couponCode!);
  if (!once.length) return [];
  const before = await injector.get(TransactionalConnection).getRepository(ctx, Payment).createQueryBuilder('payment')
    .innerJoinAndSelect('payment.order', 'o').innerJoinAndSelect('o.customer', 'customer')
    .where('payment.state = :state AND payment.metadata LIKE :card', { state: 'Settled', card: `%"card":"${card.replace(/[^a-z0-9-]/gi, '')}"%` }).getMany();
  return once.filter((code) => before.some((p) => p.order.customer?.id !== order.customer?.id && p.order.couponCodes.includes(code)));
}
