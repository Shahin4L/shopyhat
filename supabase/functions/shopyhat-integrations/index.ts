// SHOPYHAT API Integration — Edge Function entrypoint.
//   POST /shopyhat-integrations            admin API (JWT + sh_staff role)
//   POST /shopyhat-integrations/webhook/v1/<token>   public inbound webhooks (signature-verified)
//   POST /shopyhat-integrations/worker     cron worker (shared token via Vault)
import { db, originAllowed, corsHeaders, reply, plain, staffFromRequest } from './core.ts';
import { handleAdmin, Bad } from './admin.ts';
import { handleInboundWebhook, workerTick, errMsg } from './engine.ts';
import { ProviderError } from './providers.ts';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/(?:functions\/v1\/)?shopyhat-integrations/, '') || '/';
  try {
    const wh = /^\/webhook\/(?:v\d{1,2}\/)?([0-9a-f]{32,64})\/?$/.exec(path);
    if (wh) return req.method === 'POST' ? await handleInboundWebhook(req, wh[1]) : plain({ error: 'POST only' }, 405, { allow: 'POST' });
    if (path === '/worker') {
      if (req.method !== 'POST') return plain({ error: 'POST only' }, 405);
      const tok = req.headers.get('x-worker-token') || ''; const ok = tok.length >= 32 && (await db.rpc('sh_int_worker_verify', { p_token: tok })).data === true;
      if (!ok) return plain({ error: 'forbidden' }, 403);
      return plain({ ok: true, stats: await workerTick() });
    }
    const origin = req.headers.get('origin') || '';
    if (req.method === 'OPTIONS') return originAllowed(origin) ? new Response(null, { headers: corsHeaders(origin) }) : new Response('Forbidden', { status: 403 });
    if (req.method !== 'POST' || !originAllowed(origin)) return new Response('Forbidden', { status: 403 });
    const text = await req.text(); if (text.length > 80_000) return reply(origin, { ok: false, error: 'Request too large' }, 413);
    let body: any; try { body = JSON.parse(text || '{}'); } catch { return reply(origin, { ok: false, error: 'Invalid JSON' }, 400); }
    const staff = await staffFromRequest(req); if (!staff) return reply(origin, { ok: false, error: 'Staff authorization required' }, 403);
    try { return reply(origin, await handleAdmin(body, staff)); }
    catch (e) {
      if (e instanceof Bad) return reply(origin, { ok: false, error: e.message }, 400);
      if (e instanceof ProviderError) return reply(origin, { ok: false, error: e.message, kind: e.kind });
      throw e;
    }
  } catch (e) { console.error('integrations error', e instanceof Error ? e.name : 'unknown', errMsg(e).slice(0, 120)); return plain({ ok: false, error: 'Unable to process request' }, 500); }
});
