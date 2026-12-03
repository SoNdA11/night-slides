import { RoomState, Player, RoundConfig, PlayerStats, TeamId, RoundHighlights, Award, BET_STAKES } from './types';
import { GAME_ROUNDS } from './rounds';
import { calculateSpeedScore, haversineKm, parseLatLon, mapScore, MAP_HIT_KM, estimateScore, estimateHit, scratchBonus } from './scoring';
import { createSession, getSession } from './sessionManager';

const rooms = new Map<string, RoomState>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export const MAX_PLAYERS = 80;

function emptyStats(joinedLate = false): PlayerStats {
  return { answered: 0, correct: 0, bestStreak: 0, correctTimeMs: 0, closestKm: null, farthestKm: null, joinedLate };
}

/** Time com menos gente (empate → vermelho). */
function pickTeam(room: RoomState): TeamId {
  const red = room.players.filter(p => p.team === 'red').length;
  const blue = room.players.filter(p => p.team === 'blue').length;
  return blue < red ? 'blue' : 'red';
}

/** Rodada sem os segredos (resposta, bandeira, alvo do mapa, explicação). */
export function publicRound(round: RoundConfig): RoundConfig {
  const { correctAnswer, correctFlag, target, explanation, ...safe } = round;
  return safe as RoundConfig;
}

function resetForNewGame(p: Player) {
  p.score = 0;
  p.answer = null;
  p.answerTime = null;
  p.streak = 0;
  p.hasShield = false;
  p.bet = null;
  p.scratchPct = null;
  p.estimate = null;
  p.stats = emptyStats(false);
}

function generatePlayerId(): string {
  return 'p_' + Math.random().toString(36).substring(2, 10);
}

export function touchRoom(code: string): void {
  const room = rooms.get(code);
  if (room) {
    room.lastActivityAt = Date.now();
  }
}

export function createRoom(hostId: string): RoomState {
  let code = generateRoomCode();
  while (rooms.has(code)) {
    code = generateRoomCode();
  }

  const hostSessionToken = createSession(code, 'host_' + hostId, 'Host', '🎮');

  const room: RoomState = {
    code,
    hostId,
    hostSessionToken,
    players: [],
    rounds: [...GAME_ROUNDS],
    currentRound: -1,
    phase: 'waiting',
    timeRemaining: 0,
    startedAt: null,
    roundStartedAt: null,
    lastActivityAt: Date.now(),
  };

  rooms.set(code, room);
  return room;
}

export function getRoom(code: string): RoomState | undefined {
  return rooms.get(code);
}

export function deleteRoom(code: string): void {
  rooms.delete(code);
}

export function cleanInactiveRooms(maxInactiveMs: number = 2 * 60 * 60 * 1000): string[] {
  const now = Date.now();
  const deletedCodes: string[] = [];
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivityAt > maxInactiveMs || (room.players.length === 0 && now - room.lastActivityAt > 30 * 60 * 1000)) {
      rooms.delete(code);
      deletedCodes.push(code);
    }
  }
  return deletedCodes;
}

