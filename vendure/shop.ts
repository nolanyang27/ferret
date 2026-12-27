/** A real Vendure 3.9.0 server, driven only through its own Shop and Admin APIs. */
import { createTestEnvironment, SqljsInitializer, registerInitializer, testConfig } from '@vendure/testing';
import { createHash } from 'node:crypto';
import { defaultPromotionActions, LanguageCode, mergeConfig, PaymentMethodHandler, type VendureConfig, type InitialData } from '@vendure/core';
import { gql } from 'graphql-tag';
import type { Guard, Plan, Product, Rule, Store } from '../src/core/types.ts';
import { LIMIT_CODE, limitAction } from './checkout-guards.ts';
import { withGuards, type Installed, type RefundGuard } from './refund-guard.ts';

/** Pretends to be a card company: takes the money and gives it back at once. No real payment is ever made. */
const testCard = new PaymentMethodHandler({
  code: 'ferret-test-card',
  description: [{ languageCode: LanguageCode.en, value: 'Simulated card for tests' }],
  args: {},
  createPayment: (_ctx, _order, amount, _args, metadata) => ({ amount, state: 'Settled' as const, metadata: { card: metadata.card } }),
  settlePayment: () => ({ success: true }),
  createRefund: () => ({ state: 'Settled' as const }),
});

/** Test shoppers sign up by the hundred, so their throwaway passwords skip slow hashing. Never do this in a live shop. */
const quickHash = {
  hash: async (text: string) => createHash('sha256').update(text).digest('hex'),
  check: async (text: string, hash: string) => createHash('sha256').update(text).digest('hex') === hash,
};
process.env.VENDURE_DISABLE_TELEMETRY = 'true';
const PASSWORD = 'local-test-only';
const initialData: InitialData = {
  defaultLanguage: LanguageCode.en,
  defaultZone: 'US',
  countries: [{ name: 'United States', code: 'US', zone: 'US' }],
  taxRates: [{ name: 'No tax', percentage: 0 }],
  shippingMethods: [{ name: 'Pickup', price: 0 }],
  paymentMethods: [{ name: 'Card', handler: { code: testCard.code, arguments: [] } }],
  collections: [],
};

export interface Bought { cash: number; refused: string | null; steps: string[] }

export class VendureShop {
  private readonly env: ReturnType<typeof createTestEnvironment>;
  private readonly ids = new Map<string, string>();
  private readonly installed: Installed | null;
  constructor(installed: Installed | null, port: number) {
    this.installed = installed;
    registerInitializer('sqljs', new SqljsInitializer('/tmp/ferret-vendure', 1));
    const config = mergeConfig(testConfig, {
      apiOptions: { port },
      authOptions: { passwordHashingStrategy: quickHash, superadminCredentials: { identifier: 'superadmin', password: 'superadmin' } },
      paymentOptions: { paymentMethodHandlers: [installed ? withGuards(testCard, installed) : testCard] },
      promotionOptions: { promotionActions: [...defaultPromotionActions, limitAction] },
    } as Partial<VendureConfig>);
    this.env = createTestEnvironment(config as Required<VendureConfig>);
  }

  private admin = <T = any>(q: string, v?: object): Promise<T> => this.env.adminClient.query(gql(q), v as any);
  private shop = <T = any>(q: string, v?: object): Promise<T> => this.env.shopClient.query(gql(q), v as any);

  async open(products: Product[], promotions: object[]) {
    await this.env.server.init({ initialData, customerCount: 1 });
    await this.env.adminClient.asSuperAdmin();
    for (const p of products) {
      const { createProduct } = await this.admin(`mutation($i: CreateProductInput!) { createProduct(input: $i) { id } }`, {
        i: { enabled: true, translations: [{ languageCode: 'en', name: p.name, slug: p.id, description: p.category }] },
      });
      const { createProductVariants } = await this.admin(`mutation($i: [CreateProductVariantInput!]!) { createProductVariants(input: $i) { id } }`, {
        i: [{ productId: createProduct.id, sku: p.id, price: p.price, stockOnHand: 100000, translations: [{ languageCode: 'en', name: p.name }] }],
      });
      this.ids.set(p.id, createProductVariants[0].id);
    }
    const limit = this.installed?.limit ?? null;
    const last = limit === null ? [] : [() => ({
      enabled: true, translations: [{ languageCode: 'en', name: 'Ferret limit' }],
      conditions: [{ code: 'minimum_order_amount', arguments: [{ name: 'amount', value: '0' }, { name: 'taxInclusive', value: 'true' }] }],
      actions: [{ code: LIMIT_CODE, arguments: [{ name: 'percent', value: String(limit) }] }],
    })];
    for (const make of [...promotions, ...last] as ((id: (p: string) => string) => object)[]) {
      const { createPromotion } = await this.admin(`mutation($i: CreatePromotionInput!) { createPromotion(input: $i) { __typename ... on Promotion { id } ... on ErrorResult { message } } }`, { i: make((p) => this.ids.get(p)!) });
      if (!createPromotion.id) throw new Error(createPromotion.message);
    }
  }
  close = () => this.env.server.destroy();

