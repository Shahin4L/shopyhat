// SHOPYHAT API Integration — engine: contexts, universal connector, couriers, e-commerce sync, webhooks, jobs.
import {
  db, call, vaultRead, vaultSave, vaultWipe, setting, putSetting, nowIso, isUuid, normPhone, isBdMobile, render, getPath, setPath, applyTransform, redact, randHex, hmacHex, timingEq,
  audit, FN_BASE, rate, assertPublicHttps, xmlGet, clampInt, plain, type Http, type Staff,
} from './core.ts';
import {
  PROVIDERS, ProviderError, mapShipmentStatus, SHIP_RANK, SHIP_TERMINAL, DEFAULT_SHIP_TO_ORDER, slug, ORDER_STATUSES, SHIP_STATUSES,
  type Ctx, type NormOrder, type CallArgs, type Provider,
} from './providers.ts';

const HDR_NAME = /^[A-Za-z][\w-]{0,69}$/;
const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 400);
const retryableMsg = /(too many|limit|timeout|timed out|temporar|deadlock|serializ|network error|unavailable|rate)/i;

// =====================================================================================
// Loading + context
// =====================================================================================
export async function loadIntegration(id: string) { const { data } = await db.from('sh_integrations').select('*').eq('id', id).maybeSingle(); return data; }
export async function activeCredentialRow(integId: string) { const { data } = await db.from('sh_integration_credentials').select('*').eq('integration_id', integId).eq('status', 'active').maybeSingle(); return data; }
const oauthCache = new Map<string, { token: string; exp: number }>();
async function oauthToken(c: Ctx): Promise<string> {
  const url = String(c.cfg.oauth_token_url || ''); const key = `${c.integ.id}:${c.creds.client_id}`; const hit = oauthCache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  await assertPublicHttps(url);
  const form = new URLSearchParams({ grant_type: 'client_credentials', client_id: c.creds.client_id || '', client_secret: c.creds.client_secret || '' }); if (c.cfg.oauth_scope) form.set('scope', String(c.cfg.oauth_scope));
  const r = await call({ integrationId: c.integ.id, operation: 'oauth.token', method: 'POST', url, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: form.toString(), timeoutMs: c.integ.timeout_ms });
  if (!r.ok || !r.json?.access_token) throw new ProviderError('OAuth token request failed — check client ID/secret and token URL', 'auth', r.status);
  oauthCache.set(key, { token: r.json.access_token, exp: Date.now() + num(r.json.expires_in, 3600) * 1000 });
  return r.json.access_token;
}
async function universalHeaders(c: Ctx): Promise<Record<string, string>> {
  const t = c.integ.auth_type; const h: Record<string, string> = { Accept: 'application/json' };
  if (t === 'bearer') h.Authorization = 'Bearer ' + (c.creds.token || '');
  else if (t === 'basic') h.Authorization = 'Basic ' + btoa(`${c.creds.username || ''}:${c.creds.password || ''}`);
  else if (t === 'api_key' && !c.cfg.api_key_query) { const n = String(c.cfg.api_key_header || 'X-API-Key'); if (HDR_NAME.test(n)) h[n] = c.creds.api_key || ''; }
  else if (t === 'custom_header') { const n = String(c.cfg.custom_header_name || ''); if (HDR_NAME.test(n)) h[n] = c.creds.header_value || ''; }
  else if (t === 'oauth2_client_credentials') h.Authorization = 'Bearer ' + (await oauthToken(c));
  return h;
}
export async function makeCtx(integ: any, actor = 'system'): Promise<Ctx> {
  const prov = PROVIDERS[integ.provider]; if (!prov) throw new ProviderError('Unknown provider', 'validation');
  const cr = await activeCredentialRow(integ.id); const creds = cr ? await vaultRead(cr.vault_secret_id) : {};
  const base = String(integ.base_url || (integ.environment === 'sandbox' ? (prov.hosts?.sandbox || prov.hosts?.production) : prov.hosts?.production) || '').replace(/\/+$/, '');
  if (!base) throw new ProviderError('No base URL configured for this integration', 'validation');
  const allowHosts = prov.baseEditable ? await setting<string[]>('allowed_hosts', null, []) : null;
  const ctx: Ctx = { integ, creds, cfg: integ.config || {}, base, call: null as any, raw: null as any };
  const run = async (a: CallArgs, authed: boolean): Promise<Http> => {
    const path = a.path.startsWith('/') ? a.path : '/' + a.path;
    const q = new URLSearchParams(); for (const [k, v] of Object.entries(a.query || {})) if (v !== undefined && v !== '') q.set(k, String(v));
    if (authed && !prov.headers && integ.auth_type === 'api_key' && ctx.cfg.api_key_query && /^[\w.-]{1,40}$/.test(ctx.cfg.api_key_query)) q.set(ctx.cfg.api_key_query, creds.api_key || '');
    const qs = q.toString(); const url = base + path + (qs ? (path.includes('?') ? '&' : '?') + qs : '');
    const headers = { ...(authed ? await (prov.headers || universalHeaders)(ctx) : {}), ...(a.headers || {}) };
    const body = a.body == null ? null : typeof a.body === 'string' ? a.body : JSON.stringify(a.body);
    return await call({ integrationId: integ.id, operation: a.operation, method: a.method, url, headers, body, timeoutMs: a.timeoutMs ?? integ.timeout_ms, actor, allowHosts });
  };
  ctx.call = (a) => run(a, true); ctx.raw = (a) => run(a, false);
  return ctx;
}

// =====================================================================================
// Universal connector (admin-defined endpoints)
// =====================================================================================
export async function runEndpoint(integ: any, ep: any, vars: Record<string, any>, actor: string) {
  const ctx = await makeCtx(integ, actor); const tctx = { ...vars, config: ctx.cfg };
  const path = render(ep.path, tctx, 'text'); if (!/^\/[\w.\-\/~%@:+,=?&]*$/.test(path) || path.includes('..') || path.length > 300) throw new ProviderError('Endpoint path renders to an unsafe value', 'validation');
  const query: Record<string, string> = {}; for (const [k, v] of Object.entries(ep.query || {})) query[k] = render(String(v), tctx, 'text');
  const headers: Record<string, string> = {}; for (const [k, v] of Object.entries(ep.headers || {})) { if (!HDR_NAME.test(k)) continue; const val = render(String(v), tctx, 'text'); if (/[\r\n]/.test(val)) continue; headers[k] = val; }
  let body: string | null = null;
  if (ep.method !== 'GET' && ep.body_format !== 'none' && ep.body_template) {
    if (ep.body_format === 'json' || ep.body_format === 'graphql') { body = render(ep.body_template, tctx, 'json'); try { JSON.parse(body); } catch { throw new ProviderError('Body template does not render to valid JSON', 'validation'); } headers['Content-Type'] ??= 'application/json'; }
    else if (ep.body_format === 'xml') { body = render(ep.body_template, tctx, 'xml'); headers['Content-Type'] ??= 'application/xml'; headers.Accept ??= 'application/xml'; }
    else { body = render(ep.body_template, tctx, 'form'); headers['Content-Type'] ??= 'application/x-www-form-urlencoded'; }
  }
  const http = await ctx.call({ operation: `endpoint:${ep.name}`.slice(0, 60), method: ep.method, path, query, headers, body: body as any });
  const mapped: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(ep.response_mapping || {})) mapped[k] = String(p).startsWith('xml:') ? xmlGet(http.text, String(p).slice(4)) : getPath(http.json, String(p));
  return { http, mapped, request: { method: ep.method, path, query, headers: Object.keys(headers), has_body: !!body } };
}
async function endpointFor(integId: string, operation: string) { const { data } = await db.from('sh_integration_endpoints').select('*').eq('integration_id', integId).eq('operation', operation).eq('active', true).limit(1).maybeSingle(); return data; }

// =====================================================================================
// Test connection
// =====================================================================================
export async function testConnection(integ: any, actor: string) {
  let ok = false, detail = '', status: number | null = null;
  try {
    const prov = PROVIDERS[integ.provider]; const ctx = await makeCtx(integ, actor);
    if (prov.test) { const r = await prov.test(ctx); ok = r.ok; detail = r.detail; }
    else {
      const ep = await endpointFor(integ.id, 'test');
      if (ep) { const r = await runEndpoint(integ, ep, {}, actor); ok = r.http.ok; status = r.http.status; detail = ok ? `HTTP ${r.http.status} in ${r.http.ms} ms` : `HTTP ${r.http.status || 'error'}: ${r.http.error || 'request failed'}`; }
      else { const r = await ctx.call({ operation: 'test', method: 'GET', path: '/' }); ok = r.status > 0 && r.status < 500 && r.status !== 401 && r.status !== 403; status = r.status; detail = ok ? `Host reachable (HTTP ${r.status}). Define a "test" endpoint for a stricter check.` : `HTTP ${r.status || 'error'}: ${r.error || 'unreachable or unauthorized'}`; }
    }
  } catch (e) { ok = false; detail = errMsg(e); if (e instanceof ProviderError && e.status) status = e.status; }
  const patch: any = { last_test_at: nowIso(), last_test_ok: ok, last_test_status: status, last_error: ok ? null : detail.slice(0, 300) };
  if (!ok && integ.status === 'active') patch.status = 'error'; if (ok && integ.status === 'error') patch.status = 'active';
  await db.from('sh_integrations').update(patch).eq('id', integ.id);
  return { ok, detail, status };
}

