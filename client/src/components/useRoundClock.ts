import { useEffect, useState } from 'react';
import { useGame } from '../App';

/**
 * Progresso contínuo da rodada (0 → 1), atualizado a cada quadro.
 * O servidor só manda o cronômetro de segundo em segundo; o relógio local
 * (ancorado no início da rodada) deixa zoom, desfoque e anel do tempo suaves.
 */
export function useRoundProgress(active = true): { progress: number; remainingMs: number } {
  const { roundClock } = useGame();
  const calc = () => {
    if (!roundClock) return { progress: 0, remainingMs: 0 };
    const total = roundClock.timeLimit * 1000;
    const elapsed = Math.max(0, performance.now() - roundClock.startedAt);
    return { progress: total > 0 ? Math.min(1, elapsed / total) : 1, remainingMs: Math.max(0, total - elapsed) };
  };
  const [v, setV] = useState(calc);

  useEffect(() => {
    if (!active || !roundClock) { setV(calc()); return; }
    let raf = 0;
    const loop = () => {
      const next = calc();
      setV(next);
      if (next.progress < 1) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, roundClock?.startedAt, roundClock?.timeLimit]);

  return v;
}

/** Baixa as imagens antes da hora para elas aparecerem na hora certa. */
const preloaded = new Set<string>();
export function preloadImages(urls: Array<string | undefined>) {
  for (const u of urls) {
    if (!u || preloaded.has(u)) continue;
    preloaded.add(u);
    const img = new Image();
    img.decoding = 'async';
    img.src = u;
  }
}
