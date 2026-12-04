import { VIEW_H, VIEW_W, type Level, type Particle } from "./types";
import type { World } from "./world";

const FOG = [28, 44, 58] as const;
const PALETTES = [
  { sky: "#203a62", horizon: "#dfae9a", light: "#ffe5bf", far: "#918da9", mid: "#666b99", near: "#344d69", shadow: "#23374e", rock: "#526a80", snow: "#e9e6ea" },
  { sky: "#244b59", horizon: "#c2d2a3", light: "#f4f7c8", far: "#899f91", mid: "#516e78", near: "#294c52", shadow: "#204144", rock: "#547371", snow: "#e4ecd9" },
  { sky: "#41436a", horizon: "#cdbbd8", light: "#ffe7ea", far: "#a19fc0", mid: "#716c92", near: "#4f4b71", shadow: "#383756", rock: "#626282", snow: "#eeebfb" },
  { sky: "#122c52", horizon: "#7eb8bf", light: "#ebfeee", far: "#619098", mid: "#466b86", near: "#304d69", shadow: "#1d3454", rock: "#496d85", snow: "#dff5f5" },
  { sky: "#282b55", horizon: "#db8e7a", light: "#fff0b0", far: "#a783a0", mid: "#78556c", near: "#483f60", shadow: "#392e4c", rock: "#695477", snow: "#efe0e8" },
] as const;

function hex(h: string) {
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ] as const;
}