// =====================================================================================
// Credentials (versioned, vault-only)
// =====================================================================================
export async function storeCredentials(integ: any, values: Record<string, unknown>, actor: Staff, merge: boolean) {
  const prov = PROVIDERS[integ.provider]; const allowed = new Set(prov.credentials.map((f) => f.name)); const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(values || {})) { if (!allowed.has(k)) throw new ProviderError(`Unknown credential field: ${k}`, 'validation'); const s = String(v ?? '').trim(); if (s.length > 1000) throw new ProviderError(`Credential "${k}" is too long`, 'validation'); if (s) clean[k] = s; }
  const cur = await activeCredentialRow(integ.id); const prior = cur && merge ? await vaultRead(cur.vault_secret_id) : {}; const next = { ...prior, ...clean };
  const missing = prov.credentials.filter((f) => f.required && !next[f.name]).map((f) => f.label); if (missing.length && Object.keys(clean).length) throw new ProviderError(`Missing required credentials: ${missing.join(', ')}`, 'validation');
  if (!Object.keys(next).length) throw new ProviderError('No credentials provided', 'validation');
  const newVault = await vaultSave(null, next);
  const { data: last } = await db.from('sh_integration_credentials').select('version').eq('integration_id', integ.id).order('version', { ascending: false }).limit(1).maybeSingle();
  if (cur) await db.from('sh_integration_credentials').update({ status: 'rotated', revoked_at: nowIso() }).eq('id', cur.id);
  const ins = await db.from('sh_integration_credentials').insert({ integration_id: integ.id, version: (last?.version || 0) + 1, vault_secret_id: newVault, fields: Object.keys(next), status: 'active', created_by: actor.email }).select('version').single();
  if (ins.error) { await vaultWipe(newVault); if (cur) await db.from('sh_integration_credentials').update({ status: 'active', revoked_at: null }).eq('id', cur.id); throw new Error('Unable to record credentials'); }
  if (cur) await vaultWipe(cur.vault_secret_id);
  await db.from('sh_integrations').update({ last_test_ok: null, last_test_at: null, updated_by: actor.email, ...(integ.status === 'revoked' ? { status: 'inactive' } : {}) }).eq('id', integ.id);
  await audit(actor, 'integration_credentials', integ.id, integ.display_name, cur ? 'UPDATE' : 'INSERT', { fields: Object.keys(next), version: ins.data.version });
  return { version: ins.data.version, fields: Object.keys(next) };
}
export async function revokeCredentials(integ: any, actor: Staff) {
  const cur = await activeCredentialRow(integ.id); if (!cur) return;
  await vaultWipe(cur.vault_secret_id);
  await db.from('sh_integration_credentials').update({ status: 'revoked', revoked_at: nowIso() }).eq('id', cur.id);
  await db.from('sh_integrations').update({ status: 'revoked', last_test_ok: null, updated_by: actor.email }).eq('id', integ.id);
  await audit(actor, 'integration_credentials', integ.id, integ.display_name, 'DELETE', { revoked: true });
}

// =====================================================================================
// Sync logging + status mapping helpers
// =====================================================================================
export async function syncLog(row: { integration_id?: string | null; order_id?: string | null; external_id?: string | null; direction: 'inbound' | 'outbound' | 'shipment'; action: string; status: 'success' | 'failed' | 'skipped' | 'duplicate' | 'retry' | 'conflict'; attempt?: number; error?: string | null; details?: unknown }) {
  try { await db.from('sh_order_sync_logs').insert({ ...row, error: row.error?.slice(0, 400) ?? null, details: row.details ? redact(row.details) : null, attempt: row.attempt ?? 1 }); } catch { /* never break the flow */ }
}
async function statusOverrides(integId: string, scope: 'order' | 'shipment'): Promise<Record<string, string>> {
  const { data } = await db.from('sh_integration_status_mappings').select('external_status,internal_status').eq('integration_id', integId).eq('scope', scope);
  const o: Record<string, string> = {}; for (const r of data || []) o[slug(r.external_status)] = r.internal_status; return o;
}

