/* Optional analytics are never collected without a positive opt-in. */
(function(){
'use strict';
const storageKey='sh_cookie_consent_v1',endpoint='https://xwfqgmgiunlxzvzoermn.supabase.co/rest/v1/sh_cookie_preferences_settings?select=*&id=eq.1',apikey='sb_publishable_Tk-PzYsM3YxnDsjicnMdzQ_mQsREdkP';
let cfg={enabled:true,retention_days:180,notice_en:'We use essential storage to keep SHOPYHAT working. With your permission, optional analytics and marketing help us understand and improve your shopping experience. You can change your choices at any time.',notice_bn:'শপিহ্যাট সচল রাখতে প্রয়োজনীয় স্টোরেজ ব্যবহার করি। আপনার অনুমতিতে ঐচ্ছিক অ্যানালিটিক্স ও মার্কেটিং কেনাকাটার অভিজ্ঞতা বুঝতে ও উন্নত করতে সহায়তা করে। আপনি যেকোনো সময় আপনার পছন্দ পরিবর্তন করতে পারেন।'},banner=null,sessionChoice=null,returnFocus=null;
function current(){try{const v=JSON.parse(localStorage.getItem(storageKey)||'null');return sessionChoice&&sessionChoice.expires>Date.now()?sessionChoice:v&&v.expires>Date.now()?v:null}catch{return sessionChoice&&sessionChoice.expires>Date.now()?sessionChoice:null}}
function apply(choice){
 sessionChoice={analytics:!!choice.analytics,marketing:!!choice.marketing,expires:Date.now()+(Math.min(365,Math.max(1,Number(cfg.retention_days)||180)))*86400000,version:1};
 try{localStorage.setItem(storageKey,JSON.stringify(sessionChoice))}catch{}
 if(!choice.analytics){try{localStorage.removeItem('sh_analytics_visitor_v1')}catch{}}
 window.dispatchEvent(new CustomEvent('sh:consent-change',{detail:choice}));banner?.remove();banner=null;if(returnFocus?.isConnected)returnFocus.focus();returnFocus=null;
}
window.SHOPYHAT_CONSENT={get:current,open:()=>display(true)};
function lang(){if(document.documentElement.lang)return document.documentElement.lang.toLowerCase().startsWith('bn');try{return localStorage.getItem('sh_language')==='bn'}catch{return false}}
function display(manual=false){
 if(!cfg.enabled&&!manual)return;if(current()&&!manual)return;
 if(manual&&!banner)returnFocus=document.activeElement;
 const previous=current();banner?.remove();banner=document.createElement('section');banner.id='shCookieBanner';banner.setAttribute('role','region');banner.setAttribute('aria-labelledby','shCookieHeading');
 const bn=lang(),title=bn?'আপনার গোপনীয়তা, আপনার সিদ্ধান্ত':'Your privacy, your choice',note=bn?cfg.notice_bn:cfg.notice_en;
 const wrap=document.createElement('div');wrap.className='sh-cookie-body';const h=document.createElement('h2');h.id='shCookieHeading';h.textContent=title;const p=document.createElement('p');p.textContent=note||(bn?'প্রয়োজনীয় স্টোরেজ চালু থাকে। ঐচ্ছিক স্টোরেজের ব্যবহার আপনার সিদ্ধান্তের ওপর নির্ভর করে।':'Essential storage stays active. Optional storage is your choice.');const brand=document.createElement('span');brand.className='sh-cookie-eyebrow';brand.textContent=bn?'SHOPYHAT · গোপনীয়তা কেন্দ্র':'SHOPYHAT · PRIVACY CENTER';wrap.append(brand,h,p);
 const form=document.createElement('div');form.className='sh-cookie-preferences';form.id='shCookiePreferences';form.hidden=!manual;
 form.innerHTML=bn?'<label><input type="checkbox" checked disabled><span><b>প্রয়োজনীয় — সবসময় চালু</b><small>কার্ট, নিরাপত্তা ও সাইটের মৌলিক কার্যক্রম।</small></span></label><label><input type="checkbox" id="shConsentAnalytics"><span><b>অ্যানালিটিক্স</b><small>সাইটের ব্যবহার ও কার্যকারিতা বুঝতে সহায়তা করে।</small></span></label><label><input type="checkbox" id="shConsentMarketing"><span><b>মার্কেটিং</b><small>প্রযোজ্য হলে প্রাসঙ্গিক বিজ্ঞাপন ও অফার দেখাতে সহায়তা করে।</small></span></label>':'<label><input type="checkbox" checked disabled><span><b>Essential — always active</b><small>Cart, security and core site functions.</small></span></label><label><input type="checkbox" id="shConsentAnalytics"><span><b>Analytics</b><small>Helps us understand site usage and performance.</small></span></label><label><input type="checkbox" id="shConsentMarketing"><span><b>Marketing</b><small>Supports relevant offers and advertising where applicable.</small></span></label>';
 form.querySelector('#shConsentAnalytics').checked=previous?.analytics===true;form.querySelector('#shConsentMarketing').checked=previous?.marketing===true;
 const buttons=document.createElement('div');buttons.className='sh-cookie-actions';
 for(const [action,caption] of [['all',bn?'সব গ্রহণ':'Accept all'],['reject',bn?'ঐচ্ছিক প্রত্যাখ্যান':'Reject optional'],['manage',bn?'কুকি সেটিংস':'Customize']]){
 const button=document.createElement('button');button.type='button';button.textContent=caption;button.dataset.action=action;if(action==='manage'){button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','shCookiePreferences')}buttons.append(button)
 }
 const save=document.createElement('button');save.type='button';save.textContent=bn?'পছন্দ সংরক্ষণ':'Save choices';save.hidden=!manual;save.dataset.action='save';buttons.append(save);
 const link=document.createElement('a');const url=String(cfg.policy_link||'#policies');link.href=/^https:\/\/[^\s]+$|^#[a-zA-Z0-9_/?=&%.-]*$|^\/(?!\/)[a-zA-Z0-9_/?=&%.-]*$/.test(url)?url:'#policies';link.textContent=bn?'গোপনীয়তা নীতি':'Privacy policy';wrap.append(link,form,buttons);banner.append(wrap);document.body.append(banner);
 buttons.onclick=e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action==='all')apply({analytics:true,marketing:true});else if(action==='reject')apply({analytics:false,marketing:false});else if(action==='manage'){form.hidden=!form.hidden;save.hidden=form.hidden;e.target.closest('button').setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden)form.querySelector('#shConsentAnalytics').focus()}};
 save.onclick=()=>apply({analytics:form.querySelector('#shConsentAnalytics').checked,marketing:form.querySelector('#shConsentMarketing').checked});
 if(manual){buttons.querySelector('[data-action="manage"]').setAttribute('aria-expanded','true');form.querySelector('#shConsentAnalytics').focus()}
 }
