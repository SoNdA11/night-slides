import { useState, useEffect, useCallback, createContext, useContext, useRef } from 'react';
import { AnimatePresence } from 'framer-motion';
import { getSocket } from './services/socket';
import type { AppState, RoomState, RoundConfig, ScoreChange, RankingEntry, RoundHighlights, Award, Reaction } from './types';
import LandingPage from './pages/LandingPage';
import JoinPage from './pages/JoinPage';
import PlayerPage from './pages/PlayerPage';
import HostPage from './pages/HostPage';
import TVPage from './pages/TVPage';
import { preloadImages } from './components/useRoundClock';
import { unlockAudio } from './services/sfx';

// ─── Context ───────────────────────────────────────────────
interface GameContextType {
  state: AppState;
  room: RoomState | null;
  currentRound: RoundConfig | null;
  timeRemaining: number;
  /** início da rodada no relógio local (performance.now) — para animações suaves */
  roundClock: { startedAt: number; timeLimit: number } | null;
  countdown: number;
  myAnswer: string | null;
  myAnswerCorrect: boolean | null;
  answerRegistered: boolean;
  scoreChanges: ScoreChange[];
  ranking: RankingEntry[];
  roundAnswers: Array<{ playerId: string; answer: string; correct: boolean }>;
  champion: { name: string; avatar: string; score: number } | null;
  roundIntroIndex: number;
  myStreak: number;
  powerUpNotification: { type: string; from: string; effect: string } | null;
  consensusPhase: 'vote' | 'reveal' | 'revote';
  consensusVotes: Array<{ option: string; count: number; percentage: number }>;
  flashExpired: boolean;
  trustPhase: 'answer' | 'confirm' | 'hint' | 'revote';
  trustHint: string;
  highlights: RoundHighlights | null;
  awards: Award[];
  reactions: Reaction[];
  react: (emoji: string) => void;
  /** Um único botão para o host: faz a próxima ação certa para a fase atual. */
  hostAdvance: () => void;
  setViewMode: (mode: AppState['viewMode']) => void;
  setRoomCode: (code: string | null) => void;
  setPlayerInfo: (name: string, avatar: string) => void;
  setIsHost: (isHost: boolean) => void;
  setMyAnswer: (answer: string | null) => void;
  submitAnswer: (answer: string) => void;
  setAnswerRegistered: (registered: boolean) => void;
  createRoom: () => void;
  joinRoom: (code: string, name: string, avatar: string) => void;
  observeRoom: (code: string) => void;
  startGame: () => void;
  startRoundNow: () => void;
  nextRound: () => void;
  revealAnswer: () => void;
  showRanking: () => void;
  restartGame: () => void;
  challengePlayer: (targetPlayerId: string) => void;
  acceptChallenge: (fromPlayerId: string) => void;
  usePowerUp: (powerUpType: string, targetPlayerId?: string) => void;
  consensusRestart: () => void;
  trustAnswer: (answer: string) => void;
  trustConfirm: (confirmed: boolean) => void;
  trustRevote: (answer: string) => void;
  trustAdvance: () => void;
  pendingChallenge: { fromId: string; fromName: string; fromAvatar: string } | null;
  setPendingChallenge: (challenge: { fromId: string; fromName: string; fromAvatar: string } | null) => void;
}

export const GameContext = createContext<GameContextType | null>(null);

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used within GameContext');
  return ctx;
}