  /** Read the live store back out of Vendure and write it in Ferret's rule language. Anything it can't express stops the import. */
  async read(name: string): Promise<Store> {
    const { productVariants, promotions } = await this.admin(`{
      productVariants(options: { take: 100 }) { items { id sku name price product { description } } }
      promotions { items { id name enabled couponCode perCustomerUsageLimit conditions { code args { name value } } actions { code args { name value } } } }
    }`);
    const products: Product[] = productVariants.items.map((v: any) => ({ id: v.sku, name: v.name, price: v.price, category: v.product.description }));
    const sku = (id: string) => productVariants.items.find((v: any) => v.id === id || v.id === `T_${id}`)?.sku;
    const arg = (op: any, n: string) => op.args.find((a: any) => a.name === n)?.value as string;
    const one = (list: string) => { const ids = (JSON.parse(list) as string[]).map((x) => sku(String(x))); if (ids.length !== 1 || !ids[0]) throw new Error('Only single-product deals can be imported.'); return { type: 'product' as const, id: ids[0] }; };
    const rules: Rule[] = promotions.items.filter((p: any) => p.enabled).map((p: any): Rule => {
      const when: Rule['when'] = [];
      let then: Rule['then'] | null = null;
      let oncePerOrder = false;
      for (const c of p.conditions) {
        if (c.code === 'minimum_order_amount') when.push({ type: 'spend', min: Number(arg(c, 'amount')), on: { type: 'any' } });
        else if (c.code === 'buy_x_get_y_free') {
          when.push({ type: 'buy', item: one(arg(c, 'variantIdsX')), qty: Number(arg(c, 'amountX')) });
          then = { type: 'free', item: one(arg(c, 'variantIdsY')), qty: Number(arg(c, 'amountY')) };
          oncePerOrder = true;
        } else throw new Error(`"${p.name}" uses "${c.code}", which Ferret can't read yet.`);
      }
      for (const a of p.actions) {
        if (a.code === 'order_fixed_discount') then = { type: 'amount', off: Number(arg(a, 'discount')) };
        else if (a.code === 'order_percentage_discount') then = { type: 'percent', off: Number(arg(a, 'discount')), on: { type: 'any' } };
        else if (a.code === 'products_percentage_discount') then = { type: 'percent', off: Number(arg(a, 'discount')), on: one(arg(a, 'productVariantIds')) };
        else if (a.code !== 'buy_x_get_y_free') throw new Error(`"${p.name}" uses "${a.code}", which Ferret can't read yet.`);
      }
      if (!then) throw new Error(`"${p.name}" gives nothing.`);
      return { id: String(p.id), name: p.name, ...(p.couponCode ? { code: p.couponCode } : {}), when, then, ...(p.perCustomerUsageLimit === 1 ? { oncePerShopper: true } : {}), ...(oncePerOrder ? { oncePerOrder: true } : {}) };
    });
    // Vendure settles item deals before order deals.
    const early = (r: Rule) => (r.then.type === 'free' || (r.then.type === 'percent' && r.then.on.type !== 'any') ? 0 : 1);
    return { id: 'vendure', name, products, rules: rules.map((r, i) => ({ r, i })).sort((a, b) => early(a.r) - early(b.r) || a.i - b.i).map((x) => x.r), shipping: 0, guards: [] };
  }

  roundedReturns = 0;
  private shopper = 0;
  private async signUp(): Promise<string> {
    const email = `shopper${++this.shopper}@example.test`;
    await this.env.adminClient.asSuperAdmin();
    await this.admin(`mutation($i: CreateCustomerInput!, $p: String) { createCustomer(input: $i, password: $p) { __typename } }`, { i: { firstName: 'Test', lastName: 'Shopper', emailAddress: email }, p: PASSWORD });
    return email;
  }

