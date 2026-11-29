import { mkdir, copyFile, cp, readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const out = 'dist';
await mkdir(out, { recursive: true });
for (const f of ['_redirects','robots.txt','sitemap.xml','index.html','account-confirmed.html','reset-password.html','admin.html','i18n.js','customer-care.js','visitor-analytics.js','brand-about.js','about-enhanced.css','storefront-experience.css','storefront-experience.js','product-dimension.js','product-dimension.css','customer-account.css','customer-account.js','password-strength.js','policy-live.js','campaign-studio.css','campaign-slider.js']) {
  await copyFile(f, join(out,f));
}
await cp('admin',join(out,'admin'),{recursive:true});
await cp('reseller',join(out,'reseller'),{recursive:true});
// Static SEO fallbacks are additive; storefront and admin are left unchanged.
await cp('catalog',join(out,'catalog'),{recursive:true});
for (const name of await readdir('assets').catch(()=>[])) {
  if (!name.startsWith('.')) {
    await mkdir(join(out,'assets'),{recursive:true});
    await cp(join('assets',name),join(out,'assets',name),{recursive:true});
  }
}
const html=await readFile(join(out,'index.html'),'utf8');
const admin=await readFile(join(out,'admin','index.html'),'utf8');
const js=await readFile(join(out,'admin','app.js'),'utf8');
if (!html.includes('<!DOCTYPE html>')&&!html.includes('<!doctype html>')) throw new Error('Missing website HTML');
if (!admin.includes('Secure Admin Login')) throw new Error('Missing SHOPYHAT admin login');
if (!js.includes('shopyhat-auth-request')) throw new Error('Admin OTP backend missing');
for (const f of ['_redirects','index.html','admin.html','i18n.js','customer-care.js','visitor-analytics.js','brand-about.js','about-enhanced.css','admin/index.html','admin/app.js','admin/config.js','admin/brand.js','admin/experience.js','storefront-experience.css','storefront-experience.js','product-dimension.js','product-dimension.css','assets/shopyhat-cinematic-art.svg','customer-account.css','customer-account.js','password-strength.js','admin/resellers.js','admin/api-hub.js','campaign-studio.css','campaign-slider.js','admin/campaign-studio.js','account-confirmed.html','reset-password.html','reseller/index.html','reseller/styles.css','reseller/app.js']) {
  const data=await stat(join(out,f));
  if(data.size===0) throw new Error('Empty file: '+f);
}
const catalogIndex=await readFile(join(out,'catalog','index.html'),'utf8');
if(!catalogIndex.includes('CollectionPage')) throw new Error('SEO catalog missing');
console.log('SHOPYHAT static build OK — /dist with website and secure admin.');