// =====================================================================================
// COURIERS
// =====================================================================================
const matchRule = (w: any, o: any) => {
  if (!w) return true; const addr = String(o.address || '').toLowerCase();
  if (w.zone && w.zone !== o.zone) return false;
  if (w.cod === true && String(o.payment_method).toUpperCase() !== 'COD') return false; if (w.cod === false && String(o.payment_method).toUpperCase() === 'COD') return false;
  if (w.payment_method && String(w.payment_method).toUpperCase() !== String(o.payment_method).toUpperCase()) return false;
  if (w.min_total != null && num(o.total) < num(w.min_total)) return false; if (w.max_total != null && num(o.total) > num(w.max_total)) return false;
  if (Array.isArray(w.address_contains) && w.address_contains.length && !w.address_contains.some((s: string) => addr.includes(String(s).toLowerCase()))) return false;
  return true;
};
export async function selectCourier(order: any): Promise<{ integration: any; reason: string } | null> {
  const { data: list } = await db.from('sh_integrations').select('*').eq('kind', 'courier').eq('status', 'active').order('priority').order('created_at'); const active = list || []; if (!active.length) return null;
  const rules = await setting<any>('courier_rules', null, { mode: 'manual', rules: [], fallback_integration_id: null });
  if (rules.mode === 'rules') for (const r of rules.rules || []) if (matchRule(r.when, order)) { const i = active.find((x: any) => x.id === r.integration_id); if (i) return { integration: i, reason: `rule "${r.name || 'unnamed'}"` }; }
  const fb = rules.fallback_integration_id && active.find((x: any) => x.id === rules.fallback_integration_id); if (fb) return { integration: fb, reason: 'rule fallback' };
  const def = active.find((x: any) => x.is_default); if (def) return { integration: def, reason: 'default courier' };
  return { integration: active[0], reason: 'highest priority active courier' };
}
export type BookArgs = { orderId: string; integrationId?: string | null; location?: any; codAmount?: number; weightG?: number; note?: string; actor: string };
function invoiceCOD(order: any): number{const total=Number(order.total),status=String(order.payment_status||'').trim().toLowerCase(),method=String(order.payment_method||'').trim().toUpperCase();if(order.total==null||!Number.isFinite(total)||total<0)throw Error('Invalid invoice total. Review the order.');if(total===0||['paid','verified','verified - paid','collected - cod','payment completed','completed - paid'].includes(status))return 0;if(['unpaid - cod','unpaid','rejected'].includes(status)||(method==='COD'&&status==='pending')){if(!Number.isSafeInteger(total))throw Error('Invoice contains fractional taka; review with finance before courier transfer.');return total}throw Error('Payment is not verified as paid or unpaid. Review payment before courier transfer.');}
export async function bookShipment(a: BookArgs): Promise<any> {
  const { data: order } = await db.from('sh_orders').select('*').eq('id', a.orderId).maybeSingle(); if (!order) return { ok: false, error: 'Order not found' };
  if (!['Pending', 'Confirmed', 'Processing', 'Ready to Ship'].includes(order.status)) return { ok: false, error: `Orders in "${order.status}" status cannot be booked with a courier` };
  const { data: items,error: itemError } = await db.from('sh_order_items').select('product_name,qty,sku,unit_price').eq('order_id', order.id); if(itemError || !items?.length) return {ok:false,error:'Order items could not be loaded; nothing was sent'};
  let integ: any, reason = 'selected manually';
  if (a.integrationId) integ = await loadIntegration(a.integrationId); else { const s = await selectCourier(order); if (!s) return { ok: false, error: 'No active courier integration. Connect and activate a courier first.' }; integ = s.integration; reason = s.reason; }
  if (!integ || integ.kind !== 'courier') return { ok: false, error: 'Courier integration not found' }; if (integ.status !== 'active') return { ok: false, error: `${integ.display_name} is not active` };
  const prov = PROVIDERS[integ.provider]; const isBd = prov.country === 'BD';
  const phone = normPhone(order.customer_phone); if (!phone) return { ok: false, error: 'Order has no valid customer phone number' }; if (isBd && !isBdMobile(phone)) return { ok: false, error: `${prov.label} requires a Bangladesh mobile number (01XXXXXXXXX or +8801XXXXXXXXX)` };
  let cod: number;
  try { cod = invoiceCOD(order); } catch(e) { return {ok:false,error:e instanceof Error?e.message:'Invalid invoice payment state'}; }
  if (a.codAmount != null && (typeof a.codAmount !== 'number' || a.codAmount !== cod)) return {ok:false,error:'COD must match the current invoice balance; refresh the order and review payment'};
  if (a.weightG != null && (!Number.isSafeInteger(Number(a.weightG)) || Number(a.weightG)<50 || Number(a.weightG)>30000)) return {ok:false,error:'Parcel weight must be between 50 and 30000 grams'};
  if (order.tracking_id) return {ok:false,error:'This order already has tracking assigned. Review the existing courier shipment before booking again'};
  const { count: prev } = await db.from('sh_courier_shipments').select('id', { count: 'exact', head: true }).eq('order_id', order.id);
  const ref = order.order_number + (prev ? `-R${prev}` : '');
  const ins = await db.from('sh_courier_shipments').insert({ order_id: order.id, integration_id: integ.id, provider: integ.provider, booking_state: 'submitting', merchant_ref: ref, cod_amount: cod, internal_status: 'unknown', created_by: a.actor.slice(0, 120) }).select('id').single();
  if (ins.error) { if ((ins.error as any).code === '23505') return { ok: false, error: 'This order already has an active shipment. Cancel or resolve it first.' }; throw ins.error; }
  const shId = ins.data.id;
  const input = { order, items: items || [], codAmount: cod, weightG: clampInt(a.weightG, 50, 30000, num(integ.config?.default_weight_g, 500)), note: String(a.note || order.customer_note || '').slice(0, 250), ref, phone, location: a.location, description: '' };
  try {
    let out;
    if (prov.book) out = await prov.book(await makeCtx(integ, a.actor), input);
    else {
      const ep = await endpointFor(integ.id, 'create_order'); if (!ep) throw new ProviderError('Define a "create_order" endpoint for this courier first', 'validation');
      const r = await runEndpoint(integ, ep, { order, items: input.items, shipment: { ref, cod, weight_g: input.weightG, phone, note: input.note }, location: a.location || {} }, a.actor);
      if (!r.http.ok) throw new ProviderError(`${integ.display_name}: HTTP ${r.http.status || 'error'} ${r.http.error || ''}`, r.http.status === 0 || r.http.status >= 500 ? 'ambiguous' : 'validation', r.http.status);
      const m: any = r.mapped; if (!m.consignment_id) throw new ProviderError('Response mapping did not yield consignment_id', 'ambiguous', r.http.status);
      out = { consignment_id: String(m.consignment_id), tracking_code: m.tracking_code ? String(m.tracking_code) : null, fee: m.fee != null ? num(m.fee) : null, status_raw: m.status ? String(m.status) : 'created', label_url: typeof m.label_url === 'string' && m.label_url.startsWith('https://') ? m.label_url : null };
    }
    if (!out.consignment_id) throw new ProviderError('Courier returned no consignment id', 'ambiguous');
    await db.from('sh_courier_shipments').update({ booking_state: 'booked', consignment_id: out.consignment_id, tracking_code: out.tracking_code ?? null, delivery_fee: out.fee ?? null, status_raw: out.status_raw ?? null, label_url: out.label_url ?? null, internal_status: 'booked', last_event_at: nowIso(), last_synced_at: nowIso(), last_error: null }).eq('id', shId);
    await db.from('sh_orders').update({ courier: prov.label, tracking_id: (out.tracking_code || out.consignment_id).slice(0, 100) }).eq('id', order.id);
    const st = await db.rpc('sh_int_apply_order_status', { p_order: order.id, p_status: 'Ready to Ship', p_source: `courier:${integ.provider}` });
    await syncLog({ integration_id: integ.id, order_id: order.id, external_id: out.consignment_id, direction: 'shipment', action: 'book_shipment', status: 'success', details: { reason, cod, order_status: st.data } });
    return { ok: true, shipment_id: shId, consignment_id: out.consignment_id, tracking_code: out.tracking_code, courier: integ.display_name, selected_by: reason };
  } catch (e) {
    const pe = e instanceof ProviderError ? e : new ProviderError(errMsg(e), 'ambiguous');
    if (pe.kind === 'needs_location') { await db.from('sh_courier_shipments').delete().eq('id', shId); return { ok: false, needs_location: true, fields: (pe.detail as any)?.fields, courier: integ.display_name, integration_id: integ.id, error: pe.message }; }
    const state = pe.kind === 'ambiguous' ? 'needs_review' : 'failed';
    await db.from('sh_courier_shipments').update({ booking_state: state, last_error: pe.message.slice(0, 400) }).eq('id', shId);
    await syncLog({ integration_id: integ.id, order_id: order.id, direction: 'shipment', action: 'book_shipment', status: state === 'needs_review' ? 'conflict' : 'failed', error: pe.message });
    return { ok: false, error: pe.message, kind: pe.kind, shipment_id: shId, needs_review: state === 'needs_review', ...(state === 'needs_review' ? { hint: 'The courier may have created this parcel. Check the courier dashboard, then use Resolve before retrying to avoid a duplicate.' } : {}) };
  }
}
export async function applyShipmentStatus(sh: any, raw: string, extra: { collected?: number | null; fee?: number | null; at?: string | null; source: string }) {
  const integ = sh._integ || await loadIntegration(sh.integration_id);
  const internal = mapShipmentStatus(raw, await statusOverrides(sh.integration_id, 'shipment'));
  if (internal === 'unknown') { await db.from('sh_courier_shipments').update({ status_raw: String(raw).slice(0, 120), last_synced_at: nowIso() }).eq('id', sh.id); await syncLog({ integration_id: sh.integration_id, order_id: sh.order_id, external_id: sh.consignment_id, direction: 'shipment', action: 'status_update', status: 'skipped', error: `No mapping for courier status "${String(raw).slice(0, 60)}"` }); return { changed: false, internal }; }
  const old = sh.internal_status || 'booked';
  if (SHIP_TERMINAL.has(old) && old !== internal) { await db.from('sh_courier_shipments').update({ last_synced_at: nowIso() }).eq('id', sh.id); return { changed: false, internal, skipped: 'terminal' }; }
  if ((SHIP_RANK[internal] ?? 0) < (SHIP_RANK[old] ?? 0) && !['delivery_failed', 'hold'].includes(internal)) { await db.from('sh_courier_shipments').update({ last_synced_at: nowIso() }).eq('id', sh.id); return { changed: false, internal, skipped: 'stale' }; }
  const patch: any = { status_raw: String(raw).slice(0, 120), internal_status: internal, last_event_at: extra.at && !isNaN(+new Date(extra.at)) ? new Date(extra.at).toISOString() : nowIso(), last_synced_at: nowIso(), booking_state: internal === 'cancelled' ? 'cancelled' : sh.booking_state === 'cancelled' ? 'cancelled' : 'booked' };
  if (extra.fee != null) patch.delivery_fee = extra.fee; if (extra.collected != null && ['delivered', 'partial_delivered'].includes(internal)) patch.cod_collected_amount = extra.collected;
  await db.from('sh_courier_shipments').update(patch).eq('id', sh.id);
  let orderResult: any = null;
  if (old !== internal) {
    const map = await setting<Record<string, string | null>>('shipment_to_order', null, DEFAULT_SHIP_TO_ORDER); const target = map[internal];
    if (target) { const r = await db.rpc('sh_int_apply_order_status', { p_order: sh.order_id, p_status: target, p_source: `courier:${integ?.provider}` }); orderResult = r.data ?? { ok: false, error: r.error?.message };
      if (orderResult && orderResult.ok === false) await syncLog({ integration_id: sh.integration_id, order_id: sh.order_id, external_id: sh.consignment_id, direction: 'shipment', action: 'order_status', status: 'conflict', error: String(orderResult.error), details: { wanted: target, courier_status: internal } }); }
    if (internal === 'cancelled') await db.from('sh_orders').update({ courier: null, tracking_id: null }).eq('id', sh.order_id).eq('tracking_id', sh.tracking_code || sh.consignment_id || '');
  }
  await syncLog({ integration_id: sh.integration_id, order_id: sh.order_id, external_id: sh.consignment_id, direction: 'shipment', action: 'status_update', status: 'success', details: { source: extra.source, from: old, to: internal, order: orderResult } });
  await emitEvent('shipment.status_updated', { shipment_id: sh.id, order_id: sh.order_id, consignment_id: sh.consignment_id, provider: sh.provider, status: internal, status_raw: raw }, sh.integration_id);
  return { changed: old !== internal, internal, order: orderResult };
}
export async function syncShipment(shipmentId: string, actor = 'system') {
  const { data: sh } = await db.from('sh_courier_shipments').select('*').eq('id', shipmentId).maybeSingle(); if (!sh) throw new ProviderError('Shipment not found', 'validation');
  if (!sh.consignment_id || sh.booking_state !== 'booked') return { skipped: true };
  const integ = await loadIntegration(sh.integration_id); const prov = PROVIDERS[integ.provider]; sh._integ = integ;
  let t;
  if (prov.track) t = await prov.track(await makeCtx(integ, actor), sh.consignment_id, sh);
  else { const ep = await endpointFor(integ.id, 'track'); if (!ep) throw new ProviderError('Define a "track" endpoint for this courier', 'validation'); const r = await runEndpoint(integ, ep, { shipment: { consignment_id: sh.consignment_id, tracking_code: sh.tracking_code, ref: sh.merchant_ref } }, actor); if (!r.http.ok) throw new ProviderError(`Tracking failed: HTTP ${r.http.status || 'error'}`, r.http.status === 0 || r.http.status >= 500 ? 'ambiguous' : 'validation', r.http.status); const m: any = r.mapped; if (!m.status) throw new ProviderError('Response mapping did not yield status', 'validation'); t = { status_raw: String(m.status), collected_amount: m.collected_amount != null ? num(m.collected_amount) : null }; }
  return await applyShipmentStatus(sh, t.status_raw, { collected: t.collected_amount, fee: t.fee, source: 'poll' });
}
export async function cancelShipment(shipmentId: string, reason: string, actor: string) {
  const { data: sh } = await db.from('sh_courier_shipments').select('*').eq('id', shipmentId).maybeSingle(); if (!sh) throw new ProviderError('Shipment not found', 'validation');
  if (sh.booking_state !== 'booked' || !sh.consignment_id) throw new ProviderError('Only booked shipments can be cancelled', 'validation');
  if (SHIP_TERMINAL.has(sh.internal_status)) throw new ProviderError('This shipment is already finished', 'validation');
  const integ = await loadIntegration(sh.integration_id); const prov = PROVIDERS[integ.provider];
  if (prov.cancel) await prov.cancel(await makeCtx(integ, actor), sh.consignment_id, reason);
  else { const ep = await endpointFor(integ.id, 'cancel'); if (!ep) throw new ProviderError(`${prov.label} has no cancel API configured. Cancel it in the courier dashboard, then use Resolve → Cancelled.`, 'unsupported'); const r = await runEndpoint(integ, ep, { shipment: { consignment_id: sh.consignment_id, tracking_code: sh.tracking_code, ref: sh.merchant_ref, reason } }, actor); if (!r.http.ok) throw new ProviderError(`Cancel failed: HTTP ${r.http.status || 'error'}`, 'provider', r.http.status); }
  await db.from('sh_courier_shipments').update({ booking_state: 'cancelled', internal_status: 'cancelled', status_raw: 'cancelled', last_event_at: nowIso() }).eq('id', sh.id);
  await db.from('sh_orders').update({ courier: null, tracking_id: null }).eq('id', sh.order_id).eq('tracking_id', sh.tracking_code || sh.consignment_id);
  await syncLog({ integration_id: sh.integration_id, order_id: sh.order_id, external_id: sh.consignment_id, direction: 'shipment', action: 'cancel_shipment', status: 'success', details: { reason, by: actor } });
}
export async function resolveShipment(shipmentId: string, resolution: 'failed' | 'booked' | 'cancelled', consignmentId: string | undefined, actor: string) {
  const { data: sh } = await db.from('sh_courier_shipments').select('*').eq('id', shipmentId).maybeSingle(); if (!sh) throw new ProviderError('Shipment not found', 'validation');
  if (sh.booking_state !== 'needs_review') throw new ProviderError('Only shipments needing review can be resolved', 'validation');
  if (resolution === 'booked') { const c = String(consignmentId || '').trim(); if (!c || c.length > 100) throw new ProviderError('Enter the consignment/tracking ID from the courier dashboard', 'validation'); await db.from('sh_courier_shipments').update({ booking_state: 'booked', consignment_id: c, tracking_code: c, internal_status: 'booked', last_error: null, last_synced_at: null }).eq('id', sh.id); await db.from('sh_orders').update({ tracking_id: c, courier: PROVIDERS[sh.provider]?.label || sh.provider }).eq('id', sh.order_id); }
  else await db.from('sh_courier_shipments').update({ booking_state: resolution === 'cancelled' ? 'cancelled' : 'failed', internal_status: resolution === 'cancelled' ? 'cancelled' : sh.internal_status }).eq('id', sh.id);
  await syncLog({ integration_id: sh.integration_id, order_id: sh.order_id, direction: 'shipment', action: 'resolve_shipment', status: 'success', details: { resolution, by: actor } });
}

