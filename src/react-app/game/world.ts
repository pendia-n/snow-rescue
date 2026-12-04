// @ts-ignore Browser helper shared with the other Balagan games.
import {activeCampaigns,campaignImage,drawCampaigns} from './world-campaigns.js';
import { Sfx } from "./audio";
import { drawWorld } from "./draw";
import { generateLevel } from "./generate";
import { approach, clamp, mulberry32 } from "./rng";
import { loadSave, writeSave, type Save } from "./storage";
import {
  PLAYER_H,
  PLAYER_W,
  RIDGES,
  VIEW_H,
  VIEW_W,
  type Actions,
  type Hud,
  type Icicle,
  type Level,
  type Mode,
  type Particle,
  type Player,
  type Solid,
} from "./types";

const MAX_RUN = 156;
const ACCEL = 1500;
const AIR_ACCEL = 980;
const FRICTION = 1700;
const AIR_DRAG = 200;
const GRAV_UP = 1080;
const GRAV_DOWN = 2140;
const APEX_GRAV = 480;
const JUMP = -392;
const DOUBLE = -336;
const TERMINAL = 520;
const COYOTE = 0.11;
const BUFFER = 0.13;
const STEP = 1 / 60;

const RESET_COST = 10;
type Snowball = { x: number; y: number; vx: number; vy: number; radius: number; age: number };

type Box = { x: number; y: number; w: number; h: number };

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function xOverlap(a: Box, b: Box, inset = 0) {
  return a.x + inset < b.x + b.w && a.x + a.w - inset > b.x;
}

export class World {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  level: Level;
  player: Player;
  mode: Mode = "menu";
  ridge = 0;
  time = 0;
  playTime = 0;
  camX = 0;
  camY = 0;
  trauma = 0;
  flash = 0;
  particles: Particle[] = [];
  snowballs: Snowball[] = [];
  wind = 0;
  private weather=mulberry32(1);
  challenge: {id:string;count:number;seed:number}|null=null;
  replay:number[]=[];
  resultNote = "";
  private replaying = false;
  private firstRidge = 0;
  private runRescues = 0;
  private runRevives = 0;
  private extraRevive = false;
  private boughtContinuation = false;
  private continuationId: string | null = null;
  private buyingContinuation = false;
  private carriedCoins = 0;
  private roundNumber = 1;
  private airplaneEligibleAt = 12;
  private airplaneHeld = false;
  private airplanePending = false;
  airplane: Box | null = null;
  ads: {x:number;image:HTMLImageElement;expires:number}[] = [];
  private adGeneration = 0;

  private async prepareAds(generation:number){
    const rows=await activeCampaigns();
    if(generation!==this.adGeneration||!rows.length)return;
    const count=Math.min(rows.length,Math.random()<.5?1:2);
    const picks=drawCampaigns(rows,count);
    const nearStart=Math.random()<.5;
    const images=await Promise.all(picks.map(campaignImage));
    if(generation!==this.adGeneration)return;
    const origin=nearStart?this.level.spawn.x+75:this.level.flag.x-130;
    this.ads=images.flatMap((image:HTMLImageElement|null,index:number)=>image?[{image,x:origin+index*68,expires:(picks[index].ends??0)*1000}]:[]);
  }

  private collectRidgeCoins() {
    this.carriedCoins += this.level.coins.filter(coin => coin.taken).length;
  }

  private resetRun(index: number) {
    this.firstRidge = index;
    this.roundNumber = 1;
    this.airplaneEligibleAt = 12;
    this.airplaneHeld = this.airplanePending = false;
    this.runRescues = 0;
    this.runRevives = 0;
    this.carriedCoins = 0;
    this.spentCoins = 0;
    this.challenge = null;
    this.replay = [];
  }

