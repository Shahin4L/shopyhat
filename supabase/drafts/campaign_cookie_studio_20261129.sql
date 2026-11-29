-- Apply in SHOPYHAT Supabase SQL editor only after reviewing. This file is NOT applied automatically.
-- Isolated new modules. Existing promo codes and storefront configuration are not modified.
CREATE TABLE IF NOT EXISTS public.sh_campaign_settings(
 id integer primary key default 1 check(id=1),
 enabled boolean not null default false,
 autoplay boolean not null default true,
 interval_ms integer not null default 6000 check(interval_ms between 3000 and 30000),
 updated_at timestamptz not null default now()
);
INSERT INTO public.sh_campaign_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS public.sh_campaign_banners(
 id uuid primary key default gen_random_uuid(),
 title text not null check(length(trim(title)) between 2 and 150),
 subtitle text not null default '',
 title_bn text not null default '',
 subtitle_bn text not null default '',
 desktop_url text not null default '' check(desktop_url='' or desktop_url ~ '^https://'),
 mobile_url text not null default '' check(mobile_url='' or mobile_url ~ '^https://'),
 target_url text not null default '#shop' check(target_url ~ '^#[a-zA-Z0-9_/?=&%-]*$' or target_url ~ '^/[a-zA-Z0-9_/?=&%.-]*$' or target_url ~ '^https://[^[:space:]]+$'),
 cta_text text not null default 'Shop now',
 cta_bn text not null default 'এখনই কিনুন',
 status text not null default 'draft' check(status in ('draft','published','paused')),
 sort_order integer not null default 100,
 starts_at timestamptz,
 expires_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 CONSTRAINT sh_campaign_dates check(starts_at is null or expires_at is null or expires_at>starts_at),
 CONSTRAINT sh_campaign_has_image check(status<>'published' or desktop_url<>'')
);
CREATE INDEX IF NOT EXISTS sh_campaign_active_idx ON public.sh_campaign_banners(status,sort_order,starts_at,expires_at);
CREATE TABLE IF NOT EXISTS public.sh_cookie_preferences_settings(
 id integer primary key default 1 check(id=1),
 enabled boolean not null default true,
 notice_en text not null default 'We use essential storage to provide shopping services. With your permission, we also use optional analytics to improve our website.',
 notice_bn text not null default 'কেনাকাটার সেবা সচল রাখতে প্রয়োজনীয় স্টোরেজ ব্যবহার করি। আপনার অনুমতি পেলে সাইট উন্নত করতে ঐচ্ছিক অ্যানালিটিক্স ব্যবহার করি।',
 retention_days integer not null default 180 check(retention_days between 1 and 365),
 policy_link text not null default '#policies',
 updated_at timestamptz not null default now()
);
INSERT INTO public.sh_cookie_preferences_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
ALTER TABLE public.sh_campaign_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sh_campaign_banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sh_cookie_preferences_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.sh_campaign_settings,public.sh_campaign_banners,public.sh_cookie_preferences_settings TO anon,authenticated;
GRANT INSERT,UPDATE,DELETE ON public.sh_campaign_banners TO authenticated;
GRANT UPDATE ON public.sh_campaign_settings,public.sh_cookie_preferences_settings TO authenticated;
CREATE POLICY campaign_settings_public_read ON public.sh_campaign_settings FOR SELECT TO anon,authenticated USING (true);
CREATE POLICY campaign_settings_staff_edit ON public.sh_campaign_settings FOR UPDATE TO authenticated USING ((select sh_private.staff_role()) in ('owner','manager')) WITH CHECK ((select sh_private.staff_role()) in ('owner','manager'));
CREATE POLICY campaign_banners_live_read ON public.sh_campaign_banners FOR SELECT TO anon,authenticated USING (status='published' AND (starts_at is null or starts_at<=now()) AND (expires_at is null or expires_at>now()));
CREATE POLICY campaign_banners_staff_read ON public.sh_campaign_banners FOR SELECT TO authenticated USING ((select sh_private.staff_role()) in ('owner','manager'));
CREATE POLICY campaign_banners_staff_insert ON public.sh_campaign_banners FOR INSERT TO authenticated WITH CHECK ((select sh_private.staff_role()) in ('owner','manager'));
CREATE POLICY campaign_banners_staff_update ON public.sh_campaign_banners FOR UPDATE TO authenticated USING ((select sh_private.staff_role()) in ('owner','manager')) WITH CHECK ((select sh_private.staff_role()) in ('owner','manager'));
CREATE POLICY campaign_banners_staff_delete ON public.sh_campaign_banners FOR DELETE TO authenticated USING ((select sh_private.staff_role()) in ('owner','manager'));
CREATE POLICY cookie_settings_public_read ON public.sh_cookie_preferences_settings FOR SELECT TO anon,authenticated USING (true);
CREATE POLICY cookie_settings_staff_edit ON public.sh_cookie_preferences_settings FOR UPDATE TO authenticated USING ((select sh_private.staff_role()) in ('owner','manager')) WITH CHECK ((select sh_private.staff_role()) in ('owner','manager'));
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('shopyhat-campaign-banners','shopyhat-campaign-banners',true,5242880,array['image/jpeg','image/png','image/webp','image/avif'])
ON CONFLICT(id) DO NOTHING;
CREATE POLICY campaign_banner_staff_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='shopyhat-campaign-banners' AND (select sh_private.staff_role()) in ('owner','manager'));