// ─── App ───────────────────────────────────────────────────
export default function App() {
  const [state, setState] = useState<AppState>({
    viewMode: 'landing',
    roomCode: null,
    playerId: null,
    playerName: null,
    playerAvatar: null,
    isHost: false,
    currentPhase: 'waiting',
  });

  const [room, setRoom] = useState<RoomState | null>(null);
  const [currentRound, setCurrentRound] = useState<RoundConfig | null>(null);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [roundClock, setRoundClock] = useState<{ startedAt: number; timeLimit: number } | null>(null);
  const roundClockRef = useRef<{ startedAt: number; timeLimit: number } | null>(null);
  const [countdown, setCountdown] = useState(3);
  const [myAnswer, setMyAnswer] = useState<string | null>(null);
  const [myAnswerCorrect, setMyAnswerCorrect] = useState<boolean | null>(null);
  const [answerRegistered, setAnswerRegistered] = useState(false);
  const [scoreChanges, setScoreChanges] = useState<ScoreChange[]>([]);
  const [ranking, setRanking] = useState<RankingEntry[]>([]);
  const [roundAnswers, setRoundAnswers] = useState<Array<{ playerId: string; answer: string; correct: boolean }>>([]);
  const [champion, setChampion] = useState<{ name: string; avatar: string; score: number } | null>(null);
  const [roundIntroIndex, setRoundIntroIndex] = useState(0);
  const [pendingChallenge, setPendingChallenge] = useState<{ fromId: string; fromName: string; fromAvatar: string } | null>(null);
  const [myStreak, setMyStreak] = useState(0);
  const [powerUpNotification, setPowerUpNotification] = useState<{ type: string; from: string; effect: string } | null>(null);
  const [consensusPhase, setConsensusPhase] = useState<'vote' | 'reveal' | 'revote'>('vote');
  const [consensusVotes, setConsensusVotes] = useState<Array<{ option: string; count: number; percentage: number }>>([]);
  const [flashExpired, setFlashExpired] = useState(false);
  const [trustPhase, setTrustPhase] = useState<'answer' | 'confirm' | 'hint' | 'revote'>('answer');
  const [trustHint, setTrustHint] = useState('');
  const [highlights, setHighlights] = useState<RoundHighlights | null>(null);
  const [awards, setAwards] = useState<Award[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const reactionKey = useRef(0);

  const playerIdRef = useRef<string | null>(null);

  useEffect(() => {
    playerIdRef.current = state.playerId;
  }, [state.playerId]);

  // ── Áudio: o navegador só libera depois de um gesto ──
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);

  // ── Auto-Reconnect using Saved Session ──
  useEffect(() => {
    // A TV (inclusive o modo apresentação) cuida da própria sessão
    if (window.location.hash.includes('/tv')) return;
    const savedToken = localStorage.getItem('night_slides_session_token');
    if (!savedToken) return;

    const socket = getSocket();
    const tryReconnect = () => {
      socket.emit('room:reconnect', { sessionToken: savedToken }, (res: any) => {
        if (res.success) {
          setState(s => ({
            ...s,
            roomCode: res.roomCode,
            playerId: res.playerId,
            playerName: res.name,
            playerAvatar: res.avatar,
            isHost: res.isHost,
            viewMode: res.isHost ? 'host' : 'player',
          }));
        } else {
          localStorage.removeItem('night_slides_session_token');
        }
      });
    };

    if (socket.connected) tryReconnect();
    else socket.once('connect', tryReconnect);
  }, []);

  // ── Socket Setup ──
  useEffect(() => {
    const socket = getSocket();

    socket.on('room:state', (roomState) => {
      setRoom(roomState);
      setState(s => ({ ...s, currentPhase: roomState.phase, roomCode: roomState.code }));
      if (roomState.currentRound >= 0 && roomState.rounds[roomState.currentRound]) {
        setCurrentRound(roomState.rounds[roomState.currentRound]);
      }
      // baixa já as fotos desta rodada e da próxima
      const cur = roomState.rounds[roomState.currentRound];
      const nxt = roomState.rounds[roomState.currentRound + 1];
      preloadImages([cur?.image, nxt?.image, ...(cur?.intruderImages ?? []).map((i: { image: string }) => i.image), ...(nxt?.intruderImages ?? []).map((i: { image: string }) => i.image)]);
    });

    socket.on('game:phaseChange', (phase) => {
      setState(s => ({ ...s, currentPhase: phase }));
      if (phase === 'waiting') {
        setCurrentRound(null);
        setMyAnswer(null);
        setMyAnswerCorrect(null);
        setAnswerRegistered(false);
        setScoreChanges([]);
        setRoundAnswers([]);
        setChampion(null);
        setConsensusPhase('vote');
        setConsensusVotes([]);
        setTrustPhase('answer');
        setTrustHint('');
        setHighlights(null);
        setAwards([]);
      }
      if (phase === 'countdown') {
        setCountdown(3);
        setMyAnswer(null);
        setMyAnswerCorrect(null);
        setAnswerRegistered(false);
        setConsensusPhase('vote');
        setConsensusVotes([]);
        setTrustPhase('answer');
        setTrustHint('');
      }
    });

    socket.on('game:countdown', (count) => {
      setCountdown(count);
    });

    socket.on('game:roundIntro', (round, roundIndex) => {
      preloadImages([round.image, ...(round.intruderImages ?? []).map((i: { image: string }) => i.image)]);
      setCurrentRound(round);
      setRoundIntroIndex(roundIndex);
      setMyAnswer(null);
      setMyAnswerCorrect(null);
      setAnswerRegistered(false);
      setScoreChanges([]);
      setRoundAnswers([]);
      setConsensusPhase('vote');
      setConsensusVotes([]);
    });

    socket.on('game:roundStart', (round, timeLimit, elapsedMs = 0) => {
      const clock = { startedAt: performance.now() - elapsedMs, timeLimit };
      roundClockRef.current = clock;
      setRoundClock(clock);
      setCurrentRound(round);
      setTimeRemaining(Math.max(0, timeLimit - Math.floor(elapsedMs / 1000)));
      setMyAnswer(null);
      setMyAnswerCorrect(null);
      setAnswerRegistered(false);
      setScoreChanges([]);
      setRoundAnswers([]);
      setFlashExpired(false);
      setHighlights(null);
    });

    socket.on('game:timer', (time) => {
      setTimeRemaining(time);
      // corrige o relógio local se ele escorregou (aba em segundo plano, rede lenta)
      const c = roundClockRef.current;
      if (c) {
        const local = c.timeLimit - (performance.now() - c.startedAt) / 1000;
        if (Math.abs(local - time) > 1.5) {
          const fixed = { startedAt: performance.now() - (c.timeLimit - time) * 1000, timeLimit: c.timeLimit };
          roundClockRef.current = fixed;
          setRoundClock(fixed);
        }
      }
    });

    socket.on('game:roundEnd', (answers) => {
      setRoundAnswers(answers);
    });

    socket.on('game:scoring', (scoring) => {
      setScoreChanges(scoring);
    });

    socket.on('game:ranking', (rank) => {
      setRanking(rank);
    });

    socket.on('game:gameOver', (champ, rank) => {
      setChampion(champ);
      setRanking(rank);
    });

    socket.on('game:challengeRequest', (fromId, fromName, fromAvatar, targetId) => {
      if (playerIdRef.current === targetId) {
        setPendingChallenge({ fromId, fromName, fromAvatar });
      }
    });

    socket.on('game:challengeAccepted', (opponentName) => {
      setPendingChallenge(null);
    });

    socket.on('game:challengeDeclined', (targetId) => {
      if (playerIdRef.current === targetId) {
        setPendingChallenge(null);
      }
    });

    socket.on('player:answerRegistered', (correct) => {
      setMyAnswerCorrect(correct);
      setAnswerRegistered(true);
    });

    socket.on('game:streakUpdate', (streak) => {
      setMyStreak(streak);
    });

    socket.on('game:powerUpUsed', (powerUpType, fromName, effect) => {
      setPowerUpNotification({ type: powerUpType, from: fromName, effect });
      setTimeout(() => setPowerUpNotification(null), 4000);
    });

    socket.on('game:flashExpired', () => {
      setFlashExpired(true);
    });

    socket.on('game:consensusPhase', (phase) => {
      setConsensusPhase(phase);
      if (phase === 'revote') {
        setMyAnswer(null);
        setAnswerRegistered(false);
      }
    });

    socket.on('game:consensusReveal', (votes) => {
      setConsensusVotes(votes);
    });

    socket.on('game:trustPhase', (phase) => {
      setTrustPhase(phase);
      if (phase === 'answer') {
        setMyAnswer(null);
        setAnswerRegistered(false);
      }
    });

    socket.on('game:trustHint', (hint) => {
      setTrustHint(hint);
    });

    socket.on('game:highlights', (h) => {
      setHighlights(h);
    });

    socket.on('game:awards', (a) => {
      setAwards(a);
    });

    socket.on('game:reaction', (r) => {
      const key = ++reactionKey.current;
      setReactions(list => [...list.slice(-24), { ...r, key, x: 8 + Math.random() * 84 }]);
      setTimeout(() => setReactions(list => list.filter(x => x.key !== key)), 3200);
    });

    socket.on('error', (message) => {
      console.error('Server error:', message);
    });

    return () => {
      socket.off('room:state');
      socket.off('game:phaseChange');
      socket.off('game:countdown');
      socket.off('game:roundIntro');
      socket.off('game:roundStart');
      socket.off('game:timer');
      socket.off('game:roundEnd');
      socket.off('game:scoring');
      socket.off('game:ranking');
      socket.off('game:gameOver');
      socket.off('game:challengeRequest');
      socket.off('game:challengeAccepted');
      socket.off('game:challengeDeclined');
      socket.off('player:answerRegistered');
      socket.off('game:streakUpdate');
      socket.off('game:powerUpUsed');
      socket.off('game:flashExpired');
      socket.off('game:consensusPhase');
      socket.off('game:consensusReveal');
      socket.off('game:trustPhase');
      socket.off('game:trustHint');
      socket.off('game:highlights');
      socket.off('game:awards');
      socket.off('game:reaction');
      socket.off('error');
    };
  }, []);

  // ── Actions ──
  const setViewMode = useCallback((viewMode: AppState['viewMode']) => {
    setState(s => ({ ...s, viewMode }));
  }, []);

  const setRoomCode = useCallback((code: string | null) => {
    setState(s => ({ ...s, roomCode: code }));
  }, []);

  const setPlayerInfo = useCallback((name: string, avatar: string) => {
    setState(s => ({ ...s, playerName: name, playerAvatar: avatar }));
  }, []);

  const setIsHost = useCallback((isHost: boolean) => {
    setState(s => ({ ...s, isHost }));
  }, []);

  // ── Hash Router ──
  useEffect(() => {
    function handleHash() {
      const hash = window.location.hash;
      if (hash.includes('/join') && hash.includes('room=')) {
        const match = hash.match(/room=([A-Za-z0-9]+)/);
        if (match) {
          setViewMode('join');
        }
      } else if (hash.includes('/tv')) {
        setViewMode('tv');
      }
    }
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  const setMyAnswerFn = useCallback((answer: string | null) => {
    setMyAnswer(answer);
  }, []);

  const setPendingChallengeFn = useCallback((challenge: { fromId: string; fromName: string; fromAvatar: string } | null) => {
    setPendingChallenge(challenge);
  }, []);

  const createRoom = useCallback(() => {
    const socket = getSocket();
    const emitCreate = () => {
      socket.emit('room:create', (res: { roomCode: string; hostSessionToken: string }) => {
        if (res?.hostSessionToken) {
          localStorage.setItem('night_slides_session_token', res.hostSessionToken);
        }
        setState(s => ({
          ...s,
          roomCode: res.roomCode,
          isHost: true,
          viewMode: 'host',
        }));
      });
    };
    if (socket.connected) {
      emitCreate();
    } else {
      socket.once('connect', emitCreate);
    }
  }, []);

  const joinRoomAction = useCallback((code: string, name: string, avatar: string) => {
    const socket = getSocket();
    const emitJoin = () => {
      socket.emit('room:join', code.toUpperCase(), { name, avatar }, (result: { success: boolean; playerId?: string; sessionToken?: string; error?: string }) => {
        if (result.success && result.playerId) {
          if (result.sessionToken) {
            localStorage.setItem('night_slides_session_token', result.sessionToken);
          }
          setState(s => ({
            ...s,
            roomCode: code.toUpperCase(),
            playerId: result.playerId!,
            playerName: name,
            playerAvatar: avatar,
            isHost: false,
            viewMode: 'player',
          }));
        }
      });
    };
    if (socket.connected) {
      emitJoin();
    } else {
      socket.once('connect', emitJoin);
    }
  }, []);

  const observeRoomAction = useCallback((code: string) => {
    const socket = getSocket();
    const emitObserve = () => {
      socket.emit('room:observe', code.toUpperCase(), (result: { success: boolean; error?: string }) => {
        if (result.success) {
          setState(s => ({
            ...s,
            roomCode: code.toUpperCase(),
            isHost: false,
            viewMode: 'tv',
          }));
        }
      });
    };
    if (socket.connected) {
      emitObserve();
    } else {
      socket.once('connect', emitObserve);
    }
  }, []);

  const startGame = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:start', state.roomCode || undefined);
  }, [state.roomCode]);

  const startRoundNow = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:startRound', state.roomCode || undefined);
  }, [state.roomCode]);

  const nextRound = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:nextRound', state.roomCode || undefined);
  }, [state.roomCode]);

  const revealAnswer = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:revealAnswer', state.roomCode || undefined);
  }, [state.roomCode]);

  const showRanking = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:showRanking', state.roomCode || undefined);
  }, [state.roomCode]);

  const restartGame = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:restart', state.roomCode || undefined);
  }, [state.roomCode]);

  const challengePlayer = useCallback((targetPlayerId: string) => {
    const socket = getSocket();
    socket.emit('game:challenge', targetPlayerId);
  }, []);

  const acceptChallenge = useCallback((fromPlayerId: string) => {
    const socket = getSocket();
    socket.emit('game:acceptChallenge', fromPlayerId);
  }, []);

  const usePowerUp = useCallback((powerUpType: string, targetPlayerId?: string) => {
    const socket = getSocket();
    socket.emit('game:usePowerUp', powerUpType, targetPlayerId);
  }, []);

  const consensusRestart = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:consensusRestart', state.roomCode || undefined);
  }, [state.roomCode]);

  const trustAnswer = useCallback((answer: string) => {
    const socket = getSocket();
    socket.emit('game:trustAnswer', answer);
  }, []);

  const trustConfirm = useCallback((confirmed: boolean) => {
    const socket = getSocket();
    socket.emit('game:trustConfirm', confirmed);
  }, []);

  const trustRevote = useCallback((answer: string) => {
    const socket = getSocket();
    socket.emit('game:trustRevote', answer);
  }, []);

  const trustAdvance = useCallback(() => {
    const socket = getSocket();
    socket.emit('game:trustAdvance', state.roomCode || undefined);
  }, [state.roomCode]);

  const react = useCallback((emoji: string) => {
    getSocket().emit('player:react', emoji);
  }, []);

  const hostAdvance = useCallback(() => {
    const socket = getSocket();
    const code = state.roomCode || undefined;
    const phase = room?.phase;
    const round = room && room.currentRound >= 0 ? room.rounds[room.currentRound] : null;
    switch (phase) {
      case 'waiting': socket.emit('game:start', code); break;
      case 'roundIntro': socket.emit('game:startRound', code); break;
      case 'playing':
        if (round?.type === 'consensus' && consensusPhase === 'reveal') socket.emit('game:consensusRestart', code);
        else if (round?.type === 'trust' && trustPhase !== 'answer') socket.emit('game:trustAdvance', code);
        else socket.emit('game:revealAnswer', code);
        break;
      case 'reveal':
      case 'scoring': socket.emit('game:showRanking', code); break;
      case 'ranking': socket.emit('game:nextRound', code); break;
      default: break; // countdown, prank e gameOver andam sozinhos
    }
  }, [state.roomCode, room, consensusPhase, trustPhase]);

  const submitAnswerAction = useCallback((answer: string) => {
    const socket = getSocket();
    if (answerRegistered) return;
    setMyAnswer(answer);
    socket.emit('player:answer', answer);
  }, [answerRegistered]);

  const getView = () => {
    switch (state.viewMode) {
      case 'landing':
        return <LandingPage />;
      case 'join':
        return <JoinPage />;
      case 'player':
        return <PlayerPage />;
      case 'host':
        return <HostPage />;
      case 'tv':
        return <TVPage />;
      default:
        return <LandingPage />;
    }
  };

  const ctxValue: GameContextType = {
    state,
    room,
    currentRound,
    timeRemaining,
    roundClock,
    countdown,
    myAnswer,
    myAnswerCorrect,
    answerRegistered,
    scoreChanges,
    ranking,
    roundAnswers,
    champion,
    roundIntroIndex,
    myStreak,
    powerUpNotification,
    consensusPhase,
    consensusVotes,
    flashExpired,
    trustPhase,
    trustHint,
    highlights,
    awards,
    reactions,
    react,
    hostAdvance,
    setViewMode,
    setRoomCode,
    setPlayerInfo,
    setIsHost,
    setMyAnswer: setMyAnswerFn,
    submitAnswer: submitAnswerAction,
    setAnswerRegistered,
    createRoom,
    joinRoom: joinRoomAction,
    observeRoom: observeRoomAction,
    startGame,
    startRoundNow,
    nextRound,
    revealAnswer,
    showRanking,
    restartGame,
    challengePlayer,
    acceptChallenge,
    usePowerUp,
    consensusRestart,
    trustAnswer,
    trustConfirm,
    trustRevote,
    trustAdvance,
    pendingChallenge,
    setPendingChallenge: setPendingChallengeFn,
  };

  return (
    <GameContext.Provider value={ctxValue}>
      <div className="w-screen h-screen bg-animated overflow-hidden">
        <AnimatePresence mode="wait">
          {getView()}
        </AnimatePresence>
      </div>
    </GameContext.Provider>
  );
}
