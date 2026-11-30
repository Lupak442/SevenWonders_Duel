import { WORLD_FLAG_CODES } from './flagsData';
import {
  WorldFlagsMode,
  WorldFlagsPlayer,
  WorldFlagsRoundData,
  WorldFlagsState,
  WorldFlagsSubmission,
} from './types';

export const TOTAL_ROUNDS = 3;
export const MEMORIZE_DURATION_MS = 30_000; // 10 flags * 1s * 3 loops
export const SELECT_DURATION_MS = 60_000; // 60s
export const RESULT_DURATION_MS = 10_000; // 10s
export const MAX_PICKS = 5;

function shuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function generateRoundData(round: number): WorldFlagsRoundData {
  const shuffledAll = shuffle(WORLD_FLAG_CODES);
  const sequence10 = shuffledAll.slice(0, 10);
  const remaining185 = shuffledAll.slice(10);

  const answers5 = shuffle(sequence10).slice(0, 5);
  const decoys20 = remaining185.slice(0, 20);
  const options25 = shuffle([...answers5, ...decoys20]);

  return {
    round,
    sequence10,
    answers5,
    options25,
  };
}

export function createInitialWorldFlagsState(options: {
  mode: WorldFlagsMode;
  playerNames: string[];
  now?: number;
}): WorldFlagsState {
  const now = options.now ?? Date.now();
  const players: WorldFlagsPlayer[] = options.playerNames.map((name, idx) => ({
    id: idx,
    name: name.trim() || `플레이어 ${idx + 1}`,
    totalScore: 0,
    totalTimeMs: 0,
    submissions: {},
  }));

  const rounds: WorldFlagsRoundData[] = [
    generateRoundData(1),
    generateRoundData(2),
    generateRoundData(3),
  ];

  return {
    mode: options.mode,
    phase: 'memorize',
    round: 1,
    phaseStartedAt: now,
    rounds,
    players,
  };
}

export function scoreSubmission(
  answers5: readonly string[],
  selected: readonly string[],
  elapsedMs: number,
  timedOut: boolean
): WorldFlagsSubmission {
  if (timedOut) {
    return {
      selected: [],
      score: 0,
      elapsedMs: SELECT_DURATION_MS,
      timedOut: true,
    };
  }
  const uniqueSelected = Array.from(new Set(selected)).slice(0, MAX_PICKS);
  const answerSet = new Set(answers5);
  let score = 0;
  for (const code of uniqueSelected) {
    if (answerSet.has(code)) score += 1;
  }
  const clampedMs = Math.max(0, Math.min(SELECT_DURATION_MS, Math.round(elapsedMs)));
  return {
    selected: uniqueSelected,
    score,
    elapsedMs: clampedMs,
    timedOut: false,
  };
}

export function submitPlayerAnswers(
  state: WorldFlagsState,
  playerId: number,
  selected: string[],
  elapsedMs: number,
  timedOut = false,
  now = Date.now()
): WorldFlagsState {
  if (state.phase !== 'select') return state;
  const roundData = state.rounds[state.round - 1];
  if (!roundData) return state;

  const existing = state.players[playerId]?.submissions[state.round];
  if (existing) return state; // already submitted this round

  const sub = scoreSubmission(roundData.answers5, selected, elapsedMs, timedOut);

  const players = state.players.map((p) => {
    if (p.id !== playerId) return p;
    return {
      ...p,
      totalScore: p.totalScore + sub.score,
      totalTimeMs: p.totalTimeMs + sub.elapsedMs,
      submissions: {
        ...p.submissions,
        [state.round]: sub,
      },
    };
  });

  const allSubmitted = players.every((p) => Boolean(p.submissions[state.round]));
  return {
    ...state,
    players,
    phase: allSubmitted ? 'result' : 'select',
    phaseStartedAt: allSubmitted ? now : state.phaseStartedAt,
  };
}

export function finalizeRoundTimeouts(
  state: WorldFlagsState,
  now = Date.now()
): WorldFlagsState {
  if (state.phase !== 'select') return state;
  let next = state;
  for (const p of state.players) {
    if (!p.submissions[state.round]) {
      next = submitPlayerAnswers(next, p.id, [], SELECT_DURATION_MS, true, now);
    }
  }
  return {
    ...next,
    phase: 'result',
    phaseStartedAt: now,
  };
}

export function advancePhase(
  state: WorldFlagsState,
  now = Date.now()
): WorldFlagsState {
  if (state.phase === 'memorize') {
    return {
      ...state,
      phase: 'select',
      phaseStartedAt: now,
    };
  }
  if (state.phase === 'select') {
    return finalizeRoundTimeouts(state, now);
  }
  if (state.phase === 'result') {
    if (state.round >= TOTAL_ROUNDS) {
      return {
        ...state,
        phase: 'game_over',
        phaseStartedAt: now,
      };
    }
    return {
      ...state,
      round: state.round + 1,
      phase: 'memorize',
      phaseStartedAt: now,
    };
  }
  return state;
}

export function getRankedPlayers(players: readonly WorldFlagsPlayer[]): WorldFlagsPlayer[] {
  return [...players].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    return a.totalTimeMs - b.totalTimeMs;
  });
}
