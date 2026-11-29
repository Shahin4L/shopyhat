-- Executed on SHOPYHAT Supabase after initial additive campaign-cookie migration.
-- Isolated to the 3 newly-created tables. Never changes existing products/orders/promotions.
REVOKE ALL ON TABLE public.sh_campaign_settings,public.sh_campaign_banners,public.sh_cookie_preferences_settings FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.sh_campaign_settings,public.sh_campaign_banners,public.sh_cookie_preferences_settings TO anon,authenticated;
GRANT INSERT,UPDATE,DELETE ON TABLE public.sh_campaign_banners TO authenticated;
GRANT UPDATE ON TABLE public.sh_campaign_settings,public.sh_cookie_preferences_settings TO authenticated;
-- RLS limits authenticated writes further to active owner/manager staff accounts.