export function joinRoom(
  code: string,
  name: string,
  avatar: string
): { player: Player; room: RoomState; sessionToken: string } | { error: string } {
  const room = rooms.get(code);
  if (!room) return { error: 'Sala não encontrada' };
  // Entrada tardia liberada: quem chega durante a palestra ou no meio do jogo entra com 0 pontos.
  if (room.players.length >= MAX_PLAYERS) return { error: `Sala cheia (máx. ${MAX_PLAYERS} jogadores)` };

  const existingName = room.players.find(p => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (existingName) return { error: 'Nome já está em uso nesta sala' };

  const playerId = generatePlayerId();
  const sessionToken = createSession(code, playerId, name, avatar);

  const player: Player = {
    id: playerId,
    name: name.trim(),
    avatar,
    score: 0,
    answer: null,
    answerTime: null,
    connected: true,
    streak: 0,
    hasShield: false,
    sessionToken,
    team: pickTeam(room),
    bet: null,
    scratchPct: null,
    estimate: null,
    stats: emptyStats(room.phase !== 'waiting'),
  };

  room.players.push(player);
  touchRoom(code);
  return { player, room, sessionToken };
}

export function reconnectPlayerBySessionToken(sessionToken: string): {
  room: RoomState;
  player?: Player;
  isHost: boolean;
} | null {
  const session = getSession(sessionToken);
  if (!session) return null;

  const room = rooms.get(session.roomCode);
  if (!room) return null;

  if (session.playerId === 'host_' + room.hostId || sessionToken === room.hostSessionToken) {
    touchRoom(room.code);
    return { room, isHost: true };
  }

  const player = room.players.find(p => p.id === session.playerId);
  if (player) {
    player.connected = true;
    touchRoom(room.code);
    return { room, player, isHost: false };
  }

  return null;
}

export function removePlayer(code: string, playerId: string): void {
  const room = rooms.get(code);
  if (!room) return;
  room.players = room.players.filter(p => p.id !== playerId);
  touchRoom(code);
}

export function disconnectPlayer(code: string, playerId: string): void {
  const room = rooms.get(code);
  if (!room) return;
  const player = room.players.find(p => p.id === playerId);
  if (player) player.connected = false;
  touchRoom(code);
}

export function startGame(code: string): RoomState | null {
  const room = rooms.get(code);
  if (!room) return null;

  room.phase = 'roundIntro';
  room.currentRound = 0;
  room.startedAt = Date.now();
  room.roundStartedAt = null;
  touchRoom(code);

  room.players.forEach(resetForNewGame);

  return room;
}

/** Os 2 primeiros do ranking (para a rodada de duelo). */
export function pickDuelists(room: RoomState): Array<{ id: string; name: string; avatar: string }> {
  return room.players
    .filter(p => p.connected)
    .slice()
    .sort((a, b) => b.score - a.score || (a.stats.correctTimeMs - b.stats.correctTimeMs))
    .slice(0, 2)
    .map(p => ({ id: p.id, name: p.name, avatar: p.avatar }));
}

export function startRound(code: string): { room: RoomState; round: RoundConfig } | null {
  const room = rooms.get(code);
  if (!room) return null;
  if (room.currentRound >= room.rounds.length) return null;
  const round = room.rounds[room.currentRound];
  room.phase = 'playing';
  room.roundStartedAt = Date.now();
  room.timeRemaining = round.timeLimit;
  touchRoom(code);

  room.players.forEach(p => {
    p.answer = null;
    p.answerTime = null;
    p.bet = null;
    p.scratchPct = null;
    p.estimate = null;
  });
  room._connectedAtStart = room.players.filter(p => p.connected).length;

  if (round.type === 'duel' && (!round.duelists || round.duelists.length < 2)) {
    round.duelists = pickDuelists(room);
  }

  room._consensusVotes = new Map();
  room._consensusPhase = 'vote';
  room._trustPhase = 'answer';
  room._trustConfirmed = new Set();
  room._trustSwitched = new Set();

  return { room, round };
}

export function advanceRound(code: string): { room: RoomState; round?: RoundConfig } | null {
  const room = rooms.get(code);
  if (!room) return null;

  room.currentRound++;
  touchRoom(code);

  if (room.currentRound >= room.rounds.length) {
    room.phase = 'gameOver';
    return { room };
  }

  const round = room.rounds[room.currentRound];
  room.phase = 'countdown';
  return { room, round };
}

export function submitAnswer(code: string, playerId: string, answer: string): { correct: boolean } | { error: string } {
  const room = rooms.get(code);
  if (!room) return { error: 'Sala não encontrada' };
  if (room.phase !== 'playing') return { error: 'Rodada não está ativa' };

  const player = room.players.find(p => p.id === playerId);
  if (!player) return { error: 'Jogador não encontrado' };
  if (player.answer !== null) return { error: 'Já respondeu nesta rodada' };

  const round = room.rounds[room.currentRound];

  if (round.type === 'consensus') {
    if (!room._consensusVotes) room._consensusVotes = new Map();
    room._consensusVotes.set(playerId, answer);
    player.answer = answer;
    player.answerTime = Date.now();
    touchRoom(code);
    return { correct: answer === round.correctAnswer };
  }

  if (round.type === 'trust') {
    player.answer = answer;
    player.answerTime = Date.now();
    touchRoom(code);
    return { correct: answer === round.correctAnswer };
  }

  if (round.type === 'prank') {
    player.answer = answer;
    player.answerTime = Date.now();
    touchRoom(code);
    return { correct: false };
  }

  if (round.type === 'map') {
    const guess = parseLatLon(answer);
    if (!guess) return { error: 'Palpite inválido' };
    player.answer = `${guess.lat.toFixed(4)},${guess.lon.toFixed(4)}`;
    player.answerTime = Date.now();
    touchRoom(code);
    const km = round.target ? haversineKm(guess.lat, guess.lon, round.target.lat, round.target.lon) : Infinity;
    const correct = km <= MAP_HIT_KM;
    bumpStreak(player, correct);
    return { correct };
  }

  if (round.type === 'bet') {
    // formato: "<opção>::<aposta>"; aposta 0 = all-in
    const [label, stakeRaw] = answer.split('::');
    const stake = Number(stakeRaw);
    if (!label || !(round.options || []).some(o => o.label === label)) return { error: 'Opção inválida' };
    const allIn = stake === 0;
    if (!allIn && !(BET_STAKES as readonly number[]).includes(stake)) return { error: 'Aposta inválida' };
    player.bet = allIn ? Math.max(100, Math.min(player.score, 1500)) : stake;
    player.answer = label;
    player.answerTime = Date.now();
    touchRoom(code);
    const correct = label === round.correctAnswer;
    bumpStreak(player, correct);
    return { correct };
  }

  if (round.type === 'scratch') {
    // formato: "<opção>::<% raspado>"
    const [label, pctRaw] = answer.split('::');
    if (!label || !(round.options || []).some(o => o.label === label)) return { error: 'Opção inválida' };
    const pct = Math.max(0, Math.min(100, Math.round(Number(pctRaw) || 0)));
    player.answer = label;
    player.scratchPct = pct;
    player.answerTime = Date.now();
    touchRoom(code);
    const correct = label === round.correctAnswer;
    bumpStreak(player, correct);
    return { correct };
  }

  if (round.type === 'estimate') {
    const value = Number(answer);
    const cfg = round.estimate;
    if (!Number.isFinite(value) || !cfg || value < cfg.min || value > cfg.max) return { error: 'Chute inválido' };
    player.answer = String(value);
    player.estimate = value;
    player.answerTime = Date.now();
    touchRoom(code);
    const correct = estimateHit(value, Number(round.correctAnswer));
    bumpStreak(player, correct);
    return { correct };
  }

  if (round.type === 'duel') {
    const ds = round.duelists || [];
    const isDuelist = ds.length < 2 || ds.some(d => d.id === playerId);
    player.answer = answer;
    player.answerTime = Date.now();
    touchRoom(code);
    if (!isDuelist) {
      // palpite da plateia: nome de um duelista; não mexe em sequência/estatística
      return { correct: false };
    }
    const correct = answer === round.correctAnswer;
    bumpStreak(player, correct);
    return { correct };
  }

  player.answer = answer;
  player.answerTime = Date.now();
  touchRoom(code);

  const correct = answer === round.correctAnswer;
  bumpStreak(player, correct);

  return { correct };
}

function bumpStreak(player: Player, correct: boolean) {
  if (correct) {
    player.streak++;
    player.stats.bestStreak = Math.max(player.stats.bestStreak, player.streak);
  } else {
    player.streak = 0;
  }
}

export interface EndRoundResult {
  room: RoomState;
  answers: Array<{ playerId: string; answer: string; correct: boolean; name: string; avatar: string }>;
  scoring: Array<{ playerId: string; name: string; avatar: string; delta: number; total: number }>;
  ranking: Array<{ position: number; playerId: string; name: string; avatar: string; score: number }>;
  highlights: RoundHighlights | null;
}

export function endRound(code: string): EndRoundResult | null {
  const room = rooms.get(code);
  if (!room) return null;

  const round = room.rounds[room.currentRound];
  const isPrank = round.type === 'prank';

  room.phase = isPrank ? 'countdown' : 'reveal';
  touchRoom(code);

  const duelistIds = new Set((round.duelists || []).map(d => d.id));
  // com menos de 2 jogadores não há duelo: todo mundo joga normalmente
  const isDuelist = (id: string) => duelistIds.size < 2 || duelistIds.has(id);

  // "Acertou?" por jogador, conforme o tipo da rodada
  const mapKm = new Map<string, number>();
  if (round.type === 'map' && round.target) {
    room.players.forEach(p => {
      const g = parseLatLon(p.answer);
      if (g) mapKm.set(p.id, haversineKm(g.lat, g.lon, round.target!.lat, round.target!.lon));
    });
  }
  const isCorrect = (p: Player): boolean => {
    if (p.answer === null) return false;
    if (round.type === 'map') return (mapKm.get(p.id) ?? Infinity) <= MAP_HIT_KM;
    if (round.type === 'duel' && !isDuelist(p.id)) return false;
    if (round.type === 'estimate') return p.estimate !== null && estimateHit(p.estimate, Number(round.correctAnswer));
    return p.answer === round.correctAnswer;
  };

  // Duelo: vencedor = duelista que acertou mais rápido
  let duelWinner: Player | null = null;
  if (round.type === 'duel') {
    room.players
      .filter(p => isDuelist(p.id) && isCorrect(p))
      .forEach(p => {
        if (!duelWinner || (p.answerTime ?? Infinity) < (duelWinner.answerTime ?? Infinity)) duelWinner = p;
      });
  }

  const answers = room.players.map(p => ({
    playerId: p.id,
    answer: p.answer ?? 'Não respondeu',
    correct: round.type === 'duel' && !isDuelist(p.id)
      ? !!duelWinner && p.answer === (duelWinner as Player).name
      : isCorrect(p),
    name: p.name,
    avatar: p.avatar,
  }));

  const previousScores = new Map<string, number>();
  room.players.forEach(p => previousScores.set(p.id, p.score));

  const multiplier = round.multiplier || 1;
  let teamsInfo: RoundHighlights['teams'];
  let betsInfo: RoundHighlights['bets'];
  let mapInfo: RoundHighlights['map'];
  let scratchInfo: RoundHighlights['scratch'];
  let estimateInfo: RoundHighlights['estimate'];

  if (!isPrank) {
    if (round.type === 'trust') {
      // Trust scoring: keep+correct=bonus, change+correct=normal, keep+wrong=0, change+wrong=already deducted
      room.players.forEach(p => {
        const correct = p.answer === round.correctAnswer;
        const wasConfirmed = room._trustConfirmed?.has(p.id) ?? false;
        const wasSwitched = room._trustSwitched?.has(p.id) ?? false;

        if (wasConfirmed && correct) {
          const base = calculateSpeedScore(true, p.answerTime, room.roundStartedAt!, multiplier, p.streak);
          p.score += Math.floor(base * 1.5);
        } else if (wasSwitched && correct) {
          const base = calculateSpeedScore(true, p.answerTime, room.roundStartedAt!, multiplier, p.streak);
          p.score += base;
        }
      });
    } else if (round.type === 'map') {
      const guesses: NonNullable<RoundHighlights['map']>['guesses'] = [];
      room.players.forEach(p => {
        const km = mapKm.get(p.id);
        if (km === undefined) return;
        const pts = mapScore(km, multiplier);
        p.score += pts;
        const g = parseLatLon(p.answer)!;
        guesses.push({ playerId: p.id, name: p.name, avatar: p.avatar, lat: g.lat, lon: g.lon, km: Math.round(km), points: pts });
        p.stats.closestKm = p.stats.closestKm === null ? km : Math.min(p.stats.closestKm, km);
        p.stats.farthestKm = p.stats.farthestKm === null ? km : Math.max(p.stats.farthestKm, km);
      });
      guesses.sort((a, b) => a.km - b.km);
      mapInfo = { target: round.target!, guesses };
    } else if (round.type === 'bet') {
      betsInfo = [];
      room.players.forEach(p => {
        if (p.answer === null || p.bet === null) return;
        const won = p.answer === round.correctAnswer;
        // acertou: ganha 2× a aposta (× multiplicador); errou: perde a aposta
        p.score = won ? p.score + p.bet * 2 * multiplier : Math.max(0, p.score - p.bet);
        betsInfo!.push({ name: p.name, avatar: p.avatar, stake: p.bet, won });
      });
      betsInfo.sort((a, b) => b.stake - a.stake);
    } else if (round.type === 'teams') {
      const tally = (team: TeamId) => {
        const members = room.players.filter(p => p.team === team && (p.connected || p.answer !== null));
        const correct = members.filter(isCorrect).length;
        return { correct, total: members.length, pct: members.length ? Math.round((correct / members.length) * 100) : 0 };
      };
      const red = tally('red');
      const blue = tally('blue');
      const winner: TeamId | 'tie' | null = red.total + blue.total === 0 ? null : red.pct === blue.pct ? 'tie' : red.pct > blue.pct ? 'red' : 'blue';
      const bonus = 300 * multiplier;
      room.players.forEach(p => {
        // pontos individuais normais + bônus para o time vencedor inteiro (espírito de equipe)
        p.score += calculateSpeedScore(isCorrect(p), p.answerTime, room.roundStartedAt!, multiplier, p.streak);
        if (winner === p.team) p.score += bonus;
        else if (winner === 'tie') p.score += Math.floor(bonus / 2);
      });
      teamsInfo = { red, blue, winner, bonus };
    } else if (round.type === 'scratch') {
      // velocidade normal + bônus por ter raspado pouco
      let best: Player | null = null;
      const pcts: number[] = [];
      room.players.forEach(p => {
        if (p.answer === null) return;
        pcts.push(p.scratchPct ?? 100);
        const ok = isCorrect(p);
        if (!ok) return;
        p.score += calculateSpeedScore(true, p.answerTime, room.roundStartedAt!, multiplier, p.streak)
          + scratchBonus(p.scratchPct ?? 100, multiplier);
        if (!best || (p.scratchPct ?? 100) < (best.scratchPct ?? 100)) best = p;
      });
      const b = best as Player | null;
      scratchInfo = {
        avgPct: pcts.length ? Math.round(pcts.reduce((a, c) => a + c, 0) / pcts.length) : 0,
        best: b ? { name: b.name, avatar: b.avatar, pct: b.scratchPct ?? 100 } : null,
      };
    } else if (round.type === 'estimate') {
      const answerNum = Number(round.correctAnswer);
      const cfg = round.estimate!;
      const guesses: NonNullable<RoundHighlights['estimate']>['guesses'] = [];
      room.players.forEach(p => {
        if (p.estimate === null) return;
        const pts = estimateScore(p.estimate, answerNum, cfg.max - cfg.min, multiplier);
        p.score += pts;
        guesses.push({ playerId: p.id, name: p.name, avatar: p.avatar, value: p.estimate, points: pts });
      });
      guesses.sort((a, b) => Math.abs(a.value - answerNum) - Math.abs(b.value - answerNum));
      estimateInfo = { answer: answerNum, unit: cfg.unit, min: cfg.min, max: cfg.max, guesses };
    } else if (round.type === 'duel') {
      room.players.forEach(p => {
        if (isDuelist(p.id)) {
          p.score += calculateSpeedScore(isCorrect(p), p.answerTime, room.roundStartedAt!, multiplier, p.streak);
        } else if (duelWinner && p.answer === (duelWinner as Player).name) {
          p.score += 300;
        }
      });
    } else {
      room.players.forEach(p => {
        const delta = calculateSpeedScore(isCorrect(p), p.answerTime, room.roundStartedAt!, multiplier, p.streak);
        p.score += delta;
      });
    }

    // Estatísticas do fim da noite
    room.players.forEach(p => {
      if (p.answer === null) return;
      if (round.type === 'duel' && !isDuelist(p.id)) return;
      p.stats.answered++;
      if (isCorrect(p)) {
        p.stats.correct++;
        if (p.answerTime && room.roundStartedAt) p.stats.correctTimeMs += p.answerTime - room.roundStartedAt;
      }
    });
  }

  const scoring = room.players.map(p => {
    const previous = previousScores.get(p.id) || 0;
    const delta = p.score - previous;
    return {
      playerId: p.id,
      name: p.name,
      avatar: p.avatar,
      delta,
      total: p.score,
    };
  });

  const ranking = room.players
    .slice()
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({
      position: i + 1,
      playerId: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
    }));

  let highlights: RoundHighlights | null = null;
  if (!isPrank) {
    const counted = room.players.filter(p => !(round.type === 'duel' && !isDuelist(p.id)));
    const answeredPlayers = counted.filter(p => p.answer !== null);
    const options = round.type === 'consensus' ? round.consensusOptions : round.type === 'intruder'
      ? (round.intruderImages || []).map(i => ({ label: i.country }))
      : round.options;
    const distribution = round.type === 'map' || round.type === 'estimate' ? [] : (options || []).map(o => ({
      option: o.label,
      count: answeredPlayers.filter(p => p.answer === o.label).length,
      correct: o.label === round.correctAnswer,
    }));
    const fastestP = answeredPlayers
      .filter(isCorrect)
      .sort((a, b) => (a.answerTime ?? Infinity) - (b.answerTime ?? Infinity))[0];
    highlights = {
      roundType: round.type,
      total: Math.max(room._connectedAtStart ?? 0, answeredPlayers.length, counted.filter(p => p.connected).length),
      answered: answeredPlayers.length,
      correctCount: answeredPlayers.filter(isCorrect).length,
      distribution,
      fastest: fastestP && fastestP.answerTime && room.roundStartedAt
        ? { name: fastestP.name, avatar: fastestP.avatar, seconds: Math.round((fastestP.answerTime - room.roundStartedAt) / 100) / 10 }
        : null,
      map: mapInfo,
      teams: teamsInfo,
      bets: betsInfo,
      scratch: scratchInfo,
      estimate: estimateInfo,
      duel: round.type === 'duel'
        ? {
            winner: duelWinner ? { name: (duelWinner as Player).name, avatar: (duelWinner as Player).avatar } : null,
            predictorsRight: duelWinner ? room.players.filter(p => !isDuelist(p.id) && p.answer === (duelWinner as Player).name).length : 0,
          }
        : undefined,
    };
  }

  return { room, answers, scoring, ranking, highlights };
}

