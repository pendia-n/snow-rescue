import ts from 'typescript';
import {mkdtemp,readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'snow-reward-'));
async function compile(source,target){await mkdir(target,{recursive:true});for(const name of await readdir(source)){if(!/\.(ts|js)$/.test(name))continue;let text=await readFile(join(source,name),'utf8');text=ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/from (["'])(\.\/[^"']+)\1/g,(_,q,p)=>'from '+q+p.replace(/\.(ts|js)$/,'')+'.mjs'+q);await writeFile(join(target,name.replace(/\.(ts|js)$/,'.mjs')),text);}}
await compile(resolve('src/react-app/game'),dir);
const {World}=await import(join(dir,'world.mjs'));
const world=Object.create(World.prototype);
Object.assign(world,{challenge:{id:'test',count:9,seed:1},replay:[1600],level:{checkpoints:[{lit:true,x:10,y:20}],icicles:[],width:1000,height:500},player:{},touch:{},keys:new Set(),runRevives:1,particles:[],playTime:1,pushHud(){}});
world.returnToLantern();
assert.ok(world.challenge,'Revive must preserve the reward run');
assert.ok(world.replay.length,'Revive must retain verification history');
assert.doesNotThrow(()=>World.verifyRidge(123,0,[]),'Server verifier must initialize a complete simulation');
console.log('PASS: revive preserves reward tracking; server replay initializes');
assert.doesNotThrow(()=>World.verifyRidge(123,0,[1600]),'Server replay must simulate movement without missing state');
let worker=await readFile('src/worker/streak.js','utf8');
worker=worker.replace("import {DurableObject} from 'cloudflare:workers';","class DurableObject {}")
 .replace("import {gameAuth,gameUser} from './auth.js';",'')
 .replace("import {World} from '../react-app/game/world.ts';",'const World=globalThis.rewardVerifier;');
globalThis.rewardVerifier={verifyRidge:()=>({coins:12})};
await writeFile(join(dir,'streak.mjs'),worker);
const {Streak}=await import(join(dir,'streak.mjs'));
let run={id:'run',count:9,rewardVersion:2,seed:123,at:Date.now()-10000};
const grants=new Map();let fail=true;
const streak=new Streak();streak.ctx={blockConcurrencyWhile:fn=>fn(),storage:{get:async()=>run,put:async(_,next)=>run=next}};
streak.env={DB:{prepare:()=>({bind:(id,user)=>({run:async()=>{if(fail){fail=false;throw Error('temporary DB failure')}grants.set(id,{user,amount:2});}})})}};
const request=()=>new Request('https://streak/run',{method:'POST',body:JSON.stringify({path:'clear',user:'user',body:{id:'run',count:9,inputs:[1600]}})});
await assert.rejects(streak.fetch(request()));
assert.equal(run.count,10);
assert.equal((await streak.fetch(request())).status,200);
assert.equal((await streak.fetch(request())).status,200);
assert.equal(grants.size,1);
assert.equal([...grants.values()][0].amount,2);
console.log('PASS: tenth clear grants 2 tokens exactly once, including retry after DB failure');