  startChallenge(info: { id: string; count: number; seed: number }) {
    if (this.challenge?.id === info.id) {
      if (info.count <= this.runRescues) return;
      this.collectRidgeCoins();
    } else {
      this.resetRun(0);
    }
    this.runRescues = info.count;
    this.roundNumber = info.count+1;
    this.challenge = info;
    this.replay = [];
    this.sfx.unlock();
    this.loadRidge(info.count % RIDGES.length, true, info.seed);
    this.mode = "play";
    this.pushHud();
  }
  static verifyRidge(seed:number,count:number,inputs:number[],coins=0,paid=false){
    const w=Object.create(World.prototype) as World;
    Object.assign(w,{save:loadSave(),keys:new Set(),touch:{},particles:[],reducedMotion:true,
      sfx:new Sfx(),mode:'play',replaying:true,challenge:null,flash:0,trauma:0,
      carriedCoins:coins,spentCoins:0,runRevives:0,extraRevive:false,boughtContinuation:false,
      onHud:()=>{},time:0,hudDirty:false,airplaneHeld:false,adGeneration:0});
    w.sfx.setMuted(true);
    w.runRescues=count;
    w.roundNumber=count+1;
    w.loadRidge(count % RIDGES.length, true, seed);
    for(const mask of inputs){
      if(mask<0){
        if(w.mode!=='dead')return false;
        if(mask===-1){
          if(w.runRevives>=w.reviveAllowance||w.coinBalance()<w.reviveCost)return false;
          w.spentCoins+=w.reviveCost;w.runRevives++;
        }else if(mask===-2&&paid&&w.runRevives>=2&&!w.boughtContinuation){
          w.boughtContinuation=w.extraRevive=true;
        }else return false;
        w.returnToLantern();continue;
      }
      if(w.mode!=='play')return false;
      const actions={moveX:((mask>>4)-100)/100,moveY:mask&1?1:0,jumpHeld:Boolean(mask&2),jumpPressed:Boolean(mask&4)};
      w.simulate(STEP,actions);
    }
    return w.mode==='clear'?{coins:w.coinBalance()}:false;
  }
  private spentCoins = 0;
  private nextStorm = 9;
  private stormEnds = 0;
  private gust = 0;
  private nextBall = 12;
  save: Save;
  sfx = new Sfx();
  reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  touch = { left: false, right: false, jump: false, down: false, jumpEdge: false };
  private keys = new Set<string>();
  private prevJump = false;
  private acc = 0;
  private onHud: (hud: Hud) => void;
  private lastHud = 0;
  private hudDirty = true;
  private alive = true;
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;
  private onResize: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, onHud: (hud: Hud) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    this.ctx = ctx;
    this.onHud = onHud;
    this.save = loadSave();
    this.sfx.setMuted(this.save.muted);
    this.level = generateLevel(0, this.save.seeds[0]!);
    this.player = this.makePlayer(this.level.spawn.x, this.level.spawn.y);
    this.seedSnow();
    this.fit();
    this.resetCamera();