// =====================================================================================
// E-COMMERCE: normalization, ingest, push
// =====================================================================================
export async function normalizeCustom(integ: any, payload: any): Promise<NormOrder | null> {
  const { data: maps } = await db.from('sh_integration_field_mappings').select('*').eq('integration_id', integ.id).eq('direction', 'inbound'); const m = maps || [];
  const out: any = { customer: {}, shipping_address: {}, totals: {}, payment: {}, items: [] };
  const orderMaps = m.filter((x: any) => x.entity === 'order');
  if (!orderMaps.length) { if (payload?.external_order_id && Array.isArray(payload?.items)) return payload as NormOrder; return null; } // canonical format
  for (const r of orderMaps) { let v = getPath(payload, r.source_path); if ((v == null || v === '') && r.default_value != null) v = r.default_value; if (r.target_field === 'items') continue; v = applyTransform(v, r.transform); if ((v == null || v === '') && r.required) throw new Error(`Required field missing: ${r.target_field}`); if (v != null) setPath(out, r.target_field, v); }
  const itemsPath = orderMaps.find((x: any) => x.target_field === 'items')?.source_path || integ.config?.items_path; const arr = itemsPath ? getPath(payload, itemsPath) : null; const itemMaps = m.filter((x: any) => x.entity === 'item');
  if (Array.isArray(arr)) for (const el of arr) { const it: any = {}; for (const r of itemMaps) { let v = getPath(el, r.source_path); if ((v == null || v === '') && r.default_value != null) v = r.default_value; v = applyTransform(v, r.transform); if (v != null) it[r.target_field] = v; } it.qty = num(it.qty, 1); it.unit_price = num(it.unit_price); out.items.push(it); }
  if (out.external_order_id == null || String(out.external_order_id) === '') throw new Error('Mapping did not produce external_order_id');
  out.external_order_id = String(out.external_order_id); out.customer.name = String(out.customer.name || ''); out.customer.phone = String(out.customer.phone || ''); out.shipping_address.text = String(out.shipping_address.text || '');
  return out as NormOrder;
}
export async function ingestOrder(integ: any, n: NormOrder, source: string, attempt = 1): Promise<{ action: 'imported' | 'duplicate' | 'updated' | 'unchanged' | 'failed'; order_id?: string; error?: string; retryable?: boolean }> {
  const prov = PROVIDERS[integ.provider]; const ov = await statusOverrides(integ.id, 'order');
  const target = (ov[slug(n.external_status)] as string | undefined) ?? (prov.defaultOrderStatusMap?.[String(n.external_status).toLowerCase()] as string | undefined) ?? n.status ?? null;
  const tgt = target && (ORDER_STATUSES as readonly string[]).includes(target) ? target : null;
  const { data: map } = await db.from('sh_external_order_mappings').select('*').eq('integration_id', integ.id).eq('direction', 'inbound').eq('external_order_id', String(n.external_order_id)).maybeSingle();
  if (map) {
    let res: any = { ok: true, changed: false };
    if (tgt) { const r = await db.rpc('sh_int_apply_order_status', { p_order: map.order_id, p_status: tgt, p_source: `${integ.provider}:${source}` }); res = r.data ?? { ok: false, error: r.error?.message }; }
    await db.from('sh_external_order_mappings').update({ external_status: String(n.external_status || '').slice(0, 120), last_synced_at: nowIso(), sync_status: res.ok === false ? 'conflict' : 'synced' }).eq('id', map.id);
    if (res.ok === false) { await syncLog({ integration_id: integ.id, order_id: map.order_id, external_id: n.external_order_id, direction: 'inbound', action: 'status_update', status: 'conflict', error: String(res.error), details: { wanted: tgt, source } }); return { action: 'failed', order_id: map.order_id, error: String(res.error) }; }
    if (n.payment?.status === 'paid') { const { data: o } = await db.from('sh_orders').select('internal_note,payment_status').eq('id', map.order_id).maybeSingle(); if (o && !/paid/i.test(o.payment_status || '') && !(o.internal_note || '').includes('[ext-paid]')) await db.from('sh_orders').update({ internal_note: `${o.internal_note || ''} | [ext-paid] ${integ.display_name} marked this order PAID — verify and update payment status`.slice(0, 1000) }).eq('id', map.order_id); }
    await syncLog({ integration_id: integ.id, order_id: map.order_id, external_id: n.external_order_id, direction: 'inbound', action: res.changed ? 'status_update' : 'no_change', status: res.changed ? 'success' : 'skipped', details: { source, to: tgt } });
    return { action: res.changed ? 'updated' : 'unchanged', order_id: map.order_id };
  }
  const payload = { integration_id: integ.id, external_order_id: String(n.external_order_id), external_number: n.external_number, external_status: n.external_status, status: tgt || 'Pending', currency: n.currency || 'BDT', customer: n.customer, shipping_address: n.shipping_address, items: n.items, totals: n.totals, payment: n.payment, note: n.note, zone: n.zone };
  const r = await db.rpc('sh_int_import_order', { p: payload });
  if (r.error) { const msg = r.error.message.slice(0, 300); const retryable = retryableMsg.test(msg); await syncLog({ integration_id: integ.id, external_id: n.external_order_id, direction: 'inbound', action: 'import_order', status: retryable ? 'retry' : 'failed', attempt, error: msg, details: { source, items: n.items?.length } }); return { action: 'failed', error: msg, retryable }; }
  const d = r.data as any;
  await syncLog({ integration_id: integ.id, order_id: d.order_id, external_id: n.external_order_id, direction: 'inbound', action: 'import_order', status: d.duplicate ? 'duplicate' : 'success', details: { source, unmapped_skus: d.unmapped_skus, stock_short: d.stock_short } });
  if (!d.duplicate) await emitEvent('order.created', { order_id: d.order_id, order_number: d.order_number, source: integ.provider }, integ.id);
  return { action: d.duplicate ? 'duplicate' : 'imported', order_id: d.order_id };
}
export async function pullOrders(integ: any, actor = 'system') {
  const prov = PROVIDERS[integ.provider]; const since = await setting<string | null>('pull_cursor', integ.id, null); const ctx = await makeCtx(integ, actor);
  let orders: NormOrder[] = [], cursor: string | null | undefined = null;
  if (prov.pull) { const r = await prov.pull(ctx, since); orders = r.orders; cursor = r.cursor; }
  else {
    const ep = await endpointFor(integ.id, 'list_orders'); if (!ep) throw new ProviderError('Define a "list_orders" endpoint (response_mapping.orders_path) for this integration', 'validation');
    const r = await runEndpoint(integ, ep, { vars: { since: since || '' }, since: since || '' }, actor); if (!r.http.ok) throw new ProviderError(`Pull failed: HTTP ${r.http.status || 'error'}`, r.http.status === 0 || r.http.status >= 500 ? 'ambiguous' : 'provider', r.http.status);
    const arr = getPath(r.http.json, String((ep.response_mapping as any)?.orders_path || '')); if (!Array.isArray(arr)) throw new ProviderError('response_mapping.orders_path does not point to an array', 'validation');
    for (const o of arr.slice(0, 100)) { const n = await normalizeCustom(integ, o); if (n) orders.push(n); }
    cursor = nowIso();
  }
  const res = { imported: 0, updated: 0, duplicate: 0, unchanged: 0, failed: 0, total: orders.length, more: false }; let allOk = true;
  for (const n of orders) { const r = await ingestOrder(integ, n, 'poll'); (res as any)[r.action] = ((res as any)[r.action] || 0) + 1; if (r.action === 'failed') allOk = false; }
  if (allOk && cursor) await putSetting('pull_cursor', cursor, integ.id); res.more = allOk && orders.length >= 50;
  return res;
}
export async function pushOrder(integ: any, orderId: string, actor = 'system') {
  const prov = PROVIDERS[integ.provider]; const { data: order } = await db.from('sh_orders').select('*').eq('id', orderId).maybeSingle(); if (!order) throw new ProviderError('Order not found', 'validation');
  const { data: inMap } = await db.from('sh_external_order_mappings').select('id').eq('integration_id', integ.id).eq('direction', 'inbound').eq('order_id', orderId).maybeSingle(); if (inMap) return { action: 'skipped', reason: 'order originated from this platform' };
  const { data: ex } = await db.from('sh_external_order_mappings').select('*').eq('integration_id', integ.id).eq('direction', 'outbound').eq('order_id', orderId).maybeSingle();
  if (ex) { await syncLog({ integration_id: integ.id, order_id: orderId, external_id: ex.external_order_id, direction: 'outbound', action: 'push_order', status: 'duplicate' }); return { action: 'duplicate', external_id: ex.external_order_id, sync_status: ex.sync_status }; }
  const { data: items } = await db.from('sh_order_items').select('product_name,qty,sku,unit_price,color,size').eq('order_id', orderId);
  const placeholder = `pending-${randHex(8)}`; const ins = await db.from('sh_external_order_mappings').insert({ integration_id: integ.id, order_id: orderId, external_order_id: placeholder, direction: 'outbound', sync_status: 'pending' }).select('id').single();
  if (ins.error) { if ((ins.error as any).code === '23505') return { action: 'duplicate' }; throw ins.error; }
  try {
    let out: { external_id: string; external_number?: string };
    if (prov.push) out = await prov.push(await makeCtx(integ, actor), order, items || []);
    else { const ep = await endpointFor(integ.id, 'create_order'); if (!ep) throw new ProviderError('Define a "create_order" endpoint (response_mapping.external_id) for outbound sync', 'validation'); const r = await runEndpoint(integ, ep, { order, items: items || [], customer: { name: order.customer_name, phone: order.customer_phone } }, actor); if (!r.http.ok) throw new ProviderError(`Push failed: HTTP ${r.http.status || 'error'}`, r.http.status === 0 || r.http.status >= 500 ? 'ambiguous' : 'validation', r.http.status); const m: any = r.mapped; if (!m.external_id) throw new ProviderError('Response mapping did not yield external_id', 'ambiguous'); out = { external_id: String(m.external_id), external_number: m.external_number ? String(m.external_number) : undefined }; }
    await db.from('sh_external_order_mappings').update({ external_order_id: out.external_id, external_number: out.external_number ?? null, external_status: order.status, sync_status: 'synced', last_synced_at: nowIso() }).eq('id', ins.data.id);
    await syncLog({ integration_id: integ.id, order_id: orderId, external_id: out.external_id, direction: 'outbound', action: 'push_order', status: 'success' }); return { action: 'pushed', external_id: out.external_id };
  } catch (e) {
    const pe = e instanceof ProviderError ? e : new ProviderError(errMsg(e), 'ambiguous');
    if (pe.kind === 'ambiguous') { await db.from('sh_external_order_mappings').update({ sync_status: 'conflict' }).eq('id', ins.data.id); await syncLog({ integration_id: integ.id, order_id: orderId, direction: 'outbound', action: 'push_order', status: 'conflict', error: pe.message + ' — the order may exist on the platform; verify before retrying' }); }
    else { await db.from('sh_external_order_mappings').delete().eq('id', ins.data.id); await syncLog({ integration_id: integ.id, order_id: orderId, direction: 'outbound', action: 'push_order', status: 'failed', error: pe.message }); }
    throw pe;
  }
}
export function defaultStatusAction(kind: string, status: string): string { return kind === 'courier' && status === 'Cancelled' ? 'cancel' : 'local'; }
export function nativeStatusSupported(provider: string, status: string): boolean { return (provider==='woocommerce' && ['Confirmed','Delivered','Cancelled'].includes(status)) || (provider==='shopify' && status==='Cancelled'); }
export async function runLocalStatusJob(integ: any, payload: any, jobId: number) {
  if (!integ || integ.status!=='active') throw Error('Partner is not active; review status sync');
  const orderId=String(payload.order_id||''), expected=String(payload.order_status||'');
  const {data: order,error}=await db.from('sh_orders').select('*').eq('id',orderId).maybeSingle(); if(error)throw error;
  if(!order || order.status!==expected) return {skipped:true,reason:'status changed since queue'};
  const policy=await setting<any>('status_outbound',integ.id,{});
  const rule=policy?.[expected] || {action:defaultStatusAction(integ.kind,expected)};
  if(rule.action!==payload.action || rule.action==='local')return {skipped:true,reason:'policy changed'};
  const {data: sh}=integ.kind==='courier'?await db.from('sh_courier_shipments').select('*').eq('id',payload.shipment_id||'00000000-0000-0000-0000-000000000000').eq('integration_id',integ.id).eq('order_id',orderId).maybeSingle():{data:null};
  const {data: map}=integ.kind!=='courier'?await db.from('sh_external_order_mappings').select('*').eq('id',payload.mapping_id||'00000000-0000-0000-0000-000000000000').eq('integration_id',integ.id).eq('order_id',orderId).eq('direction','outbound').eq('sync_status','synced').maybeSingle():{data:null};
  const log=async(status:any,details:any)=>syncLog({integration_id:integ.id,order_id:orderId,external_id:sh?.consignment_id||map?.external_order_id,direction:'outbound',action:'configured_status',status,details});
  if(rule.action==='cancel'){
    if(expected!=='Cancelled'||integ.kind!=='courier'||!sh?.consignment_id)throw Error('Invalid cancellation rule or missing shipment');
    if(sh.booking_state==='cancelled'||sh.internal_status==='cancelled'){await log('skipped',{reason:'already cancelled'});return}
    if(sh.booking_state!=='booked'||SHIP_TERMINAL.has(sh.internal_status))throw Error('Shipment not eligible for cancellation; check partner portal');
    // Check current courier state before issuing a potentially destructive cancellation.
    const fresh=await syncShipment(sh.id,'status-policy');const {data: current}=await db.from('sh_courier_shipments').select('booking_state,internal_status').eq('id',sh.id).maybeSingle();
    if(current?.booking_state==='cancelled'||current?.internal_status==='cancelled'){await log('skipped',{reason:'already cancelled at partner'});return}
    if(!current||current.booking_state!=='booked'||!['booked','pickup_pending'].includes(current.internal_status)||!['booked','pickup_pending'].includes(fresh?.internal))throw Error('Courier may already have picked up parcel; use return workflow / review');
    await cancelShipment(sh.id,'SHOPYHAT order cancelled','status-policy');
    await log('success',{order_status:expected,action:'cancel',job_id:jobId});return;
  }
  if(rule.action==='native'){
    if(!map||!nativeStatusSupported(integ.provider,expected))throw Error('Native status action unsupported or partner order missing');
    const prov=PROVIDERS[integ.provider];if(!prov.pushStatus)throw Error('No native status API');
    const result=await prov.pushStatus(await makeCtx(integ),map.external_order_id,expected);if(!result.ok||result.unsupported)throw Error('Partner did not confirm status update');
    await db.from('sh_external_order_mappings').update({external_status:expected,last_synced_at:nowIso()}).eq('id',map.id);
  }else if(rule.action==='endpoint'){
    if(!String(rule.target||'').trim()||rule.target!==payload.target)throw Error('Target changed; review before resending');
    if(integ.kind==='courier'&&(!sh?.consignment_id||sh.booking_state!=='booked'||SHIP_TERMINAL.has(sh.internal_status)))throw Error('No eligible booked shipment');
    if(integ.kind!=='courier'&&!map?.external_order_id)throw Error('No linked partner order');
    const ep=await endpointFor(integ.id,'update_status');if(!ep||!['POST','PUT','PATCH'].includes(ep.method))throw Error('Configure an active POST/PUT/PATCH update_status endpoint');
    const r=await runEndpoint(integ,ep,{order,shipment:{consignment_id:sh?.consignment_id,tracking_code:sh?.tracking_code,ref:sh?.merchant_ref},external_order_id:map?.external_order_id,target_status:rule.target},'status-policy');
    if(!r.http.ok)throw Error('Partner status request failed: HTTP '+r.http.status);
    // Do not infer actual shipment movement from a local status edit.
  }else throw Error('Unknown status action');
  await log('success',{order_status:expected,action:rule.action,job_id:jobId});
}

