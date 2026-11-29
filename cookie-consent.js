/* Optional analytics are never collected without a positive opt-in. */
(function(){
'use strict';
const storageKey='sh_cookie_consent_v1',endpoint='https://xwfqgmgiunlxzvzoermn.supabase.co/rest/v1/sh_cookie_preferences_settings?select=*&id=eq.1',apikey='sb_publishable_Tk-PzYsM3YxnDsjicnMdzQ_mQsREdkP';
let cfg={enabled:true,retention_days:180},banner=null;
function current(){try{const v=JSON.parse(localStorage.getItem(storageKey)||'null');return v&&v.expires>Date.now()?v:null}catch{return null}}
function apply(choice){
 try{localStorage.setItem(storageKey,JSON.stringify({analytics:!!choice.analytics,marketing:!!choice.marketing,expires:Date.now()+cfg.retention_days*86400000,version:1}))}catch{}
 if(!choice.analytics){try{localStorage.removeItem('sh_analytics_visitor_v1')}catch{}}
 window.dispatchEvent(new CustomEvent('sh:consent-change',{detail:choice}));banner?.remove();banner=null;
}
window.SHOPYHAT_CONSENT={get:current,open:()=>display(true)};
function lang(){return document.documentElement.lang?.startsWith('bn')||localStorage.getItem('sh_language')==='bn'}
function display(manual=false){
 if(!cfg.enabled&&!manual)return;if(current()&&!manual)return;
 banner?.remove();banner=document.createElement('section');banner.id='shCookieBanner';banner.setAttribute('role','dialog');banner.setAttribute('aria-label','Privacy choices');
 const bn=lang(),title=bn?'আপনার গোপনীয়তা গুরুত্বপূর্ণ':'Your privacy matters',note=bn?cfg.notice_bn:cfg.notice_en;
 const wrap=document.createElement('div');wrap.className='sh-cookie-body';const h=document.createElement('strong');h.textContent=title;const p=document.createElement('p');p.textContent=note;wrap.append(h,p);
 const form=document.createElement('div');form.className='sh-cookie-preferences';form.hidden=true;
 form.innerHTML='<label><input type="checkbox" checked disabled> Essential (always active)</label><label><input type="checkbox" id="shConsentAnalytics"> Analytics</label><label><input type="checkbox" id="shConsentMarketing"> Marketing</label>';
 const buttons=document.createElement('div');buttons.className='sh-cookie-actions';
 for(const [action,caption] of [['all',bn?'সব গ্রহণ':'Accept all'],['reject',bn?'ঐচ্ছিক বাতিল':'Reject optional'],['manage',bn?'পছন্দ পরিবর্তন':'Manage preferences']]){
 const button=document.createElement('button');button.type='button';button.textContent=caption;button.dataset.action=action;buttons.append(button)
 }
 const save=document.createElement('button');save.type='button';save.textContent=bn?'পছন্দ সংরক্ষণ':'Save choices';save.hidden=true;buttons.append(save);
 const link=document.createElement('a');link.href=cfg.policy_link||'#policies';link.textContent=bn?'গোপনীয়তা ও নীতিমালা':'Privacy & policies';wrap.append(link,form,buttons);banner.append(wrap);document.body.append(banner);
 buttons.onclick=e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action==='all')apply({analytics:true,marketing:true});else if(action==='reject')apply({analytics:false,marketing:false});else if(action==='manage'){form.hidden=false;save.hidden=false}};
 save.onclick=()=>apply({analytics:form.querySelector('#shConsentAnalytics').checked,marketing:form.querySelector('#shConsentMarketing').checked});
 }
async function load(){
 try{const r=await fetch(endpoint,{headers:{apikey},cache:'no-store'});if(r.ok){const a=await r.json();if(a[0])cfg={...cfg,...a[0]}}}catch{}
 if(!current()&&cfg.enabled)display();
 const footer=document.querySelector('footer');if(footer&&!document.getElementById('shCookieSettingsLink')){const b=document.createElement('button');b.id='shCookieSettingsLink';b.className='sh-cookie-footer-btn';b.type='button';b.textContent='Cookie settings';b.onclick=()=>display(true);footer.append(b)}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
})();