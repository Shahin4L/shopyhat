/* SHOPYHAT Smart Campaign V2: progressive enhancement; no checkout price mutations. */
(()=>{'use strict';
const root=document.getElementById('shCampaignSection');if(!root)return;
const API='https://xwfqgmgiunlxzvzoermn.supabase.co/rest/v1/';
const KEY='sb_publishable_Tk-PzYsM3YxnDsjicnMdzQ_mQsREdkP';
const headers={apikey:KEY,Accept:'application/json'};
const clean=x=>String(x??'');
const allowLink=x=>typeof x==='string'&&(/^#[a-zA-Z0-9_/?=&%-]*$/.test(x)||/^\/[a-zA-Z0-9_/?=&%.-]*$/.test(x)||/^https:\/\/[^\s]+$/i.test(x));
const validImage=x=>typeof x==='string'&&/^https:\/\/[^\s]+$/i.test(x);
const lang=()=>document.documentElement.lang?.toLowerCase().startsWith('bn')||localStorage.getItem('sh_lang')==='bn';
const uuid=x=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x||'');
let slides=[],index=0,interval=6000,timer=null,autoplay=true;
const make=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el;};
function stop(){if(timer){clearInterval(timer);timer=null;}}
function advance(n){if(!slides.length)return;index=(n+slides.length)%slides.length;root.querySelectorAll('.sh-campaign-slide').forEach((s,i)=>{const on=i===index;s.classList.toggle('is-current',on);s.setAttribute('aria-hidden',on?'false':'true');s.querySelectorAll('a,button').forEach(a=>a.tabIndex=on?0:-1);});root.querySelectorAll('[data-campaign-dot]').forEach((d,i)=>d.setAttribute('aria-current',String(i===index)));const c=root.querySelector('.sh-campaign-count');if(c)c.textContent=(index+1)+' / '+slides.length;}
function play(){stop();if(autoplay&&slides.length>1&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)timer=setInterval(()=>advance(index+1),interval);}
async function copyCode(code,button){try{await navigator.clipboard.writeText(code);button.textContent=lang()?'কপি হয়েছে ✓':'Copied ✓';setTimeout(()=>button.textContent=code+'  ⧉',2000);}catch(e){button.textContent=code;}}
function render(){
 const shell=make('div','sh-campaign-shell'),view=make('div','sh-campaign-viewport');view.setAttribute('aria-roledescription','carousel');view.setAttribute('aria-label','SHOPYHAT campaign offers');
 slides.forEach((b,i)=>{
  const premium=b.presentation==='split';
  const destination=premium&&uuid(b.id)?'#campaign/'+b.id:(allowLink(b.target_url)?b.target_url:'#shop');
  const slide=make('div','sh-campaign-slide'+(premium?' sh-campaign-split':'')),image=make('a','sh-campaign-image'),picture=make('picture');
  image.href=destination;image.setAttribute('aria-label',clean(lang()?b.title_bn||b.title:b.title));
  if(destination.startsWith('https://')){image.target='_blank';image.rel='noopener noreferrer';}
  if(validImage(b.mobile_url)){const source=make('source');source.media='(max-width:700px)';source.srcset=b.mobile_url;picture.append(source);}
  const img=make('img');img.src=b.desktop_url||b.mobile_url;img.alt=clean(lang()?b.title_bn||b.title:b.title);img.loading=i===0?'eager':'lazy';img.decoding='async';picture.append(img);image.append(picture);slide.append(image);
  if(premium){
    const copy=make('div','sh-campaign-copy'),eyebrow=make('span','sh-campaign-eyebrow','SHOPYHAT · EXCLUSIVE'),h=make('h2',null,lang()?b.title_bn||b.title:b.title),p=make('p',null,lang()?b.subtitle_bn||b.subtitle:b.subtitle),actions=make('div','sh-campaign-actions'),cta=make('a','sh-campaign-cta',lang()?b.cta_bn||b.cta_text||'Shop offers':b.cta_text||'Shop offers');
    cta.href=destination;if(destination.startsWith('https://')){cta.target='_blank';cta.rel='noopener noreferrer';}
    copy.append(eyebrow,h);if(p.textContent)copy.append(p);actions.append(cta);
    if(/^[A-Z0-9_-]{3,32}$/.test(b.promo_code||'')){const c=make('button','sh-campaign-code',b.promo_code+'  ⧉');c.type='button';c.title='Copy promo code — eligibility checked at checkout';c.setAttribute('aria-label','Copy promo code '+b.promo_code);c.onclick=()=>copyCode(b.promo_code,c);actions.append(c);}
    copy.append(actions);slide.append(copy);
  }
  view.append(slide);
 });
 shell.append(view);
 if(slides.length>1){const controls=make('div','sh-campaign-controls'),prev=make('button',null,'‹'),count=make('span','sh-campaign-count'),next=make('button',null,'›'),dots=make('div','sh-campaign-dots');
  prev.type=next.type='button';prev.setAttribute('aria-label','Previous campaign');next.setAttribute('aria-label','Next campaign');
  prev.onclick=()=>{advance(index-1);play()};next.onclick=()=>{advance(index+1);play()};
  slides.forEach((_,i)=>{const dot=make('button');dot.type='button';dot.dataset.campaignDot=String(i);dot.setAttribute('aria-label','Campaign '+(i+1));dot.onclick=()=>{advance(i);play()};dots.append(dot);});
  controls.append(prev,dots,next,count);shell.append(controls);
 }
 (root.querySelector('.wrap')||root).replaceChildren(shell);root.hidden=false;advance(Math.min(index,slides.length-1));
 shell.addEventListener('mouseenter',stop);shell.addEventListener('mouseleave',play);shell.addEventListener('focusin',stop);shell.addEventListener('focusout',e=>{if(!shell.contains(e.relatedTarget))play()});
 let startX=null;shell.addEventListener('touchstart',e=>{startX=e.touches[0]?.clientX??null;},{passive:true});shell.addEventListener('touchend',e=>{if(startX==null)return;const delta=(e.changedTouches[0]?.clientX??startX)-startX;if(Math.abs(delta)>45){advance(index+(delta<0?1:-1));play();}startX=null;},{passive:true});play();
}
async function load(){
 try{
  const [s,b]=await Promise.all([fetch(API+'sh_campaign_settings?select=enabled,autoplay,interval_ms&id=eq.1',{headers,cache:'no-store'}),fetch(API+'sh_campaign_banners?select=id,title,title_bn,subtitle,subtitle_bn,desktop_url,mobile_url,target_url,cta_text,cta_bn,presentation,promo_code,status,sort_order,starts_at,expires_at&status=eq.published&order=sort_order.asc&limit=30',{headers,cache:'no-store'})]);
  if(!s.ok||!b.ok)throw Error('Campaign service unavailable');
  const config=(await s.json())[0]||{};if(!config.enabled){root.hidden=true;return;}
  const now=Date.now();slides=(await b.json()).filter(x=>(validImage(x.desktop_url)||validImage(x.mobile_url))&&(!x.starts_at||new Date(x.starts_at).getTime()<=now)&&(!x.expires_at||new Date(x.expires_at).getTime()>now));
  if(!slides.length){root.hidden=true;return;}interval=Math.max(3000,Math.min(30000,Number(config.interval_ms)||6000));autoplay=config.autoplay!==false;render();
 }catch(e){console.warn('Optional campaign content unavailable:',e.message);}
}
document.addEventListener('visibilitychange',()=>document.hidden?stop():play());
window.addEventListener('shopyhat:languagechange',()=>{if(slides.length)render();});
load();
})();