export async function pushOrderStatus(_integ: any, _orderId: string) {
  // Includes previously queued status jobs; never perform an external status API call.
  return { skipped:true, reason:'local status isolation' };
}

// =====================================================================================
// WEBHOOKS — inbound
// =====================================================================================
async function genericVerify(c: Ctx, ep: any, h: Headers, raw: string, payload: any) {
  let secret = c.creds.webhook_secret || ''; if (!secret && ep.secret_vault_id) secret = (await vaultRead(ep.secret_vault_id)).secret || '';
  if (!secret) return { ok: false, reason: 'no signing secret configured' } as const;
  const sig = h.get('x-shopyhat-signature') || ''; let good = false;
  const m = /t=(\d+),\s*v1=([0-9a-f]{64})/i.exec(sig);
  if (m) { if (Math.abs(Date.now() / 1000 - Number(m[1])) > 300) return { ok: false, reason: 'timestamp outside tolerance' } as const; good = timingEq(m[2].toLowerCase(), await hmacHex(secret, `${m[1]}.${raw}`)); }
  else { const alt = (h.get('x-hub-signature-256') || h.get('x-signature') || '').replace(/^sha256=/i, '').toLowerCase(); if (alt) good = timingEq(alt, await hmacHex(secret, raw)); }
  if (!good) return { ok: false, reason: 'bad signature' } as const;
  const ev = h.get('x-shopyhat-event') || String(payload?.event || payload?.type || 'order.created').slice(0, 60);
  return { ok: true, eventType: ev, idempotencyKey: h.get('x-shopyhat-delivery') || (payload?.id != null ? `${ev}:${payload.id}` : undefined), ack: { status: 200, body: { ok: true } } } as const;
}
export async function handleInboundWebhook(req: Request, token: string): Promise<Response> {
  if (!/^[0-9a-f]{32,64}$/.test(token)) return plain({ error: 'not found' }, 404);
  if (!(await rate('wh:' + token, 300, 60))) return plain({ error: 'rate limited' }, 429);
  const len = Number(req.headers.get('content-length') || 0); if (len > 524288) return plain({ error: 'payload too large' }, 413);
  const raw = await req.text(); if (raw.length > 524288) return plain({ error: 'payload too large' }, 413);
  const { data: ep } = await db.from('sh_webhook_endpoints').select('*').eq('public_token', token).eq('direction', 'inbound').eq('active', true).maybeSingle(); if (!ep) return plain({ error: 'not found' }, 404);
  const integ = ep.integration_id ? await loadIntegration(ep.integration_id) : null; if (!integ || integ.status !== 'active') return plain({ error: 'integration inactive' }, 409);
  let payload: any = null; try { payload = raw ? JSON.parse(raw) : null; } catch { payload = null; }
  const prov = PROVIDERS[integ.provider]; const ctx = await makeCtx(integ, 'webhook');
  let v: any; try { v = prov.verifyWebhook ? await prov.verifyWebhook(ctx, req.headers, raw, payload) : await genericVerify(ctx, ep, req.headers, raw, payload); } catch { v = { ok: false, reason: 'verification error' }; }
  if (!v.ok) {
    if (!(await rate('whbad:' + token, 20, 60))) return plain({ error: 'rate limited' }, 429);
    await db.from('sh_webhook_events').insert({ endpoint_id: ep.id, integration_id: integ.id, direction: 'inbound', event_type: 'invalid', signature_valid: false, status: 'ignored', last_error: String(v.reason || 'invalid').slice(0, 200) });
    return plain({ error: 'invalid signature' }, 401);
  }
  const ackRes = () => plain(v.ack?.body ?? { ok: true }, v.ack?.status ?? 200, v.ack?.headers || {});
  if (v.eventType === 'webhook_integration') return ackRes();
  if (payload == null) return plain({ error: 'JSON body required' }, 400);
  const evType = String(v.eventType || 'unknown').slice(0, 80);
  if (Array.isArray(ep.events) && ep.events.length && !ep.events.includes(evType)) { await db.from('sh_webhook_events').insert({ endpoint_id: ep.id, integration_id: integ.id, direction: 'inbound', event_type: evType, signature_valid: true, status: 'ignored', last_error: 'event not subscribed' }); return ackRes(); }
  const ins = await db.from('sh_webhook_events').insert({ endpoint_id: ep.id, integration_id: integ.id, direction: 'inbound', event_type: evType, idempotency_key: v.idempotencyKey ? String(v.idempotencyKey).slice(0, 200) : null, signature_valid: true, status: 'received', payload, payload_redacted: redact(payload), next_attempt_at: new Date(Date.now() + 120_000).toISOString() }).select('*').single();
  if (ins.error) { if ((ins.error as any).code === '23505') return ackRes(); console.error('webhook insert failed'); return plain({ error: 'unable to record event' }, 500); }
  await db.from('sh_webhook_endpoints').update({ last_event_at: nowIso() }).eq('id', ep.id);
  await processInboundEvent(ins.data, integ);
  return ackRes();
}
const WH_BACKOFF = [60, 300, 1800, 7200, 21600];
export async function processInboundEvent(ev: any, integ?: any) {
  integ ||= await loadIntegration(ev.integration_id); const prov = PROVIDERS[integ.provider]; const attempts = (ev.attempts || 0) + 1;
  try {
    let note = '';
    if (integ.kind === 'courier') {
      const events = prov.parseWebhook ? prov.parseWebhook(ev.payload, ev.event_type) : [];
      for (const e of events) {
        let q = db.from('sh_courier_shipments').select('*').eq('integration_id', integ.id).in('booking_state', ['booked', 'cancelled']).limit(1);
        q = e.consignment_id ? q.eq('consignment_id', e.consignment_id) : q.eq('merchant_ref', e.merchant_ref || '__none__');
        let { data: sh } = await q.maybeSingle(); if (!sh && e.merchant_ref) sh = (await db.from('sh_courier_shipments').select('*').eq('integration_id', integ.id).eq('merchant_ref', e.merchant_ref).maybeSingle()).data;
        if (!sh) { note = 'shipment not found'; continue; } sh._integ = integ;
        await applyShipmentStatus(sh, e.status_raw, { collected: e.collected_amount, fee: e.fee, at: e.at, source: 'webhook' });
      }
      if (!events.length) note = 'no actionable data';
    } else {
      const n = prov.normalizeWebhook ? prov.normalizeWebhook(ev.event_type, ev.payload) : await normalizeCustom(integ, ev.payload);
      if (!n) note = 'not an order event'; else {
        if (/cancel/i.test(ev.event_type) && !n.status) n.status = 'Cancelled';
        const r = await ingestOrder(integ, n, 'webhook', attempts); if (r.action === 'failed') { if (r.retryable) throw new Error(r.error); await db.from('sh_webhook_events').update({ status: 'dead', attempts, last_error: String(r.error).slice(0, 300), next_attempt_at: null }).eq('id', ev.id); return; }
        note = r.action;
      }
    }
    await db.from('sh_webhook_events').update({ status: note && /not found|not an order|no actionable/.test(note) ? 'ignored' : 'processed', attempts, last_error: /not found|not an order|no actionable/.test(note) ? note : null, next_attempt_at: null, processed_at: nowIso(), payload: null }).eq('id', ev.id);
  } catch (e) {
    const dead = attempts >= WH_BACKOFF.length; await db.from('sh_webhook_events').update({ status: dead ? 'dead' : 'failed', attempts, last_error: errMsg(e).slice(0, 300), next_attempt_at: dead ? null : new Date(Date.now() + WH_BACKOFF[attempts - 1] * 1000).toISOString() }).eq('id', ev.id);
  }
}

