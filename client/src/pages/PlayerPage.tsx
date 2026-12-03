import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useGame } from '../App';
import { getSocket } from '../services/socket';
import RoundImage from '../components/RoundImage';
import { MapPicker } from '../components/WorldMap';
import { ReactionBar } from '../components/Reactions';
import { Explanation, TeamBadge, AwardsGrid, MapReveal, TeamBars, DuelResult } from '../components/RevealExtras';
import { formatKm } from '../components/geo';
import { BET_STAKES } from '../types';
import TimerRing from '../components/TimerRing';
import ScratchCard from '../components/ScratchCard';
import { EstimatePicker, EstimateReveal, answerLabel } from '../components/Estimate';
import { Countdown, GoFlash, Confetti, CountUp } from '../components/Fx';
import { sfx, vibrate } from '../services/sfx';

/** Cores das 4 opções (estilo quiz de auditório): cada posição tem cor e forma. */
const OPTION_STYLES = [
  { bg: 'from-[#FF006E] to-[#c2185b]', shape: '▲' },
  { bg: 'from-[#3A86FF] to-[#1d5fd1]', shape: '◆' },
  { bg: 'from-[#FFB703] to-[#FB8500]', shape: '●' },
  { bg: 'from-[#06D6A0] to-[#079a74]', shape: '■' },
];

// ─── Pinch-to-Zoom + Pan Image ────────────────────────────
function ZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const lastDistance = useRef<number | null>(null);
  const lastTouch = useRef<{ x: number; y: number } | null>(null);
  const isPanning = useRef(false);

  const getDistance = (t1: { clientX: number; clientY: number }, t2: { clientX: number; clientY: number }) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      lastDistance.current = getDistance(e.touches[0], e.touches[1]);
    } else if (e.touches.length === 1 && scale > 1) {
      lastTouch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      isPanning.current = true;
    }
  }, [scale]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2 && lastDistance.current !== null) {
      e.preventDefault();
      const dist = getDistance(e.touches[0], e.touches[1]);
      const delta = dist / lastDistance.current;
      lastDistance.current = dist;
      setScale(s => Math.min(Math.max(s * delta, 1), 4));
    } else if (e.touches.length === 1 && isPanning.current && scale > 1) {
      e.preventDefault();
      const dx = e.touches[0].clientX - (lastTouch.current?.x ?? 0);
      const dy = e.touches[0].clientY - (lastTouch.current?.y ?? 0);
      lastTouch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      setOffset(o => ({
        x: Math.min(Math.max(o.x + dx, -200 * scale), 200 * scale),
        y: Math.min(Math.max(o.y + dy, -200 * scale), 200 * scale),
      }));
    }
  }, [scale]);

  const onTouchEnd = useCallback(() => {
    lastDistance.current = null;
    lastTouch.current = null;
    isPanning.current = false;
  }, []);

  const onDoubleClick = useCallback(() => {
    setScale(s => {
      if (s > 1) { setOffset({ x: 0, y: 0 }); return 1; }
      return 2.5;
    });
  }, []);

  return (
    <div
      className="w-full h-full overflow-hidden"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onDoubleClick={onDoubleClick}
    >
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-cover transition-transform duration-150"
        style={{
          transform: `scale(${scale}) translate(${offset.x / scale}px, ${offset.y / scale}px)`,
          transformOrigin: 'center center',
        }}
        draggable={false}
      />
    </div>
  );
}

