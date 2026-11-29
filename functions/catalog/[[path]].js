const BASE="https://xwfqgmgiunlxzvzoermn.supabase.co"+'/rest/v1/';
const KEY="sb_publishable_Tk-PzYsM3YxnDsjicnMdzQ_mQsREdkP";
const ROOT='https://shopyhat.pages.dev';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function rows(table,query){
 const result=[];
 for(let offset=0;;offset+=500){
 const r=await fetch(BASE+table+'?'+query+'&limit=500&offset='+offset,{headers:{apikey:KEY},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('Catalog unavailable');
 const a=await r.json();if(!Array.isArray(a))throw Error('Invalid catalog');result.push(...a);if(a.length<500)return result;
 }
}
const path=p=>'/catalog/'+p.id+'/';
const valid=p=>uuid.test(p.id)&&String(p.name||'').trim()&&Number(p.base_price)>0&&/^\d+$/.test(String(p.legacy_id))&&Number(p.legacy_id)>0;
const products=async()=> (await rows('sh_products','select=id,legacy_id,name,name_bn,description,description_bn,base_price,category_id,subcategory_id&status=eq.active&order=id.asc')).filter(valid);
const response=(body,status=200,type='text/html; charset=utf-8')=>new Response(body,{status,headers:{'Content-Type':type,'Cache-Control':status===200?'public, max-age=60, s-maxage=300':'no-store','X-Content-Type-Options':'nosniff'}});
function page(title,desc,url,body,schema,img=''){
return '<!doctype html><html lang="en-BD"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(desc.slice(0,155))+'"><link rel="canonical" href="'+esc(url)+'"><meta name="robots" content="index,follow,max-image-preview:large"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(desc.slice(0,155))+'"><meta property="og:url" content="'+esc(url)+'"><meta property="og:site_name" content="SHOPYHAT"><meta name="twitter:card" content="summary_large_image">'+(img?'<meta property="og:image" content="'+esc(img)+'"><meta name="twitter:image" content="'+esc(img)+'">':'')+'<script type="application/ld+json">'+JSON.stringify(schema).replace(/</g,'\\u003c')+'</script><style>body{margin:0;background:#fbfaf8;color:#222;font:16px/1.6 system-ui,sans-serif}header{background:#191817;padding:20px;color:white}header a{color:white}main{max-width:960px;margin:auto;padding:24px}img{max-width:100%;height:auto;max-height:520px;object-fit:contain}a{color:#93440b}.btn{display:inline-block;padding:12px 20px;background:#f47721;color:#171614;font-weight:bold;border-radius:5px}li{margin:12px 0}</style></head><body><header><a href="/">SHOPYHAT</a></header><main>'+body+'</main></body></html>';
}
export async function onRequestGet({request}){
try{
 const u=new URL(request.url),p=u.pathname;
 const all=await products();
 if(p==='/sitemap.xml')return response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['/','/catalog/',...all.map(path)].map(x=>'<url><loc>'+esc(ROOT+x)+'</loc></url>').join('')+'</urlset>',200,'application/xml; charset=utf-8');
 if(p==='/catalog'||p==='/catalog/'){
 const url=ROOT+'/catalog/';return response(page('SHOPYHAT Product Catalog','Explore current SHOPYHAT fashion products.',url,'<h1>Explore SHOPYHAT Products</h1><ul>'+all.map(x=>'<li><a href="'+path(x)+'">'+esc(x.name)+'</a> <span lang="bn">'+esc(x.name_bn)+'</span></li>').join('')+'</ul><a class="btn" href="/#shop">Shop collections</a>',{'@context':'https://schema.org','@type':'CollectionPage',name:'SHOPYHAT Product Catalog',url,mainEntity:{'@type':'ItemList',itemListElement:all.map((x,i)=>({'@type':'ListItem',position:i+1,url:ROOT+path(x),name:x.name}))}}));
 }
 const id=p.split('/')[2];const x=all.find(x=>x.id===id);if(!x)return response('Product not found',404,'text/plain; charset=utf-8');
 const images=await rows('sh_product_images','select=image_url&product_id=eq.'+id+'&order=sort_order.asc,id.asc');
 const img=images.map(i=>i.image_url).find(v=>typeof v==='string'&&v.startsWith("https://xwfqgmgiunlxzvzoermn.supabase.co/storage/v1/object/public/"))||'';
 const url=ROOT+path(x),desc=x.description||x.name;
 return response(page(x.name+' | SHOPYHAT',desc,url,'<nav><a href="/catalog/">Catalog</a></nav><h1>'+esc(x.name)+'</h1><p lang="bn">'+esc(x.name_bn)+'</p>'+(img?'<img src="'+esc(img)+'" alt="'+esc(x.name)+'" decoding="async">':'')+'<p>'+esc(desc)+'</p><p lang="bn">'+esc(x.description_bn)+'</p><p>See current price, stock and options in the store.</p><a class="btn" href="/#p/'+encodeURIComponent(x.legacy_id)+'">View product &amp; shop</a>',{'@context':'https://schema.org','@type':'Product',name:x.name,description:desc,url,sku:String(x.legacy_id),brand:{'@type':'Brand',name:'SHOPYHAT'},...(img?{image:[img]}:{})},img));
}catch{return response('Catalog temporarily unavailable. Please retry.',503,'text/plain; charset=utf-8')}
}
