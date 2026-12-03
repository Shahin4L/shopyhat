// SHOPYHAT API Integration — admin API (JWT + sh_staff role checked per action).
import { db, isUuid, nowIso, randHex, rate, audit, vaultSave, vaultRead, vaultWipe, redact, redactHeaders, render, assertPublicHttps, clampInt, putSetting, setting, normPhone, FN_BASE, type Staff, roleAtLeast } from './core.ts';
import { PROVIDERS, catalog, ProviderError, ORDER_STATUSES, SHIP_STATUSES } from './providers.ts';
import {
  loadIntegration, activeCredentialRow, storeCredentials, revokeCredentials, testConnection, runEndpoint, bookShipment, syncShipment, cancelShipment, resolveShipment, selectCourier,
  pullOrders, pushOrder, defaultStatusAction, nativeStatusSupported, normalizeCustom, deliverEvent, processInboundEvent, sendTestEvent, errMsg, enqueue, makeCtx,
} from './engine.ts';

export class Bad extends Error {}
type Level = 'read' | 'ops' | 'admin';
const ACL: Record<string, Level> = {
  dashboard: 'read', catalog: 'read', list_integrations: 'read',
  get_integration: 'admin', save_integration: 'admin', set_status: 'admin', connect_integration: 'admin', delete_integration: 'admin', test_connection: 'admin', rotate_credentials: 'admin', revoke_credentials: 'admin',
  save_endpoint: 'admin', delete_endpoint: 'admin', run_endpoint: 'admin', save_field_mapping: 'admin', delete_field_mapping: 'admin', save_status_mapping: 'admin', delete_status_mapping: 'admin', save_sku_mapping: 'admin', delete_sku_mapping: 'admin',
  list_webhooks: 'admin', save_webhook: 'admin', rotate_webhook_secret: 'admin', delete_webhook: 'admin', send_test_webhook: 'admin', preview_inbound: 'admin', get_settings: 'admin', save_settings: 'admin', save_status_policy: 'admin',
  list_api_logs: 'ops', list_sync_logs: 'ops', list_webhook_events: 'ops', list_shipments: 'ops', order_shipments: 'ops', list_jobs: 'ops', retry_job: 'ops', retry_webhook_event: 'ops',
  book_shipment: 'ops', preview_courier: 'ops', courier_lookup: 'ops', sync_shipment: 'ops', cancel_shipment: 'ops', resolve_shipment: 'ops', push_order: 'ops', pull_orders: 'ops',
};
const MIN: Record<Level, string> = { read: 'viewer', ops: 'operator', admin: 'manager' };
const OUT_EVENTS = ['order.created', 'product.updated', 'inventory.updated'];
const str = (v: unknown, min: number, max: number, label: string) => { const s = String(v ?? '').trim(); if (s.length < min || s.length > max) throw new Bad(`${label} must be ${min}-${max} characters`); return s; };
const need = (id: unknown, label = 'ID') => { if (!isUuid(id)) throw new Bad(`Invalid ${label}`); return String(id); };
const pageArgs = (b: any) => ({ limit: clampInt(b.limit, 1, 100, 25), offset: clampInt(b.offset, 0, 100000, 0) });
const dateArg = (v: unknown) => { if (!v) return null; const d = new Date(String(v)); if (isNaN(+d)) throw new Bad('Invalid date'); return d.toISOString(); };
const safeSearch = (s: unknown) => String(s ?? '').trim().slice(0, 60).replace(/[%,()*\\]/g, '');

async function mustIntegration(id: unknown) { const i = await loadIntegration(need(id, 'integration')); if (!i) throw new Bad('Integration not found'); return i; }
const publicWebhook = (ep: any) => ({ ...ep, secret_vault_id: undefined, has_secret: !!ep.secret_vault_id, inbound_url: ep.direction === 'inbound' && ep.public_token ? `${FN_BASE}/webhook/${ep.api_version || 'v1'}/${ep.public_token}` : null });
async function credMeta(ids: string[]) {
  if (!ids.length) return new Map();
  const { data } = await db.from('sh_integration_credentials').select('integration_id,version,fields,created_at,expires_at,created_by').in('integration_id', ids).eq('status', 'active');
  return new Map((data || []).map((c: any) => [c.integration_id, c]));
}
function cleanConfig(prov: any, cfg: unknown) {
  if (cfg == null) return {}; if (typeof cfg !== 'object' || Array.isArray(cfg)) throw new Bad('Configuration must be an object');
  const known = new Set<string>([...prov.config.map((f: any) => f.name), 'default_weight_g', 'push_status', 'poll_minutes', 'items_path']); const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(cfg as Record<string, unknown>)) { if (!known.has(k)) throw new Bad(`Unknown setting: ${k}`); if (v === '' || v == null) continue; if (!['string', 'number', 'boolean'].includes(typeof v) || String(v).length > 300) throw new Bad(`Invalid value for ${k}`); out[k] = v; }
  return out;
}

