import { useState } from 'react';
import { motion } from 'framer-motion';
import type { RoundHighlights, RoundConfig } from '../types';
import { CountUp } from './Fx';

export const fmtNum = (n: number) => Math.round(n).toLocaleString('pt-BR');

/** Resposta certa para mostrar (no chutômetro é um número com unidade). */
export function answerLabel(round: RoundConfig): string {
  if (round.type === 'estimate' && round.estimate && round.correctAnswer) {
    return `${fmtNum(Number(round.correctAnswer))} ${round.estimate.unit}`;
  }
  return round.correctAnswer ?? '';
}

/** Celular: controle deslizante + ajuste fino + confirmar. */
export function EstimatePicker({ cfg, disabled, onConfirm }: {
  cfg: { min: number; max: number; step: number; unit: string };
  disabled: boolean;
  onConfirm: (v: number) => void;
}) {
  const [value, setValue] = useState(Math.round((cfg.min + cfg.max) / 2 / cfg.step) * cfg.step);
  const [touched, setTouched] = useState(false);
  const clamp = (v: number) => Math.max(cfg.min, Math.min(cfg.max, v));
  const bump = (d: number) => { setTouched(true); setValue(v => clamp(v + d)); };
  const pct = ((value - cfg.min) / (cfg.max - cfg.min)) * 100;
  const fine = cfg.step * 10;

  return (
    <div className={`glass-strong rounded-3xl p-5 mb-4 ${disabled ? 'opacity-60' : ''}`}>
      <p className="text-center font-display text-white/50 text-sm mb-1">Seu chute</p>
      <p className="text-center font-display font-bold text-5xl text-neon-yellow tabular-nums mb-4">
        {fmtNum(value)} <span className="text-2xl text-white/60">{cfg.unit}</span>
      </p>
      <input type="range" min={cfg.min} max={cfg.max} step={cfg.step} value={value} disabled={disabled}
        onChange={(e) => { setTouched(true); setValue(Number(e.target.value)); }}
        className="range-neon w-full"
        style={{ background: `linear-gradient(90deg, #FFD60A ${pct}%, rgba(255,255,255,0.12) ${pct}%)` }} />
      <div className="flex justify-between text-xs text-white/40 font-display mt-1">
        <span>{fmtNum(cfg.min)}</span><span>{fmtNum(cfg.max)}</span>
      </div>
      <div className="grid grid-cols-4 gap-2 mt-3">
        {[-fine, -cfg.step, cfg.step, fine].map(d => (
          <button key={d} disabled={disabled} onClick={() => bump(d)}
            className="glass rounded-xl py-2 font-display font-bold text-white active:scale-95 transition-transform">
            {d > 0 ? '+' : '−'}{fmtNum(Math.abs(d))}
          </button>
        ))}
      </div>
      <motion.button whileTap={{ scale: 0.96 }} disabled={disabled || !touched} onClick={() => onConfirm(value)}
        className={`mt-4 w-full py-4 rounded-2xl font-display font-bold text-xl transition-all ${
          disabled || !touched ? 'bg-white/10 text-white/40' : 'bg-gradient-to-r from-neon-yellow to-neon-orange text-black glow-yellow'}`}>
        {disabled ? 'Chute enviado!' : touched ? '✅ Cravar esse chute' : 'Arraste para chutar'}
      </motion.button>
    </div>
  );
}

/** Revelação: régua com o chute de cada um e a resposta certa. */
export function EstimateReveal({ h, tv = true, meId }: { h: RoundHighlights; tv?: boolean; meId?: string | null }) {
  const est = h.estimate;
  if (!est) return null;
  const pos = (v: number) => `${((v - est.min) / (est.max - est.min)) * 100}%`;
  const shown = tv ? est.guesses.slice(0, 40) : est.guesses.filter(g => g.playerId === meId);
  const mine = est.guesses.find(g => g.playerId === meId);

  return (
    <div className={`w-full ${tv ? 'max-w-6xl' : ''} flex flex-col items-center gap-4`}>
      <p className={`font-display font-bold text-neon-yellow tabular-nums ${tv ? 'text-7xl' : 'text-4xl'}`}>
        <CountUp to={est.answer} duration={1.4} format={fmtNum} /> <span className="text-white/60 text-[0.5em]">{est.unit}</span>
      </p>
      <div className={`relative w-full ${tv ? 'h-40 mt-16' : 'h-24 mt-10'}`}>
        <div className="absolute left-0 right-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-white/15" />
        {shown.map((g, i) => (
          <motion.div key={g.playerId} className="absolute top-1/2 flex flex-col items-center -translate-x-1/2"
            style={{ left: pos(g.value) }}
            initial={{ y: -80, opacity: 0 }} animate={{ y: '-100%', opacity: 1 }} transition={{ delay: 0.4 + i * 0.04, type: 'spring' }}>
            <span className={tv ? 'text-4xl' : 'text-3xl'}>{g.avatar}</span>
            <span className="w-0.5 h-4 bg-white/50" />
          </motion.div>
        ))}
        <motion.div className="absolute top-0 bottom-0 flex flex-col items-center -translate-x-1/2" style={{ left: pos(est.answer) }}
          initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 1.5, duration: 0.4 }}>
          <span className={`w-1.5 flex-1 rounded-full bg-neon-green ${tv ? 'shadow-[0_0_24px_#06D6A0]' : ''}`} />
          <span className={`font-display font-bold text-neon-green ${tv ? 'text-2xl' : 'text-sm'}`}>🎯 resposta</span>
        </motion.div>
        <div className={`absolute left-0 -bottom-2 text-white/40 font-display ${tv ? 'text-xl' : 'text-xs'}`}>{fmtNum(est.min)}</div>
        <div className={`absolute right-0 -bottom-2 text-white/40 font-display ${tv ? 'text-xl' : 'text-xs'}`}>{fmtNum(est.max)}</div>
      </div>
      {tv && est.guesses.length > 0 && (
        <div className="flex flex-wrap justify-center gap-3 text-xl font-display mt-2">
          {est.guesses.slice(0, 3).map((g, i) => (
            <span key={g.playerId} className={`rounded-2xl px-4 py-2 ${i === 0 ? 'bg-neon-yellow/20 ring-2 ring-neon-yellow/50' : 'glass'}`}>
              {['🥇', '🥈', '🥉'][i]} {g.avatar} <b>{g.name}</b> · {fmtNum(g.value)} {est.unit} · +{g.points}
            </span>
          ))}
        </div>
      )}
      {!tv && (
        <p className="text-center font-display text-white/80">
          {mine
            ? <>Seu chute: <b className="text-neon-yellow">{fmtNum(mine.value)} {est.unit}</b> · errou por {fmtNum(Math.abs(mine.value - est.answer))} · {est.guesses.findIndex(g => g.playerId === meId) + 1}º mais perto</>
            : 'Você não chutou'}
        </p>
      )}
    </div>
  );
}
