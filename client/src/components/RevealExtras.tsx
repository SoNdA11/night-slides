import { motion } from 'framer-motion';
import type { RoundConfig, RoundHighlights, Award, Player } from '../types';
import { MapView } from './WorldMap';
import { formatKm } from './geo';

const big = (tv: boolean, a: string, b: string) => (tv ? a : b);

/** Quantos acertaram + quem foi o mais rápido. */
export function RoundStats({ h, tv = true }: { h: RoundHighlights; tv?: boolean }) {
  const pct = h.answered ? Math.round((h.correctCount / h.answered) * 100) : 0;
  return (
    <div className={`flex flex-wrap justify-center gap-3 ${tv ? 'text-2xl' : 'text-sm'}`}>
      {h.roundType !== 'map' && h.roundType !== 'duel' && h.roundType !== 'estimate' && (
        <span className="glass rounded-2xl px-4 py-2 font-display">
          🎯 <b className="text-neon-green">{pct}%</b> da sala acertou
        </span>
      )}
      {h.fastest && (
        <span className="glass rounded-2xl px-4 py-2 font-display">
          ⚡ Mais rápido: {h.fastest.avatar} <b>{h.fastest.name}</b> ({h.fastest.seconds.toFixed(1)} s)
        </span>
      )}
    </div>
  );
}

/** Distribuição das respostas por opção (a certa em verde). */
export function AnswerBars({ h, tv = true }: { h: RoundHighlights; tv?: boolean }) {
  if (!h.distribution.length) return null;
  const max = Math.max(1, ...h.distribution.map(d => d.count));
  return (
    <div className={`w-full ${tv ? 'max-w-4xl space-y-3' : 'space-y-2'}`}>
      {h.distribution.map((d, i) => (
        <motion.div key={d.option} initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.2 + i * 0.1 }}
          className={`flex items-center gap-3 ${big(tv, 'text-2xl', 'text-sm')}`}>
          <span className={`font-display font-bold w-1/3 truncate text-right ${d.correct ? 'text-neon-green' : 'text-white/70'}`}>
            {d.correct ? '✅ ' : ''}{d.option}
          </span>
          <div className={`flex-1 bg-white/10 rounded-full ${big(tv, 'h-8', 'h-4')} overflow-hidden`}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${(d.count / max) * 100}%` }} transition={{ delay: 0.4 + i * 0.1, duration: 0.6 }}
              className={`h-full rounded-full ${d.correct ? 'bg-neon-green' : 'bg-neon-pink/70'}`} />
          </div>
          <span className="font-display font-bold w-12 text-white/80">{d.count}</span>
        </motion.div>
      ))}
    </div>
  );
}

/** Card da meta: por que era essa a resposta. */
export function Explanation({ round, tv = true }: { round: RoundConfig | null; tv?: boolean }) {
  if (!round?.explanation) return null;
  return (
    <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.8 }}
      className={`glass-strong rounded-3xl ${tv ? 'px-8 py-5 max-w-5xl' : 'px-4 py-3'} text-center`}>
      <p className={`font-display font-bold text-neon-yellow ${tv ? 'text-xl mb-1' : 'text-xs mb-1'}`}>🧠 A META</p>
      <p className={`text-white/90 ${tv ? 'text-2xl leading-snug' : 'text-sm'}`}>{round.explanation}</p>
    </motion.div>
  );
}

/** Mapa da revelação: alvo + todos os palpites; top 3 e o "turista perdido". */
export function MapReveal({ h, tv = true, meId }: { h: RoundHighlights; tv?: boolean; meId?: string | null }) {
  if (!h.map) return null;
  const guesses = h.map.guesses;
  const shown = tv ? guesses : guesses.filter(g => g.playerId === meId);
  const pins = shown.map((g, i) => ({ key: g.playerId, lat: g.lat, lon: g.lon, label: g.avatar, highlight: tv ? i === 0 : true }));
  const worst = guesses.length > 1 ? guesses[guesses.length - 1] : null;
  return (
    <div className={`w-full ${tv ? 'max-w-6xl' : ''} flex flex-col items-center gap-3`}>
      <MapView pins={pins} target={h.map.target} />
      {tv && guesses.length > 0 && (
        <div className="flex flex-wrap justify-center gap-3 text-xl font-display">
          {guesses.slice(0, 3).map((g, i) => (
            <span key={g.playerId} className={`rounded-2xl px-4 py-2 ${i === 0 ? 'bg-neon-yellow/20 ring-2 ring-neon-yellow/50' : 'glass'}`}>
              {['🥇', '🥈', '🥉'][i]} {g.avatar} <b>{g.name}</b> · {formatKm(g.km)} · +{g.points}
            </span>
          ))}
          {worst && worst.km > 1500 && (
            <span className="rounded-2xl px-4 py-2 bg-neon-pink/15 ring-2 ring-neon-pink/40">
              🤡 {worst.avatar} <b>{worst.name}</b> errou por {formatKm(worst.km)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

const TEAM = { red: { name: 'VERMELHO', dot: '🔴', bar: 'bg-red-500' }, blue: { name: 'AZUL', dot: '🔵', bar: 'bg-blue-500' } };

export function TeamBadge({ team, small = false }: { team: Player['team'] | undefined; small?: boolean }) {
  if (!team) return null;
  return (
    <span className={`font-display font-bold rounded-full ${small ? 'text-xs px-2 py-0.5' : 'text-sm px-3 py-1'} ${team === 'red' ? 'bg-red-500/20 text-red-300' : 'bg-blue-500/20 text-blue-300'}`}>
      {TEAM[team].dot} Time {TEAM[team].name === 'VERMELHO' ? 'Vermelho' : 'Azul'}
    </span>
  );
}

/** Placar da batalha de times. */
export function TeamBars({ h, tv = true }: { h: RoundHighlights; tv?: boolean }) {
  if (!h.teams) return null;
  const t = h.teams;
  return (
    <div className={`w-full ${tv ? 'max-w-4xl' : ''} space-y-3`}>
      {(['red', 'blue'] as const).map(k => (
        <div key={k} className={`flex items-center gap-3 font-display ${tv ? 'text-3xl' : 'text-base'}`}>
          <span className="w-60 whitespace-nowrap font-bold">{TEAM[k].dot} {TEAM[k].name}</span>
          <div className={`flex-1 bg-white/10 rounded-full ${tv ? 'h-10' : 'h-5'} overflow-hidden`}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${t[k].pct}%` }} transition={{ duration: 0.8 }} className={`h-full ${TEAM[k].bar}`} />
          </div>
          <span className="w-40 text-right">{t[k].pct}% <span className="text-white/40 text-base">({t[k].correct}/{t[k].total})</span></span>
        </div>
      ))}
      <p className={`text-center font-display font-bold text-neon-yellow ${tv ? 'text-3xl' : 'text-base'}`}>
        {t.winner === 'tie' ? `Empate! +${Math.floor(t.bonus / 2)} para todo mundo` : t.winner ? `${TEAM[t.winner].dot} Time ${TEAM[t.winner].name} venceu! +${t.bonus} para cada membro` : ''}
      </p>
    </div>
  );
}