export async function handleAdmin(body: any, staff: Staff): Promise<unknown> {
  const action = String(body.action || ''); const level = ACL[action]; if (!level) throw new Bad('Unsupported action');
  if (!roleAtLeast(staff.role, MIN[level])) return { ok: false, error: 'Your role does not allow this action', forbidden: true };
  if (!(await rate(`adm:${staff.email}`, 240, 60))) return { ok: false, error: 'Too many requests. Slow down and retry shortly.', rate_limited: true };
  const who = staff.email;

  switch (action) {
    case 'dashboard': { const r = await db.rpc('sh_int_dashboard', { p_days: clampInt(body.days, 1, 90, 14) }); if (r.error) throw r.error; return { ok: true, dashboard: r.data }; }
    case 'catalog': return { ok: true, providers: catalog(), webhook_base: `${FN_BASE}/webhook/v1`, outbound_events: OUT_EVENTS, order_statuses: ORDER_STATUSES, shipment_statuses: SHIP_STATUSES };

    case 'list_integrations': {
      let q = db.from('sh_integrations').select('*').order('kind').order('priority').order('created_at'); if (body.kind) q = q.eq('kind', String(body.kind)); if (body.status) q = q.eq('status', String(body.status));
      const s = safeSearch(body.search); if (s) q = q.ilike('display_name', `%${s}%`); const { data, error } = await q.limit(200); if (error) throw error;
      const meta = await credMeta((data || []).map((i: any) => i.id)); const since = new Date(Date.now() - 86400_000).toISOString();
      const { data: logs } = await db.from('sh_api_request_logs').select('integration_id,ok').gte('created_at', since).in('integration_id', (data || []).map((i: any) => i.id)); const st = new Map<string, { ok: number; fail: number }>();
      for (const l of logs || []) { const c = st.get(l.integration_id) || { ok: 0, fail: 0 }; l.ok ? c.ok++ : c.fail++; st.set(l.integration_id, c); }
      return { ok: true, integrations: (data || []).map((i: any) => ({ ...i, credentials: meta.get(i.id) || null, stats_24h: st.get(i.id) || { ok: 0, fail: 0 }, provider_label: PROVIDERS[i.provider]?.label || i.provider, maturity: PROVIDERS[i.provider]?.maturity })) };
    }
    case 'get_integration': {
      const i = await mustIntegration(body.id); const [creds, eps, fm, sm, km, wh, st] = await Promise.all([
        db.from('sh_integration_credentials').select('version,fields,status,created_at,revoked_at,expires_at,created_by').eq('integration_id', i.id).order('version', { ascending: false }).limit(20),
        db.from('sh_integration_endpoints').select('*').eq('integration_id', i.id).order('name'), db.from('sh_integration_field_mappings').select('*').eq('integration_id', i.id).order('entity').order('target_field'),
        db.from('sh_integration_status_mappings').select('*').eq('integration_id', i.id).order('scope').order('external_status'), db.from('sh_integration_sku_mappings').select('id,external_sku,variant_id,created_at').eq('integration_id', i.id).order('created_at', { ascending: false }).limit(200),
        db.from('sh_webhook_endpoints').select('*').eq('integration_id', i.id).order('created_at'), db.from('sh_integration_settings').select('key,value').eq('integration_id', i.id)]);
      return { ok: true, integration: i, provider: catalog().find((p) => p.key === i.provider), credentials: creds.data || [], endpoints: eps.data || [], field_mappings: fm.data || [], status_mappings: sm.data || [], sku_mappings: km.data || [], webhooks: (wh.data || []).map(publicWebhook), settings: st.data || [] };
    }
    case 'save_integration': {
      const prov = PROVIDERS[String(body.provider || '')]; if (!prov) throw new Bad('Unknown provider'); const isNew = !body.id; let existing: any = null;
      if (!isNew) { existing = await mustIntegration(body.id); if (existing.provider !== prov.key) throw new Bad('Provider cannot be changed'); }
      const name = str(body.display_name, 2, 100, 'Name'); const env = ['sandbox', 'production'].includes(body.environment) ? body.environment : 'production';
      let base: string | null = null; if (prov.baseEditable) { base = String(body.base_url || '').trim().replace(/\/+$/, ''); if (!base) throw new Bad('Base URL is required'); const u = await assertPublicHttps(base).catch((e) => { throw new Bad(errMsg(e)); }); if (u.search) throw new Bad('Base URL must not contain a query string'); }
      else if (!prov.hosts) throw new Bad('Provider has no host configured');
      const universal = !prov.headers; const authType = universal ? String(body.auth_type || 'none') : 'provider';
      if (universal && !['none', 'api_key', 'bearer', 'basic', 'custom_header', 'oauth2_client_credentials'].includes(authType)) throw new Bad('Unsupported authentication type');
      const config = cleanConfig(prov, body.config); if (authType === 'oauth2_client_credentials') await assertPublicHttps(String((config as any).oauth_token_url || '')).catch(() => { throw new Bad('A valid https OAuth token URL is required'); });
      const row: any = { kind: prov.kind, provider: prov.key, display_name: name, environment: env, base_url: base, auth_type: authType, config, direction: ['outbound', 'inbound', 'both'].includes(body.direction) ? body.direction : (prov.kind === 'courier' ? 'outbound' : 'both'),
        priority: clampInt(body.priority, 1, 1000, 100), timeout_ms: clampInt(body.timeout_ms, 1000, 60000, 15000), retry_max: clampInt(body.retry_max, 0, 10, 3), retry_backoff_s: clampInt(body.retry_backoff_s, 5, 86400, 60), updated_by: who };
      if (body.is_default === true) { if (prov.kind !== 'courier') throw new Bad('Only courier integrations can be the default'); await db.from('sh_integrations').update({ is_default: false }).eq('kind', 'courier').eq('is_default', true); row.is_default = true; } else if (body.is_default === false) row.is_default = false;
      let id = existing?.id as string;
      if (isNew) {
        row.created_by = who; row.status = 'inactive'; const ins = await db.from('sh_integrations').insert(row).select('*').single(); if (ins.error) { if ((ins.error as any).code === '23505') throw new Bad('An integration with this name already exists'); throw ins.error; } id = ins.data.id; existing = ins.data;
        const dm = prov.defaultOrderStatusMap; if (dm) await db.from('sh_integration_status_mappings').insert(Object.entries(dm).map(([k, v]) => ({ integration_id: id, scope: 'order', external_status: k, internal_status: v })));
        if (prov.supports.webhook || prov.kind !== 'courier') await db.from('sh_webhook_endpoints').insert({ integration_id: id, direction: 'inbound', name: `${name} inbound`, public_token: randHex(20), events: [], created_by: who });
      } else { const u = await db.from('sh_integrations').update(row).eq('id', id); if (u.error) { if ((u.error as any).code === '23505') throw new Bad('An integration with this name already exists'); throw u.error; } if (existing.status === 'active') await db.from('sh_integrations').update({ last_test_ok: null }).eq('id', id); }
      let creds: any = null; if (body.credentials && typeof body.credentials === 'object' && Object.keys(body.credentials).length) creds = await storeCredentials(existing, body.credentials, staff, !isNew);
      await audit(staff, 'integration', id, name, isNew ? 'INSERT' : 'UPDATE', { provider: prov.key, environment: env, config, credentials_changed: !!creds });
      return { ok: true, id, credentials: creds, message: isNew ? 'Integration created. Run Test Connection, then activate it.' : 'Integration updated. Re-run Test Connection.' };
    }
    case 'test_connection': {
      if (!(await rate(`test:${who}`, 12, 60))) return { ok: false, error: 'Too many connection tests. Wait a minute.' };
      const i = await mustIntegration(body.id); const r = await testConnection(i, who); await audit(staff, 'integration', i.id, i.display_name, 'UPDATE', { test: r.ok }); return { ok: true, test: r };
    }
    case 'set_status': case 'connect_integration': {
      const i = await mustIntegration(body.id); const want = action === 'connect_integration' ? 'active' : String(body.status);
      if (!['active', 'inactive'].includes(want)) throw new Bad('Invalid status'); if (want === 'inactive') { await db.from('sh_integrations').update({ status: 'inactive', updated_by: who }).eq('id', i.id); await audit(staff, 'integration', i.id, i.display_name, 'UPDATE', { status: 'inactive' }); return { ok: true, status: 'inactive' }; }
      const prov = PROVIDERS[i.provider]; const hasCred = await activeCredentialRow(i.id); if (prov.credentials.some((f) => f.required) && !hasCred) return { ok: false, error: 'Add credentials before connecting' };
      const t = await testConnection(i, who); if (!t.ok) return { ok: false, error: `Connection test failed: ${t.detail}` };
      await db.from('sh_integrations').update({ status: 'active', updated_by: who, last_error: null }).eq('id', i.id); await audit(staff, 'integration', i.id, i.display_name, 'UPDATE', { status: 'active' }); return { ok: true, status: 'active', detail: t.detail };
    }
    case 'delete_integration': {
      const i = await mustIntegration(body.id); if (body.confirm !== i.display_name) throw new Bad('Type the integration name to confirm deletion');
      const { count } = await db.from('sh_courier_shipments').select('id', { count: 'exact', head: true }).eq('integration_id', i.id).in('booking_state', ['submitting', 'booked', 'needs_review']); if (count) return { ok: false, error: `${count} live shipment(s) use this courier. Cancel or finish them first, or just deactivate the integration.` };
      const { count: any_ } = await db.from('sh_courier_shipments').select('id', { count: 'exact', head: true }).eq('integration_id', i.id); if (any_) return { ok: false, error: 'This courier has shipment history and cannot be deleted. Deactivate it instead.' };
      const { data: cs } = await db.from('sh_integration_credentials').select('vault_secret_id').eq('integration_id', i.id); for (const c of cs || []) await vaultWipe(c.vault_secret_id);
      const { data: ws } = await db.from('sh_webhook_endpoints').select('secret_vault_id').eq('integration_id', i.id); for (const w of ws || []) await vaultWipe(w.secret_vault_id);
      const d = await db.from('sh_integrations').delete().eq('id', i.id); if (d.error) throw d.error; await audit(staff, 'integration', i.id, i.display_name, 'DELETE', {}); return { ok: true };
    }
    case 'rotate_credentials': { const i = await mustIntegration(body.id); const r = await storeCredentials(i, body.credentials || {}, staff, body.merge !== false); return { ok: true, ...r, message: 'Credentials rotated. Re-run Test Connection.' }; }
    case 'revoke_credentials': { const i = await mustIntegration(body.id); await revokeCredentials(i, staff); return { ok: true }; }

    case 'save_endpoint': {
      const i = await mustIntegration(body.integration_id); const name = String(body.name || ''); if (!/^[a-z0-9_.-]{2,60}$/.test(name)) throw new Bad('Endpoint name: 2-60 chars of a-z 0-9 _ . -');
      const method = String(body.method || 'GET').toUpperCase(); if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new Bad('Invalid HTTP method');
      const operation = ['test', 'create_order', 'track', 'cancel', 'list_orders', 'get_order', 'update_status', 'custom'].includes(body.operation) ? body.operation : 'custom';
      const path = str(body.path, 1, 300, 'Path'); if (!path.startsWith('/')) throw new Bad('Path must start with /'); if (path.includes('..')) throw new Bad('Invalid path');
      const hdrs: Record<string, string> = {}; for (const [k, v] of Object.entries(body.headers || {})) { if (!/^[A-Za-z][\w-]{0,69}$/.test(k)) throw new Bad(`Invalid header name: ${k}`); if (/^(authorization|cookie|host|content-length)$/i.test(k)) throw new Bad(`Header ${k} is managed by the authentication settings`); hdrs[k] = String(v).slice(0, 300); }
      const query: Record<string, string> = {}; for (const [k, v] of Object.entries(body.query || {})) query[String(k).slice(0, 60)] = String(v).slice(0, 300);
      const fmt = ['json', 'xml', 'graphql', 'form', 'none'].includes(body.body_format) ? body.body_format : 'json'; const tpl = body.body_template ? String(body.body_template) : null; if (tpl && tpl.length > 20000) throw new Bad('Body template too large');
      if (tpl && (fmt === 'json' || fmt === 'graphql')) { try { JSON.parse(render(tpl, {}, 'json')); } catch { throw new Bad('Body template is not valid JSON once placeholders are filled'); } }
      const rm: Record<string, string> = {}; for (const [k, v] of Object.entries(body.response_mapping || {})) rm[String(k).slice(0, 60)] = String(v).slice(0, 200);
      const row = { integration_id: i.id, name, operation, method, path, headers: hdrs, query, body_format: fmt, body_template: tpl, response_mapping: rm, active: body.active !== false };
      const w = body.id ? await db.from('sh_integration_endpoints').update(row).eq('id', need(body.id)).eq('integration_id', i.id) : await db.from('sh_integration_endpoints').insert(row);
      if (w.error) { if ((w.error as any).code === '23505') throw new Bad('An endpoint with this name already exists'); throw w.error; } await audit(staff, 'integration_endpoint', i.id, `${i.display_name}/${name}`, body.id ? 'UPDATE' : 'INSERT', { method, path, operation }); return { ok: true };
    }
    case 'delete_endpoint': { const d = await db.from('sh_integration_endpoints').delete().eq('id', need(body.id)); if (d.error) throw d.error; return { ok: true }; }
    case 'run_endpoint': {
      if (!(await rate(`run:${who}`, 30, 60))) return { ok: false, error: 'Too many requests' }; const i = await mustIntegration(body.integration_id);
      let ep = body.endpoint_id ? (await db.from('sh_integration_endpoints').select('*').eq('id', need(body.endpoint_id)).eq('integration_id', i.id).maybeSingle()).data : null; if (!ep && body.endpoint) ep = { name: 'adhoc', method: String(body.endpoint.method || 'GET').toUpperCase(), path: String(body.endpoint.path || '/'), headers: body.endpoint.headers || {}, query: body.endpoint.query || {}, body_format: body.endpoint.body_format || 'json', body_template: body.endpoint.body_template || null, response_mapping: body.endpoint.response_mapping || {} };
      if (!ep) throw new Bad('Endpoint not found'); if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(ep.method)) throw new Bad('Invalid method'); if (ep.method !== 'GET' && body.confirm_write !== true) return { ok: false, error: `This sends a real ${ep.method} request to the external system. Confirm to proceed.`, needs_confirm: true };
      const vars = body.vars && typeof body.vars === 'object' ? body.vars : {}; const r = await runEndpoint(i, ep, vars, who); const ct = r.http.headers.get('content-type') || '';
      const shown = r.http.json != null ? redact(r.http.json) : r.http.text.slice(0, 4000).replace(/(bearer\s+)[\w.~+\/=-]+/gi, '$1***');
      return { ok: true, result: { status: r.http.status, ok: r.http.ok, ms: r.http.ms, error: r.http.error || null, content_type: ct, request: r.request, response_headers: redactHeaders(Object.fromEntries([...r.http.headers.entries()].slice(0, 30))), body: typeof shown === 'string' ? shown : JSON.stringify(shown, null, 2).slice(0, 20000), mapped: redact(r.mapped), note: 'Secrets and personal data are masked in this inspector; structure and keys are shown unmasked.' } };
    }
    case 'save_field_mapping': {
      const i = await mustIntegration(body.integration_id); const row = { integration_id: i.id, direction: body.direction === 'outbound' ? 'outbound' : 'inbound', entity: ['order', 'customer', 'item', 'shipment'].includes(body.entity) ? body.entity : 'order', target_field: str(body.target_field, 1, 80, 'Target field'), source_path: str(body.source_path, 1, 200, 'Source path'),
        transform: ['none', 'trim', 'upper', 'lower', 'phone_bd', 'number', 'string', 'date_iso', 'join_lines'].includes(body.transform) ? body.transform : 'none', default_value: body.default_value == null || body.default_value === '' ? null : String(body.default_value).slice(0, 200), required: body.required === true };
      const u = await db.from('sh_integration_field_mappings').upsert(row, { onConflict: 'integration_id,direction,entity,target_field' }); if (u.error) throw u.error; return { ok: true };
    }
    case 'delete_field_mapping': { const d = await db.from('sh_integration_field_mappings').delete().eq('id', need(body.id)); if (d.error) throw d.error; return { ok: true }; }
    case 'save_status_mapping': {
      const i = await mustIntegration(body.integration_id); const scope = body.scope === 'shipment' ? 'shipment' : 'order'; const ext = str(body.external_status, 1, 120, 'External status'); const internal = String(body.internal_status || '');
      if (!((scope === 'order' ? ORDER_STATUSES : SHIP_STATUSES) as readonly string[]).includes(internal)) throw new Bad('Invalid internal status');
      const { data: ex } = await db.from('sh_integration_status_mappings').select('id,external_status').eq('integration_id', i.id).eq('scope', scope); const hit = (ex || []).find((r: any) => r.external_status.trim().toLowerCase() === ext.toLowerCase());
      const w = hit ? await db.from('sh_integration_status_mappings').update({ internal_status: internal }).eq('id', hit.id) : await db.from('sh_integration_status_mappings').insert({ integration_id: i.id, scope, external_status: ext, internal_status: internal }); if (w.error) throw w.error; return { ok: true };
    }
    case 'delete_status_mapping': { const d = await db.from('sh_integration_status_mappings').delete().eq('id', need(body.id)); if (d.error) throw d.error; return { ok: true }; }
    case 'save_sku_mapping': {
      const i = await mustIntegration(body.integration_id); const ext = str(body.external_sku, 1, 120, 'External SKU'); let vid = body.variant_id as string | undefined;
      if (!vid && body.internal_sku) { const { data: v } = await db.from('sh_variants').select('id').ilike('sku', String(body.internal_sku).trim()).limit(1).maybeSingle(); vid = v?.id; if (!vid) throw new Bad('Internal SKU not found'); } need(vid, 'variant');
      const { data: ex } = await db.from('sh_integration_sku_mappings').select('id,external_sku').eq('integration_id', i.id); const hit = (ex || []).find((r: any) => r.external_sku.trim().toLowerCase() === ext.toLowerCase());
      const w = hit ? await db.from('sh_integration_sku_mappings').update({ variant_id: vid }).eq('id', hit.id) : await db.from('sh_integration_sku_mappings').insert({ integration_id: i.id, external_sku: ext, variant_id: vid }); if (w.error) throw w.error; return { ok: true };
    }
    case 'delete_sku_mapping': { const d = await db.from('sh_integration_sku_mappings').delete().eq('id', need(body.id)); if (d.error) throw d.error; return { ok: true }; }

    case 'list_webhooks': { const { data, error } = await db.from('sh_webhook_endpoints').select('*').order('created_at', { ascending: false }).limit(200); if (error) throw error; const ids = [...new Set((data || []).map((w: any) => w.integration_id).filter(Boolean))]; const { data: ints } = ids.length ? await db.from('sh_integrations').select('id,display_name').in('id', ids) : { data: [] as any[] }; const nm = new Map((ints || []).map((i: any) => [i.id, i.display_name]));
      return { ok: true, webhooks: (data || []).map((w: any) => ({ ...publicWebhook(w), integration_name: nm.get(w.integration_id) || null })), outbound_events: OUT_EVENTS }; }
    case 'save_webhook': {
      const direction = body.direction === 'outbound' ? 'outbound' : 'inbound'; const name = str(body.name, 2, 100, 'Name'); const events = (Array.isArray(body.events) ? body.events : []).map((e: unknown) => String(e)).slice(0, 40);
      if (events.some((e: string) => !/^[\w./:-]{1,60}$/.test(e))) throw new Bad('Invalid event name'); if (direction === 'outbound' && events.some((e: string) => !OUT_EVENTS.includes(e))) throw new Bad('Unsupported outbound event');
      let integrationId: string | null = null; if (body.integration_id) integrationId = (await mustIntegration(body.integration_id)).id; if (direction === 'inbound' && !integrationId) throw new Bad('Inbound endpoints belong to an integration');
      let target: string | null = null; if (direction === 'outbound') { target = str(body.target_url, 8, 400, 'Target URL'); await assertPublicHttps(target).catch((e) => { throw new Bad(errMsg(e)); }); }
      if (body.id) { const u = await db.from('sh_webhook_endpoints').update({ name, events, active: body.active !== false, ...(direction === 'outbound' ? { target_url: target } : {}) }).eq('id', need(body.id)); if (u.error) throw u.error; await audit(staff, 'webhook', String(body.id), name, 'UPDATE', { events, active: body.active !== false }); return { ok: true }; }
      const row: any = { direction, name, events, integration_id: integrationId, created_by: who, active: true, api_version: 'v1' }; let secret: string | null = null;
      if (direction === 'outbound') { row.target_url = target; secret = 'whsec_' + randHex(24); row.secret_vault_id = await vaultSave(null, { secret }); } else row.public_token = randHex(20);
      const ins = await db.from('sh_webhook_endpoints').insert(row).select('*').single(); if (ins.error) throw ins.error; await audit(staff, 'webhook', ins.data.id, name, 'INSERT', { direction, events });
      return { ok: true, webhook: publicWebhook(ins.data), signing_secret: secret, message: secret ? 'Copy the signing secret now. It will not be shown again.' : undefined };
    }
    case 'rotate_webhook_secret': {
      const { data: ep } = await db.from('sh_webhook_endpoints').select('*').eq('id', need(body.id)).maybeSingle(); if (!ep) throw new Bad('Webhook not found'); const secret = 'whsec_' + randHex(24);
      if (ep.direction === 'inbound' && !body.regenerate_token) { ep.secret_vault_id = await vaultSave(ep.secret_vault_id || null, { secret }); await db.from('sh_webhook_endpoints').update({ secret_vault_id: ep.secret_vault_id }).eq('id', ep.id); }
      else { const vid = await vaultSave(ep.secret_vault_id || null, { secret }); const patch: any = { secret_vault_id: vid }; if (ep.direction === 'inbound') patch.public_token = randHex(20); await db.from('sh_webhook_endpoints').update(patch).eq('id', ep.id); }
      await audit(staff, 'webhook', ep.id, ep.name, 'UPDATE', { rotated: true }); const { data: fresh } = await db.from('sh_webhook_endpoints').select('*').eq('id', ep.id).single(); return { ok: true, signing_secret: secret, webhook: publicWebhook(fresh), message: 'Copy the new secret now. It will not be shown again.' };
    }
    case 'delete_webhook': { const { data: ep } = await db.from('sh_webhook_endpoints').select('secret_vault_id,name').eq('id', need(body.id)).maybeSingle(); if (ep) { await vaultWipe(ep.secret_vault_id); await db.from('sh_webhook_endpoints').delete().eq('id', need(body.id)); await audit(staff, 'webhook', String(body.id), ep.name, 'DELETE', {}); } return { ok: true }; }
    case 'send_test_webhook': { const { data: ep } = await db.from('sh_webhook_endpoints').select('*').eq('id', need(body.id)).maybeSingle(); if (!ep || ep.direction !== 'outbound') throw new Bad('Only outbound endpoints can be tested'); if (!(await rate(`wht:${who}`, 10, 60))) return { ok: false, error: 'Too many tests' }; const r = await sendTestEvent(ep, who); return { ok: true, delivery: r }; }
    case 'retry_webhook_event': {
      const { data: ev } = await db.from('sh_webhook_events').select('*').eq('id', clampInt(body.event_id, 1, Number.MAX_SAFE_INTEGER, 0)).maybeSingle(); if (!ev) throw new Bad('Event not found'); if (!['failed', 'dead', 'received'].includes(ev.status)) throw new Bad('Only failed events can be retried'); if (!ev.payload) return { ok: false, error: 'The raw payload was already cleared (retention). It cannot be replayed.' };
      await db.from('sh_webhook_events').update({ status: 'received', attempts: 0, last_error: null }).eq('id', ev.id);
      if (ev.direction === 'outbound') { const r = await deliverEvent(ev.id, who); return { ok: true, delivery: r }; } await processInboundEvent({ ...ev, attempts: 0 }); const { data: after } = await db.from('sh_webhook_events').select('status,last_error').eq('id', ev.id).single(); return { ok: true, result: after };
    }
    case 'preview_inbound': {
      const i = await mustIntegration(body.integration_id); const prov = PROVIDERS[i.provider]; if (typeof body.payload !== 'object' || body.payload === null) throw new Bad('Paste a JSON payload');
      const n = prov.normalizeWebhook ? prov.normalizeWebhook(String(body.event_type || 'order.created'), body.payload) : await normalizeCustom(i, body.payload).catch((e) => { throw new Bad(errMsg(e)); });
      return { ok: true, normalized: n ? redact(n) : null, note: n ? 'Preview only — nothing was imported.' : 'The payload did not produce an order. Check field mappings.' };
    }

    case 'list_api_logs': {
      const { limit, offset } = pageArgs(body); let q = db.from('sh_api_request_logs').select('id,created_at,integration_id,operation,method,url_host,url_path,status_code,ok,duration_ms,error,response_snippet,request_headers,request_body,actor,correlation_id', { count: 'exact' }).order('created_at', { ascending: false });
      if (body.integration_id) q = q.eq('integration_id', need(body.integration_id)); if (body.ok === true || body.ok === false) q = q.eq('ok', body.ok); if (body.status_code) q = q.eq('status_code', clampInt(body.status_code, 0, 599, 0));
      const s = safeSearch(body.search); if (s) q = q.or(`operation.ilike.%${s}%,error.ilike.%${s}%,url_path.ilike.%${s}%,url_host.ilike.%${s}%`); const f = dateArg(body.from), t = dateArg(body.to); if (f) q = q.gte('created_at', f); if (t) q = q.lte('created_at', t);
      const { data, count, error } = await q.range(offset, offset + limit - 1); if (error) throw error; return { ok: true, logs: data, total: count };
    }
    case 'list_sync_logs': {
      const { limit, offset } = pageArgs(body); let q = db.from('sh_order_sync_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false }); if (body.integration_id) q = q.eq('integration_id', need(body.integration_id)); if (body.status) q = q.eq('status', String(body.status)); if (body.direction) q = q.eq('direction', String(body.direction));
      const s = safeSearch(body.search); if (s) q = q.or(`external_id.ilike.%${s}%,error.ilike.%${s}%,action.ilike.%${s}%`); const f = dateArg(body.from), t = dateArg(body.to); if (f) q = q.gte('created_at', f); if (t) q = q.lte('created_at', t);
      const { data, count, error } = await q.range(offset, offset + limit - 1); if (error) throw error; const oids = [...new Set((data || []).map((r: any) => r.order_id).filter(Boolean))]; const { data: os } = oids.length ? await db.from('sh_orders').select('id,order_number').in('id', oids) : { data: [] as any[] }; const on = new Map((os || []).map((o: any) => [o.id, o.order_number]));
      return { ok: true, logs: (data || []).map((r: any) => ({ ...r, order_number: on.get(r.order_id) || null })), total: count };
    }
    case 'list_webhook_events': {
      const { limit, offset } = pageArgs(body); let q = db.from('sh_webhook_events').select('id,created_at,endpoint_id,integration_id,direction,event_type,signature_valid,status,payload_redacted,attempts,next_attempt_at,http_status,response_ms,last_error,processed_at', { count: 'exact' }).order('created_at', { ascending: false });
      if (body.integration_id) q = q.eq('integration_id', need(body.integration_id)); if (body.status) q = q.eq('status', String(body.status)); if (body.direction) q = q.eq('direction', String(body.direction)); const s = safeSearch(body.search); if (s) q = q.or(`event_type.ilike.%${s}%,last_error.ilike.%${s}%`);
      const { data, count, error } = await q.range(offset, offset + limit - 1); if (error) throw error; return { ok: true, events: data, total: count };
    }
    case 'order_shipments': {
      if (!Array.isArray(body.order_ids) || body.order_ids.length > 50) throw new Bad('Select up to 50 order IDs');
      const ids = [...new Set(body.order_ids.map((id: unknown) => need(id,'order')))];
      if (!ids.length) return {ok:true,shipments:[]};
      const {data,error}=await db.from('sh_courier_shipments').select('id,order_id,provider,booking_state,internal_status,consignment_id,tracking_code,last_synced_at,created_at').in('order_id',ids).order('created_at',{ascending:false}).limit(1000);
      if(error)throw error;const best=new Map();
      for(const s of data||[]){const prev=best.get(s.order_id);if(!prev||(!['booked','submitting','needs_review'].includes(prev.booking_state)&&['booked','submitting','needs_review'].includes(s.booking_state)))best.set(s.order_id,s)}
      return {ok:true,shipments:[...best.values()]};
    }
    case 'list_shipments': {
      const { limit, offset } = pageArgs(body); let q = db.from('sh_courier_shipments').select('*', { count: 'exact' }).order('created_at', { ascending: false }); if (body.integration_id) q = q.eq('integration_id', need(body.integration_id)); if (body.status) q = q.eq('internal_status', String(body.status)); if (body.state) q = q.eq('booking_state', String(body.state)); if (body.order_id) q = q.eq('order_id', need(body.order_id));
      const s = safeSearch(body.search); if (s) q = q.or(`consignment_id.ilike.%${s}%,tracking_code.ilike.%${s}%,merchant_ref.ilike.%${s}%`); const { data, count, error } = await q.range(offset, offset + limit - 1); if (error) throw error;
      const oids = [...new Set((data || []).map((r: any) => r.order_id))]; const { data: os } = oids.length ? await db.from('sh_orders').select('id,order_number,customer_name,status,payment_status,total').in('id', oids) : { data: [] as any[] }; const om = new Map((os || []).map((o: any) => [o.id, o]));
      return { ok: true, shipments: (data || []).map((r: any) => { const o: any = om.get(r.order_id); return { ...r, order: o ? { id: o.id, order_number: o.order_number, status: o.status, payment_status: o.payment_status, total: o.total, customer: (o.customer_name || '').slice(0, 1) + '***' } : null }; }), total: count };
    }
    case 'list_jobs': { const { limit, offset } = pageArgs(body); let q = db.from('sh_integration_jobs').select('*', { count: 'exact' }).order('created_at', { ascending: false }); if (body.status) q = q.eq('status', String(body.status)); const { data, count, error } = await q.range(offset, offset + limit - 1); if (error) throw error; return { ok: true, jobs: (data || []).map((j: any) => ({ ...j, payload: redact(j.payload) })), total: count }; }
    case 'retry_job': { const u = await db.from('sh_integration_jobs').update({ status: 'queued', attempts: 0, run_at: nowIso(), locked_at: null, finished_at: null, last_error: null }).eq('id', clampInt(body.id, 1, Number.MAX_SAFE_INTEGER, 0)).in('status', ['failed', 'dead']); if (u.error) throw u.error; return { ok: true }; }

    case 'preview_courier': { const { data: o } = await db.from('sh_orders').select('*').eq('id', need(body.order_id, 'order')).maybeSingle(); if (!o) throw new Bad('Order not found'); const s = await selectCourier(o); return { ok: true, selected: s ? { id: s.integration.id, name: s.integration.display_name, provider: s.integration.provider, reason: s.reason } : null }; }
    case 'courier_lookup': {
      if (!(await rate(`look:${who}`, 40, 60))) return { ok: false, error: 'Too many lookups' }; const i = await mustIntegration(body.integration_id); const prov = PROVIDERS[i.provider]; if (!prov.lookup) return { ok: false, error: 'This courier has no location lookup' };
      try { const items = await prov.lookup(await makeCtx(i, who), String(body.kind || ''), body.parent); return { ok: true, items: items.slice(0, 2000) }; } catch (e) { return { ok: false, error: errMsg(e) }; }
    }
    case 'book_shipment': {
      if (!(await rate(`book:${who}`, 60, 60))) return { ok: false, error: 'Too many booking requests' }; const loc = body.location && typeof body.location === 'object' ? Object.fromEntries(Object.entries(body.location).slice(0, 10).map(([k, v]) => [k, String(v).slice(0, 100)])) : undefined;
      const r = await bookShipment({ orderId: need(body.order_id, 'order'), integrationId: body.integration_id ? need(body.integration_id, 'integration') : null, location: loc, codAmount: body.cod_amount, weightG: body.weight_g, note: body.note, actor: who }); if (r.ok) await audit(staff, 'shipment', r.shipment_id, String(r.consignment_id), 'INSERT', { order: body.order_id, courier: r.courier }); return r;
    }
    case 'sync_shipment': { try { const r = await syncShipment(need(body.shipment_id, 'shipment'), who); return { ok: true, result: r }; } catch (e) { return { ok: false, error: errMsg(e) }; } }
    case 'cancel_shipment': { try { await cancelShipment(need(body.shipment_id, 'shipment'), String(body.reason || '').slice(0, 200), who); await audit(staff, 'shipment', String(body.shipment_id), 'cancel', 'UPDATE', { reason: body.reason }); return { ok: true }; } catch (e) { return { ok: false, error: errMsg(e), kind: e instanceof ProviderError ? e.kind : undefined }; } }
    case 'resolve_shipment': { try { const r = ['failed', 'booked', 'cancelled'].includes(body.resolution) ? body.resolution : null; if (!r) throw new Bad('Invalid resolution'); await resolveShipment(need(body.shipment_id, 'shipment'), r, body.consignment_id, who); await audit(staff, 'shipment', String(body.shipment_id), 'resolve', 'UPDATE', { resolution: r }); return { ok: true }; } catch (e) { return { ok: false, error: errMsg(e) }; } }
    case 'push_order': { const i = await mustIntegration(body.integration_id); if (i.status !== 'active') return { ok: false, error: 'Integration is not active' }; if (!PROVIDERS[i.provider].supports.push && i.kind !== 'custom' && !(await db.from('sh_integration_endpoints').select('id').eq('integration_id', i.id).eq('operation', 'create_order').maybeSingle()).data) return { ok: false, error: 'This platform does not support outbound order sync' };
      try { const r = await pushOrder(i, need(body.order_id, 'order'), who); return { ok: true, result: r }; } catch (e) { const pe = e instanceof ProviderError ? e : null; if (pe && ['validation', 'auth'].includes(pe.kind)) return { ok: false, error: pe.message }; await enqueue('push_order', i.id, { order_id: body.order_id }, `push:${i.id}:${body.order_id}:${Date.now()}`, new Date(Date.now() + 60_000)); return { ok: false, error: errMsg(e), queued_retry: true }; } }
    case 'pull_orders': { const i = await mustIntegration(body.integration_id); if (i.status !== 'active') return { ok: false, error: 'Integration is not active' }; try { const r = await pullOrders(i, who); return { ok: true, result: r }; } catch (e) { return { ok: false, error: errMsg(e) }; } }

    case 'get_settings': { const { data } = await db.from('sh_integration_settings').select('key,value').is('integration_id', null); return { ok: true, settings: Object.fromEntries((data || []).filter((r: any) => !['outbound_cursor', 'last_purge'].includes(r.key)).map((r: any) => [r.key, r.value])) }; }
    case 'save_status_policy': {
      const i=await mustIntegration(body.integration_id),rules=body.rules;if(!rules||typeof rules!=='object'||Array.isArray(rules))throw new Bad('Invalid status policy');
      const {data: eps}=await db.from('sh_integration_endpoints').select('method,operation,active').eq('integration_id',i.id).eq('active',true);
      const provider=PROVIDERS[i.provider],out:Record<string,unknown>={};
      const endpoint=(eps||[]).some((e:any)=>e.operation==='update_status'&&['POST','PUT','PATCH'].includes(e.method));
      const canCancel=!!provider?.cancel||(eps||[]).some((e:any)=>e.operation==='cancel'&&['POST','PUT','PATCH','DELETE'].includes(e.method));
      for(const status of ORDER_STATUSES){const r=rules[status]||{action:defaultStatusAction(i.kind,status)};const action=String(r.action||'local');
        if(action==='local')out[status]={action};
        else if(action==='cancel'&&i.kind==='courier'&&status==='Cancelled'&&canCancel)out[status]={action};
        else if(action==='native'&&i.kind!=='courier'&&nativeStatusSupported(i.provider,status))out[status]={action};
        else if(action==='endpoint'&&endpoint&&!(i.kind==='courier'&&status==='Cancelled'))out[status]={action,target:str(r.target,1,80,'Partner status')};
        else throw new Bad('Unsupported outbound action for '+status);
      }
      await putSetting('status_outbound',out,i.id);await audit(staff,'integration',i.id,i.display_name,'UPDATE',{status_policy:out});return {ok:true};
    }
    case 'save_settings': {
      const key = String(body.key || ''); const v = body.value;
      if (key === 'courier_rules') { if (!v || !['manual', 'rules'].includes(v.mode) || !Array.isArray(v.rules ?? [])) throw new Bad('Invalid rules'); const ids = [...(v.rules || []).map((r: any) => r.integration_id), v.fallback_integration_id].filter(Boolean); for (const id of ids) need(id, 'courier'); if ((v.rules || []).length > 30) throw new Bad('Too many rules'); await putSetting(key, { mode: v.mode, fallback_integration_id: v.fallback_integration_id || null, rules: (v.rules || []).map((r: any) => ({ name: String(r.name || '').slice(0, 60), integration_id: r.integration_id, when: r.when && typeof r.when === 'object' ? { zone: ['dhaka', 'outside'].includes(r.when.zone) ? r.when.zone : undefined, cod: typeof r.when.cod === 'boolean' ? r.when.cod : undefined, payment_method: r.when.payment_method ? String(r.when.payment_method).slice(0, 30) : undefined, min_total: r.when.min_total != null && r.when.min_total !== '' ? Number(r.when.min_total) : undefined, max_total: r.when.max_total != null && r.when.max_total !== '' ? Number(r.when.max_total) : undefined, address_contains: Array.isArray(r.when.address_contains) ? r.when.address_contains.map((s: unknown) => String(s).slice(0, 40)).slice(0, 20) : undefined } : {} })) }); }
      else if (key === 'shipment_to_order') { const out: Record<string, string | null> = {}; for (const s of SHIP_STATUSES) { const t = v?.[s]; if (t == null || t === '') out[s] = null; else if ((ORDER_STATUSES as readonly string[]).includes(t)) out[s] = t; else throw new Bad(`Invalid order status for ${s}`); } await putSetting(key, out); }
      else if (key === 'auto_book') { if (!(ORDER_STATUSES as readonly string[]).includes(v?.status)) throw new Bad('Invalid status'); await putSetting(key, { enabled: v.enabled === true, status: v.status }); }
      else if (key === 'allowed_hosts') { if (!Array.isArray(v)) throw new Bad('Provide a list of hostnames'); const hs = v.map((h: unknown) => String(h).trim().toLowerCase()).filter(Boolean); if (hs.some((h: string) => !/^[a-z0-9.-]{3,253}$/.test(h))) throw new Bad('Invalid hostname'); await putSetting(key, hs.slice(0, 100)); }
      else if (key === 'retention_days') { await putSetting(key, { logs: clampInt(v?.logs, 7, 365, 90), raw_payload: clampInt(v?.raw_payload, 1, 30, 7) }); }
      else if (key === 'default_weight_g') { await putSetting(key, clampInt(v, 50, 30000, 500)); } else throw new Bad('Unknown setting');
      await audit(staff, 'integration_settings', key, key, 'UPDATE', { value: v }); return { ok: true };
    }
  }
  throw new Bad('Unsupported action');
}
export { normPhone, setting };
