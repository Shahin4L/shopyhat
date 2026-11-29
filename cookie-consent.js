/* SHOPYHAT privacy controls: optional tracking requires explicit opt-in. */
(function(){
'use strict';
const storageKey='sh_cookie_consent_v1',endpoint='https://xwfqgmgiunlxzvzoermn.supabase.co/rest/v1/sh_cookie_preferences_settings?select=*&id=eq.1',apikey='sb_publishable_Tk-PzYsM3YxnDsjicnMdzQ_mQsREdkP';
const defaults={enabled:true,retention_days:180,notice_en:'We use essential cookies and local storage to keep your shopping experience working. With your permission, optional analytics help us improve SHOPYHAT. You can change your choices anytime in Cookie settings.',notice_bn:'কেনাকাটার সেবা সচল রাখতে আমরা প্রয়োজনীয় কুকি ও লোকাল স্টোরেজ ব্যবহার করি। আপনার অনুমতি পেলে ঐচ্ছিক অ্যানালিটিক্সের মাধ্যমে SHOPYHAT উন্নত করি। কুকি সেটিংস থেকে যেকোনো সময় পছন্দ পরিবর্তন করতে পারবেন।',policy_link:'#policies/privacy'};
let cfg={...defaults},banner=null,sessionChoice=null,restoreFocus=null,manualOpen=false;
function current(){try{const v=JSON.parse(localStorage.getItem(storageKey)||'null');if(v&&v.expires>Date.now())return v}catch{}return sessionChoice&&sessionChoice.expires>Date.now()?sessionChoice:null}
function close(){banner?.remove();banner=null;if(restoreFocus?.isConnected)restoreFocus.focus({preventScroll:true});restoreFocus=null}
function apply(choice){
 const days=Math.min(365,Math.max(1,Number(cfg.retention_days)||180));
 sessionChoice={analytics:!!choice.analytics,marketing:!!choice.marketing,expires:Date.now()+days*86400000,version:1};
 try{localStorage.setItem(storageKey,JSON.stringify(sessionChoice))}catch{}
 if(!choice.analytics){try{localStorage.removeItem('sh_analytics_visitor_v1')}catch{}}
 window.dispatchEvent(new CustomEvent('sh:consent-change',{detail:sessionChoice}));close();
}
function lang(){return document.documentElement.lang?.startsWith('bn')}
function policyUrl(){try{const u=new URL(cfg.policy_link||defaults.policy_link,location.href);return u.protocol==='https:'||u.origin===location.origin?u.href:defaults.policy_link}catch{return defaults.policy_link}}
function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n}
function action(label,cls,fn){const b=el('button',cls,label);b.type='button';b.onclick=fn;return b}
function display(manual=false,manage=false,draft=null){
 if(!cfg.enabled&&!manual)return;if(current()&&!manual&&!banner)return;
 if(!banner)restoreFocus=manual?document.activeElement:null;
 banner?.remove();manualOpen=manual;const bn=lang(),t=(en,bd)=>bn?bd:en;
 const choice=draft||current()||{analytics:false,marketing:false};
 banner=el('section','sh-cookie-banner');banner.id='shCookieBanner';banner.setAttribute('role','dialog');banner.setAttribute('aria-labelledby','shCookieTitle');banner.setAttribute('data-no-translate','');
 const wrap=el('div','sh-cookie-body'),intro=el('div','sh-cookie-intro'),mark=el('div','sh-cookie-mark');mark.setAttribute('aria-hidden','true');mark.innerHTML='<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 5v6c0 5 3.4 8.7 8 11 4.6-2.3 8-6 8-11V5l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>';
 const content=el('div','sh-cookie-copy'),eyebrow=el('div','sh-cookie-kicker',t('SHOPYHAT · PRIVACY CHOICES','SHOPYHAT · গোপনীয়তার পছন্দ')),h=el('h2','',t('Your privacy, your choice','আপনার গোপনীয়তা, আপনার সিদ্ধান্ত'));h.id='shCookieTitle';
 const p=el('p','',String((bn?cfg.notice_bn:cfg.notice_en)|| (bn?defaults.notice_bn:defaults.notice_en)));
 const link=el('a','sh-cookie-policy',t('Read our privacy policy','গোপনীয়তা নীতি পড়ুন'));link.href=policyUrl();
 content.append(eyebrow,h,p,link);intro.append(mark,content);wrap.append(intro);
 const form=el('div','sh-cookie-preferences');form.hidden=!manage;
 const rows=[['essential',t('Essential','প্রয়োজনীয়'),t('Cart, sign-in and core store functions. Always active.','কার্ট, লগইন ও দোকানের মূল সেবা। সবসময় সক্রিয়।')],['analytics',t('Analytics','অ্যানালিটিক্স'),t('Help us understand visits and improve the store.','ভিজিট সম্পর্কে ধারণা পেতে ও দোকান উন্নত করতে সহায়তা করে।')],['marketing',t('Marketing preferences','মার্কেটিং পছন্দ'),t('Permission for optional marketing technologies if used.','ব্যবহার করা হলে ঐচ্ছিক মার্কেটিং প্রযুক্তির অনুমতি।')]];
 for(const [key,title,desc] of rows){const row=el('label','sh-cookie-option'),copy=el('span','sh-cookie-option-copy'),name=el('strong','',title),detail=el('small','',desc),input=el('input','sh-cookie-toggle');input.type='checkbox';input.id='shConsent'+key[0].toUpperCase()+key.slice(1);input.checked=key==='essential'||!!choice[key];input.disabled=key==='essential';copy.append(name,detail);row.append(copy,input);form.append(row)}
 const buttons=el('div','sh-cookie-actions');
 const save=action(t('Save choices','পছন্দ সংরক্ষণ'),'sh-cookie-button sh-cookie-primary',()=>apply({analytics:form.querySelector('#shConsentAnalytics').checked,marketing:form.querySelector('#shConsentMarketing').checked}));save.hidden=!manage;
 const prefs=action(t('Manage preferences','পছন্দ নির্ধারণ'),'sh-cookie-button sh-cookie-manage',()=>{const open=form.hidden;form.hidden=!open;save.hidden=!open;prefs.setAttribute('aria-expanded',String(open));banner.classList.toggle('is-expanded',open);if(open)form.querySelector('#shConsentAnalytics').focus({preventScroll:true})});prefs.setAttribute('aria-expanded',String(manage));prefs.setAttribute('aria-controls','shCookiePreferences');form.id='shCookiePreferences';
 buttons.append(action(t('Accept all','সব গ্রহণ করুন'),'sh-cookie-button sh-cookie-primary',()=>apply({analytics:true,marketing:true})),action(t('Reject optional','ঐচ্ছিক কুকি প্রত্যাখ্যান'),'sh-cookie-button sh-cookie-primary',()=>apply({analytics:false,marketing:false})),prefs,save);
 if(manual)buttons.append(action(t('Close','বন্ধ করুন'),'sh-cookie-button sh-cookie-manage',close));
 wrap.append(buttons,form);banner.append(wrap);banner.classList.toggle('is-expanded',manage);document.body.append(banner);
 if(manual&&!draft)prefs.focus({preventScroll:true});
 banner.addEventListener('keydown',e=>{if(e.key==='Escape'&&manual){e.preventDefault();close()}});
}
window.SHOPYHAT_CONSENT={get:current,open:()=>display(true,true)};
function footerLabel(){const b=document.getElementById('shCookieSettingsLink');if(b)b.textContent=lang()?'কুকি সেটিংস':'Cookie settings'}
async function load(){
 const footer=document.querySelector('footer');if(footer&&!document.getElementById('shCookieSettingsLink')){const b=action('Cookie settings','sh-cookie-footer-btn',()=>display(true,true));b.id='shCookieSettingsLink';b.setAttribute('data-no-translate','');const help=footer.querySelector('.footer-policy-menu')?.closest('ul');if(help){const li=document.createElement('li');li.append(b);help.append(li)}else footer.append(b)}footerLabel();
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
 try{const r=await fetch(endpoint,{headers:{apikey},cache:'no-store',signal:controller.signal});if(r.ok){const a=await r.json();if(a[0])cfg={...cfg,...a[0]}}}catch{}finally{clearTimeout(timer)}
 if(!banner&&!current()&&cfg.enabled)display();
 new MutationObserver(()=>{footerLabel();if(banner){const expanded=banner.classList.contains('is-expanded'),draft={analytics:banner.querySelector('#shConsentAnalytics')?.checked,marketing:banner.querySelector('#shConsentMarketing')?.checked};display(manualOpen,expanded,draft)}}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
})();