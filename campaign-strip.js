/* Optional full-width campaign strip; hidden unless Admin master switch and published schedule allow it. */
(function(){
'use strict';
const url='https://xwfqgmgiunlxzvzoermn.supabase.co/rest/v1/';
const apiKey='sb_publishable_Tk-PzYsM3YxnDsjicnMdzQ_mQsREdkP';
let items=[],settings={enabled:false,autoplay:true,interval_ms:6000},index=0,timer=null,el=null;
const headers={apikey:apiKey};
const preferredBN=()=>document.documentElement.lang?.toLowerCase().startsWith('bn')||localStorage.getItem('sh_language')==='bn';
const safeURL=s=>{try{const u=new URL(s,location.href);return u.protocol==='https:'||u.origin===location.origin?u.href:''}catch{return ''}};
function ensure(){
 if(el)return el;el=document.createElement('aside');el.id='shCampaignStrip';el.setAttribute('aria-label','SHOPYHAT promotional campaigns');el.hidden=true;
 el.innerHTML='<div class="sh-campaign-slide"><picture><source media="(max-width:650px)" class="sh-campaign-mobile"><img class="sh-campaign-image" alt=""></picture><div class="sh-campaign-copy"><strong class="sh-campaign-title"></strong><span class="sh-campaign-subtitle"></span><a class="sh-campaign-link" href="#shop">Shop now</a></div></div><div class="sh-campaign-controls"><button type="button" data-action="prev" aria-label="Previous promotion">‹</button><span class="sh-campaign-count" aria-live="off"></span><button type="button" data-action="next" aria-label="Next promotion">›</button><button type="button" data-action="pause" aria-label="Pause automatic promotions">Ⅱ</button></div>';
 // Place the campaign inside the home page, after the three trust/delivery promises.
 // Never push banners into the global header, login page, or other routes.
 const trust=document.querySelector('#p-home .facts');
 const hero=document.querySelector('#p-home .hero');
 if(trust)trust.after(el);else if(hero)hero.after(el);
 else {el.remove();el=null;return null}
 el.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;if(a==='pause'){settings.autoplay=!settings.autoplay;restart();render()}else{index=(index+(a==='next'?1:-1)+items.length)%items.length;restart();render()}});
 el.addEventListener('mouseenter',stop);el.addEventListener('mouseleave',restart);el.addEventListener('focusin',stop);el.addEventListener('focusout',()=>setTimeout(()=>{if(!el.contains(document.activeElement))restart()},0));
 let x=0;el.addEventListener('touchstart',e=>{x=e.touches[0]?.clientX||0},{passive:true});el.addEventListener('touchend',e=>{const d=(e.changedTouches[0]?.clientX||0)-x;if(Math.abs(d)>55&&items.length>1){index=(index+(d<0?1:-1)+items.length)%items.length;restart();render()}},{passive:true});
 return el;
}
function stop(){clearInterval(timer);timer=null}
function restart(){stop();if(settings.enabled&&settings.autoplay&&items.length>1&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)timer=setInterval(()=>{index=(index+1)%items.length;render()},settings.interval_ms)}
function render(){
 if(!ensure())return;if(!settings.enabled||!items.length){el.hidden=true;stop();return}el.hidden=false;
 index=Math.min(index,items.length-1);const item=items[index],bn=preferredBN(),img=el.querySelector('img'),source=el.querySelector('source');
 const desktop=safeURL(item.desktop_url),mobile=safeURL(item.mobile_url)||desktop;
 if(!desktop){el.hidden=true;return}
 img.src=desktop;img.alt=bn?(item.title_bn||item.title):item.title;source.srcset=mobile;
 el.querySelector('.sh-campaign-title').textContent=bn?(item.title_bn||item.title):item.title;
 el.querySelector('.sh-campaign-subtitle').textContent=bn?(item.subtitle_bn||item.subtitle):item.subtitle;
 const cta=el.querySelector('.sh-campaign-link');cta.textContent=bn?(item.cta_bn||'এখনই কিনুন'):(item.cta_text||'Shop now');cta.href=safeURL(item.target_url)||'#shop';
 if(cta.origin!==location.origin){cta.target='_blank';cta.rel='noopener noreferrer sponsored'}else{cta.removeAttribute('target');cta.removeAttribute('rel')}
 el.querySelector('.sh-campaign-count').textContent=(index+1)+' / '+items.length;
 el.querySelector('.sh-campaign-controls').hidden=items.length<2;
 el.querySelector('[data-action="pause"]').textContent=settings.autoplay?'Ⅱ':'▶';
}
async function load(){
 try{
 const result=await Promise.all(['sh_campaign_settings?select=*&id=eq.1','sh_campaign_banners?select=*&status=eq.published&order=sort_order.asc'].map(async p=>{const r=await fetch(url+p,{headers,cache:'no-store',signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('campaign unavailable');return r.json()}));
 settings={...settings,...(result[0][0]||{})};const now=Date.now();
 items=(result[1]||[]).filter(x=>(!x.starts_at||new Date(x.starts_at).getTime()<=now)&&(!x.expires_at||new Date(x.expires_at).getTime()>now)&&x.desktop_url);
 if(index>=items.length)index=0;render();restart();
 }catch(err){console.info('Campaign studio is not configured:',err.message);if(el)el.hidden=true;stop()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else load()});
window.addEventListener('focus',load);window.addEventListener('sh:language-changed',render);
new MutationObserver(()=>{if(el&&!el.hidden)render()}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',load,{once:true});else load();
setInterval(()=>{if(!document.hidden)load()},60000);
})();