function mix(a: string, toward: readonly number[], t: number) {
  const [r, g, b] = hex(a);
  const u = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(r + (toward[0] - r) * u)},${Math.round(g + (toward[1] - g) * u)},${Math.round(b + (toward[2] - b) * u)})`;
}

function vision(sx: number, sy: number) {
  const dx = (sx - VIEW_W / 2) / (VIEW_W * 0.5);
  const dy = (sy - VIEW_H / 2) / (VIEW_H * 0.55);
  return Math.min(1, Math.hypot(dx, dy));
}

function propPlace(sx: number, sy: number) {
  const d = vision(sx, sy);
  return { x: sx, y: sy, d, scale: 1, alpha: 1 - d * 0.18, lod: d > 0.7 ? 2 : 1 };
}

export function drawWorld(world: World) {
  const ctx = world.ctx;
  const { level, player } = world;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  const mag = world.reducedMotion ? 0 : world.trauma * world.trauma * 2.2;
  const shakeX = (level.noise(world.time * 2.7, 0.4) - 0.5) * 2 * mag;
  const shakeY = (level.noise(0.8, world.time * 2.3) - 0.5) * 2 * mag;
  ctx.save();
  ctx.translate(shakeX, shakeY);

  const palette = level.volcano ? {sky:"#2d182b",horizon:"#d36d38",light:"#ffa76b",far:"#955b50",mid:"#693c42",near:"#452c37",shadow:"#271d29",rock:"#573643",snow:"#ae735d"} : PALETTES[level.index] ?? PALETTES[0];
  drawSky(ctx, level, world.camX);
  if(level.volcano){
    const glow=ctx.createLinearGradient(0,0,0,VIEW_H);
    glow.addColorStop(0,'#2d182b');glow.addColorStop(1,'#d36d38');
    ctx.fillStyle=glow;ctx.fillRect(0,0,VIEW_W,VIEW_H);
  }
  drawRidge(ctx, level, world.camX, world.camY, 0, 0.12, 151, 103, palette.far);
  drawRidge(ctx, level, world.camX, world.camY, 1, 0.25, 182, 84, palette.mid);
  drawRidge(ctx, level, world.camX, world.camY, 2, 0.45, 214, 54, palette.near);
  if(!level.volcano) drawTreeLine(ctx, level, world.camX, world.camY, palette.near);

  const camX = world.camX;
  const camY = world.camY;

  for(const ad of world.ads){
    const x=ad.x-camX;
    if(x < -65 || x > VIEW_W || (ad.expires && Date.now() >= ad.expires))continue;
    const width=61,height=Math.min(48,width*ad.image.height/ad.image.width);
    ctx.save();ctx.imageSmoothingEnabled=true;
    ctx.fillStyle='#594534';ctx.fillRect(x-2,VIEW_H*.31-2,width+4,height+4);
    ctx.drawImage(ad.image,x,VIEW_H*.31,width,height);ctx.restore();
  }
  if(world.airplane){
    const {x,y}=world.airplane;
    ctx.fillStyle='#ffe5a0';ctx.beginPath();
    ctx.moveTo(x-camX,y-camY+8);ctx.lineTo(x-camX+20,y-camY);
    ctx.lineTo(x-camX+12,y-camY+16);ctx.lineTo(x-camX+8,y-camY+10);ctx.closePath();ctx.fill();
  }
  for (const d of level.decors) {
    if (d.kind === "ruin") drawDecor(ctx, d, camX, camY, level);
  }
  for (const s of level.solids) drawSolid(ctx, s, camX, camY, level);
  for (const m of level.movers) drawMover(ctx, m, camX, camY, world.playTime);
  for (const d of level.decors) {
    if (d.kind !== "ruin") drawDecor(ctx, d, camX, camY, level);
  }
  for (const sp of level.spikes) drawSpike(ctx, sp, camX, camY);
  for (const ic of level.icicles) {
    if (ic.x < camX - 15 || ic.x > camX + VIEW_W + 15) continue;
    if (ic.state !== "gone") drawIcicle(ctx, ic.x - camX, ic.y - camY, ic.state === "fall");
  }
  if(level.volcano){
    const lavaY=level.height-17+Math.sin(world.playTime*1.6)*12-camY;
    ctx.fillStyle="#a72624";ctx.fillRect(0,lavaY,VIEW_W,VIEW_H);
    ctx.fillStyle="#ff9741";ctx.fillRect(0,lavaY,VIEW_W,3);
    for(let vent=Math.max(0,Math.floor((camX-340)/440));340+vent*440<camX+VIEW_W+20;vent++){
      const phase=(world.playTime+vent*.7)%6;
      if(phase<3.2 || phase>=5.5)continue;
      const x=340+vent*440-camX;
      const plume=ctx.createLinearGradient(0,220-camY,0,level.height-camY);
      plume.addColorStop(0,"#a3b85228");plume.addColorStop(1,phase>=4?"#849b3acc":"#849b3a55");
      ctx.fillStyle=plume;ctx.fillRect(x-15,220-camY,30,level.height-220);
    }
  }
  for (const ball of world.snowballs) {
    ctx.save();
    ctx.translate(ball.x - camX, ball.y - camY);
    ctx.rotate(ball.age * ball.vx / ball.radius);
    const snow = ctx.createRadialGradient(-4,-5,1,1,2,ball.radius+3);
    snow.addColorStop(0,level.volcano?"#fff0a6":"#ffffff");
    snow.addColorStop(.56,level.volcano?"#ff8c35":"#dbeef2");
    snow.addColorStop(1,level.volcano?"#a52621":"#6890ac");
    ctx.fillStyle = snow;
    ctx.strokeStyle = "#91b3cb";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-2, 1, 5, .3, Math.PI * 1.7);
    ctx.stroke();
    ctx.restore();
  }
  if (Math.abs(world.wind) > .18 && !world.reducedMotion) {
    const strength=Math.min(1,Math.abs(world.wind));
    for (let i=0; i<28; i++) {
      ctx.strokeStyle=i%4===0 ? `rgba(236,250,255,${.23+strength*.32})` : `rgba(236,250,255,${.08+strength*.22})`;
      ctx.lineWidth=i%4===0?1.5:.7;
      const x = ((i * 79 + world.playTime * world.wind * 90) % (VIEW_W + 32) + (VIEW_W + 32)) % (VIEW_W + 32) - 16;
      const y = (i * 83) % VIEW_H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + world.wind * 19, y - 2, x + world.wind * (23 + i%5*7), y + 2);
      ctx.stroke();
    }
  }
  for (const c of level.coins) {
    if (!c.taken && c.x > camX - 12 && c.x < camX + VIEW_W + 12) drawCoin(ctx, c.x - camX, c.y - camY, world.time + c.id);
  }
  for (const cp of level.checkpoints) if (cp.x > camX - 24 && cp.x < camX + VIEW_W + 24) drawLantern(ctx, cp.x - camX, cp.y - camY, cp.lit, world.time);
  if (level.flag.x > camX - 45 && level.flag.x < camX + VIEW_W + 25) {
    drawFlag(ctx, level.flag.x - camX, level.flag.y - camY, world.time);
  }

  for (const part of world.particles) {
    if (part.kind === "snow") drawSnow(ctx, part.x - camX, part.y - camY, part.size, 0.55);
  }

  if (world.mode !== "menu" && world.mode !== "select") {
    drawClimber(ctx, player, camX, camY);
  } else {
    drawClimber(
      ctx,
      { ...player, x: level.spawn.x, y: level.spawn.y, vx: 0, vy: 0, grounded: true, facing: 1, frame: world.time * 3, squash: 0, invuln: 0 },
      camX,
      camY,
    );
  }

  for (const part of world.particles) {
    if (part.kind === "front") {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = "#f4f7fa";
      ctx.fillRect(Math.round(part.x), Math.round(part.y), part.size, part.size);
      ctx.globalAlpha = 1;
    } else if (part.kind !== "snow") {
      drawBurst(ctx, part, camX, camY);
    }
  }

  const vignette = ctx.createRadialGradient(
    VIEW_W / 2,
    VIEW_H / 2,
    VIEW_W * 0.18,
    VIEW_W / 2,
    VIEW_H / 2,
    VIEW_W * 0.62,
  );
  vignette.addColorStop(0, "rgba(14,22,32,0)");
  vignette.addColorStop(0.55, "rgba(14,22,32,0)");
  vignette.addColorStop(1, "rgba(8,12,18,0.29)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  if (world.flash > 0 && !world.reducedMotion) {
    ctx.fillStyle = `rgba(231,238,243,${world.flash * 0.35})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  ctx.restore();
}

