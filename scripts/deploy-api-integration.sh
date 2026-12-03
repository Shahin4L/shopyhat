#!/usr/bin/env bash
# Deploys the SHOPYHAT API Integration Edge Function.
# Prerequisites: Supabase CLI logged in (`supabase login`). Run from the repository root.
# NOTE: --no-verify-jwt is REQUIRED. The function authenticates every route itself:
#   admin API  -> Supabase user JWT + sh_staff role (owner/manager/operator/viewer)
#   webhooks   -> provider signature / HMAC (unsigned requests are rejected)
#   /worker    -> shared token stored in Supabase Vault
set -euo pipefail
PROJECT_REF="xwfqgmgiunlxzvzoermn"
supabase functions deploy shopyhat-integrations --no-verify-jwt --project-ref "$PROJECT_REF"
echo "Deployed. Quick check (expects HTTP 403, i.e. the admin API refuses anonymous callers):"
curl -s -o /dev/null -w "%{http_code}\n" -X POST "https://$PROJECT_REF.supabase.co/functions/v1/shopyhat-integrations" -H 'content-type: application/json' -d '{}'
