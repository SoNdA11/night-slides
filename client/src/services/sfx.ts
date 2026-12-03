/**
 * Efeitos sonoros sintetizados (Web Audio): nada para baixar, funciona offline.
 * A TV toca tudo; o celular só o próprio acerto/erro (e vibra).
 *
 * O navegador só libera áudio depois de um gesto do usuário: `unlockAudio()` é
 * chamado no primeiro clique/tecla. Dentro do deck (iframe) o deck passa
 * allow="autoplay", e as teclas do apresentador contam como gesto.
 */

let ctx: AudioContext | null = null;
let muted = false;
try { muted = localStorage.getItem('gn_muted') === '1'; } catch { /* sem armazenamento */ }

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  ac();
}

export function isMuted() { return muted; }

export function toggleMute(): boolean {
  muted = !muted;
  try { localStorage.setItem('gn_muted', muted ? '1' : '0'); } catch { /* sem armazenamento */ }
  return muted;
}

function tone(freq: number, start: number, dur: number, opts: { type?: OscillatorType; gain?: number; slideTo?: number } = {}) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
  const peak = opts.gain ?? 0.18;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(start: number, dur: number, gain = 0.12) {
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  const g = a.createGain();
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1800;
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(f).connect(g).connect(a.destination);
  src.start(a.currentTime + start);
}

export const sfx = {
  /** 3 · 2 · 1 */
  count: () => tone(660, 0, 0.18, { type: 'triangle', gain: 0.22 }),
  /** VAI! */
  go: () => { tone(880, 0, 0.12, { type: 'square', gain: 0.12 }); tone(1320, 0.08, 0.35, { type: 'triangle', gain: 0.2 }); },
  /** últimos 5 segundos */
  tick: () => tone(1200, 0, 0.05, { type: 'square', gain: 0.06 }),
  /** alguém respondeu */
  pop: () => tone(520 + Math.random() * 260, 0, 0.09, { type: 'sine', gain: 0.1, slideTo: 900 }),
  /** alguém entrou na sala */
  join: () => { tone(523, 0, 0.1, { gain: 0.12 }); tone(784, 0.07, 0.16, { gain: 0.12 }); },
  /** tambor antes da resposta */
  reveal: () => { noise(0, 0.25, 0.1); tone(220, 0, 0.3, { type: 'sawtooth', gain: 0.06, slideTo: 440 }); tone(660, 0.28, 0.5, { type: 'triangle', gain: 0.2 }); },
  correct: () => { tone(660, 0, 0.12, { type: 'triangle' }); tone(880, 0.1, 0.12, { type: 'triangle' }); tone(1320, 0.2, 0.3, { type: 'triangle' }); },
  wrong: () => { tone(300, 0, 0.18, { type: 'sawtooth', gain: 0.08, slideTo: 200 }); tone(200, 0.16, 0.3, { type: 'sawtooth', gain: 0.08, slideTo: 120 }); },
  /** fanfarra do campeão */
  fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.3, { type: 'triangle', gain: 0.18 })); tone(1047, 0.6, 0.9, { type: 'triangle', gain: 0.2 }); },
  whoosh: () => noise(0, 0.35, 0.08),
};

export function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* sem vibração */ }
}