// =====================================================================================
// WEBHOOKS — outbound (signed, retried)
// =====================================================================================
// Independent status policy: explicit booking/cancellation and new-order exports remain supported.
// Local status edits, payment changes and shipment updates are never automatically exported.
export const allowsOutboundEvent = (type: string) => ['order.created','product.updated','inventory.updated','webhook.test'].includes(type);
export async function emitEvent(type: string, data: Record<string, unknown>, sourceIntegrationId?: string | null, idemSuffix?: string) {
  if (!allowsOutboundEvent(type)) return;
  try {
    const { data: eps } = await db.from('sh_webhook_endpoints').select('id,integration_id,events').eq('direction', 'outbound').eq('active', true); const subs = (eps || []).filter((e: any) => (e.events || []).includes(type) && e.integration_id !== sourceIntegrationId);
    for (const e of subs) {
      const id = crypto.randomUUID(); const payload = { id, type, api_version: 'v1', created: nowIso(), data };
      await db.from('sh_webhook_events').insert({ endpoint_id: e.id, integration_id: e.integration_id, direction: 'outbound', event_type: type, idempotency_key: idemSuffix ? `${type}:${idemSuffix}` : id, signature_valid: true, status: 'received', payload, payload_redacted: redact(payload), next_attempt_at: nowIso() });
    }
  } catch { /* emission must never break the caller */ }
}
export async function deliverEvent(evId: number, actor = 'system') {
  const { data: ev } = await db.from('sh_webhook_events').select('*').eq('id', evId).maybeSingle(); if (!ev || ev.direction !== 'outbound' || !ev.payload) return { skipped: true };
  if (!allowsOutboundEvent(ev.event_type)) { await db.from('sh_webhook_events').update({ status:'dead', last_error:'Blocked by independent order status policy', next_attempt_at:null }).eq('id', evId); return { skipped:true, reason:'local status isolation' }; }
  const { data: ep } = await db.from('sh_webhook_endpoints').select('*').eq('id', ev.endpoint_id).maybeSingle(); if (!ep || !ep.active || !ep.target_url) { await db.from('sh_webhook_events').update({ status: 'dead', last_error: 'endpoint missing or disabled', next_attempt_at: null }).eq('id', evId); return { skipped: true }; }
  const secret = (await vaultRead(ep.secret_vault_id)).secret || ''; const body = JSON.stringify(ev.payload); const t = Math.floor(Date.now() / 1000);
  const h: Record<string, string> = { 'Content-Type': 'application/json', 'User-Agent': 'SHOPYHAT-Webhooks/1.0', 'X-Shopyhat-Event': ev.event_type, 'X-Shopyhat-Delivery': String(ev.id), 'X-Shopyhat-Timestamp': String(t), 'X-Shopyhat-Signature': `t=${t},v1=${await hmacHex(secret, `${t}.${body}`)}` };
  const attempts = (ev.attempts || 0) + 1; const r = await call({ integrationId: ep.integration_id, operation: 'webhook.deliver', method: 'POST', url: ep.target_url, headers: h, body, timeoutMs: 10000, actor });
  if (r.ok) { await db.from('sh_webhook_events').update({ status: 'processed', attempts, http_status: r.status, response_ms: r.ms, last_error: null, next_attempt_at: null, processed_at: nowIso(), payload: null }).eq('id', evId); await db.from('sh_webhook_endpoints').update({ last_event_at: nowIso() }).eq('id', ep.id); return { ok: true, status: r.status }; }
  const dead = attempts >= WH_BACKOFF.length; await db.from('sh_webhook_events').update({ status: dead ? 'dead' : 'failed', attempts, http_status: r.status || null, response_ms: r.ms, last_error: (r.error || `HTTP ${r.status}`).slice(0, 300), next_attempt_at: dead ? null : new Date(Date.now() + WH_BACKOFF[attempts - 1] * 1000).toISOString() }).eq('id', evId);
  return { ok: false, status: r.status, error: r.error };
}
export async function sendTestEvent(ep: any, actor: string) {
  const payload = { id: crypto.randomUUID(), type: 'webhook.test', api_version: 'v1', created: nowIso(), data: { message: 'SHOPYHAT test event' } };
  const ins = await db.from('sh_webhook_events').insert({ endpoint_id: ep.id, integration_id: ep.integration_id, direction: 'outbound', event_type: 'webhook.test', status: 'received', payload, payload_redacted: payload, signature_valid: true }).select('id').single(); if (ins.error) throw ins.error;
  return await deliverEvent(ins.data.id, actor);
}
async function emitOrderEvents() {
  const { data: eps } = await db.from('sh_webhook_endpoints').select('id,integration_id,events').eq('direction', 'outbound').eq('active', true); const wanted = new Set((eps || []).flatMap((e: any) => e.events || []));
  const cur = await setting<any>('outbound_cursor', null, null);
  if (!(eps || []).length) { if (cur?.armed) await putSetting('outbound_cursor', { ...cur, armed: false }); return; } // nothing subscribed: do no work
  if (!cur || !cur.armed) { const n = nowIso(); await putSetting('outbound_cursor', { orders: n, products: n, variants: n, armed: true }); return; } // first subscription: start from now, never replay history
  const next = { ...cur };
  if (wanted.has('order.created')) {
    const { data: rows } = await db.from('sh_orders').select('id,order_number,status,payment_status,total,created_at,updated_at,customer_name,customer_phone,address,zone,payment_method,shipping').gt('updated_at', cur.orders).order('updated_at').limit(100);
    for (const o of rows || []) {
      const base = { order_id: o.id, order_number: o.order_number, status: o.status, payment_status: o.payment_status, currency: 'BDT', total: o.total, shipping: o.shipping, payment_method: o.payment_method, customer: { name: o.customer_name, phone: o.customer_phone }, shipping_address: { text: o.address, zone: o.zone } };
      const { data: inMaps } = await db.from('sh_external_order_mappings').select('integration_id').eq('order_id', o.id).eq('direction', 'inbound'); const skip = new Set((inMaps || []).map((m: any) => m.integration_id));
      const fire = async (t: string, k: string) => { for (const e of (eps || []).filter((x: any) => (x.events || []).includes(t) && !skip.has(x.integration_id))) await emitEventTo(e, t, base, k); };
      if (new Date(o.created_at).getTime() > new Date(cur.orders).getTime()) await fire('order.created', `${o.id}`);
      next.orders = o.updated_at;
    }
  } else next.orders = nowIso();
  if (wanted.has('product.updated')) { const { data: rows } = await db.from('sh_products').select('id,name,updated_at').gt('updated_at', cur.products).order('updated_at').limit(100); for (const p of rows || []) { for (const e of (eps || []).filter((x: any) => (x.events || []).includes('product.updated'))) await emitEventTo(e, 'product.updated', { product_id: p.id, name: p.name }, `${p.id}:${p.updated_at}`); next.products = p.updated_at; } } else next.products = nowIso();
  if (wanted.has('inventory.updated')) { const { data: rows } = await db.from('sh_variants').select('id,sku,stock,product_id,updated_at').gt('updated_at', cur.variants).order('updated_at').limit(100); for (const v of rows || []) { for (const e of (eps || []).filter((x: any) => (x.events || []).includes('inventory.updated'))) await emitEventTo(e, 'inventory.updated', { variant_id: v.id, sku: v.sku, stock: v.stock, product_id: v.product_id }, `${v.id}:${v.updated_at}`); next.variants = v.updated_at; } } else next.variants = nowIso();
  await putSetting('outbound_cursor', next);
}
async function emitEventTo(ep: any, type: string, data: Record<string, unknown>, key: string) {
  if (!allowsOutboundEvent(type)) return;
  const id = crypto.randomUUID(); const payload = { id, type, api_version: 'v1', created: nowIso(), data };
  await db.from('sh_webhook_events').insert({ endpoint_id: ep.id, integration_id: ep.integration_id, direction: 'outbound', event_type: type, idempotency_key: `${type}:${key}`, signature_valid: true, status: 'received', payload, payload_redacted: redact(payload), next_attempt_at: nowIso() });
}

