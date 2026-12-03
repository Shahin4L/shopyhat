// SHOPYHAT API Integration — core: security, HTTP client, redaction, templating, vault.
import { createClient } from 'npm:@supabase/supabase-js@2.49.10';

const SB_URL = Deno.env.get('SUPABASE_URL');
const SB_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!SB_URL || !SB_KEY) throw new Error('Server configuration missing');
export const db = createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
export const FN_BASE = `${SB_URL}/functions/v1/shopyhat-integrations`;

// ---------- CORS (same allow-list model as shopyhat-api-hub) ----------
const ORIGIN_RE = /^https:\/\/(?:shopyhat\.pages\.dev|shopyhat-stage\.pages\.dev)$/i;
const EXTRA_ORIGINS = (Deno.env.get('INT_ALLOWED_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
export const originAllowed = (o: string) => ORIGIN_RE.test(o) || EXTRA_ORIGINS.includes(o);
export const corsHeaders = (origin: string) => ({
  'access-control-allow-origin': origin,
  'access-control-allow-methods': 'POST,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type',
  'content-type': 'application/json', 'cache-control': 'no-store', 'vary': 'Origin',
});
export const reply = (origin: string, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
export const plain = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });

// ---------- small utils ----------
export const isUuid = (s: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ''));
export const nowIso = () => new Date().toISOString();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const clampInt = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
export const sha256hex = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const randHex = (bytes = 24) => hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer);
async function hmacRaw(secret: string, data: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return await crypto.subtle.sign('HMAC', k, enc.encode(data));
}
export const hmacHex = async (secret: string, data: string) => hex(await hmacRaw(secret, data));
export const hmacB64 = async (secret: string, data: string) => btoa(String.fromCharCode(...new Uint8Array(await hmacRaw(secret, data))));
/** Constant-time string comparison. */
export function timingEq(a: string, b: string) {
  const x = enc.encode(String(a)), y = enc.encode(String(b));
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

// ---------- paths / templating ----------
export function getPath(obj: any, path: string): any {
  if (!path) return undefined;
  const parts = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = obj;
  for (const p of parts) { if (cur == null || typeof cur !== 'object') return undefined; if (p === '__proto__' || p === 'constructor' || p === 'prototype') return undefined; cur = cur[p]; }
  return cur;
}
export function setPath(obj: any, path: string, value: unknown) {
  const parts = String(path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  if (!parts.length || parts.some((p) => p === '__proto__' || p === 'constructor' || p === 'prototype')) return;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) { if (typeof cur[parts[i]] !== 'object' || cur[parts[i]] === null) cur[parts[i]] = {}; cur = cur[parts[i]]; }
  cur[parts[parts.length - 1]] = value;
}
const jsonEsc = (s: string) => JSON.stringify(s).slice(1, -1);
const xmlEsc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] as string));
/** Render {{path}} / {{path|number}} / {{path|json}} placeholders. Missing values render as empty. */
export function render(tpl: string, ctx: any, format: 'json' | 'xml' | 'form' | 'text' = 'text'): string {
  return String(tpl).replace(/\{\{\s*([\w.\[\]-]+)\s*(?:\|\s*(\w+))?\s*\}\}/g, (_m, path, filter) => {
    const v = getPath(ctx, path);
    if (filter === 'number') { const n = Number(v); return Number.isFinite(n) ? String(n) : '0'; }
    if (filter === 'json') return JSON.stringify(v ?? null);
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (format === 'json') return jsonEsc(s);
    if (format === 'xml') return xmlEsc(s);
    if (format === 'form') return encodeURIComponent(s);
    return s;
  });
}
/** Minimal XML helper: first <tag>text</tag> value (case-insensitive). */
export function xmlGet(text: string, tag: string): string | undefined {
  const m = new RegExp(`<${tag.replace(/[^\w:-]/g, '')}[^>]*>([\\s\\S]*?)</${tag.replace(/[^\w:-]/g, '')}>`, 'i').exec(text);
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : undefined;
}
export function applyTransform(v: any, t: string) {
  if (v == null) return v;
  switch (t) {
    case 'trim': return String(v).trim();
    case 'upper': return String(v).toUpperCase();
    case 'lower': return String(v).toLowerCase();
    case 'string': return String(v);
    case 'number': { const n = Number(String(v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; }
    case 'phone_bd': return normPhone(String(v));
    case 'date_iso': { const d = new Date(v); return isNaN(+d) ? String(v) : d.toISOString(); }
    case 'join_lines': return Array.isArray(v) ? v.filter(Boolean).join(', ') : String(v);
    default: return v;
  }
}

// ---------- phone ----------
/** Bangladesh mobile -> local 01XXXXXXXXX; other valid international numbers stay in +E.164 / digits form. '' if invalid. */
export function normPhone(p: string): string {
  if (!p) return '';
  const plus = p.trim().startsWith('+');
  const d = p.replace(/[^0-9]/g, '');
  if (/^8801[3-9]\d{8}$/.test(d)) return d.slice(2);
  if (/^01[3-9]\d{8}$/.test(d)) return d;
  if (d.length >= 7 && d.length <= 15) return plus ? '+' + d : d;
  return '';
}
export const isBdMobile = (p: string) => /^01[3-9]\d{8}$/.test(p);
/** E.164 for APIs that require it (Bangladesh local numbers get +880). */
export function toE164(p: string): string { const n = normPhone(p); if (isBdMobile(n)) return '+88' + n; return n.startsWith('+') ? n : n ? '+' + n : ''; }

// ---------- redaction (logs must never hold secrets or raw customer PII) ----------
const SECRET_KEY = /(pass(word)?|secret|token|api[-_]?key|authorization|signature|cookie|cvv|card|otp|credential|private|client[-_]?(id|secret|context)|user[-_]?id$|user[-_]?name$|paperflykey|bearer)/i;
const PHONE_KEY = /(phone|mobile|msisdn|^tel$)/i;
const EMAIL_KEY = /e-?mail/i;
const ADDR_KEY = /(address|landmark|street)/i;
const NAME_KEY = /(^|_|-)(name|first_?name|last_?name|custname)$/i;
export function maskValue(key: string, v: any): any {
  if (v == null || typeof v === 'object') return v;
  const s = String(v);
  if (SECRET_KEY.test(key)) return s ? '***' : s;
  if (PHONE_KEY.test(key)) return s.length > 3 ? '*'.repeat(Math.max(s.length - 3, 3)) + s.slice(-3) : '***';
  if (EMAIL_KEY.test(key)) return s.replace(/^(.).*(@.*)$/, '$1***$2');
  if (ADDR_KEY.test(key)) return s.length > 12 ? s.slice(0, 10) + '…' : s;
  if (NAME_KEY.test(key)) return s ? s[0] + '***' : s;
  return v;
}
export function redact(v: any, key = '', depth = 0): any {
  if (depth > 8) return '[depth]';
  if (v == null) return v;
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => redact(x, key, depth + 1));
  if (typeof v === 'object') { const o: any = {}; for (const [k, x] of Object.entries(v)) o[k] = typeof x === 'object' && x !== null ? (SECRET_KEY.test(k) ? '***' : redact(x, k, depth + 1)) : maskValue(k, x); return o; }
  return maskValue(key, v);
}
export function redactText(text: string, max = 1500): string {
  if (!text) return '';
  try { return JSON.stringify(redact(JSON.parse(text))).slice(0, max); } catch { /* not JSON */ }
  return text.replace(/(bearer\s+)[\w.~+\/=-]+/gi, '$1***').replace(/(["']?(?:password|secret|token|api[-_]?key|authorization)["']?\s*[:=]\s*["']?)[^"'&\s,}]+/gi, '$1***').slice(0, max);
}
export function redactHeaders(h: Record<string, string>) { const o: Record<string, string> = {}; for (const [k, v] of Object.entries(h || {})) o[k] = SECRET_KEY.test(k) || /^(x-.*(sign|secret|token).*)$/i.test(k) ? '***' : String(v).slice(0, 200); return o; }

// ---------- outbound HTTP (SSRF-hardened, logged, size/time-limited) ----------
export class HttpError extends Error { constructor(msg: string) { super(msg); this.name = 'HttpError'; } }
const localIp = (s: string) => {
  const ip = s.replace(/^\[|\]$/g, '').toLowerCase();
  if (ip.includes(':')) return true;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return false;
  const p = ip.split('.').map(Number);
  return p.some((x) => x > 255) || p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || (p[0] === 192 && p[1] === 0);
};
// CarryBee's verified production host publishes Cloudflare public IPv6 records.
// Keep the existing fail-closed IPv6 policy for all other hosts and ranges.
export function blockedDnsAddress(host: string, ip: string): boolean {
  if (host === 'developers.carrybee.com' && /^2606:4700:[0-9a-f:]+$/i.test(ip)) {
    try {
      const canonical = new URL('https://[' + ip + ']/').hostname;
      if (canonical.toLowerCase().startsWith('[2606:4700:')) return false;
    } catch { return true; }
  }
  return localIp(ip);
}
const dnsOk = new Map<string, number>();
export async function assertPublicHttps(raw: string, allowHosts?: string[] | null): Promise<URL> {
  let u: URL;
  try { u = new URL(String(raw)); } catch { throw new HttpError('Invalid URL'); }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || u.hash) throw new HttpError('Only clean HTTPS URLs on port 443 are allowed');
  const h = u.hostname.toLowerCase();
  if (h.length > 253 || !/^[a-z0-9.-]+$/.test(h) || !h.includes('.') || h === 'localhost' || /\.(localhost|local|internal|test|invalid|example|lan|home|corp)$/.test(h) || h === 'metadata.google.internal' || localIp(h)) throw new HttpError('Public HTTPS hostname required');
  if (allowHosts && allowHosts.length && !allowHosts.some((a) => h === a.toLowerCase() || h.endsWith('.' + a.toLowerCase()))) throw new HttpError('Host is not in the allowed hosts list');
  const seen = dnsOk.get(h);
  if (!seen || Date.now() - seen > 300_000) {
    const rec = await Promise.allSettled([Deno.resolveDns(h, 'A'), Deno.resolveDns(h, 'AAAA')]);
    const addrs = rec.flatMap((x) => (x.status === 'fulfilled' ? (x.value as string[]) : []));
    if (!addrs.length) throw new HttpError('Host could not be resolved');
    if (addrs.some((ip) => blockedDnsAddress(h, ip))) throw new HttpError('Host resolves to a non-public address');
    dnsOk.set(h, Date.now());
  }
  return u;
}
export type Http = { status: number; ok: boolean; headers: Headers; text: string; json: any; ms: number; error?: string };
export type CallOpts = {
  integrationId?: string | null; operation: string; method: string; url: string; headers?: Record<string, string>; body?: string | null;
  timeoutMs?: number; actor?: string; allowHosts?: string[] | null; maxBytes?: number; noLog?: boolean; correlationId?: string;
};
export async function call(o: CallOpts): Promise<Http> {
  const t0 = Date.now();
  let status = 0, text = '', error: string | undefined, headers = new Headers(), u: URL | null = null;
  try {
    u = await assertPublicHttps(o.url, o.allowHosts);
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), clampInt(o.timeoutMs, 1000, 60000, 15000));
    try {
      const res = await fetch(u.href, { method: o.method, headers: o.headers, body: o.method === 'GET' || o.method === 'HEAD' ? undefined : (o.body ?? undefined), redirect: 'manual', signal: ctl.signal });
      status = res.status; headers = res.headers;
      if (status >= 300 && status < 400) { error = 'Redirect blocked'; await res.body?.cancel(); }
      else {
        const max = o.maxBytes ?? 1_000_000; const rd = res.body?.getReader(); const chunks: Uint8Array[] = []; let n = 0;
        if (rd) { for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { await rd.cancel(); error = 'Response too large'; break; } chunks.push(value); } }
        const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0)); let off = 0; for (const c of chunks) { all.set(c, off); off += c.length; }
        text = new TextDecoder().decode(all);
      }
    } finally { clearTimeout(timer); }
  } catch (e) {
    error = e instanceof HttpError ? e.message : (e as Error)?.name === 'AbortError' ? 'Request timed out' : 'Network error';
  }
  let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  const ok = !error && status >= 200 && status < 300; const ms = Date.now() - t0;
  if (!o.noLog) {
    try {
      await db.from('sh_api_request_logs').insert({
        integration_id: o.integrationId ?? null, operation: o.operation.slice(0, 60), method: o.method, url_host: u?.hostname ?? null, url_path: u?.pathname?.slice(0, 300) ?? null,
        request_headers: redactHeaders(o.headers || {}), request_body: o.body ? redactText(o.body, 3000) : null, status_code: status || null, ok, duration_ms: ms,
        error: (error || (!ok ? `HTTP ${status}` : null))?.slice(0, 300) ?? null, response_snippet: redactText(text, 1500), correlation_id: o.correlationId ?? crypto.randomUUID(), actor: o.actor?.slice(0, 120) ?? null,
      });
    } catch { /* logging must never break a request */ }
  }
  return { status, ok, headers, text, json, ms, error };
}

