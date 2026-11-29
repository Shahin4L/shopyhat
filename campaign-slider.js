/* Independent storefront module. No modifications to hero/catalog/checkout state. */
(()=>{'use strict';
const root=document.getElementById('shCampaignSection');if(!root)return;
const API='https://xwfqgmgiunlxzvzoermn.supabase.co/rest/v1/';
const KEY='sb_publishable_Tk-PzYsM3YxnDsjicnMdzQ_mQsREdkP';
const headers={apikey:KEY,Accept:'application/json'};
const clean=x=>String(x??'');
const allowLink=x=>/^#[a-zA-Z0-9_/?=&%-]*$/.test(x)||/^\/[a-zA-Z0-9_/?=&%.-]*$/.test(x)||/^https:\/\/[^\s]+$/i.test(x);
const validImage=x=>/^https:\/\/[^\s]+$/i.test(x);
const lang=()=>document.documentElement.lang?.toLowerCase().startsWith('bn')||localStorage.getItem('sh_lang')==='bn';
let slides=[],index=0,interval=6000,timer=null,autoplay=true;
function stop(){if(timer){clearInterval(timer);timer=null;}}
function next(n){if(!slides.length)return;index=(n+slides.length)%slides.length;root.querySelectorAll('.sh-campaign-slide').forEach((s,i)=>{s.classList.toggle('is-current',i===index);s.setAttribute('aria-hidden',i===index?'false':'true');s.querySelectorAll('a').forEach(a=>a.tabIndex=i===index?0:-1);});const c=root.querySelector('.sh-campaign-count');if(c)c.textContent=(index+1)+' / '+slides.length;}
function play(){stop();if(autoplay&&slides.length>1&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)timer=setInterval(()=>next(index+1),interval);}
function make(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;}
function render(){const shell=make('div','sh-campaign-shell'),view=make('div','sh-campaign-viewport');view.setAttribute('aria-roledescription','carousel');view.setAttribute('aria-label','SHOPYHAT campaign offers');
slides.forEach((b,i)=>{const slide=make('div','sh-campaign-slide');const image=make('div','sh-campaign-image'),picture=make('picture');if(validImage(b.mobile_url)){const src=make('source');src.media='(max-width:700px)';src.srcset=b.mobile_url;picture.append(src);}const img=make('img');img.src=b.desktop_url||b.mobile_url;img.alt=clean(lang()?b.title_bn||b.title:b.title);img.loading=i===0?'eager':'lazy';picture.append(img);image.append(picture);slide.append(image);
const copy=make('div','sh-campaign-copy'),h=make('h2',null,lang()?b.title_bn||b.title:b.title),p=make('p',null,lang()?b.subtitle_bn||b.subtitle:b.subtitle),a=make('a','sh-campaign-cta',lang()?b.cta_bn||b.cta_text:b.cta_text);copy.append(h);if(p.textContent)copy.append(p);if(allowLink(b.target_url)){a.href=b.target_url;if(b.target_url.startsWith('https://')){a.target='_blank';a.rel='noopener noreferrer';}copy.append(a);}slide.append(copy);view.append(slide);});
shell.append(view);
if(slides.length>1){const ctrl=make('div','sh-campaign-controls');const prev=make('button',null,'‹'),counter=make('span','sh-campaign-count'),nextBtn=make('button',null,'›');prev.type=nextBtn.type='button';prev.setAttribute('aria-label','Previous campaign');nextBtn.setAttribute('aria-label','Next campaign');prev.addEventListener('click',()=>{next(index-1);play()});nextBtn.addEventListener('click',()=>{next(index+1);play()});ctrl.append(prev,counter,nextBtn);shell.append(ctrl);}
(root.querySelector('.wrap')||root).replaceChildren(shell);root.hidden=false;next(0);shell.addEventListener('mouseenter',stop);shell.addEventListener('mouseleave',play);shell.addEventListener('focusin',stop);shell.addEventListener('focusout',e=>{if(!shell.contains(e.relatedTarget))play()});play();}
async function load(){try{const [s,b]=await Promise.all([fetch(API+'sh_campaign_settings?select=enabled,autoplay,interval_ms&id=eq.1',{headers}),fetch(API+'sh_campaign_banners?select=title,title_bn,subtitle,subtitle_bn,desktop_url,mobile_url,target_url,cta_text,cta_bn,status,sort_order,starts_at,expires_at&status=eq.published&order=sort_order.asc&limit=20',{headers})]);if(!s.ok||!b.ok)throw Error('Campaign request failed');const cfg=(await s.json())[0]||{};if(!cfg.enabled)return;const now=Date.now();slides=(await b.json()).filter(x=>(validImage(x.desktop_url)||validImage(x.mobile_url))&&(!x.starts_at||new Date(x.starts_at).getTime()<=now)&&(!x.expires_at||new Date(x.expires_at).getTime()>now));if(!slides.length)return;interval=Math.max(3000,Math.min(30000,Number(cfg.interval_ms)||6000));autoplay=cfg.autoplay!==false;render();}catch(e){console.warn('Optional campaign banner unavailable:',e.message);}}
document.addEventListener('visibilitychange',()=>document.hidden?stop():play());load();
})();