/** Prêmios do fim da noite (só os que fazem sentido com os dados). */
export function computeAwards(room: RoomState): Award[] {
  const players = room.players.filter(p => p.stats.answered > 0);
  const awards: Award[] = [];
  const best = <T>(list: Player[], key: (p: Player) => T | null, better: (a: T, b: T) => boolean) => {
    let top: Player | null = null;
    let topVal: T | null = null;
    for (const p of list) {
      const v = key(p);
      if (v === null) continue;
      if (topVal === null || better(v, topVal)) { top = p; topVal = v; }
    }
    return top ? { p: top, v: topVal as T } : null;
  };

  const sniper = best(players, p => (p.stats.answered >= 3 ? p.stats.correct / p.stats.answered : null), (a, b) => a > b);
  if (sniper) awards.push({ id: 'sniper', icon: '🎯', title: 'Olho de águia', name: sniper.p.name, avatar: sniper.p.avatar, detail: `${Math.round(sniper.v * 100)}% de acerto` });

  const fast = best(players, p => (p.stats.correct >= 2 ? p.stats.correctTimeMs / p.stats.correct : null), (a, b) => a < b);
  if (fast) awards.push({ id: 'fast', icon: '⚡', title: 'Dedo mais rápido', name: fast.p.name, avatar: fast.p.avatar, detail: `${(fast.v / 1000).toFixed(1)} s por acerto` });

  const streak = best(players, p => (p.stats.bestStreak >= 2 ? p.stats.bestStreak : null), (a, b) => a > b);
  if (streak) awards.push({ id: 'streak', icon: '🔥', title: 'Sequência de fogo', name: streak.p.name, avatar: streak.p.avatar, detail: `${streak.v} acertos seguidos` });

  const pin = best(players, p => p.stats.closestKm, (a, b) => a < b);
  if (pin) awards.push({ id: 'pin', icon: '📍', title: 'Palpite cirúrgico', name: pin.p.name, avatar: pin.p.avatar, detail: `${Math.round(pin.v)} km do alvo` });

  const lost = best(players, p => p.stats.farthestKm, (a, b) => a > b);
  if (lost && lost.v > 2000) awards.push({ id: 'lost', icon: '🤡', title: 'Turista perdido', name: lost.p.name, avatar: lost.p.avatar, detail: `errou por ${Math.round(lost.v).toLocaleString('pt-BR')} km` });

  return awards;
}

export function restartGame(code: string): RoomState | null {
  const room = rooms.get(code);
  if (!room) return null;

  room.phase = 'waiting';
  room.currentRound = -1;
  room.timeRemaining = 0;
  room.startedAt = null;
  room.roundStartedAt = null;
  touchRoom(code);

  room.players.forEach(resetForNewGame);

  return room;
}
