// 音乐盒：用 Web Audio 实时合成公有领域的圣诞曲目（无版权录音）

const SONGS = {
  // 铃儿响叮当（副歌），C 大调，单位：拍
  jingle: {
    beat: 0.36,
    mel: 'E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4 F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5 E5 1 D5 1 D5 1 E5 1 D5 2 G5 2 ' +
      'E5 1 E5 1 E5 2 E5 1 E5 1 E5 2 E5 1 G5 1 C5 1.5 D5 .5 E5 4 F5 1 F5 1 F5 1.5 F5 .5 F5 1 E5 1 E5 1 E5 .5 E5 .5 G5 1 G5 1 F5 1 D5 1 C5 4 R 2',
    bass: 'C 4 C 4 C 4 C 4 F 4 C 4 D 4 G 4 C 4 C 4 C 4 C 4 F 4 C 4 G 4 C 4 R 2',
    bar: 4,
  },
  // 祝你圣诞快乐，3/4 拍
  wewish: {
    beat: 0.42,
    mel: 'G4 1 C5 1 C5 .5 D5 .5 C5 .5 B4 .5 A4 1 A4 1 A4 1 D5 1 D5 .5 E5 .5 D5 .5 C5 .5 B4 1 G4 1 G4 1 E5 1 E5 .5 F5 .5 E5 .5 D5 .5 C5 1 A4 1 G4 .5 G4 .5 A4 1 D5 1 B4 1 C5 3 R 2',
    bass: 'R 1 C 3 F 3 D 3 G 3 E 3 F 3 G 3 C 3 R 2',
    bar: 3,
  },
  // 平安夜，6/8 拍（以四分音符为 1 拍）
  silent: {
    beat: 0.44,
    mel: 'G4 1.5 A4 .5 G4 1 E4 3 G4 1.5 A4 .5 G4 1 E4 3 D5 2 D5 1 B4 3 C5 2 C5 1 G4 3 A4 2 A4 1 C5 1.5 B4 .5 A4 1 G4 1.5 A4 .5 G4 1 E4 3 ' +
      'A4 2 A4 1 C5 1.5 B4 .5 A4 1 G4 1.5 A4 .5 G4 1 E4 3 D5 2 D5 1 F5 1.5 D5 .5 B4 1 C5 3 E5 3 C5 1 G4 1 E4 1 G4 1.5 F4 .5 D4 1 C4 6 R 3',
    bass: 'C 3 C 3 C 3 C 3 G 3 G 3 C 3 C 3 F 3 F 3 C 3 C 3 F 3 F 3 C 3 C 3 G 3 G 3 C 3 C 3 C 3 G 3 C 6 R 3',
    bar: 3,
  },
};

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
function freq(name) {
  const m = /^([A-G]#?)(\d)$/.exec(name); if (!m) return 0;
  return 440 * Math.pow(2, (NOTE[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12);
}
function parse(str) {
  const t = str.trim().split(/\s+/), out = [];
  for (let i = 0; i < t.length; i += 2) out.push([t[i], Number(t[i + 1])]);
  return out;
}

export class MusicBox {
  constructor() { this.ctx = null; this.playing = false; }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = 0.55;
      // 简单混响
      const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      const conv = ctx.createConvolver(); conv.buffer = ir;
      const wet = ctx.createGain(); wet.gain.value = 0.32;
      this.bus = ctx.createGain();
      this.bus.connect(this.master); this.bus.connect(conv); conv.connect(wet); wet.connect(this.master);
      this.master.connect(ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  // 录屏用：返回一个包含音乐的 MediaStream
  streamDestination() {
    const ctx = this.ensure(); if (!ctx) return null;
    if (!this.dest) { this.dest = ctx.createMediaStreamDestination(); this.master.connect(this.dest); }
    return this.dest.stream;
  }
  tone(f, when, dur, vol, isBass) {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.connect(this.bus);
    const decay = isBass ? Math.min(1.4, dur * 1.2 + 0.3) : Math.min(2.2, 0.9 + dur * 0.5);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    const partials = isBass ? [[1, 1], [2, 0.25]] : [[1, 1], [3.0, 0.18], [4.16, 0.08], [2, 0.12]];
    for (const [m, a] of partials) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const og = ctx.createGain(); og.gain.value = a;
      if (m > 2) { og.gain.setValueAtTime(a, when); og.gain.exponentialRampToValueAtTime(0.0001, when + 0.25); }
      o.connect(og); og.connect(g); o.start(when); o.stop(when + decay + 0.05);
    }
  }
  // length of one full play-through, in seconds
  duration(id) { const s = SONGS[id]; return s ? parse(s.mel).reduce((a, [, b]) => a + b, 0) * s.beat : 0; }
  play(id, { loop = true } = {}) {
    this.stop();
    if (!SONGS[id]) return;
    const ctx = this.ensure(); if (!ctx) return;
    const song = SONGS[id];
    this.playing = true; this.song = song;
    this.mel = parse(song.mel); this.bass = parse(song.bass);
    const start = ctx.currentTime + 0.12;
    this.mi = 0; this.bi = 0; this.mt = start; this.bt = start;
    const sched = () => {
      if (!this.playing) return;
      const horizon = ctx.currentTime + 0.6;
      while (this.mt < horizon) {
        const [n, b] = this.mel[this.mi]; const d = b * song.beat;
        if (n !== 'R') this.tone(freq(n), this.mt, d, 0.22, false);
        this.mt += d; this.mi = (this.mi + 1) % this.mel.length;
        if (this.mi === 0) { if (!loop) { this.mt = Infinity; break; } this.bt = this.mt; this.bi = 0; }
      }
      while (this.bt < horizon && this.bi < this.bass.length) {
        const [n, b] = this.bass[this.bi]; const d = b * song.beat;
        if (n !== 'R') {
          this.tone(freq(n + '3'), this.bt, d, 0.11, true);
          if (b >= 2) this.tone(freq(n + '3') * 1.5, this.bt + song.beat * (song.bar === 3 ? 1 : 2), d / 2, 0.07, true);
        }
        this.bt += d; this.bi++;
      }
      this.timer = setTimeout(sched, 150);
    };
    sched();
  }
  stop() { this.playing = false; clearTimeout(this.timer); }
  // ---- paper sounds built from filtered noise ----
  noiseBuf() {
    if (!this._noise) { const ctx = this.ctx, n = ctx.sampleRate; this._noise = ctx.createBuffer(1, n, n); const d = this._noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
    return this._noise;
  }
  noise(t, dur, { type = 'bandpass', f0 = 2000, f1 = f0, q = 0.8, vol = 0.2, attack = 0.01, flutter = 0 } = {}) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this.noiseBuf(); src.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    if (flutter) for (let i = 1; i < flutter; i++) { const tt = t + attack + (dur - attack) * i / flutter; g.gain.linearRampToValueAtTime(vol * (0.35 + 0.65 * Math.random()), tt); }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(this.bus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  thump(t, f = 140, vol = 0.25, dur = 0.12) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.02);
  }
  popBlip(t, f = 600, vol = 0.12) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f * 0.6, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.05); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.2);
  }

  // sound effects for tapping stickers (and the envelope / card opening)
  sfx(kind) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    if (kind === 'chalk') { this.noise(t, 0.9, { type: 'lowpass', f0: 1800, f1: 300, vol: 0.45, attack: 0.02 }); this.thump(t, 90, 0.25, 0.2); return; }
    if (kind === 'dip') { this.noise(t, 0.25, { f0: 900, f1: 500, q: 1.2, vol: 0.12, attack: 0.03 }); return; }
    if (kind === 'grab') { this.noise(t, 0.05, { type: 'bandpass', f0: 2400, q: 1.5, vol: 0.3, attack: 0.002 }); this.thump(t, 170, 0.12, 0.07); return; }
    if (kind === 'step') { this.noise(t, 0.04, { type: 'bandpass', f0: 1400, q: 1.2, vol: 0.12, attack: 0.002 }); return; }
    if (kind === 'ornament') { [1568, 2093, 2637].forEach((f, i) => this.tone(f, t + i * 0.05, 0.4, 0.07, false)); this.noise(t, 0.05, { type: 'bandpass', f0: 2400, q: 1.5, vol: 0.25, attack: 0.002 }); return; }
    if (kind === 'slip') { this.noise(t, 0.35, { f0: 3000, f1: 1200, q: 2, vol: 0.2, attack: 0.01 }); this.boingAt(t + 0.05, 600, 200, 0.35, 0.14); return; }
    if (kind === 'allez') { this.boingAt(t, 300, 700, 0.18, 0.15); [784, 988].forEach((f, i) => this.tone(f, t + 0.12 + i * 0.08, 0.2, 0.07, false)); return; }
    if (kind === 'charge') { this.boingAt(t, 200, 500, 0.6, 0.08); return; }
    if (kind === 'dyno') { this.noise(t, 0.45, { f0: 600, f1: 2600, q: 0.8, vol: 0.22, attack: 0.05 }); this.boingAt(t, 250, 900, 0.3, 0.12); return; }
    if (kind === 'catch') { this.thump(t, 120, 0.35, 0.15); this.noise(t, 0.08, { type: 'bandpass', f0: 2000, q: 1.2, vol: 0.3, attack: 0.002 }); return; }
    if (kind === 'cheer') { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, t + i * 0.07, 0.35, 0.08, false)); this.noise(t + 0.1, 1.2, { f0: 1500, f1: 900, q: 0.5, vol: 0.12, attack: 0.2, flutter: 9 }); return; }
    if (kind === 'firework') { this.noise(t, 0.12, { type: 'lowpass', f0: 900, f1: 200, vol: 0.3, attack: 0.005 }); for (let i = 0; i < 6; i++) this.noise(t + 0.15 + Math.random() * 0.4, 0.03, { type: 'highpass', f0: 4000, vol: 0.1, attack: 0.002 }); return; }
    if (kind === 'wave') { this.boingAt(t, 500, 800, 0.15, 0.1); return; }
    if (kind === 'untie') {
      this.noise(t, 0.45, { f0: 700, f1: 2600, q: 0.9, vol: 0.2, attack: 0.05, flutter: 3 });
      this.boingAt(t + 0.55, 260, 720, 0.22, 0.2); this.thump(t + 0.55, 140, 0.2, 0.14);
      [1319, 1568, 1976, 2637].forEach((f, i) => this.tone(f, t + 1.2 + i * 0.09, 0.5, 0.06, false));
      return;
    }
    if (kind === 'envelope') {
      // the wax seal snaps like a dry twig: sharp click, woody "tock", a few splinters
      const c = t + 0.03;
      this.noise(c, 0.012, { type: 'highpass', f0: 2200, vol: 0.9, attack: 0.0005 });
      this.noise(c, 0.075, { type: 'bandpass', f0: 1450, f1: 1150, q: 9, vol: 1.6, attack: 0.0008 });
      this.noise(c + 0.012, 0.055, { type: 'bandpass', f0: 2400, f1: 2000, q: 11, vol: 1.1, attack: 0.0008 });
      [0.024, 0.038, 0.055, 0.07].forEach((d, i) => this.noise(c + d, 0.01, { type: 'highpass', f0: 3000 + i * 400, vol: 0.4 - i * 0.07, attack: 0.0005 }));
      this.thump(c, 420, 0.18, 0.04);
      // a short swish as the card slides out of the envelope
      this.noise(t + 1.32, 0.38, { f0: 800, f1: 2600, q: 0.9, vol: 0.16, attack: 0.07 });
      return;
    }
    if (kind === 'levelup') {
      [523, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.075, 0.3, 0.1, false));
      this.tone(1568, t + 0.33, 0.5, 0.06, false); this.tone(2093, t + 0.4, 0.5, 0.05, false);
      return;
    }
    if (kind === 'cardOpen') {
      // paper unfolds, pop-ups spring up one after another, a little chime
      this.noise(t, 1.2, { f0: 900, f1: 2800, q: 0.7, vol: 0.14, attack: 0.2, flutter: 6 });
      [0.75, 0.92, 1.08, 1.22, 1.36, 1.5].forEach((d, i) => this.popBlip(t + d, 480 + i * 70, 0.1));
      [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, t + 1.75 + i * 0.09, 0.4, 0.06, false));
      return;
    }
    if (kind === 'tug') { this.thump(t, 110, 0.3, 0.18); this.noise(t, 0.22, { f0: 500, f1: 220, q: 3, vol: 0.18, attack: 0.01 }); this.boingAt(t + 0.05, 180, 340, 0.12); return; }
    if (kind === 'plop') {
      this.boingAt(t, 520, 120, 0.4, 0.2);
      this.thump(t + 0.32, 90, 0.4, 0.3);
      this.noise(t + 0.32, 0.6, { type: 'lowpass', f0: 1200, f1: 200, vol: 0.35, attack: 0.01 });
      return;
    }
    if (kind === 'whoosh') { this.noise(t, 0.7, { f0: 500, f1: 3000, q: 0.7, vol: 0.18, attack: 0.25, flutter: 5 }); return; }
    if (kind === 'swish') { this.noise(t, 0.28, { f0: 900, f1: 3200, q: 1, vol: 0.14, attack: 0.08 }); return; }
    if (kind === 'unfold') { this.noise(t, 0.5, { f0: 1500, f1: 2600, q: 0.8, vol: 0.14, attack: 0.05, flutter: 4 }); [1319, 1568, 2093].forEach((f, i) => this.tone(f, t + 0.15 + i * 0.08, 0.3, 0.06, false)); return; }
    if (kind === 'drop') { this.thump(t, 160, 0.25, 0.12); [1568, 1976, 2349].forEach((f, i) => this.tone(f, t + 0.06 + i * 0.05, 0.25, 0.06, false)); return; }
    if (kind === 'chomp') { [0, 0.07, 0.15].forEach((d, i) => this.noise(t + d, 0.06, { type: 'bandpass', f0: 2600 - i * 500, q: 2, vol: 0.5, attack: 0.002 })); this.thump(t, 200, 0.12, 0.06); return; }
    if (kind === 'gulp') { this.boingAt(t, 140, 300, 0.22, 0.14); return; }
    if (kind === 'hoho') { [0, 0.26, 0.52].forEach(d => this.voice(t + d, 0.2)); return; }
    if (kind === 'giggle') { for (let i = 0; i < 6; i++) this.boingAt(t + i * 0.08, 700 + (i % 2) * 180, 950 + (i % 2) * 120, 0.07, 0.07); return; }
    if (kind === 'hatoff') { this.noise(t, 0.3, { f0: 1200, f1: 3500, q: 1, vol: 0.14, attack: 0.05 }); this.boingAt(t + 0.05, 400, 900, 0.18, 0.15); return; }
    if (kind === 'jingle') { [1568, 1976, 2349, 1976].forEach((f, i) => this.tone(f, t + i * 0.06, 0.25, 0.07, false)); return; }
    if (kind === 'chime') { [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, t + i * 0.08, 0.4, 0.07, false)); return; }
    const o = ctx.createOscillator(), g = ctx.createGain(); o.connect(g); g.connect(this.bus);
    o.type = kind === 'wobble' ? 'triangle' : 'sine';
    if (kind === 'boing') { o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.12); o.frequency.exponentialRampToValueAtTime(330, t + 0.3); }
    else if (kind === 'wobble') { o.frequency.setValueAtTime(420, t); for (let i = 1; i <= 6; i++) o.frequency.linearRampToValueAtTime(i % 2 ? 520 : 400, t + i * 0.05); }
    else { o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(1300, t + 0.08); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.start(t); o.stop(t + 0.4);
  }
  boingAt(t, f0, f1, dur = 0.3, vol = 0.16) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur + 0.1);
  }
  // a jolly low "ho!" — two detuned saw waves through a vowel-ish filter
  voice(t, dur = 0.2) {
    const ctx = this.ctx, g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 2.5;
    const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 1100;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const d of [0, 4]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(150 + d, t); o.frequency.exponentialRampToValueAtTime(110 + d, t + dur); o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
    f.connect(f2); f2.connect(g); g.connect(this.bus);
  }
  // little "ding" when a charm is pulled
  ding(pitch = 1) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    this.tone(1318.5 * pitch, t, 0.3, 0.12, false); this.tone(1975.5 * pitch, t + 0.07, 0.3, 0.08, false);
  }
  setMuted(m) { if (this.master) this.master.gain.value = m ? 0 : 0.55; }
}

export const musicBox = new MusicBox();