    this.onKeyDown = (e) => {
      if (GAME_KEYS.has(e.code) && (this.mode === "play" || this.mode === "pause")) {
        e.preventDefault();
      }
      if ((e.code === "Escape" || e.code === "KeyP") && !e.repeat) {
        if (this.mode === "play") this.pause();
        else if (this.mode === "pause") this.resume();
        return;
      }
      if (this.mode === "play" && JUMP_KEYS.has(e.code) && !e.repeat) this.touch.jumpEdge = true;
      this.keys.add(e.code);
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => {
      this.clearInput();
      if (document.hidden) this.pause();
    };
    this.onResize = new ResizeObserver(() => this.fit());
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onBlur);
    this.onResize.observe(canvas.parentElement ?? canvas);
    this.pushHud();
  }

  destroy() {
    this.alive = false;
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onBlur);
    this.onResize.disconnect();
    this.sfx.destroy();
  }

  fit() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const scale = Math.min(rect.width / VIEW_W, rect.height / VIEW_H);
    const cssW = Math.max(1, Math.floor(VIEW_W * scale));
    const cssH = Math.max(1, Math.floor(VIEW_H * scale));
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    const resolution = Math.max(1, Math.min(2.5, scale * (window.devicePixelRatio || 1)));
    this.canvas.width = Math.floor(VIEW_W * resolution);
    this.canvas.height = Math.floor(VIEW_H * resolution);
    this.ctx.setTransform(this.canvas.width / VIEW_W, 0, 0, this.canvas.height / VIEW_H, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  setTouch(partial: Partial<World["touch"]>) {
    Object.assign(this.touch, partial);
  }

  private clearInput() {
    this.keys.clear();
    this.setTouch({ left: false, right: false, jump: false, down: false, jumpEdge: false });
    this.prevJump = false;
  }

  toggleMute() {
    this.save.muted = !this.save.muted;
    this.sfx.setMuted(this.save.muted);
    writeSave(this.save);
    this.hudDirty = true;
    return this.save.muted;
  }

  begin(index = this.ridge) {
    this.resetRun(index);
    this.sfx.unlock();
    this.loadRidge(index, true);
    this.mode = "play";
    this.pushHud();
  }

  openSelect() {
    this.challenge=null;
    this.sfx.unlock();
    this.mode = "select";
    this.hudDirty = true;
  }

  openMenu() {
    if(this.buyingContinuation)return;
    this.challenge=null;
    this.mode = "menu";
    this.hudDirty = true;
  }

  resume() {
    if (this.mode === "pause") this.mode = "play";
    this.hudDirty = true;
  }

  pause() {
    if (this.mode === "play") {
      this.mode = "pause";
      this.clearInput();
    }
    this.hudDirty = true;
  }

  get reviveCost() { return this.level.volcano ? 20 : RESET_COST; }

  private get reviveAllowance(){return 2+Number(this.extraRevive);}

  async continueWithTokens(){
    if(this.mode!=='dead'||this.runRevives<2||this.boughtContinuation||this.buyingContinuation)return;
    const id=this.continuationId??=crypto.randomUUID();
    this.buyingContinuation=true;
    try{
      const response=await fetch('/api/continue',{method:'POST',body:JSON.stringify({id,challenge:this.challenge})});
      if(!response.ok){
        const body=await response.json().catch(()=>({}));
        throw Error(response.status===401?'Sign in to Balagan before buying a continuation.':body.error??'Wallet unavailable. Try again.');
      }
      if(this.mode!=='dead'||this.continuationId!==id)return;
      this.boughtContinuation=this.extraRevive=true;
      if(this.challenge)this.replay.push(-2);
      this.returnToLantern();
    }finally{this.buyingContinuation=false;}
  }

  backToLantern() {
    if (this.mode !== "dead" || this.runRevives >= this.reviveAllowance || this.coinBalance() < this.reviveCost) return;
    this.spentCoins += this.reviveCost;
    this.runRevives++;
    if(this.challenge)this.replay.push(-1);
    this.returnToLantern();
  }

  private returnToLantern(){
    const cps = this.level.checkpoints.filter((c) => c.lit);
    const cp = cps[cps.length - 1] ?? this.level.checkpoints[0];
    if (!cp) return;
    this.snowballs = [];
    this.nextBall = this.playTime + 6;
    this.player = this.makePlayer(cp.x, cp.y - PLAYER_H);
    this.player.invuln = 0.85;
    this.resetIcicles();
    this.resetCamera();
    this.clearInput();
    this.mode = "play";
    this.trauma = Math.min(1, this.trauma + 0.3);
    this.pushHud();
  }

  restartRun() {
    if(this.buyingContinuation)return;
    this.begin(this.firstRidge);
  }

  reroll(index = this.ridge) {
    this.challenge=null;
    this.sfx.unlock();
    const seed = (Math.floor(Math.random() * 800000) + 100000) ^ (Date.now() & 0xffff);
    this.save.seeds[index] = seed;
    writeSave(this.save);
    if (this.mode === "play" || this.mode === "pause" || this.mode === "dead" || this.mode === "clear") {
      this.ridge = index;
      this.loadRidge(index, true);
      this.mode = "play";
    } else {
      this.level = generateLevel(index, seed);
      this.ridge = index;
      this.seedSnow();
      this.player = this.makePlayer(this.level.spawn.x, this.level.spawn.y);
      this.resetCamera();
    }
    this.hudDirty = true;
  }

  nextRidge(skip = false) {
    if (this.mode !== "clear" || this.challenge) return;
    if(skip&&!this.airplaneHeld)return;
    this.collectRidgeCoins();
    this.runRescues++;
    if(skip){this.airplaneHeld=false;this.airplaneEligibleAt=this.roundNumber+12;}
    this.roundNumber+=skip?2:1;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    this.loadRidge((this.ridge + (skip?2:1)) % RIDGES.length, true, seed);
    this.mode = "play";
    this.pushHud();
  }

  frame(dt: number) {
    if (!this.alive) return;
    const capped = Math.min(0.05, dt);
    if (this.mode === "play") {
      this.acc += capped;
      let steps = 0;
      while (this.acc >= STEP && steps < 5 && this.mode === "play") {
        this.simulate(STEP);
        this.acc -= STEP;
        steps++;
      }
    } else {
      this.acc = 0;
    }
    this.time += capped;
    this.trauma = Math.max(0, this.trauma - capped * 1.4);
    this.flash = Math.max(0, this.flash - capped * 2.2);
    this.animateSnow(capped);
    this.draw();
    if (this.hudDirty || this.time - this.lastHud > 0.12) {
      this.pushHud();
      this.lastHud = this.time;
      this.hudDirty = false;
    }
  }

  private coinBalance() {
    return this.carriedCoins + this.level.coins.filter(coin => coin.taken).length - this.spentCoins;
  }

  snapshot(): Hud {
    const coins = this.level.coins.filter((c) => c.taken).length;
    const lit = this.level.checkpoints.filter((c) => c.lit).length;
    const trail = this.level.checkpoints[0];
    return {
      mode: this.mode,
      ridge: this.ridge,
      name: this.level.name,
      blurb: this.level.blurb,
      seed: this.level.seed,
      coins,
      coinBalance: this.coinBalance(),
      runRescues: this.runRescues,
      revivesLeft: this.reviveAllowance - this.runRevives,
      canContinue: this.runRevives>=2&&!this.boughtContinuation,
      canSkip: this.airplaneHeld && !this.challenge,
      wind: this.wind,
      snowballNear: this.snowballs.some(ball => Math.abs(ball.x - this.player.x) < 145 && Math.abs(ball.y - this.player.y) < 55),
      coinMax: this.level.coins.length,
      lit,
      lanterns: this.level.checkpoints.length,
      time: this.playTime,
      hasLeftTrailhead: trail ? lit > 1 || this.player.x > trail.x + 80 : false,
      tip: this.mode === "play" && this.level.index === 0 && this.playTime < 9,
      best: this.save.best[this.ridge] ?? 0,
      cleared: Boolean(this.save.clears[this.ridge]),
      muted: this.save.muted,
      seeds: [...this.save.seeds],
      bests: [...this.save.best],
      clears: [...this.save.clears],
    };
  }

  private loadRidge(index: number, resetPlayer: boolean, seed = this.save.seeds[index] ?? 184221) {
    this.ridge = index;
    this.runRevives = 0;
    this.extraRevive=this.boughtContinuation=false;
    this.continuationId=null;
    this.level = generateLevel(index, seed, (this.roundNumber-1) % 20 >= 15);
    this.airplanePending = false;
    this.airplane = null;
    const generation=++this.adGeneration;
    this.ads=[];
    if(!this.replaying){
      if(!this.level.volcano&&Math.random()<.65)void this.prepareAds(generation);
      if(!this.challenge&&!this.airplaneHeld&&this.roundNumber>=this.airplaneEligibleAt&&Math.random()<.15){
        const platform=this.level.solids.find(s=>s.x>this.level.spawn.x+200&&s.x<this.level.flag.x-100&&s.w>=40);
        if(platform)this.airplane={x:platform.x+platform.w/2-9,y:platform.y-22,w:18,h:14};
      }
    }
    this.playTime = 0;
    this.wind = 0;
    this.weather=mulberry32(seed ^ 0x3e17);
    this.nextStorm = 7 + this.weather() * 6;
    this.stormEnds = 0;
    this.gust = 0;
    this.nextBall = 10 + this.weather() * 6;
    this.snowballs = [];
    this.time = 0;
    if (resetPlayer) {
      this.player = this.makePlayer(this.level.spawn.x, this.level.spawn.y);
      this.resetCamera();
    }
    this.clearInput();
    this.seedSnow();
  }

  private makePlayer(x: number, y: number): Player {
    return {
      x,
      y,
      w: PLAYER_W,
      h: PLAYER_H,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: false,
      coyote: COYOTE,
      jumpBuffer: 0,
      airJumps: 1,
      drop: 0,
      riderId: null,
      frame: 0,
      invuln: 0,
      squash: 0,
      cut: false,
    };
  }

  private resetIcicles() {
    for (const ic of this.level.icicles) {
      ic.y = ic.y0;
      ic.vy = 0;
      ic.state = "hang";
    }
  }

  private seedSnow() {
    this.particles = this.particles.filter((p) => p.kind !== "snow" && p.kind !== "front");
    const rng = this.level.noise;
    for (let i = 0; i < 70; i++) {
      this.particles.push({
        x: rng(i * 0.17, 1.2) * this.level.width,
        y: rng(i * 0.13, 2.4) * this.level.height,
        vx: 8 + rng(i, 3) * 18,
        vy: 12 + rng(i, 4) * 22,
        life: 1,
        max: 1,
        kind: "snow",
        size: rng(i, 5) > 0.7 ? 2 : 1,
      });
    }
    for (let i = 0; i < (this.reducedMotion ? 0 : 24); i++) {
      this.particles.push({
        x: rng(i, 8) * VIEW_W,
        y: rng(i, 9) * VIEW_H,
        vx: 18 + rng(i, 6) * 30,
        vy: 20 + rng(i, 7) * 28,
        life: 1,
        max: 1,
        kind: "front",
        size: 2,
      });
    }
  }

  private actions(): Actions {
    const keys = this.keys;
    let moveX = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft") || this.touch.left) moveX -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight") || this.touch.right) moveX += 1;
    let moveY = 0;
    if (keys.has("KeyS") || keys.has("ArrowDown") || this.touch.down) moveY += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) moveY -= 1;

    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const mag = Math.hypot(ax, ay);
      if (mag > 0.18) {
        const scale = (mag - 0.18) / 0.82 / mag;
        const sx = ax * scale;
        const sy = ay * scale;
        if (Math.abs(sx) > 0.2) moveX = clamp(sx, -1, 1);
        if (sy > 0.45) moveY = 1;
      }
      if (pad.buttons[14]?.pressed) moveX = -1;
      if (pad.buttons[15]?.pressed) moveX = 1;
      if (pad.buttons[13]?.pressed) moveY = 1;
      if (pad.buttons[0]?.pressed || pad.buttons[12]?.pressed) {
        keys.add("GamepadJump");
      }
    }

    const jumpHeld =
      keys.has("KeyW") ||
      keys.has("ArrowUp") ||
      keys.has("Space") ||
      keys.has("GamepadJump") ||
      this.touch.jump;
    const jumpPressed = (jumpHeld && !this.prevJump) || this.touch.jumpEdge;
    this.prevJump = jumpHeld;
    this.touch.jumpEdge = false;
    this.keys.delete("GamepadJump");
    return { moveX, moveY, jumpHeld, jumpPressed };
  }

  private simulate(dt: number,actions=this.actions()) {
    if(this.challenge){
      actions.moveX=Math.round(actions.moveX*100)/100;
      const mask=((Math.round(actions.moveX*100)+100)<<4)|(actions.moveY>0?1:0)|(actions.jumpHeld?2:0)|(actions.jumpPressed?4:0);
      if(this.replay.length<36000)this.replay.push(mask);
      else {this.challenge=null;this.resultNote='Timed ridge expired';}
    }
    this.playTime += dt;
    const p = this.player;
    p.drop = Math.max(0, p.drop - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.squash = Math.max(0, p.squash - dt * 3);
    p.frame += Math.abs(p.vx) * dt * 0.15 + (p.grounded ? 0 : dt * 2);

    for (const m of this.level.movers) {
      m.prevX = m.x;
      m.prevY = m.y;
      const wave = Math.sin(this.playTime * m.speed + m.phase);
      if (m.axis === "x") {
        m.x = m.ox + wave * m.amp;
        m.y = m.oy;
      } else {
        m.y = m.oy + ((wave + 1) / 2) * m.amp;
        m.x = m.ox;
      }
    }

    if (p.riderId !== null) {
      const m = this.level.movers.find((mv) => mv.id === p.riderId);
      if (m) {
        p.x += m.x - m.prevX;
        p.y += m.y - m.prevY;
      }
    }

    const accel = p.grounded ? ACCEL : AIR_ACCEL;
    if (actions.moveX !== 0) {
      p.vx += actions.moveX * accel * dt;
      p.facing = actions.moveX > 0 ? 1 : -1;
    } else {
      p.vx = approach(p.vx, 0, (p.grounded ? FRICTION : AIR_DRAG) * dt);
    }
    p.vx = clamp(p.vx, -MAX_RUN, MAX_RUN);

    this.stepWeather(dt);
    p.x += (p.vx + this.wind * (p.grounded ? 40 : 62)) * dt;
    this.resolveX();
    p.x = clamp(p.x, 0, this.level.width - p.w);

    let g = p.vy < 0 ? GRAV_UP : GRAV_DOWN;
    if (Math.abs(p.vy) < 46) g = APEX_GRAV;
    p.vy = Math.min(TERMINAL, p.vy + g * dt);
    if (!actions.jumpHeld && p.vy < 0 && !p.cut) {
      p.vy *= 0.5;
      p.cut = true;
    }

    const prevBottom = p.y + p.h;
    p.y += p.vy * dt;
    const landed = this.resolveY(prevBottom);
    if (landed && p.squash < 0.05 && landed > 220) {
      p.squash = 0.35;
      this.trauma = Math.min(1, this.trauma + 0.18);
      this.burst(p.x + p.w / 2, p.y + p.h, "puff", 5);
      this.sfx.land();
    }

    if (p.grounded) {
      p.coyote = COYOTE;
      p.airJumps = 1;
    } else {
      p.coyote = Math.max(0, p.coyote - dt);
    }

    if (actions.jumpPressed) p.jumpBuffer = BUFFER;
    else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);

    if (p.jumpBuffer > 0) {
      const dropping = actions.moveY > 0 && (p.grounded || p.riderId !== null);
      if (dropping) {
        p.drop = 0.16;
        p.grounded = false;
        p.riderId = null;
        p.y += 3;
        p.jumpBuffer = 0;
        p.coyote = 0;
      } else if (p.grounded || p.coyote > 0) {
        this.doJump(false);
      } else if (p.airJumps > 0) {
        this.doJump(true);
      }
    }

    this.touchHazards();
    if (this.mode === "play") {
      this.touchCoins();
      this.touchLanterns();
      this.touchFlag();
    }
    if (p.y > this.level.height - 6) this.die();

    for (const part of this.particles) {
      if (part.kind === "snow" || part.kind === "front") continue;
      part.life -= dt;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vy += 280 * dt;
    }
    this.particles = this.particles.filter((part) => part.kind === "snow" || part.kind === "front" || part.life > 0);

    this.followCamera(dt);
  }

  private stepWeather(dt: number) {
    if (this.playTime >= this.nextStorm) {
      this.gust = (this.weather() < .5 ? -1 : 1) * (.65 + this.weather() * .35);
      this.stormEnds = this.playTime + 2.1 + this.weather() * 2.5;
      this.nextStorm = this.stormEnds + 7 + this.weather() * 9;
    }
    const gust = this.playTime < this.stormEnds ? this.gust : 0;
    this.wind = approach(this.wind, gust, dt * 1.8);

    const p = this.player;
    if (this.playTime >= this.nextBall) {
      this.nextBall = this.playTime + (this.level.volcano ? 4 : 8) + this.weather() * (this.level.volcano ? 4 : 9);
      const direction = this.weather() < .78 ? 1 : -1;
      const x = p.x + direction * (165 + this.weather() * 45);
      const platforms = this.level.solids.filter(s => x > s.x + 10 && x < s.x + s.w - 10 && Math.abs(s.y - (p.y + p.h)) < 74);
      const surface = platforms.sort((a, b) => Math.abs(a.y - p.y - p.h) - Math.abs(b.y - p.y - p.h))[0];
      if (surface) this.snowballs.push({ x, y: surface.y - (this.level.volcano ? 55 : 11), vx: -direction * (78 + this.weather() * 40), vy: 0, radius: 11, age: 0 });
      else this.nextBall = this.playTime + 2;
    }
    for (const ball of this.snowballs) {
      ball.age += dt;
      ball.x += ball.vx * dt;
      const bottom = ball.y + ball.radius;
      ball.vy += 450 * dt;
      ball.y += ball.vy * dt;
      for (const s of this.level.solids) {
        if (ball.x >= s.x && ball.x <= s.x + s.w && bottom <= s.y + .1 && ball.y + ball.radius >= s.y) {
          ball.y = s.y - ball.radius;
          ball.vy = this.level.volcano ? -155 : 0;
          break;
        }
      }
      const dx = ball.x - clamp(ball.x, p.x, p.x + p.w);
      const dy = ball.y - clamp(ball.y, p.y, p.y + p.h);
      if (p.invuln <= 0 && dx * dx + dy * dy < (ball.radius - 1) ** 2) this.die();
    }
    if(this.level.volcano && p.invuln<=0){
      const vent=Math.round((p.x-340)/440);
      const ventX=340+vent*440;
      const plume=(this.playTime+vent*.7)%6;
      if(vent>=0 && Math.abs(p.x-ventX)<15 && p.y>220 && plume>=4 && plume<5.5) this.die();
      const lavaY=this.level.height-17+Math.sin(this.playTime*1.6)*12;
      if(p.y+p.h>lavaY) this.die();
    }
    this.snowballs = this.snowballs.filter(ball => ball.age < 9 && ball.y < this.level.height && ball.x > -20 && ball.x < this.level.width + 20);
  }

  private resetCamera() {
    const p = this.player;
    this.camX = clamp(p.x + p.w / 2 - VIEW_W * 0.28, 0, Math.max(0, this.level.width - VIEW_W));
    this.camY = clamp(p.y + p.h / 2 - VIEW_H * 0.58, 0, Math.max(0, this.level.height - VIEW_H));
  }

  private followCamera(dt: number) {
    const p = this.player;
    const x = p.x + p.w / 2;
    const y = p.y + p.h / 2;
    const targetX = x + p.facing * 200;
    const targetY = y;
    const deltaX = targetX - (this.camX + VIEW_W / 2);
    const deltaY = targetY - (this.camY + VIEW_H * 0.58);
    const outsideX = deltaX - clamp(deltaX, -60, 60);
    const outsideY = deltaY - clamp(deltaY, -40, 40);
    const maxX = Math.max(0, this.level.width - VIEW_W);
    const maxY = Math.max(0, this.level.height - VIEW_H);
    const destinationX = clamp(clamp(this.camX + outsideX, x - VIEW_W + 60, x - 60), 0, maxX);
    const destinationY = clamp(clamp(this.camY + outsideY, y - VIEW_H + 38, y - 32), 0, maxY);
    const easing = 1 - Math.exp(-8 * dt);
    this.camX += (destinationX - this.camX) * easing;
    this.camY += (destinationY - this.camY) * easing;
  }

  private doJump(air: boolean) {
    const p = this.player;
    p.vy = air ? DOUBLE : JUMP;
    p.grounded = false;
    p.coyote = 0;
    p.jumpBuffer = 0;
    p.cut = false;
    p.riderId = null;
    if (air) p.airJumps = 0;
    this.sfx.jump(air);
    this.burst(p.x + p.w / 2, p.y + p.h, air ? "shard" : "puff", air ? 7 : 4);
  }

  private blocks() {
    return this.level.solids.filter((s) => s.kind === "block");
  }

  private surfaces(): Solid[] {
    return [...this.level.solids, ...this.level.movers];
  }

  private resolveX() {
    const p = this.player;
    for (const s of this.blocks()) {
      if (!overlaps(p, s)) continue;
      const feet = p.y + p.h;
      const rise = feet - s.y;
      if (p.vy >= -20 && rise > 0 && rise <= 18 && p.y < s.y) {
        p.y -= rise;
        continue;
      }
      if (p.x + p.w / 2 < s.x + s.w / 2) p.x = s.x - p.w;
      else p.x = s.x + s.w;
      p.vx = 0;
    }
  }

  private resolveY(prevBottom: number) {
    const p = this.player;
    let best: Solid | null = null;
    for (const s of this.surfaces()) {
      if (!xOverlap(p, s, 2)) continue;
      const one = s.kind !== "block";
      if (one && p.drop > 0) continue;
      if (p.vy < 0 && one) continue;
      if (prevBottom > s.y + (one ? 2 : 1) && p.vy >= 0) continue;
      if (p.y + p.h < s.y) continue;
      if (!best || s.y < best.y) best = s;
    }
    const impact = p.vy;
    if (best && p.vy >= 0) {
      p.y = best.y - p.h;
      p.vy = 0;
      p.grounded = true;
      p.riderId = best.kind === "mover" ? best.id : null;
    } else {
      p.grounded = false;
      p.riderId = null;
      for (const s of this.blocks()) {
        if (!overlaps(p, s)) continue;
        if (p.vy < 0) {
          p.y = s.y + s.h;
          p.vy = 0;
        }
      }
    }
    return p.grounded ? impact : 0;
  }

  private touchHazards() {
    const p = this.player;
    for (const ic of this.level.icicles) this.stepIcicle(ic);
    if (p.invuln > 0 || this.mode !== "play") return;
    const body = { x: p.x + 2, y: p.y + 4, w: p.w - 4, h: p.h - 4 };
    for (const sp of this.level.spikes) {
      if (overlaps(body, sp)) {
        this.die();
        return;
      }
    }
    for (const ic of this.level.icicles) {
      if (ic.state === "gone") continue;
      const box = { x: ic.x - 3, y: ic.y, w: 8, h: ic.state === "fall" ? 16 : 14 };
      if (overlaps(body, box)) {
        this.die();
        return;
      }
    }
  }

  private stepIcicle(ic: Icicle) {
    const p = this.player;
    if (ic.state === "hang") {
      if (Math.abs(p.x + p.w / 2 - ic.x) < 26 && p.y > ic.y) ic.state = "fall";
      return;
    }
    if (ic.state !== "fall") return;
    ic.vy = Math.min(460, ic.vy + 900 * STEP);
    ic.y += ic.vy * STEP;
    for (const s of this.level.solids) {
      if (ic.y + 14 >= s.y && ic.y < s.y + 20 && ic.x > s.x && ic.x < s.x + s.w) {
        ic.state = "gone";
        this.burst(ic.x, s.y, "shard", 4);
        return;
      }
    }
    if (ic.y > this.level.height) ic.state = "gone";
  }

  private touchCoins() {
    const p = this.player;
    const body = { x: p.x - 2, y: p.y - 2, w: p.w + 4, h: p.h + 4 };
    for (const coin of this.level.coins) {
      if (coin.taken) continue;
      if (!overlaps(body, { x: coin.x - 6, y: coin.y - 6, w: 12, h: 12 })) continue;
      coin.taken = true;
      this.sfx.coin();
      this.flash = 0.25;
      this.burst(coin.x, coin.y, "coin", 6);
      const got = this.level.coins.filter((c) => c.taken).length;
      if (got > (this.save.best[this.ridge] ?? 0)) {
        this.save.best[this.ridge] = got;
        writeSave(this.save);
      }
      this.hudDirty = true;
    }
  }

  private touchLanterns() {
    const p = this.player;
    for (const cp of this.level.checkpoints) {
      if (cp.lit) continue;
      const box = { x: cp.x - 6, y: cp.y - 28, w: 20, h: 32 };
      if (!overlaps(p, box)) continue;
      cp.lit = true;
      this.sfx.lantern();
      this.burst(cp.x + 4, cp.y - 16, "coin", 5);
      this.hudDirty = true;
    }
  }

  private touchFlag() {
    if (this.mode !== "play") return;
    if(this.airplane&&overlaps(this.player,this.airplane)){
      this.airplane=null;this.airplanePending=true;
    }
    if (!overlaps(this.player, this.level.flag)) return;
    if(this.airplanePending)this.airplaneHeld=true;
    this.airplanePending=false;
    this.mode = "clear";
    this.player.vx = 0;
    this.sfx.flag();
    this.flash = 0.45;
    this.trauma = 0.4;
    this.save.clears[this.ridge] = true;
    const got = this.level.coins.filter((c) => c.taken).length;
    if (got > (this.save.best[this.ridge] ?? 0)) this.save.best[this.ridge] = got;
    if(!this.replaying)writeSave(this.save);
    this.hudDirty = true;
  }

  private die() {
    if (this.mode !== "play") return;
    this.mode = "dead";
    this.airplane=null;this.airplanePending=false;
    this.clearInput();
    this.sfx.hurt();
    this.trauma = 0.85;
    this.player.vx = 0;
    this.player.vy = 0;
    this.burst(this.player.x + this.player.w / 2, this.player.y + 8, "shard", 10);
    this.hudDirty = true;
  }

  private burst(x: number, y: number, kind: Particle["kind"], n: number) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI - Math.PI / 2 + (i % 2) * 0.2;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * (30 + (i % 3) * 16),
        vy: Math.sin(a) * (40 + (i % 4) * 12) - 20,
        life: 0.35 + (i % 3) * 0.08,
        max: 0.45,
        kind,
        size: kind === "shard" ? 2 : 1,
      });
    }
  }

  private animateSnow(dt: number) {
    for (const flake of this.particles) {
      if (flake.kind === "snow") {
        flake.x += flake.vx * dt;
        flake.y += flake.vy * dt;
        if (flake.x > this.level.width) flake.x = 0;
        if (flake.y > this.level.height) flake.y = 0;
      } else if (flake.kind === "front") {
        flake.x += flake.vx * dt;
        flake.y += flake.vy * dt;
        if (flake.x > VIEW_W) flake.x = 0;
        if (flake.y > VIEW_H) flake.y = 0;
      }
    }
  }

  private draw() {
    drawWorld(this);
  }

  private pushHud() {
    this.onHud(this.snapshot());
  }


}

const JUMP_KEYS = new Set(["ArrowUp", "Space", "KeyW"]);
const GAME_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Space",
  "KeyA",
  "KeyD",
  "KeyW",
  "KeyS",
]);