export function DuelResult({ h, tv = true }: { h: RoundHighlights; tv?: boolean }) {
  if (!h.duel) return null;
  return (
    <div className={`text-center font-display ${tv ? 'text-4xl' : 'text-lg'}`}>
      {h.duel.winner
        ? <>⚔️ Vencedor do duelo: {h.duel.winner.avatar} <b className="text-neon-yellow">{h.duel.winner.name}</b>
            <p className={`${tv ? 'text-2xl' : 'text-sm'} text-white/60 mt-2`}>{h.duel.predictorsRight} pessoa(s) acertaram o palpite (+300)</p></>
        : <>⚔️ Nenhum duelista acertou!</>}
    </div>
  );
}

export function BetList({ h }: { h: RoundHighlights }) {
  if (!h.bets?.length) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2 max-w-5xl">
      {h.bets.slice(0, 12).map((b, i) => (
        <span key={i} className={`font-display text-xl rounded-2xl px-3 py-1 ${b.won ? 'bg-neon-green/15 text-neon-green' : 'bg-neon-pink/15 text-neon-pink'}`}>
          {b.avatar} {b.name} {b.won ? `+${b.stake * 2}` : `−${b.stake}`}
        </span>
      ))}
    </div>
  );
}

/** Prêmios do fim da noite. */
export function AwardsGrid({ awards, tv = true }: { awards: Award[]; tv?: boolean }) {
  if (!awards.length) return null;
  return (
    <div className={`grid ${tv ? 'grid-cols-5 gap-4 max-w-7xl' : 'grid-cols-2 gap-2'} w-full`}>
      {awards.map((a, i) => (
        <motion.div key={a.id} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 1.2 + i * 0.25 }}
          className={`glass-strong rounded-3xl ${tv ? 'p-5' : 'p-3'} text-center`}>
          <div className={tv ? 'text-6xl mb-2' : 'text-3xl'}>{a.icon}</div>
          <p className={`font-display font-bold text-neon-yellow ${tv ? 'text-xl' : 'text-xs'}`}>{a.title}</p>
          <p className={`font-display font-bold text-white ${tv ? 'text-2xl' : 'text-sm'}`}>{a.avatar} {a.name}</p>
          <p className={`text-white/50 ${tv ? 'text-base' : 'text-[10px]'}`}>{a.detail}</p>
        </motion.div>
      ))}
    </div>
  );
}
