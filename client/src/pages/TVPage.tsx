import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useGame } from '../App';
import QRCode from 'qrcode';
import { getSocket } from '../services/socket';
import RoundImage from '../components/RoundImage';
import { ReactionLayer } from '../components/Reactions';
import { RoundStats, AnswerBars, Explanation, MapReveal, TeamBars, DuelResult, BetList, AwardsGrid } from '../components/RevealExtras';

const ROUND_ICONS: Record<string, string> = {
  guess: '🌍',
  truefalse: '✅',
  intruder: '🧩',
  flash: '👁️',
  trust: '🧠',
  prank: '🌊',
  consensus: '🗳️',
  zoom: '🔍',
  map: '📍',
  bet: '🎰',
  teams: '👥',
  duel: '⚔️',
};

/** Tira o emoji do início do título (o gradiente do texto transforma emoji em mancha). */
export const plainTitle = (t: string) => t.replace(/^[^\p{L}\p{N}]+/u, '');

const TV_HOST_TOKEN = 'night_slides_tv_host_token';

function hashParam(name: string): string | null {
  const m = window.location.hash.match(new RegExp(`[?&]${name}=([^&]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export default function TVPage() {
  const {
    room, currentRound, timeRemaining, countdown,
    scoreChanges, ranking, champion, highlights, awards, reactions,
    observeRoom, roundIntroIndex, consensusPhase, consensusVotes, flashExpired, trustPhase,
    hostAdvance, restartGame,
  } = useGame();

  const [lanIp, setLanIp] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [tvRoomCode, setTvRoomCode] = useState('');
  const [tvJoined, setTvJoined] = useState(false);
  const [tvError, setTvError] = useState('');
  // Modo apresentação: esta TV cria a sala e é o host (teclado / deck controlam)
  const hostMode = hashParam('host') === '1';
  const advanceRef = useRef(hostAdvance);
  advanceRef.current = hostAdvance;

  useEffect(() => {
    fetch('/api/network')
      .then(r => r.json())
      .then(d => { if (d.ips?.[0]) setLanIp(d.ips[0]); })
      .catch(() => {});
  }, []);

  // Entrar na sala: observador (?room=) ou host (modo apresentação)
  useEffect(() => {
    if (tvJoined) return;
    if (hostMode) {
      const socket = getSocket();
      const create = () => socket.emit('room:create', (res: { roomCode: string; hostSessionToken: string }) => {
        try { localStorage.setItem(TV_HOST_TOKEN, res.hostSessionToken); } catch { /* sem armazenamento */ }
        setTvJoined(true);
      });
      const start = () => {
        let saved: string | null = null;
        try { saved = localStorage.getItem(TV_HOST_TOKEN); } catch { /* sem armazenamento */ }
        if (!saved) { create(); return; }
        // recarregou o deck? volta para a mesma sala
        socket.emit('room:reconnect', { sessionToken: saved }, (res: { success: boolean; isHost?: boolean }) => {
          if (res.success && res.isHost) setTvJoined(true);
          else create();
        });
      };
      if (socket.connected) start(); else socket.once('connect', start);
      return;
    }
    const code = hashParam('room');
    if (code) {
      setTvRoomCode(code.toUpperCase());
      observeRoom(code.toUpperCase());
      setTvJoined(true);
    }
  }, []);

  // Controles do host no modo apresentação: teclado e mensagens do deck (iframe)
  useEffect(() => {
    if (!hostMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (['Enter', ' ', 'ArrowRight', 'PageDown', 'n', 'N'].includes(e.key)) { e.preventDefault(); advanceRef.current(); }
      if (e.key === 'R' && e.shiftKey) restartGame();
    };
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window.parent || !e.data || e.data.type !== 'geoguessnight') return;
      if (e.data.cmd === 'advance') advanceRef.current();
      if (e.data.cmd === 'restart') restartGame();
      if (e.data.cmd === 'newRoom') {
        try { localStorage.removeItem(TV_HOST_TOKEN); } catch { /* sem armazenamento */ }
        window.location.reload();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('message', onMsg);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('message', onMsg); };
  }, [hostMode, restartGame]);

  // Status para o deck (HUD com código da sala, jogadores e fase)
  useEffect(() => {
    if (window.parent === window || !room) return;
    window.parent.postMessage({
      type: 'geoguessnight-status',
      code: room.code,
      phase: room.phase,
      players: room.players.filter(p => p.connected).length,
      round: room.currentRound,
      totalRounds: room.rounds.length,
      stage: currentRound?.stage ?? null,
      title: currentRound?.title ?? null,
    }, '*');
  }, [room?.code, room?.phase, room?.players.length, room?.currentRound, currentRound?.title]);

  useEffect(() => {
    if (!room) return;
    const host = window.location.hostname;
    const isTunnel = host.includes('trycloudflare.com') || host.includes('ngrok') || host.includes('loca.lt');
    const isLocalhost = host === 'localhost' || host === '127.0.0.1';
    const qrHost = isTunnel ? host : (isLocalhost ? (lanIp || host) : host);
    const port = window.location.port ? `:${window.location.port}` : '';
    const protocol = isTunnel ? 'https:' : window.location.protocol;
    const url = `${protocol}//${qrHost}${port}${window.location.pathname}#/join?room=${room.code}`;
    QRCode.toDataURL(url, { width: 320, margin: 2, color: { dark: '#0A0A1A', light: '#FFFFFF' } })
      .then(setQrDataUrl).catch(() => {});
  }, [room?.code, lanIp]);

  const handleTvJoin = () => {
    if (!tvRoomCode.trim() || tvRoomCode.trim().length < 4) { setTvError('Código muito curto'); return; }
    setTvError('');
    observeRoom(tvRoomCode.trim().toUpperCase());
    setTvJoined(true);
  };

  const shell = (children: React.ReactNode, className = 'items-center justify-center') => (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      className={`w-full h-full flex flex-col p-8 relative ${className}`}>
      {children}
      <ReactionLayer reactions={reactions} />
      {hostMode && room && (
        <div className="fixed top-3 right-4 z-50 text-white/30 text-sm font-mono">
          {room.code} · {room.players.filter(p => p.connected).length} 📱
        </div>
      )}
    </motion.div>
  );

  const stageTag = currentRound?.stage && (
    <span className={`font-display font-bold tracking-widest rounded-full px-4 py-1 text-lg ${currentRound.stage === 'AQUECIMENTO' ? 'bg-neon-orange/20 text-neon-orange' : 'bg-neon-purple/25 text-purple-200'}`}>
      {currentRound.stage}
    </span>
  );

  if (!room && !tvJoined) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
        className="w-full h-full flex flex-col items-center justify-center p-8">
        <div className="text-[10rem] mb-6">🌍</div>
        <motion.h1 initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          className="font-display text-8xl font-bold gradient-text mb-4">GEOGUESSNIGHT</motion.h1>
        <motion.p initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3 }}
          className="text-white/40 text-2xl mb-12 font-display">Modo TV · conecte à sala</motion.p>
        <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.5 }}
          className="glass-strong rounded-3xl p-8 flex flex-col items-center w-full max-w-sm">
          <p className="text-white/50 text-lg mb-4 font-display">Digite o código da sala</p>
          <input type="text" value={tvRoomCode}
            onChange={(e) => setTvRoomCode(e.target.value.toUpperCase())}
            placeholder="CÓDIGO" maxLength={6}
            className="w-full py-4 px-6 rounded-2xl text-center text-3xl font-display font-bold tracking-[0.3em] glass text-white placeholder-white/30 focus:outline-none focus:glow-blue transition-all duration-300 uppercase"
            autoFocus onKeyDown={(e) => e.key === 'Enter' && handleTvJoin()} />
          {tvError && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-neon-pink text-sm mt-3">{tvError}</motion.p>}
          <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={handleTvJoin}
            className="mt-6 w-full py-4 rounded-2xl font-display font-bold text-lg bg-gradient-to-r from-neon-green to-neon-blue text-white glow-green transition-all duration-300">
            📺 Conectar à Sala
          </motion.button>
        </motion.div>
      </motion.div>
    );
  }

  // ── Sala de espera: QR grande + quem já entrou ──
  if (!room || room.phase === 'waiting') {
    const players = room?.players ?? [];
    return shell(
      <div className="flex items-center justify-center gap-14 w-full max-w-7xl">
        <div className="glass-strong rounded-[2.5rem] p-10 flex flex-col items-center shadow-2xl shrink-0">
          <h2 className="font-display text-4xl font-bold text-white mb-6">📱 ENTRE PELO CELULAR</h2>
          <div className="bg-white rounded-3xl p-5 mb-6">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="QR Code" className="w-[320px] h-[320px]" />
            ) : (
              <div className="w-[320px] h-[320px] flex items-center justify-center text-black/40">Gerando QR Code...</div>
            )}
          </div>
          <p className="text-white/40 text-lg mb-1 font-display">ou acesse <b className="text-white/70">{window.location.host}</b> com o código</p>
          <p className="font-display text-7xl font-bold text-neon-blue tracking-[0.3em]">{room?.code ?? '······'}</p>
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-display text-6xl font-bold text-white mb-2">
            <motion.span key={players.length} initial={{ scale: 1.6, color: '#06D6A0' }} animate={{ scale: 1, color: '#FFFFFF' }} className="inline-block">
              {players.length}
            </motion.span>{' '}
            <span className="text-white/50 text-4xl">{players.length === 1 ? 'jogador' : 'jogadores'}</span>
          </p>
          <p className="text-white/40 text-xl font-display mb-6">Escolha um avatar e um nome. Quem chegar atrasado também pode entrar!</p>
          <div className="flex flex-wrap gap-3 max-h-[52vh] overflow-hidden">
            {players.map((p, idx) => (
              <motion.div key={p.id} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: Math.min(idx, 10) * 0.05 }}
                className={`glass rounded-2xl px-4 py-2 flex items-center gap-2 ${p.connected ? '' : 'opacity-40'}`}>
                <span className="text-3xl">{p.avatar}</span>
                <span className="font-display font-bold text-xl text-white">{p.name}</span>
                <span className="text-xs">{p.team === 'red' ? '🔴' : '🔵'}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Introdução da rodada ──
  if (room.phase === 'roundIntro' && currentRound) {
    const icon = ROUND_ICONS[currentRound.type] || '❓';
    const ds = currentRound.duelists || [];
    return shell(
      <>
        <div className="flex items-center gap-4 mb-4">
          {stageTag}
          <p className="text-white/40 text-3xl font-display">RODADA {String(roundIntroIndex + 1).padStart(2, '0')} / {room.rounds.length}</p>
        </div>
        <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring' }} className="text-[10rem] mb-2">{icon}</motion.div>
        <h1 className="font-display text-7xl font-bold gradient-text mb-3 text-center">{plainTitle(currentRound.title)}</h1>
        <p className="text-white/60 text-3xl mb-8 font-display">{currentRound.subtitle}</p>
        {currentRound.type === 'duel' && ds.length >= 2 && (
          <div className="flex items-center gap-10 mb-8">
            {ds.map((d, i) => (
              <motion.div key={d.id} initial={{ x: i === 0 ? -80 : 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.3, type: 'spring' }}
                className="glass-strong rounded-3xl px-10 py-6 text-center">
                <div className="text-8xl">{d.avatar}</div>
                <p className="font-display text-4xl font-bold mt-2">{d.name}</p>
              </motion.div>
            )).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, <span key="vs" className="font-display text-7xl font-bold text-neon-pink">VS</span>, el] : [el]), [])}
          </div>
        )}
        {currentRound.rules && (
          <div className="glass-strong rounded-3xl p-8 max-w-4xl text-center">
            <p className="text-white/85 text-3xl font-display leading-relaxed">{currentRound.rules}</p>
          </div>
        )}
        {(currentRound.multiplier ?? 1) > 1 && (
          <p className="mt-6 font-display text-4xl font-bold text-neon-yellow">{currentRound.multiplier}× PONTOS</p>
        )}
      </>
    );
  }

  // ── Contagem ──
  if (room.phase === 'countdown') {
    return shell(
      <AnimatePresence mode="wait">
        <motion.div key={`tv-cd-${countdown}`} initial={{ scale: 3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.3, opacity: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 15 }}
          className="text-[16rem] font-display font-bold gradient-text">
          {countdown > 0 ? countdown : 'VAI!'}
        </motion.div>
      </AnimatePresence>
    );
  }

  // ── Jogando ──
  if (room.phase === 'playing' && currentRound) {
    const active = room.players.filter(p => p.connected || p.answer !== null);
    const answeredCount = active.filter(p => p.answer !== null).length;
    const isIntruder = currentRound.type === 'intruder';
    const isConsensus = currentRound.type === 'consensus';
    const isFlash = currentRound.type === 'flash';
    const isMap = currentRound.type === 'map';
    const isTeams = currentRound.type === 'teams';
    const isDuel = currentRound.type === 'duel';
    const timer = (
      <motion.div animate={timeRemaining <= 5 ? { scale: [1, 1.2, 1] } : {}}
        transition={{ duration: 0.5, repeat: timeRemaining <= 5 ? Infinity : 0 }}
        className={`font-display text-7xl font-bold ${timeRemaining <= 5 ? 'text-neon-pink' : 'text-white'} drop-shadow-2xl`}>
        {Math.max(0, timeRemaining)}s
      </motion.div>
    );
    return shell(
      <>
        <div className="text-center flex flex-col items-center gap-1">
          <div className="flex items-center gap-3">{stageTag}<p className="font-display text-xl text-white/40">RODADA {String(room.currentRound + 1).padStart(2, '0')}</p></div>
          <h2 className="font-display text-4xl font-bold text-white">{currentRound.title}</h2>
        </div>

        {isConsensus && consensusPhase === 'reveal' && consensusVotes.length > 0 ? (
          <div className="w-full max-w-4xl my-4">
            <p className="font-display text-center text-neon-yellow mb-4 text-3xl font-bold">📊 O que a sala acha</p>
            <div className="space-y-4">
              {consensusVotes.map((vote, idx) => (
                <motion.div key={vote.option} initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: idx * 0.15 }}
                  className="glass rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-display text-3xl text-white font-bold">{vote.option}</span>
                    <span className="font-display text-3xl text-neon-yellow">{vote.percentage}%</span>
                  </div>
                  <div className="w-full bg-white/10 rounded-full h-6">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${vote.percentage}%` }} transition={{ delay: 0.3 + idx * 0.15, duration: 0.6 }}
                      className="bg-neon-blue h-6 rounded-full" />
                  </div>
                </motion.div>
              ))}
            </div>
            <p className="text-center text-white/50 text-2xl mt-5 font-display">Discutam! A maioria está certa? Já já vem a segunda votação.</p>
          </div>
        ) : isIntruder && currentRound.intruderImages ? (
          <div className="h-[70vh] aspect-video max-w-full grid grid-cols-2 gap-4 my-3">
            {currentRound.intruderImages.map((img, idx) => (
              <motion.div key={img.country} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: idx * 0.1 }}
                className="rounded-3xl overflow-hidden relative ring-2 ring-white/10 shadow-2xl">
                <img src={img.image} alt="" className="w-full h-full object-cover" />
                <span className="absolute top-3 left-3 font-display text-3xl font-bold bg-black/60 rounded-xl px-3">{idx + 1}</span>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="h-[70vh] max-w-full aspect-video rounded-3xl overflow-hidden relative shadow-2xl my-3">
            <RoundImage round={currentRound} timeRemaining={timeRemaining} hidden={isFlash && flashExpired} />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
            <div className="absolute bottom-6 right-8">{timer}</div>
            {isMap && (
              <div className="absolute top-5 left-1/2 -translate-x-1/2 glass-strong rounded-2xl px-6 py-2 font-display text-2xl">
                📍 Marquem o palpite no mapa do celular!
              </div>
            )}
            {isDuel && (currentRound.duelists?.length ?? 0) >= 2 && (
              <div className="absolute top-5 left-1/2 -translate-x-1/2 glass-strong rounded-2xl px-6 py-2 font-display text-2xl">
                ⚔️ {currentRound.duelists![0].avatar} {currentRound.duelists![0].name} <span className="text-neon-pink">vs</span> {currentRound.duelists![1].avatar} {currentRound.duelists![1].name} · plateia: quem vence?
              </div>
            )}
            {currentRound.type === 'trust' && trustPhase !== 'answer' && (
              <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                <p className="font-display text-6xl font-bold">{trustPhase === 'confirm' ? '🤔 VOCÊ TEM CERTEZA?' : '💡 NOVA PISTA NO CELULAR!'}</p>
              </div>
            )}
          </div>
        )}

        {isIntruder && <div className="my-2">{timer}</div>}

        <div className="flex items-center gap-6">
          <div className="glass rounded-2xl px-8 py-4">
            <p className="text-white/60 text-2xl font-display">
              Respostas: <span className="text-neon-green font-bold text-3xl">{answeredCount}</span> / {active.length}
            </p>
          </div>
          {isTeams && (['red', 'blue'] as const).map(t => {
            const members = active.filter(p => p.team === t);
            return (
              <div key={t} className={`rounded-2xl px-6 py-4 font-display text-2xl ${t === 'red' ? 'bg-red-500/20' : 'bg-blue-500/20'}`}>
                {t === 'red' ? '🔴' : '🔵'} {members.filter(p => p.answer !== null).length}/{members.length}
              </div>
            );
          })}
        </div>
      </>,
      'items-center justify-between'
    );
  }

  // ── Revelação / pontuação ──
  if (room.phase === 'reveal' || room.phase === 'scoring') {
    const h = highlights;
    const isMap = currentRound?.type === 'map';
    const topChanges = scoreChanges.slice().sort((a, b) => b.delta - a.delta).slice(0, 6);
    return shell(
      <div className="w-full h-full flex flex-col items-center justify-center gap-5 overflow-hidden">
        <div className="flex items-center gap-6">
          <span className="text-[6rem] leading-none">{currentRound?.correctFlag}</span>
          <div>
            <p className="text-white/50 text-2xl font-display">A resposta era...</p>
            <h2 className="font-display text-6xl font-bold text-white">{currentRound?.correctAnswer}</h2>
          </div>
        </div>

        {h && isMap && <MapReveal h={h} />}
        {h && h.teams && <TeamBars h={h} />}
        {h && h.duel && <DuelResult h={h} />}
        {h && !isMap && !h.teams && room.phase === 'reveal' && <AnswerBars h={h} />}
        {h && h.bets && room.phase === 'scoring' && <BetList h={h} />}
        {h && <RoundStats h={h} />}
        {room.phase === 'reveal' && <Explanation round={currentRound} />}

        {room.phase === 'scoring' && topChanges.length > 0 && !isMap && (
          <div className="grid grid-cols-2 gap-3 w-full max-w-5xl">
            {topChanges.map((sc, idx) => (
              <motion.div key={sc.playerId} initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: idx * 0.08 }}
                className="glass rounded-2xl p-4 flex items-center gap-4">
                <span className="text-4xl">{sc.avatar}</span>
                <span className="font-display font-bold text-2xl text-white flex-1 truncate">{sc.name}</span>
                <span className={`font-display text-3xl font-bold ${sc.delta >= 0 ? 'text-neon-green' : 'text-neon-pink'}`}>
                  {sc.delta >= 0 ? '+' : ''}{sc.delta}
                </span>
              </motion.div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── Ranking (top 10) ──
  if (room.phase === 'ranking') {
    const top = ranking.slice(0, 10);
    const rest = ranking.length - top.length;
    const next = room.rounds[room.currentRound + 1];
    const warmupEnds = currentRound?.stage === 'AQUECIMENTO' && next && next.stage !== 'AQUECIMENTO';
    return shell(
      <>
        <h2 className="font-display text-6xl font-bold gradient-text mb-6">🏆 RANKING</h2>
        <div className="w-full max-w-5xl grid grid-cols-2 gap-x-6 gap-y-3">
          {top.map((entry, idx) => (
            <motion.div key={entry.playerId || idx} layout initial={{ x: -50, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: idx * 0.08 }}
              className={`flex items-center gap-4 p-4 rounded-3xl ${idx === 0 ? 'bg-neon-yellow/10 ring-2 ring-neon-yellow/30' : 'glass'}`}>
              <span className="font-display text-3xl font-bold text-white/50 w-14 text-center">
                {entry.position <= 3 ? ['🥇', '🥈', '🥉'][entry.position - 1] : `${entry.position}º`}
              </span>
              <span className="text-4xl">{entry.avatar}</span>
              <span className="font-display text-2xl font-bold text-white flex-1 truncate">{entry.name}</span>
              <span className="font-display text-3xl font-bold text-neon-yellow">{entry.score}</span>
            </motion.div>
          ))}
        </div>
        {rest > 0 && <p className="text-white/40 text-2xl font-display mt-4">+ {rest} jogadores · veja sua posição no celular</p>}
        {warmupEnds && (
          <p className="mt-6 font-display text-3xl text-neon-orange">🔥 Fim do aquecimento. Agora vem O GRANDE JOGO!</p>
        )}
      </>
    );
  }

  // ── Prank: rodada subaquática ──
  if (room.phase === 'prank') {
    return shell(
      <>
        <div className="absolute inset-0 bg-gradient-to-b from-blue-900/50 via-cyan-950/80 to-black/90" />
        <div className="text-[12rem] mb-2 relative z-10">🌊</div>
        <h1 className="font-display text-8xl font-bold text-white mb-2 relative z-10">RODADA FINAL!</h1>
        <p className="text-cyan-300 text-4xl mb-8 font-display relative z-10">Última chance de virar o jogo!</p>
        <div className="w-full max-w-4xl aspect-video rounded-3xl overflow-hidden relative z-10 shadow-2xl mb-8">
          <img src="/img/prank-underwater.png" alt="Final Round" className="w-full h-full object-cover" />
        </div>
        <p className="text-white/80 text-3xl font-display relative z-10 text-center">Prepare-se para a rodada decisiva!</p>
      </>
    );
  }

  // ── Fim: pódio + prêmios ──
  if (room.phase === 'gameOver') {
    const podium = [ranking[1], ranking[0], ranking[2]];
    const heights = ['h-40', 'h-56', 'h-28'];
    return shell(
      <>
        <h1 className="font-display text-6xl font-bold gradient-text mb-6">🎉 CAMPEÃO DA GEOGUESSNIGHT 🎉</h1>
        <div className="flex items-end gap-6 mb-8">
          {podium.map((p, i) => p ? (
            <motion.div key={p.position} initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: [0.5, 0.9, 0.2][i], type: 'spring' }}
              className="flex flex-col items-center w-64">
              <div className={i === 1 ? 'text-[7rem]' : 'text-7xl'}>{p.avatar}</div>
              <p className={`font-display font-bold ${i === 1 ? 'text-4xl text-neon-yellow' : 'text-2xl'}`}>{p.name}</p>
              <p className="font-display text-xl text-white/60 mb-2">{p.score} pts</p>
              <div className={`w-full ${heights[i]} rounded-t-3xl glass-strong flex items-start justify-center pt-3 text-5xl`}>
                {['🥈', '🥇', '🥉'][i]}
              </div>
            </motion.div>
          ) : <div key={i} className="w-64" />)}
        </div>
        {!ranking.length && champion && <p className="font-display text-4xl">{champion.avatar} {champion.name}</p>}
        <AwardsGrid awards={awards} />
      </>
    );
  }

  return null;
}