function drawSky(ctx: CanvasRenderingContext2D, level: Level, camX: number) {
  const palette = level.volcano ? {sky:"#2d182b",horizon:"#d36d38",light:"#ffa76b",far:"#955b50",mid:"#693c42",near:"#452c37",shadow:"#271d29",rock:"#573643",snow:"#ae735d"} : PALETTES[level.index] ?? PALETTES[0];
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.88);
  sky.addColorStop(0, palette.sky);
  sky.addColorStop(1, palette.horizon);
  ctx.fillStyle = sky;
  ctx.fillRect(-8, -8, VIEW_W + 16, VIEW_H + 16);

  const lightX = VIEW_W * 0.76 - (camX * 0.021) % 52;
  const lightY = level.index === 4 ? 81 : 48;
  const halo=ctx.createRadialGradient(lightX,lightY,8,lightX,lightY,91);
  halo.addColorStop(0,palette.light+'90');
  halo.addColorStop(.35,palette.light+'4d');
  halo.addColorStop(1,palette.light+'00');
  ctx.fillStyle=halo;
  ctx.fillRect(lightX-92,lightY-92,184,184);
  ctx.fillStyle = palette.light;
  ctx.globalAlpha = 0.11;
  ctx.beginPath();
  ctx.arc(lightX, lightY, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.93;
  ctx.beginPath();
  ctx.arc(lightX, lightY, 19, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.17;
  for (let i = 0; i < 13; i++) {
    const x = (level.noise(i * 0.65, 1.7) * 630 - camX * 0.025 + 384) % 430 - 30;
    const y = 13 + level.noise(i * 1.2, 2.2) * 75;
    ctx.fillRect(x, y, 12 + level.noise(i, 0.3) * 35, 0.7);
  }
  ctx.globalAlpha = 1;
}

function drawRidge(
  ctx: CanvasRenderingContext2D,
  level: Level,
  camX: number,
  camY: number,
  layer: 0 | 1 | 2,
  parallax: number,
  base: number,
  amp: number,
  color: string,
) {
  const samples = level.ridges[layer];
  const points: [number, number][] = [];
  for (let x = -12; x <= VIEW_W + 20; x += 9) {
    const u = (x + camX * parallax + layer * 100) / (14 + layer * 5);
    const i = (Math.floor(u) + samples.length) % samples.length;
    const h = samples[i]! * (1 - (u - Math.floor(u))) + samples[(i + 1) % samples.length]! * (u - Math.floor(u));
    const crest = Math.abs(Math.sin(u * 0.21 + layer * 1.8));
    const height = h * 0.66 + Math.pow(crest, 2.5) * 0.42;
    points.push([x, base - height * amp + camY * parallax * 0.1]);
  }
  ctx.beginPath();
  points.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.lineTo(VIEW_W + 20, VIEW_H + 10);
  ctx.lineTo(-12, VIEW_H + 10);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = layer === 2 ? "#b6dbde" : "#ede9ea";
  ctx.globalAlpha = layer === 2 ? 0.25 : 0.63;
  for (let i = 0; i + 2 < points.length; i += 2) {
    const [x, y] = points[i]!;
    const [nextX, nextY] = points[i + 2]!;
    if (Math.min(y, nextY) > base - amp * 0.45) continue;
    ctx.beginPath();
    ctx.moveTo(x, y - 3);
    ctx.lineTo(nextX + 5, nextY - 2);
    ctx.lineTo(nextX + 22, nextY + 29);
    ctx.lineTo(nextX - 6, nextY + 13);
    ctx.lineTo(x + 11, y + 14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawTreeLine(ctx: CanvasRenderingContext2D, level: Level, camX: number, camY: number, color: string) {
  ctx.fillStyle = color;
  const parallax = camX * 0.55;
  for (let i = Math.floor(parallax / 9) - 1; i <= Math.ceil((parallax + VIEW_W) / 9); i++) {
    const x = i * 9 - parallax;
    const y = VIEW_H - 2 - level.noise(i * 0.086, 7.2) * 31;
    const h = 6 + level.noise(i * 0.63, 2.7) * 22;
    const root = y + camY * 0.04;
    ctx.beginPath();
    ctx.moveTo(x - h * 0.26, root);
    ctx.lineTo(x, root - h);
    ctx.lineTo(x + h * 0.3, root);
    ctx.lineTo(x + h * 0.28, VIEW_H + 7);
    ctx.lineTo(x - h * 0.24, VIEW_H + 7);
    ctx.fill();
  }
}

type Cliff = Level["solids"][number];
const cliffImages = new WeakMap<Cliff,HTMLCanvasElement>();

function drawSolid(ctx: CanvasRenderingContext2D, solid: Cliff, camX: number, camY: number, level: Level) {
  const x=solid.x-camX, y=solid.y-camY;
  if(x+solid.w < -16 || x > VIEW_W+16 || y > VIEW_H+9)return;
  if(solid.kind === "oneway" || solid.w>VIEW_W || typeof document==="undefined"){
    drawCliff(ctx,solid,camX,camY,level);
    return;
  }
  let image=cliffImages.get(solid);
  if(!image){
    image=document.createElement("canvas");
    image.width=Math.ceil(solid.w);
    image.height=VIEW_H+144;
    const texture=image.getContext("2d");
    if(!texture){drawCliff(ctx,solid,camX,camY,level);return;}
    drawCliff(texture,solid,solid.x,solid.y,level,image.height);
    cliffImages.set(solid,image);
  }
  ctx.drawImage(image,x,y);
}

function drawCliff(
  ctx: CanvasRenderingContext2D,
  s: { x: number; y: number; w: number; h: number; kind: string },
  camX: number,
  camY: number,
  level: Level,
  bakeDepth?: number,
) {
  const visibleStart = Math.max(s.x, camX - 16);
  const visibleEnd = Math.min(s.x + s.w, camX + VIEW_W + 16);
  const y = s.y - camY;
  if (visibleEnd <= visibleStart || y > VIEW_H + 9) return;
  const palette = level.volcano ? {sky:"#2d182b",horizon:"#d36d38",light:"#ffa76b",far:"#955b50",mid:"#693c42",near:"#452c37",shadow:"#271d29",rock:"#573643",snow:"#ae735d"} : PALETTES[level.index] ?? PALETTES[0];
  const x = visibleStart - camX;
  const width = visibleEnd - visibleStart;
  const oneWay = s.kind === "oneway";
  const depth = oneWay ? 7 : bakeDepth ?? Math.max(8, VIEW_H - y + 10);
  ctx.fillStyle = palette.rock;
  ctx.fillRect(x, y, width, depth);
  if (!oneWay) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, depth);
    ctx.clip();
    const stone = ctx.createLinearGradient(0,y,0,y+depth);
    stone.addColorStop(0,palette.rock);
    stone.addColorStop(1,palette.shadow);
    ctx.fillStyle=stone;
    ctx.fillRect(x,y,width,depth);
    for(let i=Math.floor((visibleStart-23)/24)*24;i<visibleEnd;i+=24){
      for(let j=0;j<depth;j+=21){
        const n=level.noise(i*.041,(s.y+j)*.066);
        const left=i-camX+(n-.5)*12+(j%42===0?0:10);
        const top=y+j-4;
        const span=19+n*18;
        ctx.fillStyle=n>.48?palette.shadow:palette.snow;
        ctx.globalAlpha=n>.48?.44+n*.3:.07+n*.16;
        ctx.beginPath();
        ctx.moveTo(left,top+8+n*7);
        ctx.lineTo(left+span*.43,top+1);
        ctx.lineTo(left+span,top+4+n*12);
        ctx.lineTo(left+span*.69,top+23+n*8);
        ctx.lineTo(left+span*.16,top+22);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha=1;
    ctx.fillStyle=palette.snow;
    for(let i=Math.floor(visibleStart/9)*9;i<visibleEnd;i+=9){
      const start=i-camX;
      const amount=3+Math.max(0,level.noise(i*.13,s.y*.12))*7;
      ctx.beginPath();
      ctx.moveTo(start-2,y+2);
      ctx.lineTo(start+10,y+3);
      ctx.lineTo(start+5,y+amount);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle = palette.snow;
  ctx.fillRect(x, y, width, oneWay ? 3 : 5);
  ctx.fillStyle = "#a3cbcf";
  ctx.fillRect(x, y + (oneWay ? 3 : 5), width, 1.2);
  if (oneWay) {
    ctx.fillStyle = "#e9fbef";
    for (let i = x + 4; i < x + width - 1; i += 7) ctx.fillRect(i, y + 5, 2, 1);
  }
}

function drawMover(
  ctx: CanvasRenderingContext2D,
  m: { x: number; y: number; w: number; h: number; ox: number; oy: number },
  camX: number,
  camY: number,
  time: number,
) {
  const sx = m.x - camX;
  const sy = m.y - camY;
  const anchorX = m.ox + m.w / 2 - camX;
  const anchorY = m.oy - 28 - camY;
  const d = vision(sx + m.w / 2, sy);
  ctx.save();
  ctx.globalAlpha = 1 - d * 0.45;
  ctx.strokeStyle = mix("#8aa0ae", FOG, d);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(Math.round(anchorX), Math.round(anchorY));
  ctx.lineTo(Math.round(sx + 4), Math.round(sy));
  ctx.moveTo(Math.round(anchorX), Math.round(anchorY));
  ctx.lineTo(Math.round(sx + m.w - 4), Math.round(sy));
  ctx.stroke();
  ctx.fillStyle = mix("#4d6272", FOG, d * 0.8);
  ctx.fillRect(Math.round(sx), Math.round(sy), m.w, m.h);
  ctx.fillStyle = mix("#e7eef3", FOG, d * 0.7);
  ctx.fillRect(Math.round(sx), Math.round(sy), m.w, 3);
  ctx.fillStyle = mix("#e4a15a", FOG, d);
  const bolt = Math.sin(time * 6) > 0 ? 0 : 1;
  ctx.fillRect(Math.round(sx + 2), Math.round(sy + 4 + bolt), 2, 2);
  ctx.fillRect(Math.round(sx + m.w - 4), Math.round(sy + 4), 2, 2);
  ctx.restore();
}

function drawDecor(
  ctx: CanvasRenderingContext2D,
  d: { x: number; y: number; kind: string; variant: number; h: number },
  camX: number,
  camY: number,
  level: Level,
) {
  const base = propPlace(d.x - camX, d.y - camY);
  if (base.x < -30 || base.x > VIEW_W + 30) return;
  ctx.save();
  ctx.globalAlpha = base.alpha;
  ctx.translate(Math.round(base.x), Math.round(base.y));
  ctx.scale(base.scale, base.scale);
  if (d.kind === "pine") {
    const h = d.h;
    ctx.fillStyle = mix("#4a3428", FOG, base.d);
    ctx.fillRect(-1, -4, 2, 4);
    ctx.fillStyle = mix(d.variant === 1 ? "#244840" : "#1b3832", FOG, base.d);
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(7, -2);
    ctx.lineTo(-7, -2);
    ctx.closePath();
    ctx.fill();
    if (base.lod === 1) {
      ctx.fillStyle = mix("#2f5a50", FOG, base.d);
      ctx.fillRect(-4, Math.round(-h * 0.45), 8, 2);
    }
  } else if (d.kind === "ruin") {
    const h = d.h;
    ctx.fillStyle = mix("#6a625c", FOG, base.d);
    ctx.fillRect(-4, -h, 8, h);
    ctx.fillStyle = mix("#3e3a38", FOG, base.d);
    ctx.fillRect(-4, -h, 2, h);
    if (base.lod === 1) {
      const broken = level.noise(d.x, 3) > 0.4;
      ctx.fillStyle = mix("#8d867e", FOG, base.d);
      ctx.fillRect(-5, -h, broken ? 6 : 10, 3);
    }
  } else if (d.kind === "banner") {
    ctx.fillStyle = mix("#5c4636", FOG, base.d);
    ctx.fillRect(-1, -16, 2, 16);
    ctx.fillStyle = mix("#f28f60", FOG, base.d);
    ctx.fillRect(1, -14, 7, 6);
  } else if (d.kind === "sign") {
    ctx.fillStyle = mix("#6b4a32", FOG, base.d);
    ctx.fillRect(-1, -18, 2, 18);
    ctx.fillStyle = mix("#c9a27a", FOG, base.d);
    ctx.fillRect(-16, -28, 32, 14);
    ctx.fillStyle = "#1a120e";
    ctx.font = "7px sans-serif";
    ctx.fillText("JUMP x2", -15, -18);
  }
  ctx.restore();
}

function drawSpike(
  ctx: CanvasRenderingContext2D,
  sp: { x: number; y: number; w: number },
  camX: number,
  camY: number,
) {
  const p = propPlace(sp.x - camX + 6, sp.y - camY);
  if (p.x < -10 || p.x > VIEW_W + 10) return;
  ctx.save();
  ctx.globalAlpha = p.alpha;
  ctx.translate(Math.round(p.x), Math.round(p.y));
  ctx.scale(p.scale, p.scale);
  ctx.fillStyle = "#e49173";
  ctx.beginPath();
  ctx.moveTo(-6, 8);
  ctx.lineTo(-2, 0);
  ctx.lineTo(0, 8);
  ctx.lineTo(2, 1);
  ctx.lineTo(6, 8);
  ctx.fill();
  ctx.restore();
}

function drawIcicle(ctx: CanvasRenderingContext2D, sx: number, sy: number, falling: boolean) {
  const p = propPlace(sx, sy);
  ctx.save();
  ctx.globalAlpha = p.alpha;
  ctx.translate(Math.round(p.x), Math.round(p.y));
  ctx.scale(p.scale, p.scale * (falling ? 1.15 : 1));
  ctx.fillStyle = mix("#e7f4f6", FOG, p.d);
  ctx.fillRect(-1, 0, 3, 12);
  ctx.fillStyle = mix("#9ed4de", FOG, p.d);
  ctx.fillRect(-1, 10, 3, 3);
  ctx.restore();
}

function drawCoin(ctx: CanvasRenderingContext2D, sx: number, sy: number, time: number) {
  const p = propPlace(sx, sy + Math.sin(time * 3) * 1.5);
  const spin = Math.abs(Math.cos(time * 4));
  ctx.save();
  ctx.globalAlpha = p.alpha;
  ctx.translate(Math.round(p.x), Math.round(p.y));
  ctx.scale(p.scale * (0.45 + spin * 0.55), p.scale);
  ctx.fillStyle = mix("#f0c14a", FOG, p.d);
  ctx.fillRect(-4, -5, 8, 10);
  ctx.fillStyle = mix("#b8862e", FOG, p.d);
  ctx.fillRect(-2, -3, 2, 6);
  ctx.restore();
}

function drawLantern(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  lit: boolean,
  time: number,
) {
  const p = propPlace(sx + 4, sy - 16);
  ctx.save();
  ctx.translate(Math.round(p.x), Math.round(p.y));
  ctx.scale(p.scale, p.scale);
  ctx.globalAlpha = p.alpha;
  if(lit){
    const glow=ctx.createRadialGradient(0,-7,1,0,-7,24);
    glow.addColorStop(0,"#ffd989bf");
    glow.addColorStop(.4,"#ffaf5d58");
    glow.addColorStop(1,"#ffaf5d00");
    ctx.globalAlpha=p.alpha*(.86+.13*Math.cos(time*4));
    ctx.fillStyle=glow;
    ctx.fillRect(-24,-31,48,48);
  }
  ctx.globalAlpha=p.alpha;
  ctx.fillStyle=mix("#543d32",FOG,p.d);
  ctx.fillRect(-1.5,-1,3,17);
  ctx.beginPath();
  ctx.moveTo(-7,-12);ctx.lineTo(0,-18);ctx.lineTo(7,-12);
  ctx.closePath();ctx.fill();
  ctx.fillRect(-5,-12,10,12);
  ctx.fillStyle=lit?"#ffc766":mix("#6d6960",FOG,p.d);
  ctx.fillRect(-3.5,-11,7,9);
  if(lit){ctx.fillStyle="#fff0b0";ctx.fillRect(-1.5,-10,2.4,7);}
  ctx.fillStyle=mix("#674d39",FOG,p.d);
  ctx.fillRect(-6,-2,12,2);
  ctx.fillRect(-.65,-11,1.3,9);
  ctx.restore();
}

function drawFlag(ctx: CanvasRenderingContext2D, sx: number, sy: number, time: number) {
  ctx.save();
  ctx.translate(sx + 3, sy + 42);
  ctx.fillStyle = "#273449";
  ctx.fillRect(-1, -38, 3, 38);

  const wave = Math.sin(time * 5) * 2;
  ctx.fillStyle = "#ff9d66";
  ctx.beginPath();
  ctx.moveTo(2, -37);
  ctx.lineTo(20 + wave, -34);
  ctx.lineTo(19 + wave, -23);
  ctx.lineTo(2, -25);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#29374c";
  ctx.fillRect(8, -34, 2, 8);
  ctx.fillRect(5, -31, 8, 2);

  ctx.fillStyle = "#715882";
  ctx.fillRect(17, -12, 12, 9);
  ctx.fillStyle = "#f6c29c";
  ctx.fillRect(20, -18, 7, 7);
  ctx.fillStyle = "#463650";
  ctx.fillRect(19, -19, 9, 3);
  ctx.fillRect(17, -4, 5, 4);
  ctx.fillRect(24, -4, 5, 4);
  ctx.fillStyle = "#ffae75";
  ctx.fillRect(18, -12, 10, 2);
  ctx.restore();
}

function drawSnow(ctx: CanvasRenderingContext2D, sx: number, sy: number, size: number, alpha: number) {
  if (sx < -4 || sy < -4 || sx > VIEW_W || sy > VIEW_H) return;
  const d = vision(sx, sy);
  ctx.globalAlpha = alpha * (1 - d * 0.65);
  ctx.fillStyle = mix("#f7fbfe", FOG, d);
  const lod = d > 0.6 ? 2 : size;
  ctx.fillRect(Math.round(sx), Math.round(sy), lod, lod);
  ctx.globalAlpha = 1;
}

function drawBurst(
  ctx: CanvasRenderingContext2D,
  part: Particle,
  camX: number,
  camY: number,
) {
  const t = part.life / part.max;
  const p = propPlace(part.x - camX, part.y - camY);
  ctx.globalAlpha = Math.max(0, t) * p.alpha;
  ctx.fillStyle =
    part.kind === "coin" ? "#f0c14a" : part.kind === "shard" ? "#d5eef3" : "#e7eef3";
  ctx.fillRect(Math.round(p.x), Math.round(p.y), part.size, part.size);
  ctx.globalAlpha = 1;
}

function drawClimber(
  ctx: CanvasRenderingContext2D,
  player: {
    x: number;
    y: number;
    w: number;
    h: number;
    vx: number;
    vy: number;
    facing: number;
    grounded: boolean;
    frame: number;
    squash: number;
    invuln: number;
  },
  camX: number,
  camY: number,
) {
  if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2 === 0) return;
  const sx = Math.round(player.x + player.w / 2 - camX);
  const sy = Math.round(player.y + player.h - camY);
  const squashY = 1 - player.squash * 0.28 + Math.min(0.12, Math.abs(player.vy) / 4000);
  const squashX = 1 + player.squash * 0.2;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(player.facing * squashX * 1.25, squashY * 1.12);
  const bob = player.grounded ? -Math.abs(Math.sin(player.frame)) : player.vy < 0 ? -1 : 1;
  const leg = player.grounded ? Math.sin(player.frame) * 3 : player.vy > 40 ? 2 : -2;
  const arm = player.grounded ? Math.cos(player.frame) * 3 : -4;

  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y + bob), w, h);
  };

  px(-5, -8, 3, 5, "#243140");
  px(1, -8, 3, 5, "#243140");
  px(-5 + Math.round(leg), -4, 3, 4, "#1a120e");
  px(1 - Math.round(leg), -4, 3, 4, "#1a120e");
  px(-6, -16, 11, 8, "#f28f60");
  px(-6, -16, 3, 8, "#754454");
  px(-8, -15, 3, 6, "#3a2a24");
  px(5, -16 + Math.round(arm * 0.2), 2, 6, "#f28f60");
  px(4, -17, 5, 2, "#d5e4ea");
  px(7, -18, 2, 2, "#9ed4de");
  px(-2, -13, 4, 2, "#e4a15a");
  px(2, -12, 2, 4, "#e4a15a");
  px(-5, -22, 10, 7, "#f28f60");
  px(-4, -20, 8, 4, "#f0c8a8");
  px(-4, -19, 8, 2, "#142830");
  px(-3, -19, 3, 2, "#b7e6ee");
  px(1, -19, 2, 2, "#b7e6ee");
  px(-6, -23, 12, 3, "#754454");
  ctx.restore();
}
