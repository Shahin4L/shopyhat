export function setupCookieStudio({db,roleCan,notify}){
 const $=id=>document.getElementById(id);
 function mount(){
 if(!roleCan('owner','manager')||$('cookieStudioTab'))return;
 const btn=document.createElement('button');btn.id='cookieStudioTab';btn.className='btn';btn.dataset.page='cookie-studio';btn.textContent='Cookie & Privacy';$('nav').append(btn);
 const panel=document.createElement('div');panel.id='page-cookie-studio';panel.className='panel hidden';
 panel.innerHTML='<h2>Cookie & Privacy Studio</h2><p class="muted">Essential storage is always allowed. Optional analytics and marketing require customer consent.</p><form id="cookieStudioForm"><label><input type="checkbox" name="enabled" style="width:auto"> Show cookie notice when no consent exists</label><label>Consent validity (days)<input name="retention_days" type="number" min="1" max="365" required></label><label>English message<textarea name="notice_en" required minlength="20"></textarea></label><label>বাংলা message<textarea name="notice_bn" required minlength="20"></textarea></label><label>Privacy policy link<input name="policy_link" required></label><button class="btn primary" type="submit">Save cookie settings</button></form><p id="cookieStudioMsg" class="msg" role="status"></p>';
 $('nav').after(panel);btn.onclick=()=>{window.SHOPYHAT_SHOW_PAGE('cookie-studio');reload()};
 $('cookieStudioForm').onsubmit=async e=>{
 e.preventDefault();const f=e.target.elements;
 const policy_link=f.policy_link.value.trim();
 if(!(/^[#\/][a-zA-Z0-9_/?=&%.-]*$/.test(policy_link)||/^https:\/\/[^\s]+$/.test(policy_link)))return notify('cookieStudioMsg','Policy link must be internal or HTTPS.',true);
 const value={enabled:f.enabled.checked,retention_days:Number(f.retention_days.value),notice_en:f.notice_en.value.trim(),notice_bn:f.notice_bn.value.trim(),policy_link,updated_at:new Date().toISOString()};
 const {error}=await db.from('sh_cookie_preferences_settings').update(value).eq('id',1);
 if(error)return notify('cookieStudioMsg',error.message,true);notify('cookieStudioMsg','Cookie preferences published successfully.');
 };
 }
 async function reload(){const form=$('cookieStudioForm');if(!form)return;
 const {data,error}=await db.from('sh_cookie_preferences_settings').select('*').eq('id',1).single();
 if(error)return notify('cookieStudioMsg',error.message,true);
 for(const key of ['enabled','retention_days','notice_en','notice_bn','policy_link']){if(key==='enabled')form.elements[key].checked=data[key];else form.elements[key].value=data[key]??''}
 }
 return{mount,reload};
}