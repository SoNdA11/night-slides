// ─── Player ────────────────────────────────────────────────
export interface Player {
  id: string;
  name: string;
  avatar: string;
  score: number;
  answer: string | null;
  answerTime: number | null;
  connected: boolean;
  streak: number;
  hasShield: boolean;
  team: TeamId;
  bet: number | null;
  scratchPct?: number | null;
  estimate?: number | null;
}

export type TeamId = 'red' | 'blue';

export interface LatLon {
  lat: number;
  lon: number;
}

// ─── Scoring ───────────────────────────────────────────────
export type ScoringRuleType = 'speed' | 'intruder' | 'prank' | 'flash' | 'consensus' | 'betting' | 'king';

export interface ScoringRule {
  type: ScoringRuleType;
}

// ─── Round ─────────────────────────────────────────────────
export type RoundType =
  | 'guess'
  | 'truefalse'
  | 'intruder'
  | 'flash'
  | 'prank'
  | 'consensus'
  | 'trust'
  | 'betting'
  | 'king'
  | 'multiquestion'
  | 'zoom'
  | 'map'
  | 'bet'
  | 'teams'
  | 'duel'
  | 'blur'
  | 'scratch'
  | 'estimate';

export interface MultiQuestionItem {
  question: string;
  options: Array<{ label: string; flag?: string }>;
  correctAnswer: string;
}

export interface RoundConfig {
  id: number;
  type: RoundType;
  title: string;
  subtitle?: string;
  rules?: string;
  image: string;
  correctAnswer?: string;
  correctFlag?: string;
  options?: Array<{ label: string; flag?: string }>;
  intruderImages?: Array<{ country: string; image: string }>;
  consensusOptions?: Array<{ label: string; flag?: string }>;
  hint?: string;
  multiQuestions?: MultiQuestionItem[];
  currentMultiIndex?: number;
  timeLimit: number;
  multiplier?: number;
  scoringRule: ScoringRule;
  isPrank?: boolean;
  flashDuration?: number;
  stage?: string;
  explanation?: string;
  credit?: string;
  zoom?: { x: number; y: number; from: number };
  target?: LatLon;
  estimate?: { min: number; max: number; step: number; unit: string; question: string };
  duelists?: Array<{ id: string; name: string; avatar: string }>;
}

export const BET_STAKES = [100, 300, 500] as const;
export const REACTIONS = ['😂', '🔥', '😱', '👏', '🤡', '🧠', '🇧🇷', '💀'] as const;

export const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐵', '🐧', '🦖', '🐨', '🐯', '🦉', '🌵', '🍕', '👽', '🤖', '👻', '🎃', '🧙', '🥷', '🧑\u200d🚀', '🕵️', '🌍', '🔥'] as const;

export interface RoundHighlights {
  roundType: RoundType;
  total: number;
  answered: number;
  correctCount: number;
  distribution: Array<{ option: string; count: number; correct: boolean }>;
  fastest: { name: string; avatar: string; seconds: number } | null;
  map?: {
    target: LatLon;
    guesses: Array<{ playerId: string; name: string; avatar: string; lat: number; lon: number; km: number; points: number }>;
  };
  teams?: { red: { correct: number; total: number; pct: number }; blue: { correct: number; total: number; pct: number }; winner: TeamId | 'tie' | null; bonus: number };
  duel?: { winner: { name: string; avatar: string } | null; predictorsRight: number };
  bets?: Array<{ name: string; avatar: string; stake: number; won: boolean }>;
  scratch?: { avgPct: number; best: { name: string; avatar: string; pct: number } | null };
  estimate?: {
    answer: number;
    unit: string;
    min: number;
    max: number;
    guesses: Array<{ playerId: string; name: string; avatar: string; value: number; points: number }>;
  };
}

export interface Award {
  id: string;
  icon: string;
  title: string;
  name: string;
  avatar: string;
  detail: string;
}

export interface Reaction {
  key: number;
  emoji: string;
  avatar: string;
  name: string;
  x: number;
}

// ─── Game State ────────────────────────────────────────────
export type GamePhase =
  | 'waiting'
  | 'countdown'
  | 'roundIntro'
  | 'playing'
  | 'reveal'
  | 'scoring'
  | 'ranking'
  | 'gameOver'
  | 'prank';

export interface RoomState {
  code: string;
  hostId: string;
  players: Player[];
  rounds: RoundConfig[];
  currentRound: number;
  phase: GamePhase;
  timeRemaining: number;
  startedAt: number | null;
  roundStartedAt: number | null;
}

// ─── Score Display ─────────────────────────────────────────
export interface ScoreChange {
  playerId: string;
  name: string;
  avatar: string;
  delta: number;
  total: number;
}

export interface RankingEntry {
  position: number;
  playerId?: string;
  name: string;
  avatar: string;
  score: number;
}

export interface RoundAnswer {
  playerId: string;
  answer: string;
  correct: boolean;
}

// ─── View Mode ─────────────────────────────────────────────
export type ViewMode = 'landing' | 'join' | 'player' | 'host' | 'tv';

export interface AppState {
  viewMode: ViewMode;
  roomCode: string | null;
  playerId: string | null;
  playerName: string | null;
  playerAvatar: string | null;
  isHost: boolean;
  currentPhase: GamePhase;
}
