import { useEffect, useRef } from 'react';
import { useRoundProgress } from './useRoundClock';
import { sfx } from '../services/sfx';

/**
 * Cronômetro em anel, que esvazia suavemente (relógio local da rodada).
 * Verde → amarelo → rosa; pulsa nos últimos 5 s. `sound` toca o tique (só na TV).
 */
export default function TimerRing({ size = 96, stroke, sound = false, paused = false, seconds }: {
  size?: number;
  stroke?: number;
  sound?: boolean;
  /** congela o anel (ex.: fase "tem certeza?") */
  paused?: boolean;
  /** número a mostrar (o do servidor); se ausente, usa o relógio local */
  seconds?: number;
}) {
  const { progress, remainingMs } = useRoundProgress(!paused);
  const secs = seconds ?? Math.ceil(remainingMs / 1000);
  const left = paused ? 1 : 1 - progress;
  const sw = stroke ?? Math.max(4, size * 0.09);
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const urgent = !paused && secs <= 5 && secs > 0;
  const color = left > 0.5 ? '#06D6A0' : left > 0.22 ? '#FFD60A' : '#FF006E';

  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    if (!sound || !urgent || lastTick.current === secs) return;
    lastTick.current = secs;
    sfx.tick();
  }, [secs, urgent, sound]);

  return (
    <div className={`relative shrink-0 ${urgent ? 'animate-heartbeat' : ''}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgba(10,10,26,0.72)" stroke="rgba(255,255,255,0.12)" strokeWidth={sw} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - left)}
          style={{ filter: `drop-shadow(0 0 ${size * 0.06}px ${color})`, transition: 'stroke 0.4s' }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-display font-bold tabular-nums"
        style={{ fontSize: size * 0.38, color: urgent ? '#FF006E' : '#fff' }}>
        {paused ? '⏸' : Math.max(0, secs)}
      </span>
    </div>
  );
}