// =====================================================================================
// JOBS + WORKER
// =====================================================================================
export async function enqueue(job_type: string, integration_id: string | null, payload: Record<string, unknown>, idempotency_key: string | null, runAt?: Date) {
  const r = await db.from('sh_integration_jobs').insert({ job_type, integration_id, payload, idempotency_key, run_at: (runAt || new Date()).toISOString() }); return !r.error;
}
async function runJob(job: any) {
  const integ = job.integration_id ? await loadIntegration(job.integration_id) : null;
  try {
    if (job.job_type === 'book_shipment') { const ab = await setting<any>('auto_book', null, null); if (!ab?.enabled) { await db.from('sh_integration_jobs').update({ status:'done', finished_at:nowIso(), last_error:null }).eq('id',job.id); return; } const r = await bookShipment({ orderId: job.payload.order_id, integrationId: job.payload.integration_id || null, actor: 'auto-book' }); if (!r.ok && !r.needs_review && r.kind !== 'ambiguous' && r.kind !== 'rate_limit') throw Object.assign(new Error(r.error || 'booking failed'), { permanent: true }); if (!r.ok && r.kind) throw new ProviderError(r.error, r.kind); }
    else if (job.job_type === 'sync_shipment') await syncShipment(job.payload.shipment_id);
    else if (job.job_type === 'pull_orders') { if (!integ || integ.status !== 'active') throw Object.assign(new Error('integration inactive'), { permanent: true }); const r = await pullOrders(integ); if (r.more) await enqueue('pull_orders', integ.id, {}, `pull:${integ.id}:more:${Date.now()}`); }
    else if (job.job_type === 'push_order') { if (!integ || integ.status !== 'active') throw Object.assign(new Error('integration inactive'), { permanent: true }); if(job.payload.mode==='local_status') { try {await runLocalStatusJob(integ,job.payload,job.id)} catch(e) {if(job.payload.shipment_id)await db.from('sh_courier_shipments').update({last_error:('Status sync needs review: '+errMsg(e)).slice(0,400)}).eq('id',job.payload.shipment_id).eq('integration_id',integ.id);await syncLog({integration_id:integ.id,order_id:job.payload.order_id,direction:'outbound',action:'configured_status',status:'failed',error:errMsg(e)});throw Object.assign(new Error('Review partner portal before retry: '+errMsg(e)),{permanent:true})} } else if (job.payload.mode === 'status') await pushOrderStatus(integ, job.payload.order_id); else await pushOrder(integ, job.payload.order_id); }
    else if (job.job_type === 'process_webhook') { const { data: ev } = await db.from('sh_webhook_events').select('*').eq('id', job.payload.event_id).maybeSingle(); if (ev?.payload) await processInboundEvent(ev); }
    else if (job.job_type === 'deliver_webhook') await deliverEvent(job.payload.event_id);
    await db.from('sh_integration_jobs').update({ status: 'done', finished_at: nowIso(), last_error: null }).eq('id', job.id);
  } catch (e) {
    const pe = e as any; const retry = !pe.permanent && (pe instanceof ProviderError ? ['ambiguous', 'rate_limit'].includes(pe.kind) : retryableMsg.test(errMsg(e))); const max = job.max_attempts || 5;
    if (retry && job.attempts < max) { const back = (integ?.retry_backoff_s || 60) * Math.pow(2, job.attempts - 1); await db.from('sh_integration_jobs').update({ status: 'queued', locked_at: null, run_at: new Date(Date.now() + back * 1000).toISOString(), last_error: errMsg(e) }).eq('id', job.id); }
    else await db.from('sh_integration_jobs').update({ status: 'dead', finished_at: nowIso(), last_error: errMsg(e) }).eq('id', job.id);
    if (job.job_type === 'pull_orders' && integ) await db.from('sh_integrations').update({ last_error: errMsg(e).slice(0, 300) }).eq('id', integ.id);
  }
}
async function schedulePolling() {
  const bucket = (ms: number) => Math.floor(Date.now() / ms);
  const { data: ships } = await db.from('sh_courier_shipments').select('id,provider,last_synced_at,last_event_at').eq('booking_state', 'booked').not('internal_status', 'in', '(delivered,returned,cancelled,partial_delivered)').or(`last_synced_at.is.null,last_synced_at.lt.${new Date(Date.now() - 600_000).toISOString()}`).limit(60);
  for (const s of ships || []) { const hook = PROVIDERS[s.provider]?.supports.webhook; if (hook && s.provider !== 'carrybee' && s.last_synced_at && Date.now() - new Date(s.last_synced_at).getTime() < 3_600_000) continue; await enqueue('sync_shipment', null, { shipment_id: s.id }, `sync:${s.id}:${bucket(600_000)}`); }
  const { data: ints } = await db.from('sh_integrations').select('id,provider,config,direction,kind').eq('status', 'active').in('kind', ['ecommerce', 'custom']);
  for (const i of ints || []) { const p = PROVIDERS[i.provider]; if (!p?.supports.pull || i.direction === 'outbound') continue; const mins = clampInt(i.config?.poll_minutes ?? (i.provider === 'magento' ? 15 : 0), 0, 1440, 0); if (mins > 0) await enqueue('pull_orders', i.id, {}, `pull:${i.id}:${bucket(mins * 60_000)}`); }
  const ab = await setting<any>('auto_book', null, null);
  if (ab?.enabled) { const { data: os } = await db.from('sh_orders').select('id').eq('status', ab.status || 'Ready to Ship').is('tracking_id', null).order('created_at').limit(5); for (const o of os || []) { const { count } = await db.from('sh_courier_shipments').select('id', { count: 'exact', head: true }).eq('order_id', o.id); if (!count) await enqueue('book_shipment', null, { order_id: o.id }, `book:${o.id}`); } }
  // Do not schedule automatic external order-status updates.

}
export async function workerTick() {
  const stats: Record<string, unknown> = {};
  try { await emitOrderEvents(); } catch (e) { stats.emit_error = errMsg(e); }
  const { data: due } = await db.from('sh_webhook_events').select('id,direction,attempts,status').in('status', ['received', 'failed', 'processing']).lte('next_attempt_at', nowIso()).lt('attempts', WH_BACKOFF.length).order('next_attempt_at').limit(25); let delivered = 0, reprocessed = 0;
  for (const ev of due || []) {
    // atomic lease: only one worker tick may take an event (guards against overlapping ticks / double delivery)
    const lease = await db.from('sh_webhook_events').update({ status: 'processing', next_attempt_at: new Date(Date.now() + 180_000).toISOString() }).eq('id', ev.id).eq('status', ev.status).select('id').maybeSingle(); if (!lease.data) continue;
    if (ev.direction === 'outbound') { await deliverEvent(ev.id); delivered++; } else { const { data: full } = await db.from('sh_webhook_events').select('*').eq('id', ev.id).maybeSingle(); if (full?.payload) { await processInboundEvent(full); reprocessed++; } else await db.from('sh_webhook_events').update({ status: 'dead', last_error: 'payload cleared before processing', next_attempt_at: null }).eq('id', ev.id); }
  }
  stats.webhooks = { delivered, reprocessed };
  try { await schedulePolling(); } catch (e) { stats.schedule_error = errMsg(e); }
  const { data: jobs } = await db.rpc('sh_int_claim_jobs', { p_limit: 10 }); const started = Date.now(); let ran = 0;
  for (const j of (jobs || []) as any[]) { if (Date.now() - started > 90_000) { await db.from('sh_integration_jobs').update({ status: 'queued', locked_at: null, attempts: Math.max(0, j.attempts - 1) }).eq('id', j.id); continue; } await runJob(j); ran++; }
  stats.jobs = ran;
  const day = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10); const hr = new Date(Date.now() + 6 * 3600_000).getUTCHours();
  if (hr === 3 && (await setting<string>('last_purge', null, '')) !== day) { const r = await db.rpc('sh_int_purge'); await putSetting('last_purge', day); stats.purge = r.data; }
  return stats;
}
export { FN_BASE, SHIP_STATUSES, ORDER_STATUSES };
