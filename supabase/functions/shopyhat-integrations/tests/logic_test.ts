import { assertEquals, assert, assertFalse } from './assert.ts';
import { redact, redactText, redactHeaders, render, normPhone, toE164, getPath, setPath, timingEq, hmacB64, hmacHex, applyTransform, assertPublicHttps, blockedDnsAddress, xmlGet } from '../core.ts';
import { mapShipmentStatus, PROVIDERS, slug, type Ctx } from '../providers.ts';

const ctx = (creds: Record<string, string>): Ctx => ({ integ: { id: 'x' }, creds, cfg: {}, base: 'https://x.example.com', call: null as any, raw: null as any });
const H = (o: Record<string, string>) => new Headers(o);

Deno.test('redaction masks secrets and PII, keeps structure', () => {
  const r: any = redact({ api_key: 'abc123', Authorization: 'Bearer zzz', customer_name: 'Rahim Uddin', recipient_phone: '01712345678', email: 'rahim@mail.com', recipient_address: 'House 5, Road 3, Dhanmondi, Dhaka', amount: 1500, nested: { password: 'p', consignment_id: 'C1' } });
  assertEquals(r.api_key, '***'); assertEquals(r.Authorization, '***'); assertEquals(r.customer_name, 'R***'); assertEquals(r.recipient_phone.endsWith('678'), true); assertFalse(r.recipient_phone.includes('0171'));
  assertEquals(r.email, 'r***@mail.com'); assert(r.recipient_address.length < 15); assertEquals(r.amount, 1500); assertEquals(r.nested.password, '***'); assertEquals(r.nested.consignment_id, 'C1');
  assertFalse(redactText('{"token":"SECRET9","x":1}').includes('SECRET9')); assertFalse(redactText('Authorization: Bearer abc.def.ghi').includes('abc.def'));
  assertEquals(redactHeaders({ 'Api-Key': 'k', 'Secret-Key': 's', 'Content-Type': 'application/json', 'X-Pathao-Signature': 'sig' }), { 'Api-Key': '***', 'Secret-Key': '***', 'Content-Type': 'application/json', 'X-Pathao-Signature': '***' });
});
Deno.test('template rendering is injection-safe', () => {
  const evil = { order: { name: 'x","admin":true,"y":"', total: '99.5' } };
  const out = render('{"n":"{{order.name}}","t":{{order.total|number}}}', evil, 'json'); const parsed = JSON.parse(out);
  assertEquals(parsed.n, 'x","admin":true,"y":"'); assertEquals(parsed.admin, undefined); assertEquals(parsed.t, 99.5);
  assertEquals(render('<a>{{v}}</a>', { v: '<b>&' }, 'xml'), '<a>&lt;b&gt;&amp;</a>'); assertEquals(render('a={{v}}', { v: 'x&y=1' }, 'form'), 'a=x%26y%3D1'); assertEquals(render('{{missing.path}}', {}, 'json'), '');
  assertEquals(getPath({}, '__proto__.x'), undefined); const o: any = {}; setPath(o, '__proto__.polluted', 1); assertEquals(({} as any).polluted, undefined);
});
Deno.test('phone normalisation: Bangladesh + international', () => {
  assertEquals(normPhone('+880 1712-345678'), '01712345678'); assertEquals(normPhone('8801912345678'), '01912345678'); assertEquals(normPhone('01812345678'), '01812345678');
  assertEquals(normPhone('+14155550123'), '+14155550123'); assertEquals(normPhone('abc'), ''); assertEquals(normPhone('0123'), ''); assertEquals(toE164('01712345678'), '+8801712345678'); assertEquals(toE164('+14155550123'), '+14155550123');
  assertEquals(applyTransform('+8801712345678', 'phone_bd'), '01712345678');
});
Deno.test('status vocabulary covers every courier', () => {
  const t: [string, string][] = [['delivered_approval_pending', 'delivered'], ['in_review', 'hold'], ['partial_delivered', 'partial_delivered'], ['cancelled_approval_pending', 'cancelled'], ['order.picked', 'picked_up'], ['order.assigned-for-delivery', 'out_for_delivery'], ['order.returned-to-merchant', 'returned'], ['order.delivery-failed', 'delivery_failed'],
    ['Pickup_Requested', 'pickup_pending'], ['ready-for-delivery', 'in_transit'], ['agent-returning', 'return_initiated'], ['On the way to Delivery', 'out_for_delivery'], ['Delivered', 'delivered'], ['In Destination Branch', 'in_transit'], ['order.paid', 'unknown'], ['totally new status', 'unknown']];
  for (const [raw, want] of t) assertEquals(mapShipmentStatus(raw), want, raw);
  assertEquals(mapShipmentStatus('Weird X', { [slug('Weird X')]: 'delivered' }), 'delivered');
});
Deno.test('Steadfast webhook: bearer token required', async () => {
  const p = PROVIDERS.steadfast; const body = { notification_type: 'delivery_status', consignment_id: 11, status: 'delivered', invoice: 'SH-1' };
  assertFalse((await p.verifyWebhook!(ctx({}), H({ authorization: 'Bearer t' }), '', body)).ok); assertFalse((await p.verifyWebhook!(ctx({ webhook_token: 'tok' }), H({}), '', body)).ok);
  assertFalse((await p.verifyWebhook!(ctx({ webhook_token: 'tok' }), H({ authorization: 'Bearer nope' }), '', body)).ok); const ok = await p.verifyWebhook!(ctx({ webhook_token: 'tok' }), H({ authorization: 'Bearer tok' }), '', body); assert(ok.ok);
  const ev = p.parseWebhook!(body, 'delivery_status'); assertEquals(ev[0].status_raw, 'delivered'); assertEquals(ev[0].consignment_id, '11');
});
Deno.test('Pathao webhook: signature header, integration ping ack, unconfigured secret rejected', async () => {
  const p = PROVIDERS.pathao; assertFalse((await p.verifyWebhook!(ctx({}), H({ 'x-pathao-signature': 'a' }), '', {})).ok); assertFalse((await p.verifyWebhook!(ctx({ webhook_secret: 's3' }), H({ 'x-pathao-signature': 'bad' }), '', {})).ok);
  const ping = await p.verifyWebhook!(ctx({ webhook_secret: 's3' }), H({ 'x-pathao-signature': 's3', 'x-pathao-event': 'webhook_integration' }), '', {}); assert(ping.ok); assertEquals(ping.ack?.status, 202); assertEquals(ping.ack?.headers?.['X-Pathao-Merchant-Webhook-Integration-Secret'], 's3');
  const ev = await p.verifyWebhook!(ctx({ webhook_secret: 's3' }), H({ 'x-pathao-signature': 's3', 'x-pathao-event': 'order.delivered' }), '', { consignment_id: 'C9', updated_at: 't' }); assert(ev.ok); assertEquals(p.parseWebhook!({ consignment_id: 'C9', collected_amount: 1200 }, 'order.delivered')[0].status_raw, 'order.delivered');
});
Deno.test('CarryBee webhook: unsigned webhooks are REJECTED (unlike the reference plugin)', async () => {
  const p = PROVIDERS.carrybee; assertFalse((await p.verifyWebhook!(ctx({}), H({}), '', { event: 'order.delivered' })).ok); assertFalse((await p.verifyWebhook!(ctx({ webhook_secret: 'k' }), H({}), '', { event: 'order.delivered' })).ok);
  assert((await p.verifyWebhook!(ctx({ webhook_secret: 'k' }), H({ 'x-carrybee-webhook-signature': 'k' }), '', { event: 'order.delivered', consignment_id: 'c' })).ok);
});
Deno.test('WooCommerce + Shopify HMAC verification and normalisation', async () => {
  const raw = JSON.stringify({ id: 77, number: '77', status: 'processing', currency: 'BDT', total: '1560', shipping_total: '60', discount_total: '0', payment_method: 'cod', billing: { first_name: 'Karim', last_name: 'Ali', phone: '01712345678', email: 'k@x.com', address_1: 'Road 1', city: 'Dhaka' }, shipping: {}, line_items: [{ sku: 'SH-1', name: 'Cap', quantity: 2, subtotal: '1500', price: 750 }] });
  const sig = await hmacB64('wsec', raw); const w = PROVIDERS.woocommerce;
  assert((await w.verifyWebhook!(ctx({ webhook_secret: 'wsec' }), H({ 'x-wc-webhook-signature': sig, 'x-wc-webhook-topic': 'order.created', 'x-wc-webhook-delivery-id': 'd1' }), raw, {})).ok);
  assertFalse((await w.verifyWebhook!(ctx({ webhook_secret: 'wsec' }), H({ 'x-wc-webhook-signature': sig + 'x' }), raw, {})).ok); assertFalse((await w.verifyWebhook!(ctx({ webhook_secret: 'wsec' }), H({ 'x-wc-webhook-signature': sig }), raw + ' ', {})).ok); assertFalse((await w.verifyWebhook!(ctx({}), H({ 'x-wc-webhook-signature': sig }), raw, {})).ok);
  const n = w.normalizeWebhook!('order.created', JSON.parse(raw))!; assertEquals(n.external_order_id, '77'); assertEquals(n.status, 'Confirmed'); assertEquals(n.payment.method, 'COD'); assertEquals(n.items[0].unit_price, 750); assertEquals(n.customer.name, 'Karim Ali');
  const sraw = JSON.stringify({ id: 5, name: '#1005', financial_status: 'pending', fulfillment_status: null, currency: 'BDT', total_price: '3000', total_discounts: '0', customer: { first_name: 'A', last_name: 'B' }, shipping_address: { name: 'A B', phone: '+8801712345678', address1: 'House 1', city: 'Dhaka', country_code: 'BD' }, line_items: [{ sku: 'X', title: 'Tee', quantity: 1, price: '3000' }], payment_gateway_names: ['Cash on Delivery (COD)'] });
  const s = PROVIDERS.shopify; assert((await s.verifyWebhook!(ctx({ webhook_secret: 'ssec' }), H({ 'x-shopify-hmac-sha256': await hmacB64('ssec', sraw), 'x-shopify-topic': 'orders/create', 'x-shopify-webhook-id': 'w1' }), sraw, {})).ok);
  assertFalse((await s.verifyWebhook!(ctx({ webhook_secret: 'ssec' }), H({ 'x-shopify-hmac-sha256': await hmacB64('other', sraw) }), sraw, {})).ok); const sn = s.normalizeWebhook!('orders/create', JSON.parse(sraw))!; assertEquals(sn.status, 'Pending'); assertEquals(sn.payment.method, 'COD'); assertEquals(sn.external_number, '#1005');
  assertEquals(s.normalizeWebhook!('orders/cancelled', { ...JSON.parse(sraw), cancelled_at: 'now' })!.status, 'Cancelled');
});
Deno.test('crypto helpers', async () => { assert(timingEq('abc', 'abc')); assertFalse(timingEq('abc', 'abd')); assertFalse(timingEq('abc', 'abcd')); assertEquals((await hmacHex('k', 'v')).length, 64); assertEquals(xmlGet('<r><ID>ECR1</ID></r>', 'ID'), 'ECR1'); });
Deno.test('SSRF guard rejects unsafe destinations', async () => {
  for (const u of ['http://example.com', 'https://localhost/x', 'https://127.0.0.1/', 'https://10.0.0.5/', 'https://169.254.169.254/latest', 'https://metadata.google.internal/', 'https://example.com:8443/', 'https://user:pw@example.com/', 'https://intranet/', 'not a url', 'https://[::1]/', 'https://192.168.1.1/']) {
    let threw = false; try { await assertPublicHttps(u); } catch { threw = true; } assert(threw, `should block ${u}`);
  }
  let blocked = false; try { await assertPublicHttps('https://api.example.com/', ['only-this.com']); } catch { blocked = true; } assert(blocked);
});
Deno.test('every provider is internally consistent', () => {
  for (const p of Object.values(PROVIDERS)) { assert(p.key && p.label); if (p.maturity !== 'template' && p.kind === 'courier') assert(p.book && p.track, `${p.key} must support book/track`); if (p.supports.webhook && p.kind === 'courier') assert(p.verifyWebhook && p.parseWebhook, `${p.key} webhook`); if (p.hosts) for (const h of Object.values(p.hosts)) assert(String(h).startsWith('https://'), `${p.key} host https`); for (const f of p.credentials) assert(f.name && f.label); }
});

Deno.test('CarryBee public Cloudflare IPv6 DNS exception remains host-scoped', () => {
  const host = 'developers.carrybee.com';
  for (const ip of ['104.26.2.132', '172.67.69.210', '2606:4700:20::681a:284', '2606:4700:20::ac43:45d2']) assertFalse(blockedDnsAddress(host, ip), ip);
  for (const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','172.16.0.1','192.168.0.1','100.64.0.1','::1','::','::ffff:127.0.0.1','fc00::1','fd00::1','fe80::1','2001:db8::1','2606:4700:::1']) assert(blockedDnsAddress(host, ip), ip);
  for (const h of ['example.com','developers.carrybee.com.evil.example','stage-sandbox.carrybee.com']) assert(blockedDnsAddress(h, '2606:4700:20::681a:284'), h);
});
