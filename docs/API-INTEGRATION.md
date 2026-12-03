# SHOPYHAT API Integration

Two-way integration hub for couriers, e-commerce platforms and any HTTPS API.
Admin → **API Integration** (owner/manager). Existing *Resellers → API Connections* and the
`shopyhat-api-hub`, `shopyhat-partner-api` and `shopyhat-courier` functions are unchanged and keep working.

## Architecture
| Piece | Location |
|---|---|
| Admin UI (9 sections) | `admin/integrations.js` (wired in `admin/app.js`, cache-bust in `admin/index.html`) |
| Edge Function | `supabase/functions/shopyhat-integrations/` — `index.ts` router, `core.ts` security/HTTP/vault, `providers.ts` adapters, `engine.ts` booking/sync/webhooks/jobs, `admin.ts` RBAC API |
| Database | `supabase/migrations/202612020001..0004_*.sql` (16 new tables, 8 service-role functions, seeds, cron) |
| Tests | `supabase/functions/shopyhat-integrations/tests/logic_test.ts` (Deno) |

Routes of the single function (`/functions/v1/shopyhat-integrations`):
- `POST /` admin API (user JWT + `sh_staff` role, CORS allow-list, per-user rate limit)
- `POST /webhook/v1/<token>` public inbound webhooks (signature verified, per-URL rate limit, idempotent)
- `POST /worker` cron worker (token from Vault)

## Deploy (order matters)
1. Migrations 1–4 are already applied to project `xwfqgmgiunlxzvzoermn` (all idempotent, additive).
2. `./scripts/deploy-api-integration.sh` (needs `--no-verify-jwt`, see script).
3. Push the repo (Cloudflare Pages publishes `admin/`). Hard-refresh the admin once.

No secrets/env vars are required beyond Supabase's automatic `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
Optional: `INT_ALLOWED_ORIGINS` (comma-separated extra admin origins, e.g. a custom domain).

## Connect a courier / store
Admin → API Integration → Courier (or E-commerce) → pick provider → **Add integration** → fill settings + credentials →
**Test & connect**. Book from *Courier Integrations*; orders sync automatically through webhooks and polling.

| Provider | Needs | Status |
|---|---|---|
| Steadfast | API key, secret key, (webhook bearer token) | Implemented |
| Pathao | client id/secret, merchant email+password, store id, (webhook secret) | Implemented |
| eCourier | api key/secret, user id, package code | Implemented (official v5.1 spec); polling only |
| RedX | access token, pickup store id | Implemented, **verify with sandbox token** |
| Paperfly | username, password, key, pickup details | Implemented from SDK contract, **verify** |
| CarryBee | client id/secret/context, store id, (webhook secret) | Implemented from plugin contract, **verify** |
| WooCommerce | REST consumer key/secret, (webhook secret) | Implemented, inbound + outbound |
| Shopify | custom-app Admin token, (client secret) | Implemented (REST), **verify**; status push = cancel only |
| Magento | integration token | Inbound pull only |
| Sundarban, DHL, FedEx, OpenCart, custom | endpoint templates | Via universal connector (you supply their API docs) |

## Guarantees
- **No duplicates:** inbound orders keyed by `(integration, external id)` + deterministic request id; one live shipment per order (DB unique index); ambiguous courier outcomes become *needs review*, never blind retries.
- **Existing guards respected:** checkout limits, cancellation rules and payment integrity triggers are never bypassed. Courier-reported COD is shown for staff to verify; payment status is never auto-set.
- **Secrets:** Supabase Vault only; never returned to the browser or logged. Logs mask secrets, phones, e-mails, names, addresses.
- **Network:** HTTPS/443 public hosts only, no redirects, size/time limits, optional host allow-list.
- **Webhooks:** unsigned requests rejected; HMAC compared in constant time; replay window 5 min for custom signatures.

## Known limits
- Orders > 20 units of one line are rejected by your existing `sh_order_items` rule and need manual entry.
- Imported marketplace orders are subject to your checkout throttles (retry with back-off).
- Non-BDT inbound amounts are stored as given and flagged in the order's internal note.
