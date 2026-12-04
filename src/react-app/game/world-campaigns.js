const hub = 'https://balagan.live';
let inventory, inventoryUntil=0;
const images=new Map();

export async function activeCampaigns() {
 if(Date.now()>inventoryUntil || !inventory){
  inventoryUntil=Date.now()+30_000;
  inventory=fetch(hub+'/api/sponsors/feed?scope=game')
   .then(response=>{if(!response.ok)throw Error('Ad feed unavailable');return response.json();})
   .then(({rows})=>(rows??[]).filter(row=>row.count>0 && /^https:\/\//i.test(row.link)))
   .catch(()=>{inventoryUntil=0;return [];});
 }
 return (await inventory).filter(row=>!row.ends || row.ends*1000>Date.now());
}

export function drawCampaigns(rows,count) {
 const pool=[...rows],picked=[];
 while(pool.length && picked.length<count){
  const weight=row=>Math.max(1,Number(row.weight)||1);
  let roll=Math.random()*pool.reduce((total,row)=>total+weight(row),0);
  const position=pool.findIndex(row=>(roll-=weight(row))<0);
  picked.push(pool.splice(Math.max(0,position),1)[0]);
 }
 return picked;
}

export function campaignImage(row) {
 if(!images.has(row.id)){
  if(images.size>=24)images.delete(images.keys().next().value);
  const task=(async()=>{
   const image=new Image();
   image.crossOrigin='anonymous';
   image.src=hub+'/api/sponsors/media?id='+encodeURIComponent(row.id)+'&n=0';
   await image.decode();
   const small=document.createElement('canvas');
   const scale=Math.min(1,384/Math.max(image.width,image.height));
   small.width=Math.max(1,Math.round(image.width*scale));
   small.height=Math.max(1,Math.round(image.height*scale));
   small.getContext('2d').drawImage(image,0,0,small.width,small.height);
   const preview=new Image();
   preview.src=small.toDataURL('image/webp',.65);
   await preview.decode();
   return preview;
  })().catch(()=>{images.delete(row.id);return null;});
  images.set(row.id,task);
 }
 return images.get(row.id);
}