  /** Carry out a plan for real: new customers, real carts, real payments, the store's own refund call. */
  async play(plan: Plan): Promise<Bought> {
    const steps: string[] = [];
    const accounts = new Map<number, string>();
    // One person pays with one card from every account. A friend has a card of their own.
    const wallet = `card-${this.shopper + 1}`;
    let now = -1;
    const orders: { payment: string; left: number; lines: Map<string, string> }[] = [];
    let cash = 0;
    for (const step of plan) {
      if (step.do === 'buy') {
        const as = step.as ?? 0;
        if (!accounts.has(as)) accounts.set(as, await this.signUp());
        if (now !== as) { await this.env.shopClient.asUserWithCredentials(accounts.get(as)!, PASSWORD); now = as; }
        for (const [id, quantity] of Object.entries(step.items)) {
          const { addItemToOrder: r } = await this.shop(`mutation($v: ID!, $q: Int!) { addItemToOrder(productVariantId: $v, quantity: $q) { __typename ... on ErrorResult { message } } }`, { v: this.ids.get(id), q: quantity });
          if (r.message) throw new Error(r.message);
        }
        for (const c of step.codes) await this.shop(`mutation($c: String!) { applyCouponCode(couponCode: $c) { __typename } }`, { c });
        await this.shop(`mutation($a: CreateAddressInput!) { setOrderShippingAddress(input: $a) { __typename } }`, { a: { streetLine1: '1 Main St', countryCode: 'US' } });
        const { eligibleShippingMethods } = await this.shop(`{ eligibleShippingMethods { id } }`);
        await this.shop(`mutation($m: [ID!]!) { setOrderShippingMethod(shippingMethodId: $m) { __typename } }`, { m: [eligibleShippingMethods[0].id] });
        const move = (to: string) => this.shop(`mutation($s: String!) { transitionOrderToState(state: $s) { __typename ... on ErrorResult { message } } }`, { s: to });
        const pay = async () => (await this.shop(`mutation($p: PaymentInput!) { addPaymentToOrder(input: $p) { __typename ... on ErrorResult { message } ... on PaymentDeclinedError { paymentErrorMessage } ... on Order { id state totalWithTax payments { id state } lines { id productVariant { sku } } } } }`, { p: { method: 'card', metadata: { card: step.friend ? `${wallet}-friend-${as}` : wallet } } })).addPaymentToOrder;
        await move('ArrangingPayment');
        let o = await pay();
        // The card was turned away because of a code. The shopper takes the code off and pays the normal price.
        if (o.__typename === 'PaymentDeclinedError') {
          steps.push(`declined: ${o.paymentErrorMessage}`);
          await move('AddingItems');
          for (const c of step.codes) if (o.paymentErrorMessage.includes(c)) await this.shop(`mutation($c: String!) { removeCouponCode(couponCode: $c) { __typename } }`, { c });
          await move('ArrangingPayment');
          o = await pay();
        }
        if (o.state !== 'PaymentSettled') throw new Error(`Payment did not settle: ${o.message ?? o.state}`);
        cash += o.totalWithTax;
        steps.push(`paid ${o.totalWithTax}`);
        orders.push({ payment: o.payments.find((p: any) => p.state === 'Settled').id, left: o.totalWithTax, lines: new Map(o.lines.map((l: any) => [l.productVariant.sku, l.id])) });
      } else {
        const order = orders[step.order]!;
        const lines = Object.entries(step.items).map(([id, quantity]) => ({ orderLineId: order.lines.get(id), quantity }));
        const refund = async (howMuch: object) => (await this.admin(`mutation($i: RefundOrderInput!) { refundOrder(input: $i) { __typename ... on Refund { state total metadata } ... on ErrorResult { message } } }`, { i: { lines, paymentId: order.payment, reason: 'return', ...howMuch } })).refundOrder;
        let done;
        try {
          done = await refund({ shipping: 0, adjustment: 0 });
        } catch (e) {
          // Vendure rounds each line's refund, so a full return can add up to a cent more than was paid, and it then
          // finds no payment big enough. Staff would send back what is left of the payment, so this does too.
          if (!/Could not find a Payment to refund/.test((e as Error).message)) throw e;
          done = await refund({ amount: order.left });
          this.roundedReturns++;
        }
        // The guard said what the right amount is, so staff send that instead.
        if (done.state === 'Failed' && done.metadata?.rightAmount > 0) done = await refund({ amount: done.metadata.rightAmount });
        if (done.state !== 'Settled') return { cash, refused: done.metadata?.reason ?? done.message ?? done.state, steps: [...steps, `refused: ${done.metadata?.reason ?? done.message}`] };
        cash -= done.total;
        order.left -= done.total;
        steps.push(`refunded ${done.total}`);
      }
    }
    return { cash, refused: null, steps };
  }
}

/** Ferret's guards, as settings for the plugin. Guards Vendure can't enforce are refused here, not skipped. */
export function toInstalled(guards: Guard[], store: Store): Installed {
  const byRule = new Map<string, RefundGuard>();
  const installed: Installed = { deals: [], limit: null, oneCard: false };
  for (const g of guards) {
    if (g.type === 'cap') installed.limit = g.percent;
    else if (g.type === 'one_card_one_shopper') installed.oneCard = true;
    else if (g.type === 'recheck' || g.type === 'refund_must_cover') {
      const promotion = store.rules.find((r) => r.id === g.rule)!.name;
      const have = byRule.get(g.rule) ?? { promotion, takeBack: false, mustCover: false };
      byRule.set(g.rule, { ...have, ...(g.type === 'recheck' ? { takeBack: true } : { mustCover: true }) });
    } else throw new Error(`The Vendure plugin can't install "${g.type}".`);
  }
  installed.deals = [...byRule.values()];
  return installed;
}
