// SHOPYHAT API Integration — provider catalog & adapters.
// Adding a provider = add one entry to PROVIDERS. Nothing else in the system changes.
import { hmacB64, hmacHex, isBdMobile, normPhone, timingEq, toE164, getPath } from './core.ts';
import type { Http } from './core.ts';

export const SHIP_STATUSES = ['booked', 'pickup_pending', 'picked_up', 'in_transit', 'out_for_delivery', 'delivered', 'partial_delivered', 'delivery_failed', 'hold', 'return_initiated', 'returned', 'cancelled', 'unknown'] as const;
export const ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Ready to Ship', 'Shipped', 'Delivered', 'Cancelled', 'Return Requested', 'Returned'] as const;

// ---------- status vocabulary (shared by every courier) ----------
export const slug = (s: unknown) => String(s ?? '').toLowerCase().trim().replace(/^order[._]/, '').replace(/[_\s.]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
const COMMON: Record<string, string> = {
  created: 'booked', pending: 'booked', initiated: 'booked', 'initiated-api': 'booked', new: 'booked', booked: 'booked', 'in-review': 'hold',
  'pickup-requested': 'pickup_pending', 'pickup-pending': 'pickup_pending', 'assigned-for-pickup': 'pickup_pending', 'pickup-assigned': 'pickup_pending',
  picked: 'picked_up', 'picked-up': 'picked_up', pickup: 'picked_up', 'pickup-failed': 'hold', 'pickup-cancelled': 'cancelled',
  'at-the-sorting-hub': 'in_transit', 'at-sorting-hub': 'in_transit', 'in-transit': 'in_transit', 'received-at-last-mile-hub': 'in_transit',
  'in-source-branch': 'in_transit', 'in-destination-branch': 'in_transit', 'ready-for-delivery': 'in_transit',
  'assigned-for-delivery': 'out_for_delivery', 'on-the-way-to-delivery': 'out_for_delivery', 'delivery-in-progress': 'out_for_delivery', 'out-for-delivery': 'out_for_delivery',
  delivered: 'delivered', 'delivered-approval-pending': 'delivered', 'partial-delivery': 'partial_delivered', 'partial-delivered': 'partial_delivered', 'partial-delivered-approval-pending': 'partial_delivered',
  'delivery-failed': 'delivery_failed', failed: 'delivery_failed', 'on-hold': 'hold', hold: 'hold', 'agent-hold': 'hold', 'unknown-approval-pending': 'hold',
  return: 'return_initiated', 'return-initiated': 'return_initiated', 'agent-returning': 'return_initiated', returning: 'return_initiated',
  returned: 'returned', 'returned-to-merchant': 'returned', cancelled: 'cancelled', canceled: 'cancelled', 'cancelled-approval-pending': 'cancelled',
  // finance / bookkeeping events that carry no shipment movement
  paid: 'unknown', 'paid-return': 'unknown', exchanged: 'unknown', updated: 'unknown', unknown: 'unknown',
};
export function mapShipmentStatus(raw: unknown, overrides: Record<string, string> = {}): string {
  const s = slug(raw);
  if (!s) return 'unknown';
  if (overrides[s]) return overrides[s];
  if (COMMON[s]) return COMMON[s];
  if (/deliver/.test(s) && /(fail|attempt|unsuccess)/.test(s)) return 'delivery_failed';
  if (/partial/.test(s)) return 'partial_delivered';
  if (/return/.test(s)) return /(ed$|merchant|received)/.test(s) ? 'returned' : 'return_initiated';
  if (/cancel/.test(s)) return 'cancelled';
  if (/(out-for|on-the-way|assigned-for-deliver|in-progress)/.test(s)) return 'out_for_delivery';
  if (/delivered/.test(s) && !/pending/.test(s)) return 'delivered';
  if (/(transit|hub|sorting|branch|warehouse)/.test(s)) return 'in_transit';
  if (/pick/.test(s)) return /(request|pending|assign)/.test(s) ? 'pickup_pending' : 'picked_up';
  if (/hold/.test(s)) return 'hold';
  return 'unknown';
}
export const SHIP_RANK: Record<string, number> = { booked: 1, pickup_pending: 2, picked_up: 3, in_transit: 4, out_for_delivery: 5, delivery_failed: 5, hold: 4, partial_delivered: 6, delivered: 7, return_initiated: 6, returned: 8, cancelled: 9 };
export const SHIP_TERMINAL = new Set(['delivered', 'returned', 'cancelled', 'partial_delivered']);
/** Default shipment -> order status propagation (overridable via setting `shipment_to_order`). */
export const DEFAULT_SHIP_TO_ORDER: Record<string, string | null> = { picked_up: 'Shipped', in_transit: 'Shipped', out_for_delivery: 'Shipped', delivered: 'Delivered', return_initiated: 'Return Requested', returned: 'Returned', partial_delivered: null, delivery_failed: null, hold: null, cancelled: null, booked: 'Ready to Ship', pickup_pending: 'Ready to Ship' };

// ---------- types ----------
export class ProviderError extends Error {
  constructor(msg: string, public kind: 'validation' | 'auth' | 'rate_limit' | 'ambiguous' | 'needs_location' | 'unsupported' | 'provider', public status = 0, public detail?: unknown) { super(msg); this.name = 'ProviderError'; }
}
export type CallArgs = { operation: string; method: string; path: string; query?: Record<string, string | number | undefined>; headers?: Record<string, string>; body?: unknown; timeoutMs?: number };
export type Ctx = { integ: any; creds: Record<string, string>; cfg: Record<string, any>; base: string; call: (a: CallArgs) => Promise<Http>; raw: (a: CallArgs) => Promise<Http> };
export type FieldSpec = { name: string; label: string; secret?: boolean; required?: boolean; help?: string; placeholder?: string; default?: string; options?: string[]; type?: 'text' | 'number' | 'select' | 'boolean' };
export type BookIn = { order: any; items: any[]; codAmount: number; weightG: number; note: string; ref: string; phone: string; location?: any; description: string };
export type BookOut = { consignment_id: string | null; tracking_code?: string | null; fee?: number | null; status_raw?: string | null; label_url?: string | null };
export type TrackOut = { status_raw: string; collected_amount?: number | null; fee?: number | null };
export type ParsedEvent = { consignment_id?: string; merchant_ref?: string; status_raw: string; collected_amount?: number | null; fee?: number | null; at?: string | null; message?: string };
export type WebhookVerify = { ok: boolean; eventType?: string; idempotencyKey?: string; ack?: { status: number; headers?: Record<string, string>; body?: unknown }; reason?: string };
export type NormOrder = {
  external_order_id: string; external_number?: string; external_status?: string; status?: string | null; currency?: string;
  customer: { name: string; phone: string; email?: string }; shipping_address: { text: string; city?: string; district?: string; postcode?: string; country?: string };
  items: { sku?: string; name?: string; qty: number; unit_price: number; color?: string; size?: string; image?: string }[];
  totals: { shipping?: number; discount?: number; total?: number }; payment: { method?: string; status?: string; reference?: string }; note?: string; zone?: string; updated_at?: string | null;
};
export type Provider = {
  key: string; kind: 'courier' | 'ecommerce' | 'custom'; label: string; country: string;
  maturity: 'implemented' | 'implemented_unverified' | 'template';
  note?: string; hosts?: { production?: string; sandbox?: string }; baseEditable?: boolean;
  credentials: FieldSpec[]; config: FieldSpec[];
  supports: { book?: boolean; track?: boolean; cancel?: boolean; webhook?: boolean; pull?: boolean; push?: boolean; pushStatus?: boolean; label?: boolean; lookup?: boolean };
  webhookEvents?: string[];
  headers?: (c: Ctx) => Promise<Record<string, string>>;
  test?: (c: Ctx) => Promise<{ ok: boolean; detail: string }>;
  book?: (c: Ctx, i: BookIn) => Promise<BookOut>;
  track?: (c: Ctx, consignment: string, shipment: any) => Promise<TrackOut>;
  cancel?: (c: Ctx, consignment: string, reason: string) => Promise<void>;
  lookup?: (c: Ctx, kind: string, parent?: any) => Promise<{ id: string; name: string }[]>;
  verifyWebhook?: (c: Ctx, headers: Headers, raw: string, payload: any) => Promise<WebhookVerify>;
  parseWebhook?: (payload: any, eventType: string) => ParsedEvent[];
  pull?: (c: Ctx, sinceIso: string | null) => Promise<{ orders: NormOrder[]; cursor?: string | null }>;
  push?: (c: Ctx, order: any, items: any[]) => Promise<{ external_id: string; external_number?: string }>;
  pushStatus?: (c: Ctx, externalId: string, internal: string) => Promise<{ ok: boolean; unsupported?: boolean }>;
  normalizeWebhook?: (eventType: string, payload: any) => NormOrder | null;
  defaultOrderStatusMap?: Record<string, string>;
};

// ---------- helpers ----------
const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const str = (v: unknown, max = 500) => (v == null ? '' : String(v)).slice(0, max);
function flat(e: any): string {
  if (!e) return '';
  if (typeof e === 'string') return e;
  if (Array.isArray(e)) return e.map(flat).filter(Boolean).join('; ');
  if (typeof e === 'object') return Object.values(e).map(flat).filter(Boolean).join('; ');
  return String(e);
}
export function fail(res: Http, label: string, hint?: string): never {
  const msg = str(res.json?.message || flat(res.json?.errors) || flat(res.json?.error) || res.error || `HTTP ${res.status}`, 300);
  if (res.status === 401 || res.status === 403) throw new ProviderError(`${label}: authentication failed${hint ? ' — ' + hint : ''}`, 'auth', res.status);
  if (res.status === 429) throw new ProviderError(`${label}: rate limited, retry later`, 'rate_limit', res.status);
  if (res.status === 0 || res.status >= 500) throw new ProviderError(`${label}: ${msg} (outcome unknown)`, 'ambiguous', res.status);
  throw new ProviderError(`${label}: ${msg}`, 'validation', res.status, res.json);
}
const needLoc = (provider: string, fields: string[]) => new ProviderError(`${provider} needs delivery location: ${fields.join(', ')}`, 'needs_location', 0, { fields });
const joinAddr = (...p: unknown[]) => p.map((x) => str(x, 200).trim()).filter(Boolean).join(', ');
const firstItems = (items: any[], n = 3) => items.slice(0, n).map((i) => `${i.product_name} x${i.qty}`).join(', ').slice(0, 250);
const safeInvoice = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 60);

