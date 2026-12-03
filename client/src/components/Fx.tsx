import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { sfx } from '../services/sfx';

// ─── Emoji animado (Noto, Google) ──────────────────────────
// Usado só na TV: cada um pesa 100–700 KB, então nos celulares fica o emoji da fonte.
const failed = new Set<string>();
const code = (e: string) => Array.from(e).map(c => c.codePointAt(0)!.toString(16)).filter(c => c !== 'fe0f').join('_');

export function Emoji({ e, size, animated = true, className = '' }: { e: string; size: number; animated?: boolean; className?: string }) {
  const cp = code(e);
  const [state, setState] = useState<'loading' | 'ok' | 'fail'>(animated && !failed.has(cp) ? 'loading' : 'fail');
  useEffect(() => { setState(animated && !failed.has(cp) ? 'loading' : 'fail'); }, [cp, animated]);
  const text = <span className="leading-none" style={{ fontSize: size * 0.86 }}>{e}</span>;
  if (state === 'fail') return <span className={`inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }}>{text}</span>;
  // o emoji da fonte aparece na hora; o animado entra por cima quando terminar de baixar
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`} style={{ width: size, height: size }}>
      {state === 'loading' && text}
      <img src={notoUrl(e)} alt={e} width={size} height={size} draggable={false}
        className={`select-none ${state === 'ok' ? '' : 'absolute inset-0 opacity-0'}`}
        onLoad={() => setState('ok')}
        onError={() => { failed.add(cp); setState('fail'); }} />
    </span>
  );
}

export const notoUrl = (e: string) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${code(e)}/512.webp`;

/** Esquenta o cache dos emojis animados (só na TV). */
export function preloadEmoji(list: string[]) {
  for (const e of list) { const img = new Image(); img.src = notoUrl(e); }
}

// ─── Contagem 3 · 2 · 1 ────────────────────────────────────
export function Countdown({ count, size = 'tv', sound = false }: { count: number; size?: 'tv' | 'phone'; sound?: boolean }) {
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!sound || last.current === count) return;
    last.current = count;
    if (count > 0) sfx.count();
  }, [count, sound]);
  const tv = size === 'tv';
  const colors = ['#FF006E', '#FFD60A', '#06D6A0'];
  const color = colors[(Math.max(1, count) - 1) % 3];
  return (
    <div className="relative flex items-center justify-center" style={{ width: tv ? 520 : 260, height: tv ? 520 : 260 }}>
      <AnimatePresence>
        <motion.div key={`ring-${count}`} className="absolute inset-0 rounded-full"
          style={{ border: `${tv ? 14 : 8}px solid ${color}`, boxShadow: `0 0 60px ${color}` }}
          initial={{ scale: 0.4, opacity: 0.9 }} animate={{ scale: 1.25, opacity: 0 }} transition={{ duration: 0.9, ease: 'easeOut' }} />
      </AnimatePresence>
      <AnimatePresence mode="popLayout">
        <motion.span key={count}
          initial={{ scale: 2.4, opacity: 0, rotate: -12 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.4, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 18 }}
          className="font-display font-bold leading-none" style={{ fontSize: tv ? '18rem' : '9rem', color, textShadow: `0 0 50px ${color}` }}>
          {Math.max(1, count)}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

/** "VAI!" que estoura por cima da tela quando a rodada começa. */
export function GoFlash({ tv = true, sound = false }: { tv?: boolean; sound?: boolean }) {
  const [show, setShow] = useState(true);
  useEffect(() => {
    if (sound) sfx.go();
    const t = setTimeout(() => setShow(false), 750);
    return () => clearTimeout(t);
  }, [sound]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="fixed inset-0 z-[60] flex items-center justify-center pointer-events-none"
          initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <motion.span initial={{ scale: 0.3, rotate: -8 }} animate={{ scale: [0.3, 1.15, 1], rotate: 0 }} exit={{ scale: 1.6 }}
            transition={{ duration: 0.45 }}
            className={`font-display font-bold gradient-text drop-shadow-2xl ${tv ? 'text-[14rem]' : 'text-8xl'}`}>VAI!</motion.span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Confete ───────────────────────────────────────────────
const CONFETTI_COLORS = ['#FF006E', '#3A86FF', '#06D6A0', '#FFD60A', '#FB5607', '#8338EC'];

export function Confetti({ count = 80, duration = 3.2 }: { count?: number; duration?: number }) {
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => ({
    i,
    x: Math.random() * 100,
    drift: (Math.random() - 0.5) * 30,
    delay: Math.random() * 0.6,
    rot: Math.random() * 720 - 360,
    w: 6 + Math.random() * 8,
    h: 10 + Math.random() * 10,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    dur: duration * (0.7 + Math.random() * 0.6),
  })), [count, duration]);
  return (
    <div className="pointer-events-none fixed inset-0 z-[55] overflow-hidden">
      {bits.map(b => (
        <motion.div key={b.i} className="absolute top-0 rounded-sm"
          style={{ left: `${b.x}%`, width: b.w, height: b.h, background: b.color }}
          initial={{ y: '-10vh', x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: '110vh', x: `${b.drift}vw`, rotate: b.rot, opacity: [1, 1, 0.8] }}
          transition={{ duration: b.dur, delay: b.delay, ease: 'easeIn' }} />
      ))}
    </div>
  );
}

/** Número que conta de 0 até o valor (pontos, km...). */
export function CountUp({ to, duration = 0.9, format = (n: number) => String(Math.round(n)) }: { to: number; duration?: number; format?: (n: number) => string }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / (duration * 1000));
      setV(to * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, duration]);
  return <>{format(v)}</>;
}
