import {DurableObject} from 'cloudflare:workers';
import {gameAuth,gameUser} from './auth.js';
import {World} from '../react-app/game/world.ts';
const json=(body,status=200)=>Response.json(body,{status});
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0]>>>1;
export class Streak extends DurableObject{
 async fetch(request){return this.ctx.blockConcurrencyWhile(async()=>{
  const {path,user,body}=await request.json();let run=await this.ctx.storage.get('run');
  if(path==='start'){run={id:crypto.randomUUID(),count:0,rewardVersion:2,seed:seed(),at:Date.now()};await this.ctx.storage.put('run',run);return json(run)}
  if(!run||run.rewardVersion!==2||body.id!==run.id)return json({error:'This reward run is no longer active.'},409);
  if(path==='continuation'){
   if(body.count!==run.count)return json({},409);
   run.paidContinuation=true;await this.ctx.storage.put('run',run);return json({ok:true});
  }
  const award = async () => {
   if(run.count>0 && run.count%10===0){
    await this.env.DB.prepare('INSERT OR IGNORE INTO token_grants(id,user_id,amount,expires_at,created_at) VALUES(?,?,2,NULL,unixepoch())')
     .bind('snow-checkpoint:'+run.id+':'+run.count,user).run();
   }
  };
  if(body.count===run.count-1){await award();return json(run);}
  const inputs=body.inputs;
  if(body.count!==run.count||!Array.isArray(inputs)||inputs.length>36000||inputs.length>(Date.now()-run.at+1000)*.06||!inputs.every(m=>Number.isSafeInteger(m)&&(m===-1||m===-2||(m>=0&&m<=3207&&(m&8)===0))))return json({},409);
  const verified=World.verifyRidge(run.seed,run.count,inputs,run.coins??0,run.paidContinuation??false);
  if(!verified)return json({error:'The ridge replay could not be verified.'},409);
  run={...run,count:run.count+1,coins:verified.coins,paidContinuation:false,seed:seed(),at:Date.now()};
  await this.ctx.storage.put('run',run);
  await award();
  return json(run);
 })}
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(path==='/api/health')return json({game:'Snow Rescue',status:'ok'});
 const auth=await gameAuth(req,env,'snow-rescue');if(auth)return auth;
 if(!['/api/streak/start','/api/streak/clear','/api/continue'].includes(path))return env.ASSETS.fetch(req);
 if(req.method!=='POST'||req.headers.get('Origin')!==new URL(req.url).origin)return json({},403);
 const user=await gameUser(req,env,'snow-rescue');if(!user)return json({},401);
 if(Number(req.headers.get('Content-Length')||0)>200000)return json({},413);
 if(path==='/api/continue'){
  const {id,challenge}=await req.json();
  if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))return json({error:'Invalid continuation.'},400);
  const payment=await env.BALAGAN_WALLET.fetch('https://wallet/entry',{method:'POST',body:JSON.stringify({userId:user.id,game:'snow-rescue-continue',runId:id})});
  if(payment.status===402)return json({error:'You need 3 Balagan tokens.'},402);
  if(!payment.ok)return json({error:'Wallet unavailable. Retry to recover this continuation.'},503);
  if(challenge){
   const recorded=await env.STREAK.get(env.STREAK.idFromName(user.id)).fetch('https://streak/run',{method:'POST',body:JSON.stringify({path:'continuation',user:user.id,body:challenge})});
   if(!recorded.ok)return json({error:'Payment recorded; retry to restore this continuation.'},409);
  }
  return json({continued:true});
 }
 return env.STREAK.get(env.STREAK.idFromName(user.id)).fetch('https://streak/run',{method:'POST',body:JSON.stringify({path:path.split('/').pop(),user:user.id,body:await req.json()})});
}};