// ---------- COURIERS ----------
const tokenCache = new Map<string, { token: string; exp: number }>();

const steadfast: Provider = {
  key: 'steadfast', kind: 'courier', label: 'Steadfast Courier', country: 'BD', maturity: 'implemented',
  hosts: { production: 'https://portal.packzy.com/api/v1' }, baseEditable: false,
  credentials: [
    { name: 'api_key', label: 'API Key', secret: true, required: true }, { name: 'secret_key', label: 'Secret Key', secret: true, required: true },
    { name: 'webhook_token', label: 'Webhook Bearer Token', secret: true, help: 'The token you enter in the Steadfast dashboard webhook settings. Required to accept status webhooks.' },
  ], config: [],
  supports: { book: true, track: true, webhook: true },
  webhookEvents: ['delivery_status', 'tracking_update'],
  headers: async (c) => ({ 'Api-Key': c.creds.api_key || '', 'Secret-Key': c.creds.secret_key || '', 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => {
    const r = await c.call({ operation: 'test', method: 'GET', path: '/get_balance' });
    if (!r.ok) fail(r, 'Steadfast');
    return { ok: true, detail: `Connected. Balance: ৳${num(r.json?.current_balance)}` };
  },
  book: async (c, i) => {
    const r = await c.call({ operation: 'create_order', method: 'POST', path: '/create_order', body: {
      invoice: safeInvoice(i.ref), recipient_name: str(i.order.customer_name, 100), recipient_phone: i.phone, recipient_address: str(i.order.address, 250),
      cod_amount: Math.max(0, Math.round(i.codAmount)), note: str(i.note, 250), item_description: firstItems(i.items) } });
    if (r.status === 200 && r.json && num(r.json.status, 200) !== 200) throw new ProviderError(`Steadfast: ${flat(r.json.errors) || r.json.message || 'rejected'}`, 'validation', 400, r.json);
    if (!r.ok) fail(r, 'Steadfast');
    const k = r.json?.consignment; if (!k?.consignment_id) throw new ProviderError('Steadfast: no consignment id in response', 'ambiguous', r.status);
    return { consignment_id: String(k.consignment_id), tracking_code: k.tracking_code ?? null, status_raw: k.status ?? 'in_review' };
  },
  track: async (c, cid) => { const r = await c.call({ operation: 'track', method: 'GET', path: `/status_by_cid/${encodeURIComponent(cid)}` }); if (!r.ok) fail(r, 'Steadfast'); return { status_raw: str(r.json?.delivery_status || 'unknown', 80) }; },
  verifyWebhook: async (c, h, _raw, p) => {
    const tok = c.creds.webhook_token; if (!tok) return { ok: false, reason: 'webhook_token not configured' };
    const got = (h.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!got || !timingEq(got, tok)) return { ok: false, reason: 'bad token' };
    const t = str(p?.notification_type || 'delivery_status', 40);
    return { ok: true, eventType: t, idempotencyKey: `${p?.consignment_id}:${t}:${p?.status || ''}:${p?.updated_at || ''}`, ack: { status: 200, body: { status: 'success', message: 'Webhook received successfully.' } } };
  },
  parseWebhook: (p, t) => t === 'delivery_status' && p?.status ? [{ consignment_id: str(p.consignment_id, 60), merchant_ref: str(p.invoice, 80), status_raw: str(p.status, 80), collected_amount: p.cod_amount != null ? num(p.cod_amount) : null, fee: p.delivery_charge != null ? num(p.delivery_charge) : null, at: p.updated_at ?? null }] : [],
};

async function pathaoToken(c: Ctx): Promise<string> {
  const key = `${c.integ.id}:${c.creds.client_id}`; const hit = tokenCache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const r = await c.raw({ operation: 'auth', method: 'POST', path: '/aladdin/api/v1/issue-token', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: { client_id: c.creds.client_id, client_secret: c.creds.client_secret, username: c.creds.username, password: c.creds.password, grant_type: 'password' } });
  if (!r.ok || !r.json?.access_token) throw new ProviderError('Pathao: authentication failed — check Client ID/Secret, username and password', 'auth', r.status);
  tokenCache.set(key, { token: r.json.access_token, exp: Date.now() + num(r.json.expires_in, 3600) * 1000 });
  return r.json.access_token;
}
const PATHAO_EVENTS = ['order.created', 'order.updated', 'order.pickup-requested', 'order.assigned-for-pickup', 'order.picked', 'order.pickup-failed', 'order.pickup-cancelled', 'order.at-the-sorting-hub', 'order.in-transit', 'order.received-at-last-mile-hub', 'order.assigned-for-delivery', 'order.delivered', 'order.partial-delivery', 'order.returned', 'order.delivery-failed', 'order.on-hold', 'order.paid', 'order.paid-return', 'order.exchanged'];
const pathao: Provider = {
  key: 'pathao', kind: 'courier', label: 'Pathao Courier', country: 'BD', maturity: 'implemented',
  hosts: { production: 'https://courier-api.pathao.com', sandbox: 'https://courier-api-sandbox.pathao.com' },
  credentials: [
    { name: 'client_id', label: 'Client ID', required: true, secret: true }, { name: 'client_secret', label: 'Client Secret', secret: true, required: true },
    { name: 'username', label: 'Merchant Email (username)', secret: true, required: true }, { name: 'password', label: 'Merchant Password', secret: true, required: true },
    { name: 'webhook_secret', label: 'Webhook Secret', secret: true, help: 'The secret you set in Pathao\'s webhook integration page.' },
  ],
  config: [
    { name: 'store_id', label: 'Pathao Store ID', required: true, type: 'number', help: 'Run Test Connection to see your store IDs.' },
    { name: 'delivery_type', label: 'Delivery type', type: 'select', options: ['48', '12'], default: '48', help: '48 = normal, 12 = on-demand' },
    { name: 'item_type', label: 'Item type', type: 'select', options: ['2', '1'], default: '2', help: '2 = parcel, 1 = document' },
  ],
  supports: { book: true, track: true, webhook: true, lookup: true }, webhookEvents: PATHAO_EVENTS,
  headers: async (c) => ({ Authorization: `Bearer ${await pathaoToken(c)}`, 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => {
    const r = await c.call({ operation: 'test', method: 'GET', path: '/aladdin/api/v1/stores' });
    if (!r.ok) fail(r, 'Pathao');
    const stores = (r.json?.data?.data || []) as any[];
    const ids = stores.map((s) => `${s.store_id}=${s.store_name}`).slice(0, 5).join(', ');
    const hasStore = c.cfg.store_id ? stores.some((s) => String(s.store_id) === String(c.cfg.store_id)) : true;
    return { ok: hasStore, detail: hasStore ? `Connected. Stores: ${ids || 'none found'}` : `Connected, but store_id ${c.cfg.store_id} was not found. Your stores: ${ids}` };
  },
  book: async (c, i) => {
    if (!c.cfg.store_id) throw new ProviderError('Pathao: set your Store ID in the integration configuration', 'validation');
    const addr = str(i.order.address, 220); if (addr.length < 10) throw new ProviderError('Pathao requires a delivery address of at least 10 characters', 'validation');
    const body: any = { store_id: num(c.cfg.store_id), merchant_order_id: i.ref, recipient_name: str(i.order.customer_name, 100), recipient_phone: i.phone, recipient_address: addr,
      delivery_type: num(c.cfg.delivery_type, 48), item_type: num(c.cfg.item_type, 2), special_instruction: str(i.note, 250), item_quantity: Math.max(1, i.items.reduce((a, x) => a + num(x.qty), 0)),
      item_weight: Math.max(0.5, Math.round((i.weightG / 1000) * 10) / 10), item_description: firstItems(i.items), amount_to_collect: Math.max(0, Math.round(i.codAmount)) };
    const L = i.location || {}; if (L.city_id) body.recipient_city = num(L.city_id); if (L.zone_id) body.recipient_zone = num(L.zone_id); if (L.area_id) body.recipient_area = num(L.area_id);
    const r = await c.call({ operation: 'create_order', method: 'POST', path: '/aladdin/api/v1/orders', body });
    if (!r.ok) fail(r, 'Pathao', 'Pathao rejected the order');
    const d = r.json?.data; if (!d?.consignment_id) throw new ProviderError('Pathao: no consignment id in response', 'ambiguous', r.status);
    return { consignment_id: String(d.consignment_id), fee: d.delivery_fee != null ? num(d.delivery_fee) : null, status_raw: str(d.order_status || 'Pending', 60) };
  },
  track: async (c, cid) => { const r = await c.call({ operation: 'track', method: 'GET', path: `/aladdin/api/v1/orders/${encodeURIComponent(cid)}/info` }); if (!r.ok) fail(r, 'Pathao'); return { status_raw: str(r.json?.data?.order_status || 'unknown', 80), fee: r.json?.data?.delivery_fee != null ? num(r.json.data.delivery_fee) : null }; },
  lookup: async (c, kind, parent) => {
    const path = kind === 'city' ? '/aladdin/api/v1/city-list' : kind === 'zone' ? `/aladdin/api/v1/cities/${num(parent)}/zone-list` : `/aladdin/api/v1/zones/${num(parent)}/area-list`;
    const r = await c.call({ operation: 'lookup', method: 'GET', path }); if (!r.ok) fail(r, 'Pathao');
    return ((r.json?.data?.data || []) as any[]).map((x) => ({ id: String(x.city_id ?? x.zone_id ?? x.area_id), name: str(x.city_name ?? x.zone_name ?? x.area_name, 100) }));
  },
  verifyWebhook: async (c, h, _raw, p) => {
    const secret = c.creds.webhook_secret; if (!secret) return { ok: false, reason: 'webhook_secret not configured' };
    const got = h.get('x-pathao-signature') || ''; if (!got || !timingEq(got, secret)) return { ok: false, reason: 'bad signature' };
    const ev = h.get('x-pathao-event') || str(p?.event, 60);
    const ack = { status: 202, headers: { 'X-Pathao-Merchant-Webhook-Integration-Secret': secret }, body: { ok: true } };
    if (ev === 'webhook_integration') return { ok: true, eventType: 'webhook_integration', ack };
    return { ok: true, eventType: ev || 'order.updated', idempotencyKey: `${p?.consignment_id}:${ev}:${p?.updated_at || p?.timestamp || ''}`, ack };
  },
  parseWebhook: (p, t) => t === 'webhook_integration' ? [] : [{ consignment_id: str(p?.consignment_id, 60), merchant_ref: str(p?.merchant_order_id, 80), status_raw: t.startsWith('order.') && t !== 'order.updated' ? t : str(p?.order_status || t, 80), collected_amount: p?.collected_amount != null ? num(p.collected_amount) : null, fee: p?.delivery_fee != null ? num(p.delivery_fee) : null, at: p?.updated_at ?? null }],
};

const redx: Provider = {
  key: 'redx', kind: 'courier', label: 'RedX', country: 'BD', maturity: 'implemented_unverified',
  note: 'Built from RedX\'s OpenAPI contract. Cancel uses the documented PATCH /parcels call. Verify with your sandbox token.',
  hosts: { production: 'https://openapi.redx.com.bd/v1.0.0-beta', sandbox: 'https://sandbox.redx.com.bd/v1.0.0-beta' },
  credentials: [{ name: 'access_token', label: 'API Access Token', secret: true, required: true }],
  config: [{ name: 'pickup_store_id', label: 'Pickup Store ID', required: true, type: 'number', help: 'Run Test Connection to list your pickup stores.' }],
  supports: { book: true, track: true, cancel: true, lookup: true },
  headers: async (c) => ({ 'API-ACCESS-TOKEN': `Bearer ${c.creds.access_token || ''}`, 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => {
    const r = await c.call({ operation: 'test', method: 'GET', path: '/pickup/stores' }); if (!r.ok) fail(r, 'RedX');
    const st = (r.json?.pickup_stores || []) as any[]; return { ok: true, detail: `Connected. Pickup stores: ${st.map((s) => `${s.id}=${s.name}`).slice(0, 5).join(', ') || 'none'}` };
  },
  lookup: async (c, kind) => { if (kind !== 'area') return []; const r = await c.call({ operation: 'lookup', method: 'GET', path: '/areas' }); if (!r.ok) fail(r, 'RedX'); return ((r.json?.areas || []) as any[]).map((a) => ({ id: String(a.id), name: `${a.name}${a.division_name ? ' — ' + a.division_name : ''}` })); },
  book: async (c, i) => {
    if (!c.cfg.pickup_store_id) throw new ProviderError('RedX: set your Pickup Store ID in the integration configuration', 'validation');
    const L = i.location || {}; if (!L.area_id) throw needLoc('RedX', ['area_id', 'area_name']);
    const r = await c.call({ operation: 'create_order', method: 'POST', path: '/parcel', body: {
      customer_name: str(i.order.customer_name, 100), customer_phone: i.phone, delivery_area: str(L.area_name, 100), delivery_area_id: num(L.area_id), customer_address: str(i.order.address, 250),
      merchant_invoice_id: safeInvoice(i.ref), cash_collection_amount: String(Math.max(0, Math.round(i.codAmount))), parcel_weight: Math.max(100, Math.round(i.weightG)), instruction: str(i.note, 250),
      value: Math.max(1, Math.round(num(i.order.subtotal) || num(i.order.total))), pickup_store_id: num(c.cfg.pickup_store_id),
      parcel_details_json: i.items.slice(0, 20).map((x) => ({ name: str(x.product_name, 80), category: 'general', value: Math.round(num(x.unit_price)) })) } });
    if (!r.ok) fail(r, 'RedX'); const t = r.json?.tracking_id; if (!t) throw new ProviderError('RedX: no tracking id in response', 'ambiguous', r.status);
    return { consignment_id: String(t), tracking_code: String(t), status_raw: 'pickup-pending' };
  },
  track: async (c, id) => { const r = await c.call({ operation: 'track', method: 'GET', path: `/parcel/info/${encodeURIComponent(id)}` }); if (!r.ok) fail(r, 'RedX'); return { status_raw: str(r.json?.parcel?.status || 'unknown', 80), fee: r.json?.parcel?.charge != null ? num(r.json.parcel.charge) : null }; },
  cancel: async (c, id, reason) => { const r = await c.call({ operation: 'cancel', method: 'PATCH', path: '/parcels', body: { entity_type: 'parcel-tracking-id', entity_id: id, update_details: { property_name: 'status', new_value: 'cancelled', reason: str(reason || 'Cancelled by merchant', 200) } } }); if (!r.ok) fail(r, 'RedX'); },
};

const ecourier: Provider = {
  key: 'ecourier', kind: 'courier', label: 'eCourier', country: 'BD', maturity: 'implemented',
  note: 'Built from eCourier Merchant API v5.1. eCourier has no webhooks; status is synced by polling.',
  hosts: { production: 'https://backoffice.ecourier.com.bd/api', sandbox: 'https://staging.ecourier.com.bd/api' },
  credentials: [{ name: 'api_key', label: 'API Key', secret: true, required: true }, { name: 'api_secret', label: 'API Secret', secret: true, required: true }, { name: 'user_id', label: 'User ID (login)', secret: true, required: true }],
  config: [
    { name: 'package_code', label: 'Package code (default)', required: true, help: 'From your eCourier package list, e.g. #2505. Test Connection lists them.' },
    { name: 'package_code_outside', label: 'Package code (outside Dhaka)', help: 'Optional; used when the order zone is "outside".' },
    { name: 'pick_hub', label: 'Pickup hub ID', type: 'number' },
  ],
  supports: { book: true, track: true, cancel: true, label: true, lookup: true },
  headers: async (c) => ({ 'API-KEY': c.creds.api_key || '', 'API-SECRET': c.creds.api_secret || '', 'USER-ID': c.creds.user_id || '', 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => {
    const r = await c.call({ operation: 'test', method: 'POST', path: '/packages', body: {} }); if (!r.ok) fail(r, 'eCourier');
    if (!Array.isArray(r.json)) throw new ProviderError('eCourier: unexpected response — verify credentials', 'auth', r.status);
    return { ok: true, detail: `Connected. Packages: ${r.json.slice(0, 6).map((p: any) => `${p.package_code} (${p.package_name})`).join(', ')}` };
  },
  lookup: async (c, kind, parent) => {
    const map = (a: any[]) => (a || []).map((x) => ({ id: String(x.value ?? x.name), name: str(x.name, 100) }));
    if (kind === 'city') { const r = await c.call({ operation: 'lookup', method: 'POST', path: '/city-list', body: {} }); if (!r.ok) fail(r, 'eCourier'); return map(r.json); }
    if (kind === 'thana') { const r = await c.call({ operation: 'lookup', method: 'POST', path: '/thana-list', body: { city: parent } }); if (!r.ok) fail(r, 'eCourier'); return map(r.json?.message); }
    if (kind === 'postcode') { const r = await c.call({ operation: 'lookup', method: 'POST', path: '/postcode-list', body: { city: parent?.city, thana: parent?.thana } }); if (!r.ok) fail(r, 'eCourier'); return map(r.json?.message); }
    if (kind === 'area') { const r = await c.call({ operation: 'lookup', method: 'POST', path: '/area-list', body: { postcode: parent } }); if (!r.ok) fail(r, 'eCourier'); return map(r.json?.message); }
    return [];
  },
  book: async (c, i) => {
    const L = i.location || {}; const miss = ['city', 'thana', 'area', 'zip'].filter((k) => !L[k]); if (miss.length) throw needLoc('eCourier', miss);
    const pkg = (i.order.zone === 'outside' && c.cfg.package_code_outside) || c.cfg.package_code; if (!pkg) throw new ProviderError('eCourier: set a package code in the integration configuration', 'validation');
    const cod = Math.max(0, Math.round(i.codAmount));
    const body: any = { recipient_name: str(i.order.customer_name, 100), recipient_mobile: i.phone, recipient_city: str(L.city, 40), recipient_thana: str(L.thana, 40), recipient_area: str(L.area, 40), recipient_zip: str(L.zip, 10),
      recipient_address: str(i.order.address, 250), package_code: String(pkg), product_price: cod > 0 ? cod : Math.max(1, Math.round(num(i.order.total))), payment_method: cod > 0 ? 'COD' : 'MPAY',
      parcel_type: 'BOX', product_id: i.ref.slice(-20), number_of_item: Math.max(1, i.items.reduce((a, x) => a + num(x.qty), 0)), actual_product_price: Math.round(num(i.order.subtotal)), comments: str(i.note, 255) };
    if (c.cfg.pick_hub) body.pick_hub = String(c.cfg.pick_hub);
    const r = await c.call({ operation: 'create_order', method: 'POST', path: '/order-place', body });
    if (!r.ok || (r.json?.response_code && r.json.response_code !== 200)) { if (r.json?.errors?.length) throw new ProviderError(`eCourier: ${flat(r.json.errors)}`, r.json.response_code === 401 ? 'auth' : 'validation', r.json.response_code, r.json); fail(r, 'eCourier'); }
    if (!r.json?.ID) throw new ProviderError('eCourier: no ID in response', 'ambiguous', r.status);
    return { consignment_id: String(r.json.ID), tracking_code: String(r.json.ID), status_raw: 'Initiated' };
  },
  track: async (c, id) => {
    const r = await c.call({ operation: 'track', method: 'POST', path: '/track', body: { ecr: id } }); if (!r.ok) fail(r, 'eCourier');
    const q = r.json?.query_data; if (!Array.isArray(q) || !q[0]) throw new ProviderError('eCourier: parcel not found', 'validation', r.status);
    const st = q[0].status; return { status_raw: str(Array.isArray(st?.[0]) ? st[0][0] : 'unknown', 80), collected_amount: q[0].paymentclear === 'Clear' && q[0].cod != null ? num(q[0].cod) : null };
  },
  cancel: async (c, id, reason) => { const r = await c.call({ operation: 'cancel', method: 'POST', path: '/cancel-order', body: { tracking: id, comment: str(reason || 'Cancelled by merchant', 250) } }); if (!r.ok) fail(r, 'eCourier'); if (String(r.json?.success) !== 'true') throw new ProviderError(`eCourier: ${r.json?.message || 'not cancelled'}`, 'validation', r.status); },
};

const paperfly: Provider = {
  key: 'paperfly', kind: 'courier', label: 'Paperfly', country: 'BD', maturity: 'implemented_unverified',
  note: 'Built from the community SDK contract (OrderPlacement / API-Order-Tracking / cancel-order). Paperfly has no ping endpoint, so Test Connection only validates credentials. Verify with your merchant docs.',
  hosts: { production: 'https://api.paperfly.com.bd', sandbox: 'https://sandbox.paperfly-bd.com' },
  credentials: [{ name: 'username', label: 'Username', secret: true, required: true }, { name: 'password', label: 'Password', secret: true, required: true }, { name: 'paperfly_key', label: 'Paperfly Key', secret: true, required: true }],
  config: [
    { name: 'pickup_name', label: 'Pickup merchant name', required: true }, { name: 'pickup_address', label: 'Pickup address', required: true }, { name: 'pickup_thana', label: 'Pickup thana', required: true },
    { name: 'pickup_district', label: 'Pickup district', required: true }, { name: 'pickup_phone', label: 'Pickup phone', required: true },
  ],
  supports: { book: true, track: true, cancel: true },
  headers: async (c) => ({ Authorization: 'Basic ' + btoa(`${c.creds.username || ''}:${c.creds.password || ''}`), paperflykey: c.creds.paperfly_key || '', 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => {
    const r = await c.call({ operation: 'test', method: 'POST', path: '/API-Order-Tracking', body: { ReferenceNumber: 'SHOPYHAT-CONNECTION-TEST' } });
    if (r.status === 401 || r.status === 403) fail(r, 'Paperfly');
    if (r.status === 0 || r.status >= 500) fail(r, 'Paperfly');
    return { ok: true, detail: 'Credentials accepted (Paperfly has no ping endpoint; a real booking is the final proof).' };
  },
  book: async (c, i) => {
    const L = i.location || {}; const miss = ['thana', 'district'].filter((k) => !L[k]); if (miss.length) throw needLoc('Paperfly', miss);
    for (const k of ['pickup_name', 'pickup_address', 'pickup_thana', 'pickup_district', 'pickup_phone']) if (!c.cfg[k]) throw new ProviderError(`Paperfly: configure "${k}" first`, 'validation');
    const r = await c.call({ operation: 'create_order', method: 'POST', path: '/OrderPlacement', body: {
      merOrderRef: safeInvoice(i.ref), pickMerchantName: c.cfg.pickup_name, pickMerchantAddress: c.cfg.pickup_address, pickMerchantThana: c.cfg.pickup_thana, pickMerchantDistrict: c.cfg.pickup_district, pickupMerchantPhone: c.cfg.pickup_phone,
      productSizeWeight: 'standard', productBrief: firstItems(i.items), packagePrice: String(Math.max(0, Math.round(i.codAmount))), deliveryOption: 'regular',
      custname: str(i.order.customer_name, 100), custaddress: str(i.order.address, 250), customerThana: str(L.thana, 60), customerDistrict: str(L.district, 60), custPhone: i.phone, max_weight: String(Math.max(0.5, Math.round((i.weightG / 1000) * 10) / 10)) } });
    if (!r.ok) fail(r, 'Paperfly'); const code = r.json?.response_code; if (code != null && String(code) !== '200') throw new ProviderError(`Paperfly: ${flat(r.json?.error || r.json?.success) || 'rejected'}`, 'validation', 400, r.json);
    const s = r.json?.success || {}; const trk = s.tracking_number || s.trackingNumber || s.tracking_no || null;
    return { consignment_id: safeInvoice(i.ref), tracking_code: trk ? String(trk) : null, status_raw: 'Pending' };
  },
  track: async (c, id) => {
    const r = await c.call({ operation: 'track', method: 'POST', path: '/API-Order-Tracking', body: { ReferenceNumber: id } }); if (!r.ok) fail(r, 'Paperfly');
    const s = r.json?.success || r.json; const t = s?.trackingStatus || s?.Tracking || s?.status || getPath(s, 'trackingStatus.0.status') || getPath(s, 'Tracking.0.Status') || 'unknown';
    return { status_raw: str(typeof t === 'object' ? flat(t) : t, 80) };
  },
  cancel: async (c, id) => { const r = await c.call({ operation: 'cancel', method: 'POST', path: '/api/v1/cancel-order/', body: { ReferenceNumber: id } }); if (!r.ok) fail(r, 'Paperfly'); },
};

const carrybee: Provider = {
  key: 'carrybee', kind: 'courier', label: 'CarryBee', country: 'BD', maturity: 'implemented_unverified',
  note: 'Built from the contract used by the public Carrybee WooCommerce plugin (API v2). CarryBee publishes no open API reference; verify with your sandbox credentials.',
  hosts: { production: 'https://developers.carrybee.com', sandbox: 'https://stage-sandbox.carrybee.com' },
  credentials: [{ name: 'client_id', label: 'Client ID', secret: true, required: true }, { name: 'client_secret', label: 'Client Secret', secret: true, required: true }, { name: 'client_context', label: 'Client Context', secret: true, required: true }, { name: 'webhook_secret', label: 'Webhook Secret', secret: true, help: 'Required to accept status webhooks.' }],
  config: [
    { name: 'store_id', label: 'CarryBee Store ID', required: true, help: 'Test Connection lists your stores.' },
    { name: 'delivery_type', label: 'Delivery type', type: 'select', options: ['1', '2'], default: '1' }, { name: 'product_type', label: 'Product type', type: 'select', options: ['1', '2', '3'], default: '1' },
  ],
  supports: { book: true, track: true, cancel: true, webhook: true, lookup: true },
  webhookEvents: ['order.picked', 'order.in-transit', 'order.assigned-for-delivery', 'order.at-the-sorting-hub', 'order.received-at-last-mile-hub', 'order.delivered', 'order.delivery-failed', 'order.returned-to-merchant', 'order.paid'],
  headers: async (c) => ({ 'Client-ID': c.creds.client_id || '', 'Client-Secret': c.creds.client_secret || '', 'Client-Context': c.creds.client_context || '', 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => {
    const r = await c.call({ operation: 'test', method: 'GET', path: '/api/v2/stores' }); if (!r.ok) fail(r, 'CarryBee');
    const st = (r.json?.data?.stores || r.json?.data || []) as any[]; return { ok: true, detail: `Connected. Stores: ${Array.isArray(st) ? st.map((s) => `${s.id}=${s.name}`).slice(0, 5).join(', ') || 'none' : 'ok'}` };
  },
  lookup: async (c, kind, parent) => {
    const path = kind === 'city' ? '/api/v2/cities' : kind === 'zone' ? `/api/v2/cities/${num(parent)}/zones` : `/api/v2/cities/${num(parent?.city)}/zones/${num(parent?.zone)}/areas`;
    const r = await c.call({ operation: 'lookup', method: 'GET', path }); if (!r.ok) fail(r, 'CarryBee');
    const d = r.json?.data; const arr = (d?.cities || d?.zones || d?.areas || (Array.isArray(d) ? d : [])) as any[]; return arr.map((x) => ({ id: String(x.id), name: str(x.name, 100) }));
  },
  book: async (c, i) => {
    if (!c.cfg.store_id) throw new ProviderError('CarryBee: set your Store ID in the integration configuration', 'validation');
    let L = i.location || {};
    if (!L.city_id || !L.zone_id) {
      const a = await c.call({ operation: 'address_lookup', method: 'POST', path: '/api/v2/address-details', body: { query: str(i.order.address, 300) } });
      if (a.ok && a.json?.data?.city_id && a.json?.data?.zone_id) L = { city_id: a.json.data.city_id, zone_id: a.json.data.zone_id, area_id: a.json.data.area_id };
    }
    if (!L.city_id || !L.zone_id) throw needLoc('CarryBee', ['city_id', 'zone_id']);
    const body: any = { store_id: String(c.cfg.store_id), merchant_order_id: i.ref, delivery_type: num(c.cfg.delivery_type, 1), product_type: num(c.cfg.product_type, 1), recipient_phone: i.phone, recipient_name: str(i.order.customer_name, 100),
      recipient_address: str(i.order.address, 250), city_id: num(L.city_id), zone_id: num(L.zone_id), item_weight: Math.max(100, Math.round(i.weightG)), item_quantity: Math.max(1, i.items.reduce((a, x) => a + num(x.qty), 0)),
      product_description: firstItems(i.items), special_instruction: str(i.note, 250) };
    if (L.area_id) body.area_id = num(L.area_id); if (i.codAmount > 0) body.collectable_amount = Math.round(i.codAmount);
    const r = await c.call({ operation: 'create_order', method: 'POST', path: '/api/v2/orders', body });
    if (!r.ok) fail(r, 'CarryBee'); const o = r.json?.data?.order || r.json?.data; const id = o?.consignment_id; if (!id) throw new ProviderError('CarryBee: no consignment id in response', 'ambiguous', r.status);
    return { consignment_id: String(id), tracking_code: String(id), fee: o?.delivery_fee != null ? num(o.delivery_fee) : null, status_raw: 'created' };
  },
  track: async (c, id) => { const r = await c.call({ operation: 'track', method: 'GET', path: `/api/v2/orders/${encodeURIComponent(id)}/details` }); if (!r.ok) fail(r, 'CarryBee'); const d = r.json?.data?.order || r.json?.data || {}; return { status_raw: str(d.transfer_status || d.status || 'unknown', 80) }; },
  cancel: async (c, id, reason) => { const r = await c.call({ operation: 'cancel', method: 'POST', path: `/api/v2/orders/${encodeURIComponent(id)}/cancel`, body: { cancellation_reason: str(reason || 'Cancelled by merchant', 200) } }); if (!r.ok) fail(r, 'CarryBee'); },
  verifyWebhook: async (c, h, _raw, p) => {
    const secret = c.creds.webhook_secret; if (!secret) return { ok: false, reason: 'webhook_secret not configured' };
    const got = h.get('x-carrybee-webhook-signature') || ''; if (!got || !timingEq(got, secret)) return { ok: false, reason: 'bad signature' };
    if (!p?.event) return { ok: false, reason: 'missing event' };
    return { ok: true, eventType: str(p.event, 60), idempotencyKey: `${p.consignment_id}:${p.event}:${p.attempt ?? ''}:${p.updated_at ?? p.timestamp ?? ''}`, ack: { status: 200, body: { status: 'processed' } } };
  },
  parseWebhook: (p, t) => [{ consignment_id: str(p?.consignment_id, 60), merchant_ref: str(p?.merchant_order_id, 80), status_raw: t, collected_amount: p?.collected_amount != null ? num(p.collected_amount) : null, message: p?.reason ? str(p.reason, 200) : undefined, at: p?.updated_at ?? null }],
};

// A courier with no first-party adapter: bookings/tracking run through admin-defined endpoints (universal connector).
const templateCourier = (key: string, label: string, country: string, note: string): Provider => ({
  key, kind: 'courier', label, country, maturity: 'template', note,
  baseEditable: true, credentials: [], config: [], supports: { book: true, track: true, cancel: true },
});

// ---------- E-COMMERCE ----------
const wooStatusMap: Record<string, string> = { pending: 'Pending', 'on-hold': 'Pending', processing: 'Confirmed', completed: 'Delivered', cancelled: 'Cancelled', failed: 'Cancelled' };
const wooPush: Record<string, string> = { Confirmed: 'processing', Delivered: 'completed', Cancelled: 'cancelled' };
function normWoo(o: any): NormOrder {
  const sh = o.shipping || {}, bi = o.billing || {};
  const nameOf = (x: any) => `${x.first_name || ''} ${x.last_name || ''}`.trim();
  const isCod = String(o.payment_method || '').toLowerCase() === 'cod';
  return {
    external_order_id: String(o.id), external_number: str(o.number || o.id, 60), external_status: str(o.status, 40), status: wooStatusMap[o.status] ?? null, currency: o.currency || 'BDT', updated_at: o.date_modified_gmt ? o.date_modified_gmt + 'Z' : null,
    customer: { name: nameOf(sh) || nameOf(bi) || str(bi.company, 80), phone: str(sh.phone || bi.phone, 30), email: str(bi.email, 120) },
    shipping_address: { text: joinAddr(sh.address_1 || bi.address_1, sh.address_2 || bi.address_2, sh.city || bi.city, sh.state || bi.state, sh.postcode || bi.postcode), city: sh.city || bi.city, district: sh.state || bi.state, postcode: sh.postcode || bi.postcode, country: sh.country || bi.country },
    items: (o.line_items || []).map((l: any) => ({ sku: l.sku, name: l.name, qty: num(l.quantity, 1), unit_price: num(l.quantity) ? num(l.subtotal ?? l.total) / num(l.quantity) : num(l.price), image: l.image?.src })),
    totals: { shipping: num(o.shipping_total), discount: num(o.discount_total), total: num(o.total) },
    payment: { method: isCod ? 'COD' : str(o.payment_method_title || o.payment_method || 'ONLINE', 30), status: !isCod && o.date_paid ? 'paid' : 'unpaid', reference: o.transaction_id }, note: o.customer_note,
  };
}
const wooHeaders = async (c: Ctx) => ({ Authorization: 'Basic ' + btoa(`${c.creds.consumer_key || ''}:${c.creds.consumer_secret || ''}`), 'Content-Type': 'application/json', Accept: 'application/json' });
const woocommerce: Provider = {
  key: 'woocommerce', kind: 'ecommerce', label: 'WooCommerce', country: 'GLOBAL', maturity: 'implemented',
  baseEditable: true, note: 'Base URL = your store URL (https). Create REST keys in WooCommerce → Settings → Advanced → REST API (Read/Write).',
  credentials: [{ name: 'consumer_key', label: 'Consumer Key', secret: true, required: true }, { name: 'consumer_secret', label: 'Consumer Secret', secret: true, required: true }, { name: 'webhook_secret', label: 'Webhook Secret', secret: true, help: 'The secret you set on the WooCommerce webhook. Required to accept webhooks.' }],
  config: [{ name: 'poll_minutes', label: 'Poll for new orders every (minutes, 0 = webhooks only)', type: 'number', default: '0' }],
  supports: { pull: true, push: true, pushStatus: true, webhook: true }, webhookEvents: ['order.created', 'order.updated'], headers: wooHeaders, defaultOrderStatusMap: wooStatusMap,
  test: async (c) => { const r = await c.call({ operation: 'test', method: 'GET', path: '/wp-json/wc/v3/orders', query: { per_page: 1 } }); if (!r.ok) fail(r, 'WooCommerce', 'check the REST keys and that permalinks are enabled'); return { ok: true, detail: 'Connected to WooCommerce REST API.' }; },
  pull: async (c, since) => {
    const r = await c.call({ operation: 'list_orders', method: 'GET', path: '/wp-json/wc/v3/orders', query: { per_page: 50, orderby: 'modified', order: 'asc', modified_after: since || undefined, dates_are_gmt: 'true' } }); if (!r.ok) fail(r, 'WooCommerce');
    const orders = (r.json as any[] || []).map(normWoo); return { orders, cursor: orders.length ? orders[orders.length - 1].updated_at : null };
  },
  push: async (c, order, items) => {
    const lines: any[] = [];
    for (const it of items) {
      const sku = str(it.sku, 100); if (!sku) throw new ProviderError(`Item "${it.product_name}" has no SKU; WooCommerce needs a product match`, 'validation');
      const p = await c.call({ operation: 'lookup_product', method: 'GET', path: '/wp-json/wc/v3/products', query: { sku, per_page: 1 } }); if (!p.ok) fail(p, 'WooCommerce');
      const pr = (p.json as any[])?.[0]; if (!pr) throw new ProviderError(`SKU "${sku}" not found on the target WooCommerce store`, 'validation');
      lines.push({ product_id: pr.type === 'variation' ? pr.parent_id : pr.id, variation_id: pr.type === 'variation' ? pr.id : undefined, quantity: it.qty, total: String(num(it.unit_price) * it.qty) });
    }
    const [fn, ...ln] = str(order.customer_name, 100).split(' '); const addr = { first_name: fn, last_name: ln.join(' '), address_1: str(order.address, 250), country: 'BD', phone: order.customer_phone };
    const cod = String(order.payment_method).toUpperCase() === 'COD';
    const r = await c.call({ operation: 'create_order', method: 'POST', path: '/wp-json/wc/v3/orders', body: { status: 'processing', payment_method: cod ? 'cod' : 'other', payment_method_title: cod ? 'Cash on delivery' : str(order.payment_method, 40), set_paid: !cod && /paid/i.test(order.payment_status),
      billing: { ...addr, email: order.customer_email || undefined }, shipping: addr, line_items: lines, shipping_lines: [{ method_id: 'flat_rate', method_title: 'Shipping', total: String(num(order.shipping)) }], customer_note: str(order.customer_note, 300), meta_data: [{ key: 'shopyhat_order', value: order.order_number }] } });
    if (!r.ok) fail(r, 'WooCommerce'); if (!r.json?.id) throw new ProviderError('WooCommerce: no order id in response', 'ambiguous', r.status);
    return { external_id: String(r.json.id), external_number: str(r.json.number || r.json.id, 60) };
  },
  pushStatus: async (c, id, internal) => { const s = wooPush[internal]; if (!s) return { ok: false, unsupported: true }; const r = await c.call({ operation: 'update_status', method: 'PUT', path: `/wp-json/wc/v3/orders/${encodeURIComponent(id)}`, body: { status: s } }); if (!r.ok) fail(r, 'WooCommerce'); return { ok: true }; },
  verifyWebhook: async (c, h, raw) => {
    const secret = c.creds.webhook_secret; if (!secret) return { ok: false, reason: 'webhook_secret not configured' };
    const got = h.get('x-wc-webhook-signature') || ''; const want = await hmacB64(secret, raw); if (!got || !timingEq(got, want)) return { ok: false, reason: 'bad signature' };
    const topic = h.get('x-wc-webhook-topic') || 'order.updated'; return { ok: true, eventType: topic, idempotencyKey: h.get('x-wc-webhook-delivery-id') || undefined, ack: { status: 200, body: { ok: true } } };
  },
  normalizeWebhook: (t, p) => (t.startsWith('order.') && p?.id ? normWoo(p) : null),
};

const shopifyStatus = (o: any) => (o.cancelled_at ? 'Cancelled' : o.fulfillment_status === 'fulfilled' ? 'Shipped' : o.fulfillment_status === 'partial' ? 'Processing' : o.financial_status === 'paid' ? 'Confirmed' : 'Pending');
function normShopify(o: any): NormOrder {
  const sa = o.shipping_address || {}, cu = o.customer || {}; const gw = (o.payment_gateway_names || []).join(',').toLowerCase();
  return {
    external_order_id: String(o.id), external_number: str(o.name || o.order_number, 60), external_status: str(o.cancelled_at ? 'cancelled' : (o.fulfillment_status || o.financial_status || 'open'), 40), status: shopifyStatus(o), currency: o.currency || 'BDT', updated_at: o.updated_at || null,
    customer: { name: str(sa.name || `${cu.first_name || ''} ${cu.last_name || ''}`.trim(), 120), phone: str(sa.phone || cu.phone || o.phone, 30), email: str(o.email || cu.email, 120) },
    shipping_address: { text: joinAddr(sa.address1, sa.address2, sa.city, sa.province, sa.zip, sa.country), city: sa.city, district: sa.province, postcode: sa.zip, country: sa.country_code },
    items: (o.line_items || []).map((l: any) => ({ sku: l.sku, name: l.title, qty: num(l.quantity, 1), unit_price: num(l.price), size: l.variant_title })),
    totals: { shipping: num(o.total_shipping_price_set?.shop_money?.amount), discount: num(o.total_discounts), total: num(o.total_price) },
    payment: { method: /cod|cash/.test(gw) ? 'COD' : str(gw || 'ONLINE', 30).toUpperCase(), status: o.financial_status === 'paid' ? 'paid' : 'unpaid', reference: o.checkout_id ? String(o.checkout_id) : undefined }, note: o.note,
  };
}
const shopifyV = (c: Ctx) => String(c.cfg.api_version || '2026-10').replace(/[^0-9-]/g, '');
const shopify: Provider = {
  key: 'shopify', kind: 'ecommerce', label: 'Shopify', country: 'GLOBAL', maturity: 'implemented_unverified',
  baseEditable: true, note: 'Base URL = https://YOUR-SHOP.myshopify.com. Use a custom app Admin API token (read/write orders). Uses the Admin REST API, which Shopify marks legacy but still supports for custom apps.',
  credentials: [{ name: 'access_token', label: 'Admin API access token', secret: true, required: true }, { name: 'webhook_secret', label: 'App client secret (webhook signing)', secret: true, help: 'Required to accept webhooks.' }],
  config: [{ name: 'api_version', label: 'API version', default: '2026-10' }, { name: 'poll_minutes', label: 'Poll for orders every (minutes, 0 = webhooks only)', type: 'number', default: '0' }],
  supports: { pull: true, push: true, pushStatus: true, webhook: true }, webhookEvents: ['orders/create', 'orders/updated', 'orders/cancelled', 'orders/paid', 'orders/fulfilled'],
  headers: async (c) => ({ 'X-Shopify-Access-Token': c.creds.access_token || '', 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => { const r = await c.call({ operation: 'test', method: 'GET', path: `/admin/api/${shopifyV(c)}/shop.json` }); if (!r.ok) fail(r, 'Shopify', 'check the shop URL and token scopes'); return { ok: true, detail: `Connected to ${r.json?.shop?.name || 'Shopify store'} (${r.json?.shop?.currency || '?'}).` }; },
  pull: async (c, since) => {
    const r = await c.call({ operation: 'list_orders', method: 'GET', path: `/admin/api/${shopifyV(c)}/orders.json`, query: { status: 'any', limit: 50, order: 'updated_at asc', updated_at_min: since || undefined } }); if (!r.ok) fail(r, 'Shopify');
    const orders = ((r.json?.orders || []) as any[]).map(normShopify); return { orders, cursor: orders.length ? orders[orders.length - 1].updated_at : null };
  },
  push: async (c, order, items) => {
    const [fn, ...ln] = str(order.customer_name, 100).split(' '); const ph = toE164(order.customer_phone); const cod = String(order.payment_method).toUpperCase() === 'COD';
    const r = await c.call({ operation: 'create_order', method: 'POST', path: `/admin/api/${shopifyV(c)}/orders.json`, body: { order: {
      line_items: items.map((i) => ({ title: str(i.product_name, 200), quantity: i.qty, price: String(num(i.unit_price)), sku: i.sku || undefined, requires_shipping: true })),
      customer: { first_name: fn, last_name: ln.join(' ') || '-', phone: ph || undefined }, shipping_address: { first_name: fn, last_name: ln.join(' ') || '-', address1: str(order.address, 250), city: str(order.zone === 'dhaka' ? 'Dhaka' : 'Bangladesh', 50), country_code: 'BD', phone: ph || undefined },
      financial_status: !cod && /paid/i.test(order.payment_status) ? 'paid' : 'pending', currency: 'BDT', note: str(order.customer_note, 300), tags: 'shopyhat', source_name: 'shopyhat', send_receipt: false, send_fulfillment_receipt: false,
      shipping_lines: [{ title: 'Shipping', price: String(num(order.shipping)), code: 'SHOPYHAT' }], note_attributes: [{ name: 'shopyhat_order', value: order.order_number }] } } });
    if (!r.ok) fail(r, 'Shopify'); const o = r.json?.order; if (!o?.id) throw new ProviderError('Shopify: no order id in response', 'ambiguous', r.status);
    return { external_id: String(o.id), external_number: str(o.name, 60) };
  },
  pushStatus: async (c, id, internal) => { if (internal !== 'Cancelled') return { ok: false, unsupported: true }; const r = await c.call({ operation: 'update_status', method: 'POST', path: `/admin/api/${shopifyV(c)}/orders/${encodeURIComponent(id)}/cancel.json`, body: {} }); if (!r.ok) fail(r, 'Shopify'); return { ok: true }; },
  verifyWebhook: async (c, h, raw) => {
    const secret = c.creds.webhook_secret; if (!secret) return { ok: false, reason: 'webhook_secret not configured' };
    const got = h.get('x-shopify-hmac-sha256') || ''; const want = await hmacB64(secret, raw); if (!got || !timingEq(got, want)) return { ok: false, reason: 'bad signature' };
    return { ok: true, eventType: h.get('x-shopify-topic') || 'orders/updated', idempotencyKey: h.get('x-shopify-webhook-id') || undefined, ack: { status: 200, body: { ok: true } } };
  },
  normalizeWebhook: (t, p) => (t.startsWith('orders/') && p?.id ? normShopify(p) : null),
};

const magento: Provider = {
  key: 'magento', kind: 'ecommerce', label: 'Magento / Adobe Commerce', country: 'GLOBAL', maturity: 'implemented_unverified',
  baseEditable: true, note: 'Inbound order pull only (polling). Outbound order creation needs cart/quote flows and is not included. Base URL = store URL; token = Integration access token.',
  credentials: [{ name: 'access_token', label: 'Integration access token', secret: true, required: true }], config: [{ name: 'poll_minutes', label: 'Poll for orders every (minutes)', type: 'number', default: '15' }],
  supports: { pull: true },
  headers: async (c) => ({ Authorization: `Bearer ${c.creds.access_token || ''}`, 'Content-Type': 'application/json', Accept: 'application/json' }),
  test: async (c) => { const r = await c.call({ operation: 'test', method: 'GET', path: '/rest/V1/orders', query: { 'searchCriteria[pageSize]': 1 } }); if (!r.ok) fail(r, 'Magento'); return { ok: true, detail: 'Connected to Magento REST API.' }; },
  defaultOrderStatusMap: { pending: 'Pending', pending_payment: 'Pending', holded: 'Pending', processing: 'Confirmed', complete: 'Delivered', canceled: 'Cancelled', closed: 'Returned' },
  pull: async (c, since) => {
    const q: Record<string, string | number> = { 'searchCriteria[pageSize]': 50, 'searchCriteria[sortOrders][0][field]': 'updated_at', 'searchCriteria[sortOrders][0][direction]': 'ASC' };
    if (since) { q['searchCriteria[filterGroups][0][filters][0][field]'] = 'updated_at'; q['searchCriteria[filterGroups][0][filters][0][value]'] = since.replace('T', ' ').slice(0, 19); q['searchCriteria[filterGroups][0][filters][0][conditionType]'] = 'gt'; }
    const r = await c.call({ operation: 'list_orders', method: 'GET', path: '/rest/V1/orders', query: q }); if (!r.ok) fail(r, 'Magento');
    const mp: Record<string, string> = { pending: 'Pending', pending_payment: 'Pending', holded: 'Pending', processing: 'Confirmed', complete: 'Delivered', canceled: 'Cancelled' };
    const orders = ((r.json?.items || []) as any[]).map((o): NormOrder => {
      const a = o.extension_attributes?.shipping_assignments?.[0]?.shipping?.address || o.billing_address || {};
      return { external_order_id: String(o.entity_id), external_number: str(o.increment_id, 60), external_status: str(o.status, 40), status: mp[o.status] ?? null, currency: o.order_currency_code || 'BDT', updated_at: o.updated_at ? o.updated_at.replace(' ', 'T') + 'Z' : null,
        customer: { name: `${a.firstname || o.customer_firstname || ''} ${a.lastname || o.customer_lastname || ''}`.trim(), phone: str(a.telephone, 30), email: str(o.customer_email, 120) },
        shipping_address: { text: joinAddr((a.street || []).join(' '), a.city, a.region, a.postcode, a.country_id), city: a.city, district: a.region, postcode: a.postcode, country: a.country_id },
        items: (o.items || []).filter((i: any) => !i.parent_item_id).map((i: any) => ({ sku: i.sku, name: i.name, qty: num(i.qty_ordered, 1), unit_price: num(i.price) })),
        totals: { shipping: num(o.shipping_amount), discount: Math.abs(num(o.discount_amount)), total: num(o.grand_total) }, payment: { method: /cashondelivery|cod/i.test(o.payment?.method || '') ? 'COD' : str(o.payment?.method || 'ONLINE', 30).toUpperCase(), status: num(o.total_paid) > 0 ? 'paid' : 'unpaid' } };
    });
    return { orders, cursor: orders.length ? orders[orders.length - 1].updated_at : null };
  },
};

const customRest: Provider = {
  key: 'custom_rest', kind: 'custom', label: 'Custom REST / GraphQL / XML API', country: 'GLOBAL', maturity: 'implemented',
  baseEditable: true, note: 'Universal connector: define endpoints, auth, request templates and response/field mappings yourself. Works for any HTTPS API and for custom e-commerce sites (inbound via signed webhook).',
  credentials: [
    { name: 'api_key', label: 'API key', secret: true }, { name: 'token', label: 'Bearer token', secret: true }, { name: 'username', label: 'Basic auth username', secret: true }, { name: 'password', label: 'Basic auth password', secret: true },
    { name: 'header_value', label: 'Custom header value', secret: true }, { name: 'client_id', label: 'OAuth client ID', secret: true }, { name: 'client_secret', label: 'OAuth client secret', secret: true }, { name: 'webhook_secret', label: 'Inbound webhook signing secret', secret: true },
  ],
  config: [
    { name: 'api_key_header', label: 'API key header name', default: 'X-API-Key' }, { name: 'api_key_query', label: 'API key query param (instead of header)' }, { name: 'custom_header_name', label: 'Custom auth header name' },
    { name: 'oauth_token_url', label: 'OAuth token URL (https)' }, { name: 'oauth_scope', label: 'OAuth scope' }, { name: 'items_path', label: 'Inbound: path to items array (e.g. line_items)' },
  ],
  supports: { book: true, track: true, cancel: true, pull: true, push: true, webhook: true }, webhookEvents: ['order.created', 'order.updated', 'order.cancelled', 'order.paid'],
};

const LIST: Provider[] = [
  steadfast, pathao, redx, paperfly, ecourier, carrybee,
  templateCourier('sundarban', 'Sundarban Courier', 'BD', 'No public API reference is available. Configure booking/tracking endpoints from the documentation Sundarban gives you (universal connector).'),
  templateCourier('dhl', 'DHL Express', 'INTL', 'International carrier (MyDHL API, account number + customs data). Configure create/track endpoints in the universal connector.'),
  templateCourier('fedex', 'FedEx', 'INTL', 'International carrier (OAuth2 + account number + customs data). Configure create/track endpoints in the universal connector.'),
  templateCourier('custom_courier', 'Other courier (custom API)', 'GLOBAL', 'Any courier with an HTTP API. Configure endpoints and response mapping in the universal connector.'),
  woocommerce, shopify, magento,
  { ...customRest, key: 'opencart', label: 'OpenCart', kind: 'ecommerce', maturity: 'template', note: 'OpenCart has no built-in REST API. Use an API extension on the store, then configure it with the universal connector (inbound via signed webhook).' },
  { ...customRest, key: 'custom_ecommerce', label: 'Custom e-commerce website', kind: 'ecommerce', note: 'For your own or any third-party store. Receives orders via a signed webhook (HMAC-SHA256) and can push orders to its API.' },
  customRest,
];
for (const p of LIST) if (p.maturity === 'template') { p.credentials = customRest.credentials; p.config = customRest.config; }
export const PROVIDERS: Record<string, Provider> = Object.fromEntries(LIST.map((p) => [p.key, p]));

export const catalog = () => Object.values(PROVIDERS).map((p) => ({
  key: p.key, kind: p.kind, label: p.label, country: p.country, maturity: p.maturity, note: p.note || null, hosts: p.hosts || null, base_editable: !!p.baseEditable,
  credentials: p.credentials, config: p.config, supports: p.supports, webhook_events: p.webhookEvents || [],
}));
export { hmacHex, isBdMobile, normPhone };