export default function PlayerPage() {
  const {
    state, room, currentRound, timeRemaining, countdown,
    myAnswer, myAnswerCorrect, answerRegistered,
    scoreChanges, ranking, champion,
    submitAnswer, challengePlayer, acceptChallenge, usePowerUp,
    trustAnswer, trustConfirm, trustRevote,
    pendingChallenge, setPendingChallenge,
    myStreak, powerUpNotification,
    consensusPhase, consensusVotes, flashExpired,
    trustPhase, trustHint,
    setMyAnswer, setAnswerRegistered,
    highlights, awards, react,
  } = useGame();
  const [stake, setStake] = useState<number>(100);
  const me = room?.players.find(p => p.id === state.playerId);
  const scratchPct = useRef(0);

  // vibra a cada número da contagem
  useEffect(() => {
    if (room?.phase === 'countdown') vibrate(30);
  }, [countdown, room?.phase]);

  // posição antes da rodada (para mostrar "subiu X posições" na revelação)
  const lastRank = useRef<number | null>(null);
  useEffect(() => {
    if (room?.phase === 'ranking') {
      const r = ranking.find(e => e.playerId === state.playerId);
      if (r) lastRank.current = r.position;
    }
  }, [room?.phase, ranking, state.playerId]);

  // som + vibração do resultado
  useEffect(() => {
    if (room?.phase !== 'reveal' || !myAnswer) return;
    const byDistance = currentRound?.type === 'map' || currentRound?.type === 'estimate';
    if (myAnswerCorrect) { sfx.correct(); vibrate([40, 40, 90]); }
    else if (!byDistance) { sfx.wrong(); vibrate([180]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.phase]);

  const [showWaiting, setShowWaiting] = useState(true);
  const [challengeTarget, setChallengeTarget] = useState<string | null>(null);
  const [challengeSent, setChallengeSent] = useState(false);

  useEffect(() => {
    if (room && room.phase !== 'waiting') setShowWaiting(false);
    if (room && room.phase === 'waiting') setShowWaiting(true);
  }, [room?.phase]);

  // Reset challenge state on phase change
  useEffect(() => {
    if (room?.phase === 'ranking') {
      setChallengeSent(false);
      setChallengeTarget(null);
    }
    if (room?.phase === 'playing') {
      setPendingChallenge(null);
    }
  }, [room?.phase, setPendingChallenge]);

  const myScoreChange = scoreChanges.find(s => s.playerId === state.playerId);

  // ── Waiting Screen ──
  if (showWaiting && room?.phase === 'waiting') {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="w-full h-full flex flex-col items-center justify-center p-6">
        <motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ duration: 2, repeat: Infinity }}
          className="text-7xl mb-6">{state.playerAvatar}</motion.div>
        <motion.h2 initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          className="font-display text-3xl font-bold text-white mb-2">Você entrou!</motion.h2>
        <motion.p initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 }}
          className="text-white/50 text-lg mb-3">{state.playerName}</motion.p>
        <div className="mb-4"><TeamBadge team={me?.team} /></div>
        <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.4 }}
          className="glass rounded-2xl px-6 py-3">
          <p className="text-white/40 text-sm">Sala</p>
          <p className="font-display text-2xl font-bold text-neon-blue tracking-widest">{state.roomCode}</p>
        </motion.div>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}
          className="mt-8 flex items-center gap-2 text-white/40">
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
            className="w-5 h-5 border-2 border-white/20 border-t-neon-blue rounded-full" />
          Olhe para a TV, o jogo começa já já...
        </motion.div>
        {room && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}
            className="mt-8 w-full max-w-sm">
            <p className="text-white/30 text-sm text-center mb-3">{room.players.length} jogador(es) conectado(s)</p>
            <div className="flex flex-wrap justify-center gap-2">
              {room.players.map((p) => (
                <motion.div key={p.id} initial={{ scale: 0 }} animate={{ scale: 1 }}
                  className="glass rounded-xl px-3 py-2 flex items-center gap-2">
                  <span className="text-lg">{p.avatar}</span>
                  <span className="text-sm text-white/70">{p.name}</span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
        <ReactionBar onReact={react} />
      </motion.div>
    );
  }

  // ── Introdução da rodada ──
  if (room?.phase === 'roundIntro' && currentRound) {
    const ds = currentRound.duelists || [];
    const iAmDuelist = ds.some(d => d.id === state.playerId);
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col items-center justify-center p-6 pb-20 text-center gap-3">
        {currentRound.stage && <span className="font-display text-xs tracking-widest text-neon-orange">{currentRound.stage}</span>}
        <p className="font-display text-white/40">RODADA {String(room.currentRound + 1).padStart(2, '0')}</p>
        <h2 className="font-display text-3xl font-bold gradient-text">{currentRound.title.replace(/^[^\p{L}\p{N}]+/u, '')}</h2>
        {currentRound.rules && <p className="text-white/70 glass rounded-2xl p-4">{currentRound.rules}</p>}
        {currentRound.type === 'teams' && <TeamBadge team={me?.team} />}
        {currentRound.type === 'duel' && ds.length >= 2 && (
          <p className={`font-display font-bold text-lg ${iAmDuelist ? 'text-neon-pink' : 'text-white/80'}`}>
            {iAmDuelist ? '⚔️ VOCÊ ESTÁ NO DUELO!' : `${ds[0].avatar} ${ds[0].name} vs ${ds[1].avatar} ${ds[1].name}`}
          </p>
        )}
        {(currentRound.multiplier ?? 1) > 1 && <p className="font-display text-neon-yellow font-bold">{currentRound.multiplier}× PONTOS</p>}
        <p className="text-white/40 text-sm mt-2">Olhe para a TV 👀</p>
        <ReactionBar onReact={react} />
      </motion.div>
    );
  }

  // ── Countdown ──
  if (room?.phase === 'countdown') {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col items-center justify-center">
        <Countdown count={countdown} size="phone" />
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="text-white/50 text-xl mt-4 font-display">{currentRound ? currentRound.title : 'Preparar...'}</motion.p>
      </motion.div>
    );
  }

  // ── Playing ──
  if (room?.phase === 'playing' && currentRound) {
    const isPrank = currentRound.type === 'prank';
    const isIntruder = currentRound.type === 'intruder';
    const isTrueFalse = currentRound.type === 'truefalse';
    const isFlash = currentRound.type === 'flash';
    const isConsensus = currentRound.type === 'consensus';
    const isTrust = currentRound.type === 'trust';
    const isMap = currentRound.type === 'map';
    const isBet = currentRound.type === 'bet';
    const isDuel = currentRound.type === 'duel';
    const duelists = currentRound.duelists || [];
    const iAmDuelist = !isDuel || duelists.length < 2 || duelists.some(d => d.id === state.playerId);
    const multiplier = currentRound.multiplier || 1;
    const isScratch = currentRound.type === 'scratch';
    const isEstimate = currentRound.type === 'estimate';
    const animatedImage = currentRound.type === 'zoom' || currentRound.type === 'blur';
    const timerPaused = (isTrust && trustPhase !== 'answer') || (isConsensus && consensusPhase !== 'vote');

    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col p-4 overflow-y-auto">
        <GoFlash tv={false} />

        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm text-white/40">ROUND</span>
            <span className="font-display text-2xl font-bold text-neon-blue">
              {String(room.currentRound + 1).padStart(2, '0')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {myStreak >= 3 && (
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}
                className="font-display text-sm font-bold text-neon-orange bg-neon-orange/10 px-2 py-1 rounded-full whitespace-nowrap">
                🔥 {myStreak}
              </motion.span>
            )}
            {currentRound.type === 'teams' && <TeamBadge team={me?.team} small />}
            {multiplier > 1 && (
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}
                className="font-display text-sm font-bold text-neon-yellow bg-neon-yellow/10 px-2 py-1 rounded-full whitespace-nowrap">
                {multiplier}× pts
              </motion.span>
            )}
            <TimerRing size={54} seconds={timeRemaining} paused={timerPaused} />
          </div>
        </div>

        {/* Round title */}
        <motion.h3 initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          className="font-display text-lg text-white/70 text-center mb-3">
          {currentRound.title}
        </motion.h3>

        {/* Main Image */}
        {isEstimate && currentRound.estimate && (
          <>
            <motion.p initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
              className="font-display text-2xl font-bold text-center leading-snug mb-4">{currentRound.estimate.question}</motion.p>
            <EstimatePicker cfg={currentRound.estimate} disabled={answerRegistered} onConfirm={(v) => submitAnswer(String(v))} />
          </>
        )}

        {!isIntruder && !isEstimate && (
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            className="w-full aspect-video rounded-2xl overflow-hidden mb-4 relative ring-1 ring-white/10 shadow-xl">
            {isScratch ? (
              <ScratchCard image={currentRound.image} credit={currentRound.credit} disabled={answerRegistered}
                onProgress={(p) => { scratchPct.current = p; }} />
            ) : (isFlash && flashExpired) || animatedImage ? (
              <RoundImage round={currentRound} hidden={isFlash && flashExpired} />
            ) : (
              <ZoomableImage src={currentRound.image} alt="Round" />
            )}
            {!isScratch && <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent pointer-events-none" />}
            <div className="absolute top-2 right-2 pointer-events-none">
              <span className="text-white/60 text-xs bg-black/50 px-2 py-1 rounded-lg">
                {isFlash ? '⚡ Memorize!' : isScratch ? '👆 Raspe só o necessário' : currentRound.type === 'zoom' ? '🔍 A foto vai abrindo...' : currentRound.type === 'blur' ? '👓 Entrando em foco...' : '🤏 Pinça para zoom'}
              </span>
            </div>
          </motion.div>
        )}

        {/* Intruder Grid */}
        {isIntruder && currentRound.intruderImages && (
          <>
            <p className="font-display text-center text-white/60 mb-3 text-sm">
              Encontre a imagem que não pertence ao grupo!
            </p>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {currentRound.intruderImages.map((img, idx) => {
                const isSelected = myAnswer === img.country;
                return (
                  <motion.button key={img.country}
                    initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: idx * 0.1 }}
                    whileTap={!answerRegistered ? { scale: 0.95 } : {}}
                    onClick={() => !answerRegistered && submitAnswer(img.country)}
                    disabled={answerRegistered}
                    className={`aspect-square rounded-2xl overflow-hidden relative transition-all duration-300
                      ${isSelected ? 'ring-4 ring-neon-blue glow-blue' : 'ring-2 ring-white/10'}
                      ${answerRegistered && !isSelected ? 'opacity-40' : ''}
                    `}>
                    <img src={img.image} alt="" className="w-full h-full object-cover" />
                  </motion.button>
                );
              })}
            </div>
          </>
        )}

        {/* Options Grid */}
        {/* Mapa */}
        {isMap && (
          <div className="mb-4">
            <p className="font-display text-center text-white/60 mb-2 text-sm">Toque no mapa, dê zoom se quiser e confirme:</p>
            <MapPicker disabled={answerRegistered} onConfirm={(p) => submitAnswer(`${p.lat.toFixed(4)},${p.lon.toFixed(4)}`)} />
          </div>
        )}

        {/* Aposta: escolha o valor */}
        {isBet && !answerRegistered && (
          <div className="mb-3">
            <p className="font-display text-center text-white/60 mb-2 text-sm">1) Quanto você aposta? (você tem {me?.score ?? 0} pts)</p>
            <div className="grid grid-cols-4 gap-2">
              {[...BET_STAKES, 0].map(v => (
                <button key={v} onClick={() => setStake(v)}
                  className={`py-3 rounded-xl font-display font-bold ${stake === v ? 'bg-neon-yellow text-black' : 'glass text-white'}`}>
                  {v === 0 ? 'ALL-IN' : v}
                </button>
              ))}
            </div>
            <p className="font-display text-center text-white/60 mt-3 text-sm">2) Agora a resposta:</p>
          </div>
        )}

        {/* Duelo: a plateia aposta em quem vence */}
        {isDuel && !iAmDuelist && (
          <>
            <p className="font-display text-center text-white/70 mb-3">⚔️ Quem vence o duelo (acerta mais rápido)?</p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              {duelists.map(d => (
                <motion.button key={d.id} whileTap={!answerRegistered ? { scale: 0.95 } : {}}
                  onClick={() => !answerRegistered && submitAnswer(d.name)} disabled={answerRegistered}
                  className={`py-6 rounded-2xl font-display font-bold text-lg flex flex-col items-center gap-1 transition-all
                    ${myAnswer === d.name ? 'bg-neon-pink/30 ring-2 ring-neon-pink' : 'glass'} ${answerRegistered && myAnswer !== d.name ? 'opacity-40' : ''}`}>
                  <span className="text-4xl">{d.avatar}</span>{d.name}
                </motion.button>
              ))}
            </div>
          </>
        )}

        {!isPrank && !isIntruder && !isConsensus && !isTrust && !isMap && !isEstimate && iAmDuelist && currentRound.options && (
          <>
            <p className="font-display text-center text-white/60 mb-3">
              {isTrueFalse ? 'Responda:' : isFlash ? 'O que você viu?' : isScratch ? 'Raspou o bastante? Responda:' : 'Escolha a opção:'}
            </p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              {currentRound.options.map((option, idx) => {
                const isSelected = myAnswer?.split('::')[0] === option.label;
                const st = OPTION_STYLES[idx % OPTION_STYLES.length];
                return (
                  <motion.button key={option.label}
                    initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1, scale: answerRegistered && isSelected ? 1.04 : 1 }}
                    transition={{ delay: answerRegistered ? 0 : idx * 0.07 }}
                    whileTap={!answerRegistered ? { scale: 0.93 } : {}}
                    onClick={() => {
                      if (answerRegistered) return;
                      vibrate(25);
                      submitAnswer(isBet ? `${option.label}::${stake}` : isScratch ? `${option.label}::${scratchPct.current}` : option.label);
                    }}
                    disabled={answerRegistered}
                    className={`btn-answer ${isTrueFalse ? 'py-7' : 'py-5'} px-3 rounded-2xl font-display font-bold ${isTrueFalse ? 'text-xl' : 'text-base'}
                      flex flex-col items-center justify-center gap-1 text-white bg-gradient-to-br ${st.bg}
                      shadow-[0_6px_0_rgba(0,0,0,0.35)] active:shadow-none active:translate-y-1 transition-all duration-200
                      ${isSelected ? 'ring-4 ring-white' : ''}
                      ${answerRegistered && !isSelected ? 'opacity-25 grayscale' : ''}
                    `}>
                    <span className={isTrueFalse ? 'text-4xl' : 'text-3xl'}>{option.flag || st.shape}</span>
                    <span className="leading-tight text-center">{option.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </>
        )}

        {/* Trust Mode - Initial Answer */}
        {isTrust && trustPhase === 'answer' && currentRound.options && (
          <>
            <p className="font-display text-center text-white/60 mb-3">
              Escolha sua resposta. Depois decidirá se tem certeza!
            </p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              {currentRound.options.map((option, idx) => {
                const isSelected = myAnswer === option.label;
                return (
                  <motion.button key={option.label}
                    initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: idx * 0.1 }}
                    whileHover={!answerRegistered ? { scale: 1.03 } : {}}
                    whileTap={!answerRegistered ? { scale: 0.97 } : {}}
                    onClick={() => {
                      if (!answerRegistered) {
                        setMyAnswer(option.label);
                        trustAnswer(option.label);
                        setAnswerRegistered(true);
                      }
                    }}
                    disabled={answerRegistered}
                    className={`py-4 px-3 rounded-2xl font-display font-bold text-base
                      flex items-center justify-center gap-2 transition-all duration-300
                      ${isSelected ? 'bg-neon-blue/30 ring-2 ring-neon-blue text-white glow-blue' : 'glass text-white hover:bg-white/10'}
                      ${answerRegistered && !isSelected ? 'opacity-40' : ''}
                    `}>
                    <span className="text-xl">{option.flag}</span>
                    <span>{option.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </>
        )}

        {/* Consensus Mode */}
        {isConsensus && currentRound.consensusOptions && consensusPhase === 'vote' && (
          <>
            <p className="font-display text-center text-white/60 mb-3">
              Vote sua resposta! O grupo vai ver os votos depois.
            </p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              {currentRound.consensusOptions.map((option, idx) => {
                const isSelected = myAnswer === option.label;
                return (
                  <motion.button key={option.label}
                    initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: idx * 0.1 }}
                    whileTap={!answerRegistered ? { scale: 0.97 } : {}}
                    onClick={() => {
                      if (!answerRegistered) {
                        setMyAnswer(option.label);
                        const socket = getSocket();
                        socket.emit('game:consensusVote', option.label);
                        setAnswerRegistered(true);
                      }
                    }}
                    disabled={answerRegistered}
                    className={`py-4 px-3 rounded-2xl font-display font-bold text-base
                      flex items-center justify-center gap-2 transition-all duration-300
                      ${isSelected ? 'bg-neon-blue/30 ring-2 ring-neon-blue text-white glow-blue' : 'glass text-white hover:bg-white/10'}
                      ${answerRegistered && !isSelected ? 'opacity-40' : ''}
                    `}>
                    <span className="text-xl">{option.flag}</span>
                    <span>{option.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </>
        )}

        {isConsensus && consensusPhase === 'reveal' && (
          <div className="w-full mb-4">
            <p className="font-display text-center text-neon-yellow mb-3 text-sm font-bold">
              📊 Opinião do Grupo
            </p>
            <div className="space-y-2">
              {consensusVotes.map((vote, idx) => (
                <motion.div key={vote.option}
                  initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
                  transition={{ delay: idx * 0.1 }}
                  className="glass rounded-xl p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-display text-white font-bold">{vote.option}</span>
                    <span className="font-display text-neon-yellow">{vote.percentage}%</span>
                  </div>
                  <div className="w-full bg-white/10 rounded-full h-3">
                    <motion.div
                      initial={{ width: 0 }} animate={{ width: `${vote.percentage}%` }}
                      transition={{ delay: 0.3 + idx * 0.1, duration: 0.5 }}
                      className="bg-neon-blue h-3 rounded-full" />
                  </div>
                </motion.div>
              ))}
            </div>
            <p className="text-center text-white/40 text-xs mt-2">Discuta com o grupo! O host vai liberar a segunda rodada de votos.</p>
          </div>
        )}

        {isConsensus && consensusPhase === 'revote' && (
          <>
            <p className="font-display text-center text-neon-orange mb-3 text-sm font-bold">
              🔄 Segunda chance! Mude ou mantenha sua resposta!
            </p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              {currentRound.consensusOptions?.map((option, idx) => {
                const isSelected = myAnswer === option.label;
                return (
                  <motion.button key={option.label}
                    initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: idx * 0.1 }}
                    whileTap={!answerRegistered ? { scale: 0.97 } : {}}
                    onClick={() => {
                      if (!answerRegistered) {
                        setMyAnswer(option.label);
                        const socket = getSocket();
                        socket.emit('game:consensusFinalAnswer', option.label);
                        setAnswerRegistered(true);
                      }
                    }}
                    disabled={answerRegistered}
                    className={`py-4 px-3 rounded-2xl font-display font-bold text-base
                      flex items-center justify-center gap-2 transition-all duration-300
                      ${isSelected ? 'bg-neon-orange/30 ring-2 ring-neon-orange text-white' : 'glass text-white hover:bg-white/10'}
                      ${answerRegistered && !isSelected ? 'opacity-40' : ''}
                    `}>
                    <span className="text-xl">{option.flag}</span>
                    <span>{option.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </>
        )}

        {/* Trust Mode - Confirm Phase */}
        {isTrust && trustPhase === 'confirm' && (
          <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6">
            <motion.div className="glass-strong rounded-3xl p-8 text-center max-w-sm w-full">
              <motion.div animate={{ scale: [1, 1.1, 1] }} transition={{ duration: 1.5, repeat: Infinity }}
                className="text-6xl mb-4">🤔</motion.div>
              <h3 className="font-display text-3xl font-bold text-white mb-2">VOCÊ TEM CERTEZA?</h3>
              <p className="text-white/50 text-sm mb-6">
                Sua resposta: <span className="text-neon-blue font-bold">{myAnswer}</span>
              </p>
              <p className="text-neon-orange text-xs mb-4 font-display">
                ⚠️ Trocar custa -100 pontos!
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    trustConfirm(true);
                    setAnswerRegistered(true);
                  }}
                  className="flex-1 py-4 rounded-2xl font-display font-bold text-lg bg-gradient-to-r from-neon-green to-neon-blue text-white glow-green transition-all">
                  🔒 CONFIRMAR
                </button>
                <button
                  onClick={() => {
                    trustConfirm(false);
                    setMyAnswer(null);
                    setAnswerRegistered(false);
                  }}
                  className="flex-1 py-4 rounded-2xl font-display font-bold text-lg bg-neon-orange/20 text-neon-orange hover:bg-neon-orange/30 transition-all">
                  🔄 TROCAR
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* Trust Mode - Hint Phase */}
        {isTrust && trustPhase === 'hint' && (
          <>
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
              className="glass-strong rounded-2xl p-4 mb-4 text-center">
              <p className="text-neon-yellow font-display font-bold text-sm mb-1">💡 NOVA PISTA</p>
              <p className="text-white/80 text-sm">{trustHint}</p>
            </motion.div>
            {myAnswer === null ? (
              <>
                <p className="font-display text-center text-neon-orange mb-3 text-sm font-bold">
                  🔄 Escolha sua nova resposta:
                </p>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  {currentRound.options?.map((option, idx) => (
                    <motion.button key={option.label}
                      initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                      transition={{ delay: idx * 0.1 }}
                      whileTap={{ scale: 0.97 }}
                      onClick={() => {
                        trustRevote(option.label);
                        setMyAnswer(option.label);
                        setAnswerRegistered(true);
                      }}
                      className="py-4 px-3 rounded-2xl font-display font-bold text-base
                        flex items-center justify-center gap-2 transition-all duration-300
                        glass text-white hover:bg-white/10">
                      <span className="text-xl">{option.flag}</span>
                      <span>{option.label}</span>
                    </motion.button>
                  ))}
                </div>
              </>
            ) : (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                className="text-center py-3 rounded-2xl font-display font-bold bg-white/5 text-white/50">
                Nova resposta registrada!
              </motion.div>
            )}
          </>
        )}

        {/* Prank message */}
        {isPrank && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="text-center text-white/70 text-xl font-display mt-4">
            Prepare-se para a rodada decisiva!
          </motion.p>
        )}

        {/* Answer feedback */}
        <AnimatePresence>
          {answerRegistered && !isPrank && !isEstimate && (
            <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }}
              className="text-center py-3 rounded-2xl font-display font-bold bg-white/5 text-white/60 flex items-center justify-center gap-2">
              <motion.span animate={{ rotate: [0, 15, -15, 0] }} transition={{ repeat: Infinity, duration: 1.2 }}>🔒</motion.span>
              Resposta travada! Olhe a TV 👀
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  }

  // ── Reveal ──
  if (room?.phase === 'reveal' || room?.phase === 'scoring') {
    const correctAnswer = currentRound ? answerLabel(currentRound) : '';
    const correctFlag = currentRound?.correctFlag;
    const answeredIt = myAnswer !== null;
    const scored = (myScoreChange?.delta ?? 0) > 0;
    // mapa e chutômetro: não é certo/errado, é "quão perto" (vale o que pontuou)
    const byDistance = currentRound?.type === 'map' || currentRound?.type === 'estimate';
    const pending = byDistance && answeredIt && !myScoreChange && !myAnswerCorrect;
    const good = answeredIt && (myAnswerCorrect || scored);
    // posição atual (pelos pontos que já vieram no estado da sala)
    const nowRank = room?.players.slice().sort((a, b) => b.score - a.score).findIndex(p => p.id === state.playerId);
    const climbed = room?.phase === 'scoring' && lastRank.current !== null && nowRank !== undefined && nowRank >= 0 ? lastRank.current - (nowRank + 1) : 0;

    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col items-center justify-center p-6 pb-20 overflow-y-auto">
        {good && <Confetti count={50} />}
        {/* faixa do resultado pessoal */}
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}
          className={`w-full max-w-sm rounded-3xl px-5 py-4 mb-5 text-center ${!answeredIt ? 'bg-white/10' : pending ? 'bg-gradient-to-br from-neon-blue/40 to-indigo-800/40 ring-2 ring-neon-blue' : good ? 'bg-gradient-to-br from-neon-green/40 to-emerald-700/40 ring-2 ring-neon-green' : 'bg-gradient-to-br from-neon-pink/40 to-rose-900/40 ring-2 ring-neon-pink animate-shake-x'}`}>
          <p className="text-5xl mb-1">{!answeredIt ? '⏰' : pending ? '🧐' : good ? '🎉' : '😬'}</p>
          <p className="font-display text-3xl font-bold">{!answeredIt ? 'Não deu tempo!' : pending ? 'Quão perto?' : good ? (myAnswerCorrect ? (byDistance ? 'NA MOSCA!' : 'ACERTOU!') : 'Pontuou!') : 'Errou!'}</p>
          {myScoreChange && (
            <p className={`font-display text-4xl font-bold tabular-nums ${myScoreChange.delta >= 0 ? 'text-neon-green' : 'text-neon-pink'}`}>
              {myScoreChange.delta >= 0 ? '+' : '−'}<CountUp to={Math.abs(myScoreChange.delta)} />
            </p>
          )}
          {climbed > 0 && <p className="font-display text-neon-yellow mt-1">⬆️ subiu {climbed} {climbed === 1 ? 'posição' : 'posições'}!</p>}
          {myStreak >= 2 && good && <p className="font-display text-neon-orange text-sm mt-1">🔥 {myStreak} acertos seguidos</p>}
        </motion.div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="text-white/50 text-lg mb-2 font-display">A resposta era...</motion.p>
        <motion.div initial={{ scale: 0, rotate: -180 }} animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 15 }}
          className="text-6xl mb-2">{correctFlag}</motion.div>
        {currentRound?.type !== 'estimate' && (
          <motion.h2 initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }}
            className="font-display text-4xl font-bold text-white mb-4 text-center">{correctAnswer}</motion.h2>
        )}
        {highlights?.estimate && <div className="w-full mb-3"><EstimateReveal h={highlights} tv={false} meId={state.playerId} /></div>}
        {highlights?.scratch && me?.scratchPct != null && myAnswerCorrect && (
          <p className="font-display text-center text-white/80 mb-3">🪙 Você raspou {me.scratchPct}% da foto</p>
        )}
        {highlights?.map && (() => {
          const mine = highlights.map!.guesses.find(g => g.playerId === state.playerId);
          return (
            <div className="w-full mb-3">
              <MapReveal h={highlights} tv={false} meId={state.playerId} />
              <p className="text-center font-display mt-2 text-white/80">
                {mine ? <>Seu palpite: <b className="text-neon-yellow">{formatKm(mine.km)}</b> do alvo · {highlights.map!.guesses.findIndex(g => g.playerId === state.playerId) + 1}º mais perto</> : 'Você não marcou palpite'}
              </p>
            </div>
          );
        })()}
        {highlights?.teams && <div className="w-full mb-3"><TeamBars h={highlights} tv={false} /></div>}
        {highlights?.duel && <div className="mb-3"><DuelResult h={highlights} tv={false} /></div>}
        {myScoreChange && <p className="text-white/50 text-sm">Total: <b className="text-white">{myScoreChange.total}</b> pontos</p>}
        <div className="mt-4 w-full"><Explanation round={currentRound} tv={false} /></div>
        <ReactionBar onReact={react} />
      </motion.div>
    );
  }

  // ── Ranking ──
  if (room?.phase === 'ranking') {
    const myRank = ranking.find(e => e.playerId === state.playerId);

    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col items-center justify-center p-6">
        <motion.h2 initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          className="font-display text-3xl font-bold gradient-text mb-6">🏆 Ranking</motion.h2>

        <div className="w-full max-w-sm space-y-3 max-h-[50vh] overflow-y-auto pr-1">
          {ranking.map((entry, idx) => {
            const isMe = entry.playerId === state.playerId;
            const canChallenge = !isMe && myRank && entry.score > myRank.score && !challengeSent;
            return (
              <motion.div key={entry.playerId || idx}
                initial={{ x: -50, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
                transition={{ delay: idx * 0.1 }}
                className={`flex items-center gap-3 p-3 rounded-2xl ${
                  isMe ? 'bg-neon-blue/20 ring-2 ring-neon-blue' : 'glass'
                }`}>
                <span className="font-display text-lg font-bold text-white/50 w-8">
                  {entry.position <= 3 ? ['🥇', '🥈', '🥉'][entry.position - 1] : `${entry.position}º`}
                </span>
                <span className="text-2xl">{entry.avatar}</span>
                <span className="font-display font-bold text-white flex-1">
                  {entry.name} {isMe ? '(Você)' : ''}
                  {room?.players.find(p => p.id === entry.playerId)?.hasShield && (
                    <span className="ml-1 text-neon-blue" title="Escudo ativo">🛡️</span>
                  )}
                </span>
                <span className="font-display text-lg font-bold text-neon-yellow">{entry.score}</span>
                {canChallenge && (
                  <button
                    onClick={() => {
                      setChallengeTarget(entry.playerId || null);
                      setChallengeSent(true);
                      challengePlayer(entry.playerId || '');
                    }}
                    className="ml-2 px-3 py-1 rounded-xl bg-neon-pink/20 text-neon-pink text-xs font-display font-bold hover:bg-neon-pink/30 transition-all">
                    ⚔️ Duelo
                  </button>
                )}
              </motion.div>
            );
          })}
        </div>

        {/* Challenge sent */}
        <AnimatePresence>
          {challengeSent && challengeTarget && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="mt-4 w-full max-w-sm">
              <div className="glass-strong rounded-2xl p-4 text-center">
                <p className="text-neon-pink font-display font-bold text-lg">
                  ⚔️ Desafiou {ranking.find(r => r.playerId === challengeTarget)?.name}!
                </p>
                <p className="text-white/40 text-xs mt-2">O duelo acontecerá no próximo round!</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Power-ups */}
        {myStreak >= 3 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            className="mt-4 w-full max-w-sm">
            <p className="text-white/40 text-xs text-center mb-2 font-display">PODERES DISPONÍVEIS</p>
            <div className="flex gap-2 justify-center flex-wrap">
              {myStreak >= 3 && (() => {
                const target = ranking.find(e => e.playerId !== state.playerId && e.score > 0 && !room?.players.find(p => p.id === e.playerId)?.hasShield);
                const hasTarget = !!target;
                return (
                  <button
                    onClick={() => { if (target) usePowerUp('steal', target.playerId); }}
                    disabled={!hasTarget}
                    className={`px-3 py-2 rounded-xl text-xs font-display font-bold transition-all ${
                      hasTarget ? 'bg-neon-pink/20 text-neon-pink hover:bg-neon-pink/30' : 'bg-white/5 text-white/30 cursor-not-allowed'
                    }`}>
                    🗡️ Roubar {hasTarget ? `de ${target!.name}` : '(sem alvo)'} (3x streak)
                  </button>
                );
              })()}
              {myStreak >= 5 && (
                <button
                  onClick={() => usePowerUp('shield')}
                  className="px-3 py-2 rounded-xl bg-neon-blue/20 text-neon-blue text-xs font-display font-bold hover:bg-neon-blue/30 transition-all">
                  🛡️ Escudo (5x streak)
                </button>
              )}
            </div>
          </motion.div>
        )}

        {/* Power-up notification */}
        <AnimatePresence>
          {powerUpNotification && (
            <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
              className="fixed top-4 left-1/2 -translate-x-1/2 z-50 glass-strong rounded-2xl px-6 py-3 text-center">
              <p className="font-display font-bold text-neon-yellow">
                {powerUpNotification.type === 'steal' ? '🗡️' : '🛡️'} {powerUpNotification.from}
              </p>
              <p className="text-white/70 text-sm">{powerUpNotification.effect}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Pending challenge (received) */}
        <AnimatePresence>
          {pendingChallenge && (
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6">
              <motion.div className="glass-strong rounded-3xl p-8 text-center max-w-sm w-full">
                <motion.div animate={{ scale: [1, 1.2, 1] }} transition={{ duration: 1, repeat: Infinity }}
                  className="text-6xl mb-4">⚔️</motion.div>
                <p className="text-white/60 text-sm mb-2">Desafio de Duelo recebido!</p>
                <div className="flex items-center justify-center gap-3 mb-4">
                  <span className="text-4xl">{pendingChallenge.fromAvatar}</span>
                  <span className="font-display text-2xl font-bold text-white">{pendingChallenge.fromName}</span>
                </div>
                <p className="text-neon-pink font-display text-sm mb-6">
                  Atenção: Você (Desafiado) TERÁ QUE ACERTAR a resposta no próximo round para defender seus pontos!
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      acceptChallenge(pendingChallenge.fromId);
                      setPendingChallenge(null);
                    }}
                    className="flex-1 py-3 rounded-2xl font-display font-bold text-lg bg-gradient-to-r from-neon-green to-neon-blue text-white glow-green transition-all">
                    Aceitar
                  </button>
                  <button
                    onClick={() => setPendingChallenge(null)}
                    className="flex-1 py-3 rounded-2xl font-display font-bold text-lg glass text-white/60 transition-all">
                    Recusar
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }}
          className="mt-8 mb-16 text-white/30 text-sm">Aguardando próxima rodada...</motion.p>
        <ReactionBar onReact={react} />
      </motion.div>
    );
  }

  // ── Prank — Underwater Final Round ──
  if (room?.phase === 'prank') {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-blue-900/50 via-cyan-950/80 to-black/90" />
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 200 }}
          className="text-7xl mb-4 relative z-10">🌊</motion.div>
        <motion.h2 initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }}
          className="font-display text-4xl font-bold text-white mb-2 relative z-10 text-center">
          RODADA FINAL!
        </motion.h2>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}
          className="text-cyan-300 text-xl mb-6 font-display relative z-10 text-center">
          Última chance de virar o jogo!
        </motion.p>
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.6 }}
          className="w-full aspect-video rounded-2xl overflow-hidden mb-6 relative z-10 shadow-xl">
          <img src="/img/prank-underwater.webp" alt="Final Round" className="w-full h-full object-cover" />
        </motion.div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}
          className="text-white/80 text-lg relative z-10 font-display text-center">
          Prepare-se para a rodada decisiva!
        </motion.p>
      </motion.div>
    );
  }

  // ── Game Over ──
  if (room?.phase === 'gameOver') {
    const myFinalRank = ranking.find(r => r.playerId === state.playerId);
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col items-center justify-center p-6">
        {myFinalRank && myFinalRank.position <= 3 && <Confetti count={90} duration={4} />}
        {champion && (
          <>
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 200 }}
              className="text-7xl mb-4">{champion.avatar}</motion.div>
            <motion.h2 initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }}
              className="font-display text-2xl text-white/50 mb-2">
              {champion.name === state.playerName ? 'Você venceu!' : `${champion.name} venceu!`}
            </motion.h2>
            <motion.p initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 }}
              className="font-display text-5xl font-bold gradient-text mb-8">{champion.score} PONTOS</motion.p>
          </>
        )}
        {myFinalRank && (
          <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.7 }}
            className="glass rounded-2xl p-6 text-center">
            <p className="text-white/50 mb-2">Sua posição</p>
            <p className="font-display text-4xl font-bold text-neon-blue">{myFinalRank.position}º lugar</p>
            <p className="font-display text-2xl font-bold text-neon-yellow mt-2">{myFinalRank.score} pontos</p>
          </motion.div>
        )}
        {awards.length > 0 && <div className="mt-6 w-full max-w-sm"><AwardsGrid awards={awards} tv={false} /></div>}
        <ReactionBar onReact={react} />
      </motion.div>
    );
  }

  // ── Fallback ──
  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-white/20 border-t-neon-blue rounded-full animate-spin" />
    </div>
  );
}
