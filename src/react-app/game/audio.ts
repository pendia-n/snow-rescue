export class Sfx {
  private ctx: AudioContext | null = null;
  private windGain: GainNode | null = null;
  muted = false;

  destroy() {
    if (this.ctx) void this.ctx.close().catch(() => {});
    this.ctx = null;
    this.windGain = null;
  }

  unlock() {
    if (this.muted) return;
    const ctx = this.ensure();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    this.startWind();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (!this.ctx) return;
    if (muted) {
      this.windGain?.gain.setValueAtTime(0, this.ctx.currentTime);
      return;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    this.startWind();
    if (this.windGain) this.windGain.gain.setTargetAtTime(0.02, this.ctx.currentTime, 0.2);
  }

  jump(double = false) {
    this.tone(double ? 640 : 420, double ? 520 : 240, 0.09, "square", 0.05);
  }

  coin() {
    this.tone(880, 1320, 0.07, "square", 0.04);
  }

  lantern() {
    this.tone(520, 780, 0.12, "triangle", 0.05);
  }

  land() {
    this.noise(0.05, 0.03, 900);
  }

  hurt() {
    this.tone(180, 60, 0.2, "sawtooth", 0.06);
    this.noise(0.18, 0.05, 400);
  }

  flag() {
    const ctx = this.ensure();
    if (this.muted || !ctx) return;
    [523, 659, 784, 1046].forEach((f, i) => {
      this.tone(f, f, 0.14, "triangle", 0.05, i * 0.09);
    });
  }

  private ensure() {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  private startWind() {
    if (this.windGain || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.96 + white * 0.04;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.02;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    this.windGain = gain;
  }

  private tone(
    from: number,
    to: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0,
  ) {
    if (this.muted) return;
    const ctx = this.ensure();
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number) {
    if (this.muted) return;
    const ctx = this.ensure();
    const t = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
}