// ---------- vault ----------
export async function vaultSave(existing: string | null, obj: Record<string, unknown>): Promise<string> {
  const data = JSON.stringify(obj);
  if (data.length > 3900) throw new Error('Credentials are too large to store');
  const r = await db.rpc('sh_api_vault_save', { p_secret_id: existing, p_data: data });
  if (r.error || !r.data) throw new Error('Unable to securely store credentials');
  return r.data as string;
}
export async function vaultRead(id: string | null): Promise<Record<string, string>> {
  if (!id) return {};
  const r = await db.rpc('sh_api_vault_read', { p_secret_id: id });
  if (r.error) throw new Error('Unable to read stored credentials');
  try { return JSON.parse(r.data || '{}'); } catch { return {}; }
}
export async function vaultWipe(id: string | null) { if (id) { try { await db.rpc('sh_api_vault_save', { p_secret_id: id, p_data: '{}' }); } catch { /* best effort */ } } }

// ---------- auth / RBAC ----------
export type Staff = { email: string; role: 'owner' | 'manager' | 'operator' | 'viewer' };
const RANK: Record<string, number> = { viewer: 1, operator: 2, manager: 3, owner: 4 };
export const roleAtLeast = (role: string, min: string) => (RANK[role] || 0) >= (RANK[min] || 99);
export async function staffFromRequest(req: Request): Promise<Staff | null> {
  const jwt = (req.headers.get('authorization') || '').match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!jwt) return null;
  const { data, error } = await db.auth.getUser(jwt);
  if (error || !data.user?.email) return null;
  const email = data.user.email.toLowerCase();
  const { data: s } = await db.from('sh_staff').select('role,active').eq('email', email).maybeSingle();
  if (!s?.active || !RANK[s.role]) return null;
  return { email, role: s.role };
}
export async function rate(key: string, limit: number, windowS: number): Promise<boolean> {
  const r = await db.rpc('sh_int_rate_check', { p_key: key, p_limit: limit, p_window_s: windowS });
  if (r.error) { console.error('rate-limit check failed'); return true; }
  return r.data === true;
}
export async function audit(actor: Staff | string, entity: string, recordId: string, label: string, action: 'INSERT' | 'UPDATE' | 'DELETE', changes: unknown) {
  try {
    const a = typeof actor === 'string' ? { email: actor, role: 'system' } : actor;
    await db.from('sh_audit_log').insert({ entity, record_id: recordId, record_label: label.slice(0, 200), action, actor_email: a.email, actor_role: a.role, changes: redact(changes) });
  } catch { /* non-fatal */ }
}
export async function setting<T = any>(key: string, integrationId: string | null = null, fallback?: T): Promise<T> {
  let q = db.from('sh_integration_settings').select('value').eq('key', key);
  q = integrationId ? q.eq('integration_id', integrationId) : q.is('integration_id', null);
  const { data } = await q.maybeSingle();
  return (data?.value ?? fallback) as T;
}
export async function putSetting(key: string, value: unknown, integrationId: string | null = null) {
  const q = db.from('sh_integration_settings').select('id').eq('key', key);
  const { data } = await (integrationId ? q.eq('integration_id', integrationId) : q.is('integration_id', null)).maybeSingle();
  if (data?.id) await db.from('sh_integration_settings').update({ value, updated_at: nowIso() }).eq('id', data.id);
  else await db.from('sh_integration_settings').insert({ integration_id: integrationId, key, value });
}
