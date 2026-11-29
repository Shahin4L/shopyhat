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
function advance(n){if(!slides.length)return;index=(n+slides.length)%slides.length;root.querySelectorAll('.sh-strip-slide').forEach((s,i)=>{const on=i===index;s.classList.toggle('is-current',on);s.setAttribute('aria-hidden',on?'false':'true');s.querySelectorAll('a,button').forEach(a=>a.tabIndex=on?0:-1);});root.querySelectorAll('[data-campaign-dot]').forEach((d,i)=>d.setAttribute('aria-current',String(i===index)));const c=root.querySelector('.sh-strip-count');if(c)c.textContent=(index+1)+' / '+slides.length;}
function play(){stop();if(autoplay&&slides.length>1&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)timer=setInterval(()=>advance(index+1),interval);}
async function copyCode(code,button){try{await navigator.clipboard.writeText(code);button.textContent=lang()?'কপি হয়েছে ✓':'Copied ✓';setTimeout(()=>button.textContent=code+'  ⧉',2000);}catch(e){button.textContent=lang()?'কপি করা যায়নি: '+code:'Copy unavailable: '+code;}}
function render(){
 const shell=make('div','sh-strip-shell'),view=make('div','sh-strip-viewport');view.setAttribute('aria-roledescription','carousel');view.setAttribute('aria-label','SHOPYHAT campaign offers');
 slides.forEach((b,i)=>{
  const smart=b.presentation==='split';
  const destination=uuid(b.id)&&(!b.target_url||b.target_url==='#shop'||b.product_rule!=='all')?'#campaign/'+b.id:(allowLink(b.target_url)?b.target_url:'#shop');
  const hasArt=validImage(b.desktop_url)||validImage(b.mobile_url);
  const slide=make('div','sh-strip-slide'+(smart?' sh-strip-smart'+(hasArt?' sh-strip-overlay':''):' sh-strip-artwork'));
  const title=clean(lang()?b.title_bn||b.title:b.title);
  if(smart&&['auto','manual'].includes(b.color_theme?.mode)){const keys=['bg','accent','text','sub','cta','ink'];for(const [device,p] of [['desktop',b.color_theme?.desktop],['mobile',b.color_theme?.mobile]]){if(!p||!keys.every(k=>/^#[0-9a-f]{6}$/i.test(p[k]||'')))continue;slide.classList.add('sh-theme-'+device);for(const k of keys)slide.style.setProperty('--sh-'+device+'-'+k,p[k])}}
  if(smart){
    const headline=clean(lang()?b.discount_headline_bn||b.discount_headline:b.discount_headline).trim();
    const context=clean(lang()?b.subtitle_bn||b.subtitle:b.subtitle).trim();
    if(headline)slide.append(make('strong','sh-strip-offer',headline));
    if(b.show_title!==false||context){
      const copy=make('div','sh-strip-copy');
      if(b.show_title!==false&&title)copy.append(make('strong','sh-strip-title',title));
      if(context)copy.append(make('span','sh-strip-context',context));
      if(copy.childElementCount)slide.append(copy);
    }
    if(validImage(b.desktop_url)||validImage(b.mobile_url)){
      const pic=make('picture','sh-strip-thumb');
      if(validImage(b.mobile_url)){const src=make('source');src.media='(max-width:700px)';src.srcset=b.mobile_url;pic.append(src);}
      const image=make('img');image.src=validImage(b.desktop_url)?b.desktop_url:b.mobile_url;image.alt='';image.loading=i===0?'eager':'lazy';image.onerror=()=>{if(!validImage(b.desktop_url)||image.src===b.desktop_url){pic.remove();slide.classList.remove('sh-strip-overlay')}else{pic.querySelector('source')?.remove();image.src=b.desktop_url}};pic.append(image);slide.prepend(pic);
    }
    const actions=make('div','sh-strip-actions');
    if(/^[A-Z0-9_-]{3,32}$/.test(b.promo_code||'')){const c=make('button','sh-strip-code',b.promo_code+'  ⧉');c.type='button';c.title=lang()?'প্রমো কোড কপি করুন':'Copy promo code';c.setAttribute('aria-label','Copy promo code '+b.promo_code);c.onclick=()=>copyCode(b.promo_code,c);actions.append(c);}
    const cta=make('a','sh-strip-cta',(lang()?b.cta_bn||b.cta_text:b.cta_text)||(lang()?'কিনুন':'Shop now'));cta.href=destination;cta.setAttribute('aria-label',cta.textContent+' — '+title);if(destination.startsWith('https://')){cta.target='_blank';cta.rel='noopener noreferrer';}actions.append(cta);slide.append(actions);
  }else{
    const a=make('a','sh-strip-artlink');a.href=destination;a.setAttribute('aria-label',title);if(destination.startsWith('https://')){a.target='_blank';a.rel='noopener noreferrer';}
    const picture=make('picture');if(validImage(b.mobile_url)){const src=make('source');src.media='(max-width:700px)';src.srcset=b.mobile_url;picture.append(src);}const img=make('img');img.src=b.desktop_url||b.mobile_url;img.alt=title;img.loading=i===0?'eager':'lazy';picture.append(img);a.append(picture);slide.append(a);
  }
  view.append(slide);
 });
 shell.append(view);
 if(slides.length>1){const controls=make('div','sh-strip-controls'),prev=make('button',null,'‹'),count=make('span','sh-strip-count'),next=make('button',null,'›'),dots=make('div','sh-strip-dots');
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
  const [s,b]=await Promise.all([fetch(API+'sh_campaign_settings?select=enabled,autoplay,interval_ms&id=eq.1',{headers,cache:'no-store'}),fetch(API+'sh_campaign_banners?select=id,title,title_bn,subtitle,subtitle_bn,desktop_url,mobile_url,target_url,cta_text,cta_bn,presentation,promo_code,product_rule,discount_headline,discount_headline_bn,color_theme,show_title,status,sort_order,starts_at,expires_at&status=eq.published&order=sort_order.asc&limit=30',{headers,cache:'no-store'})]);
  if(!s.ok||!b.ok)throw Error('Campaign service unavailable');
  const config=(await s.json())[0]||{};if(!config.enabled){root.hidden=true;return;}
  const now=Date.now();slides=(await b.json()).filter(x=>(x.presentation==='split'||validImage(x.desktop_url)||validImage(x.mobile_url))&&(!x.starts_at||new Date(x.starts_at).getTime()<=now)&&(!x.expires_at||new Date(x.expires_at).getTime()>now));
  if(!slides.length){root.hidden=true;return;}interval=Math.max(3000,Math.min(30000,Number(config.interval_ms)||6000));autoplay=config.autoplay!==false;render();
 }catch(e){console.warn('Optional campaign content unavailable:',e.message);}
}
document.addEventListener('visibilitychange',()=>document.hidden?stop():play());
let renderedLanguage=lang();
window.addEventListener('shopyhat:languagechange',()=>{const next=lang();if(next===renderedLanguage)return;renderedLanguage=next;if(slides.length)render()});
load();
})();