async function load(){
 const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),3000);
 try{const r=await fetch(endpoint,{headers:{apikey},cache:'no-store',signal:controller.signal});if(r.ok){const a=await r.json();if(a[0])cfg={...cfg,...a[0]}}}catch{}finally{clearTimeout(timeout)}
 if(!current()&&cfg.enabled)display();
 const footer=document.querySelector('footer');if(footer&&!document.getElementById('shCookieSettingsLink')){const b=document.createElement('button');b.id='shCookieSettingsLink';b.className='sh-cookie-footer-btn';b.type='button';b.textContent=lang()?'কুকি সেটিংস':'Cookie settings';b.onclick=()=>display(true);footer.append(b)}
 let lastLanguage=lang();new MutationObserver(()=>{const next=lang();if(next===lastLanguage)return;lastLanguage=next;const b=document.getElementById('shCookieSettingsLink');if(b)b.textContent=next?'কুকি সেটিংস':'Cookie settings';if(banner){const expanded=!banner.querySelector('.sh-cookie-preferences')?.hidden;const a=banner.querySelector('#shConsentAnalytics').checked,m=banner.querySelector('#shConsentMarketing').checked;display(expanded||!!current());if(banner){banner.querySelector('#shConsentAnalytics').checked=a;banner.querySelector('#shConsentMarketing').checked=m;}}}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
})();