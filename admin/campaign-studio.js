export function setupCampaignStudio({db,roleCan,notify}){
 const $=id=>document.getElementById(id);
 let rows=[],edit=null;
 function msg(t,e=false){notify('campaignMessage',t,e)}
 function mount(){
  if(!roleCan('owner','manager')||$('campaignStudioTab'))return;
  const tab=document.createElement('button');tab.id='campaignStudioTab';tab.className='btn';tab.dataset.page='campaign-studio';tab.textContent='Campaign Banners';$('nav').append(tab);
  const p=document.createElement('div');p.id='page-campaign-studio';p.className='panel hidden';
  p.innerHTML='<h2>Campaign Banner Studio</h2><p class="muted">For a banner to appear, both the individual campaign must be Published and the storefront master switch must be ON. Display location: below Cash on Delivery / Delivery Information, before Explore Collection.</p><section class="media-section"><label><input id="campaignEnabled" type="checkbox" style="width:auto"> Show promotional banners on storefront</label><label><input id="campaignAutoplay" type="checkbox" style="width:auto"> Auto rotate multiple banners</label><label>Rotation interval (seconds)<input id="campaignInterval" type="number" min="3" max="30"></label><div class="tools"><button class="btn primary" type="button" id="campaignSaveSettings">Save display settings</button><button class="btn" type="button" id="campaignReload">Refresh</button></div></section><div class="topline"><h3>Campaigns</h3><button id="campaignNew" class="btn primary" type="button">+ New banner</button></div><div id="campaignList"></div><section class="media-section hidden" id="campaignEditor"><h3 id="campaignEditorTitle">New banner</h3><form id="campaignForm"><div class="fieldrow"><label>Headline EN *<input name="title" maxlength="150" required></label><label>Headline BN<input name="title_bn" maxlength="150"></label><label>Subtitle EN<input name="subtitle" maxlength="250"></label><label>Subtitle BN<input name="subtitle_bn" maxlength="250"></label><label>Desktop image URL<input name="desktop_url" type="url"></label><label>Mobile image URL<input name="mobile_url" type="url"></label><label>Upload desktop image<input name="desktop_file" type="file" accept="image/jpeg,image/png,image/webp,image/avif"></label><label>Upload mobile image<input name="mobile_file" type="file" accept="image/jpeg,image/png,image/webp,image/avif"></label><label>CTA link<input name="target_url" value="#shop" required></label><label>CTA EN<input name="cta_text" value="Shop now"></label><label>CTA BN<input name="cta_bn" value="এখনই কিনুন"></label><label>Sort order<input name="sort_order" type="number" min="0" max="9999" value="100"></label><label>Starts at (local)<input name="starts_at" type="datetime-local"></label><label>Expires at (local)<input name="expires_at" type="datetime-local"></label></div><div class="tools"><button type="submit" class="btn primary" id="campaignSave">Save draft</button><button class="btn" id="campaignClose" type="button">Close</button></div></form></section><p class="msg" role="status" id="campaignMessage"></p>';
  $('nav').after(p);
  tab.onclick=()=>{window.SHOPYHAT_SHOW_PAGE('campaign-studio');reload()};
  $('campaignReload').onclick=reload;$('campaignNew').onclick=()=>editor(null);
  $('campaignClose').onclick=()=>$('campaignEditor').classList.add('hidden');
  $('campaignSaveSettings').onclick=async()=>{
   const interval_ms=Number($('campaignInterval').value)*1000;
   if(interval_ms<3000||interval_ms>30000)return msg('Interval must be 3–30 seconds.',true);
   const {data,error}=await db.from('sh_campaign_settings').update({enabled:$('campaignEnabled').checked,autoplay:$('campaignAutoplay').checked,interval_ms,updated_at:new Date().toISOString()}).eq('id',1).select('enabled,autoplay,interval_ms').single();
   if(error||!data)return msg('Display settings were not saved: '+(error?.message||'No editable settings record'),true);
   await reload();msg(data.enabled?'Promotional banners are enabled. Published banners should appear below the delivery promises.':'Promotional banners are disabled. Published campaigns will remain hidden.');
  };
  $('campaignForm').onsubmit=save;
  $('campaignList').onclick=async e=>{
   const btn=e.target.closest('[data-caction]');if(!btn)return;
   const x=rows.find(y=>y.id===btn.dataset.id);if(!x)return;
   if(btn.dataset.caction==='edit')return editor(x);
   const status=x.status==='published'?'paused':'published';
   if(status==='published'&&!x.desktop_url)return msg('Add a desktop image before publishing.',true);
   if(!confirm((status==='published'?'Publish':'Unpublish')+' this banner?'))return;
   const {error}=await db.from('sh_campaign_banners').update({status,updated_at:new Date().toISOString()}).eq('id',x.id);
   if(error)return msg(error.message,true);await reload();msg('Banner '+status+'.');
  };
 }
 function editor(x){
  edit=x?.id||null;const f=$('campaignForm');f.reset();
  for(const n of ['title','title_bn','subtitle','subtitle_bn','desktop_url','mobile_url','target_url','cta_text','cta_bn','sort_order'])if(x)f.elements[n].value=x[n]??'';
  for(const n of ['starts_at','expires_at'])f.elements[n].value=x?.[n]?new Date(new Date(x[n]).getTime()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16):'';
  $('campaignEditorTitle').textContent=x?'Edit banner':'New banner';
  $('campaignEditor').classList.remove('hidden');$('campaignEditor').scrollIntoView({block:'nearest'});
 }
 async function upload(file){
  if(!file)return '';
  const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'};
  if(!types[file.type]||file.size>5242880)throw Error('Use JPEG/PNG/WebP/AVIF image up to 5 MB.');
  const path='campaign/'+crypto.randomUUID()+'.'+types[file.type];
  const {error}=await db.storage.from('shopyhat-campaign-banners').upload(path,file,{contentType:file.type,upsert:false});
  if(error)throw error;return db.storage.from('shopyhat-campaign-banners').getPublicUrl(path).data.publicUrl;
 }
 async function save(e){
  e.preventDefault();const f=e.currentTarget.elements,b=$('campaignSave');b.disabled=true;
  try{
   const target_url=f.target_url.value.trim();
   if(!(/^[#\/][a-zA-Z0-9_/?=&%.-]*$/.test(target_url)||/^https:\/\/[^\s]+$/.test(target_url)))throw Error('Use a safe internal path or HTTPS CTA.');
   if(f.starts_at.value&&f.expires_at.value&&new Date(f.starts_at.value)>=new Date(f.expires_at.value))throw Error('Expiry must follow start.');
   const desktop_url=await upload(f.desktop_file.files[0])||f.desktop_url.value.trim(),mobile_url=await upload(f.mobile_file.files[0])||f.mobile_url.value.trim();
   if([desktop_url,mobile_url].some(u=>u&&!/^https:\/\/[^\s]+$/.test(u)))throw Error('Image URL must use HTTPS.');
   const payload={title:f.title.value.trim(),title_bn:f.title_bn.value.trim(),subtitle:f.subtitle.value.trim(),subtitle_bn:f.subtitle_bn.value.trim(),desktop_url,mobile_url,target_url,cta_text:f.cta_text.value.trim()||'Shop now',cta_bn:f.cta_bn.value.trim()||'এখনই কিনুন',sort_order:Number(f.sort_order.value)||0,starts_at:f.starts_at.value?new Date(f.starts_at.value).toISOString():null,expires_at:f.expires_at.value?new Date(f.expires_at.value).toISOString():null,updated_at:new Date().toISOString()};
   const q=edit?db.from('sh_campaign_banners').update(payload).eq('id',edit):db.from('sh_campaign_banners').insert({...payload,status:'draft'});
   const {error}=await q;if(error)throw error;$('campaignEditor').classList.add('hidden');await reload();msg('Banner saved. Publish separately when ready.');
  }catch(err){msg(err.message,true)}finally{b.disabled=false}
 }
 async function reload(){
  if(!$('campaignList'))return;
  const [a,b]=await Promise.all([db.from('sh_campaign_settings').select('*').eq('id',1).single(),db.from('sh_campaign_banners').select('*').order('sort_order').limit(200)]);
  if(a.error||b.error)return msg((a.error||b.error).message,true);
  $('campaignEnabled').checked=a.data.enabled;$('campaignAutoplay').checked=a.data.autoplay;$('campaignInterval').value=a.data.interval_ms/1000;rows=b.data||[];
  const host=$('campaignList');host.replaceChildren();
  if(!rows.length){host.textContent='No banners yet. Add a new draft.';return}
  for(const x of rows){
   const div=document.createElement('div');div.className='media-section';
   const title=document.createElement('strong');title.textContent=x.title;
   const line=document.createElement('p');line.className='muted';line.textContent='Status: '+x.status+' · Order: '+x.sort_order+' · Starts: '+(x.starts_at||'Any')+' · Ends: '+(x.expires_at||'Any');
   const editButton=document.createElement('button');editButton.className='btn small';editButton.dataset.caction='edit';editButton.dataset.id=x.id;editButton.textContent='Edit';
   const toggle=document.createElement('button');toggle.className='btn small';toggle.dataset.caction='toggle';toggle.dataset.id=x.id;toggle.textContent=x.status==='published'?'Unpublish':'Publish';
   const group=document.createElement('div');group.className='tools';group.append(editButton,toggle);div.append(title,line,group);host.append(div);
  }
 }
 return{mount,reload};
}