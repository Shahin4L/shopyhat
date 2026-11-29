/* Campaign-only palette generation; no network or DOM work in palette(). */
const clamp=n=>Math.min(255,Math.max(0,Math.round(n)));
const hex=rgb=>'#'+rgb.map(n=>clamp(n).toString(16).padStart(2,'0')).join('');
const parse=v=>/^#[0-9a-f]{6}$/i.test(v||'')?[1,3,5].map(i=>parseInt(v.slice(i,i+2),16)):null;
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const linear=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4};
const lum=v=>parse(v).map(linear).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
export function contrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
const white=[255,255,255],black=[0,0,0];
export function palette(seed,preference='balanced'){
 const rgb=parse(seed);if(!rgb)return null;
 const light=preference==='light'||(preference==='balanced'&&lum(seed)>.54);
 const bg=hex(mix(rgb,light?white:black,light?.89:.77));
 const text=light?'#151515':'#ffffff';
 const pick=(base,goal)=>{for(let i=0;i<=20;i++){const c=hex(mix(base,goal,i/20));if(contrast(c,bg)>=4.5)return c}return text};
 const accent=pick(rgb,light?black:white);
 const sub=pick(mix(rgb,light?black:white,.55),light?black:white);
 const cta=accent,ink=contrast(cta,'#ffffff')>=4.5?'#ffffff':'#000000';
 return {bg,accent,text,sub,cta,ink};
}
export function sourceColor(data){
 const bins=new Map();let count=0;
 for(let i=0;i+3<data.length;i+=4){
  if(data[i+3]<160)continue;const rgb=[data[i],data[i+1],data[i+2]],hi=Math.max(...rgb),lo=Math.min(...rgb),sat=hi? (hi-lo)/hi:0;
  const weight=(.45+sat*1.8)*(hi<25||lo>240?.25:1);const key=rgb.map(v=>v>>5).join(':');
  const b=bins.get(key)||{score:0,sum:[0,0,0],count:0};b.score+=weight;b.count++;rgb.forEach((v,j)=>b.sum[j]+=v);bins.set(key,b);count++;
 }
 if(!count)return null;const b=[...bins.values()].sort((a,b)=>b.score-a.score)[0];return hex(b.sum.map(v=>v/b.count));
}
export async function extractSeed(source){
 if(!source)return null;const local=typeof source!=='string';let url='';
 try{
  url=local?URL.createObjectURL(source):source;if(!local&&!/^https:\/\//i.test(url))return null;
  const image=new Image();if(!local)image.crossOrigin='anonymous';
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{image.onload=image.onerror=null;image.removeAttribute('src');reject(Error('Image analysis timeout'))},4000);image.onload=()=>{clearTimeout(timeout);resolve()};image.onerror=()=>{clearTimeout(timeout);reject(Error('Image unavailable or CORS restricted'))};image.src=url});
  const canvas=document.createElement('canvas');canvas.width=canvas.height=48;const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return null;ctx.drawImage(image,0,0,48,48);return sourceColor(ctx.getImageData(0,0,48,48).data);
 }catch{return null}finally{if(local&&url)URL.revokeObjectURL(url)}
}
