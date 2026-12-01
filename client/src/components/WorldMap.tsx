import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { WORLD_MAP_SRC, toPct, fromPct } from './geo';
import type { LatLon } from '../types';

export interface MapPin {
  key: string;
  lat: number;
  lon: number;
  label?: string;   // emoji/avatar dentro do pino
  highlight?: boolean;
}

/** Mapa com pinos (palpites) e alvo, com linhas ligando cada palpite ao alvo. */
export function MapView({ pins, target, className = '' }: { pins: MapPin[]; target?: LatLon | null; className?: string }) {
  const t = target ? toPct(target.lat, target.lon) : null;
  return (
    <div className={`relative w-full aspect-[2/1] rounded-2xl overflow-hidden ring-1 ring-white/10 ${className}`}>
      <img src={WORLD_MAP_SRC} alt="Mapa-múndi" className="absolute inset-0 w-full h-full" draggable={false} />
      {t && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 50" preserveAspectRatio="none">
          {pins.map((p, i) => {
            const q = toPct(p.lat, p.lon);
            return (
              <motion.line key={p.key} x1={q.x} y1={q.y / 2} x2={t.x} y2={t.y / 2}
                stroke={p.highlight ? '#FFD60A' : 'rgba(255,255,255,0.55)'} strokeWidth={p.highlight ? 0.35 : 0.2}
                strokeDasharray="0.8 0.6" vectorEffect="non-scaling-stroke"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.6 + i * 0.08, duration: 0.6 }} />
            );
          })}
        </svg>
      )}
      {pins.map((p, i) => {
        const q = toPct(p.lat, p.lon);
        return (
          <motion.div key={p.key} className="absolute -translate-x-1/2 -translate-y-full"
            style={{ left: `${q.x}%`, top: `${q.y}%` }}
            initial={{ scale: 0, y: -10 }} animate={{ scale: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06, type: 'spring' }}>
            <div className={`flex flex-col items-center ${p.highlight ? 'z-10' : ''}`}>
              <span className={`rounded-full px-1.5 leading-tight ${p.highlight ? 'bg-neon-yellow text-black' : 'bg-white/90 text-black'} text-sm md:text-lg shadow`}>
                {p.label ?? '📍'}
              </span>
              <span className={`w-0.5 h-2 ${p.highlight ? 'bg-neon-yellow' : 'bg-white/90'}`} />
            </div>
          </motion.div>
        );
      })}
      {t && (
        <motion.div className="absolute -translate-x-1/2 -translate-y-1/2 text-2xl md:text-5xl drop-shadow-[0_0_12px_rgba(255,214,10,0.9)]"
          style={{ left: `${t.x}%`, top: `${t.y}%` }}
          initial={{ scale: 0 }} animate={{ scale: [0, 1.6, 1] }} transition={{ duration: 0.7 }}>
          ⭐
        </motion.div>
      )}
    </div>
  );
}

const ZOOMS = [1, 2.5, 5];

/** Mapa para o celular: toque marca o palpite; botões de zoom; confirmação separada. */
export function MapPicker({ disabled, onConfirm }: { disabled: boolean; onConfirm: (p: LatLon) => void }) {
  const [zoomIdx, setZoomIdx] = useState(0);
  const [pick, setPick] = useState<{ x: number; y: number } | null>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const zoom = ZOOMS[zoomIdx];

  const onTap = (e: React.MouseEvent) => {
    if (disabled || !innerRef.current) return;
    const r = innerRef.current.getBoundingClientRect();
    setPick({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  };

  const changeZoom = (next: number) => {
    const sc = scrollRef.current;
    // mantém o palpite (ou o centro atual) visível depois do zoom
    let fx = 0.5, fy = 0.5;
    if (pick) { fx = pick.x / 100; fy = pick.y / 100; }
    else if (sc && sc.scrollWidth) {
      fx = (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth;
      fy = (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight;
    }
    setZoomIdx(next);
    requestAnimationFrame(() => {
      if (!sc) return;
      sc.scrollLeft = fx * sc.scrollWidth - sc.clientWidth / 2;
      sc.scrollTop = fy * sc.scrollHeight - sc.clientHeight / 2;
    });
  };

  return (
    <div className="w-full">
      <div ref={scrollRef} className="w-full aspect-[2/1] rounded-2xl overflow-auto ring-2 ring-white/10 bg-[#0d2a4a]">
        <div ref={innerRef} onClick={onTap} className="relative cursor-crosshair"
          style={{ width: `${zoom * 100}%`, aspectRatio: '2 / 1' }}>
          <img src={WORLD_MAP_SRC} alt="Mapa-múndi" className="absolute inset-0 w-full h-full" draggable={false} />
          {pick && (
            <div className="absolute -translate-x-1/2 -translate-y-full text-2xl pointer-events-none"
              style={{ left: `${pick.x}%`, top: `${pick.y}%` }}>📍</div>
          )}
        </div>
      </div>
      <div className="flex gap-2 mt-2">
        <button onClick={() => changeZoom(Math.max(0, zoomIdx - 1))} disabled={zoomIdx === 0}
          className="glass rounded-xl px-4 py-2 font-display font-bold text-white disabled:opacity-30">➖</button>
        <button onClick={() => changeZoom(Math.min(ZOOMS.length - 1, zoomIdx + 1))} disabled={zoomIdx === ZOOMS.length - 1}
          className="glass rounded-xl px-4 py-2 font-display font-bold text-white disabled:opacity-30">➕</button>
        <button onClick={() => pick && onConfirm(fromPct(pick.x, pick.y))} disabled={disabled || !pick}
          className="flex-1 rounded-xl py-2 font-display font-bold text-white bg-gradient-to-r from-neon-green to-neon-blue disabled:opacity-30">
          {disabled ? 'Palpite enviado ✓' : pick ? '📍 Confirmar palpite' : 'Toque no mapa'}
        </button>
      </div>
    </div>
  );
}
