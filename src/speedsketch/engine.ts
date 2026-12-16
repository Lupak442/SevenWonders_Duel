import { SpeedSketchState } from './types';
import { pickRoundPrompts } from './words';

export const TOTAL_SKETCH_ROUNDS = 5;
export const ROUND_LIMIT_MS = 20_000;

export function createInitialSpeedSketchState(options: {
  mode: 'solo' | 'online';
  playerNames: string[];
  now?: number;
}): SpeedSketchState {
  const now = options.now ?? Date.now();
  return {
    mode: options.mode,
    phase: 'playing',
    roundIndex: 0,
    prompts: pickRoundPrompts(TOTAL_SKETCH_ROUNDS),
    players: options.playerNames.map((name, id) => ({
      id,
      name: name.trim() || `플레이어 ${id + 1}`,
      totalScore: 0,
      solvedCount: 0,
      roundResults: {},
    })),
    phaseStartedAt: now,
  };
}

export function recordSketchRoundResult(
  state: SpeedSketchState,
  playerId: number,
  solved: boolean,
  timeMs: number,
  now = Date.now(),
  drawingUrl?: string
): SpeedSketchState {
  if (state.phase !== 'playing') return state;
  const existing = state.players[playerId]?.roundResults[state.roundIndex];
  if (existing) return state;

  const clampedMs = Math.max(0, Math.min(ROUND_LIMIT_MS, Math.round(timeMs)));
  const remainSec = Math.max(0, Math.ceil((ROUND_LIMIT_MS - clampedMs) / 1000));
  const points = solved ? 100 + remainSec * 10 : 0;

  const players = state.players.map((p) => {
    if (p.id !== playerId) return p;
    return {
      ...p,
      totalScore: p.totalScore + points,
      solvedCount: p.solvedCount + (solved ? 1 : 0),
      roundResults: {
        ...p.roundResults,
        [state.roundIndex]: { solved, timeMs: clampedMs, points, drawingUrl },
      },
    };
  });

  const allDone = players.every((p) => Boolean(p.roundResults[state.roundIndex]));
  return {
    ...state,
    players,
    phase: allDone ? 'round_end' : 'playing',
    phaseStartedAt: allDone ? now : state.phaseStartedAt,
  };
}

export function finalizeSketchRoundTimeout(
  state: SpeedSketchState,
  now = Date.now()
): SpeedSketchState {
  if (state.phase !== 'playing') return state;
  let next = state;
  for (const p of state.players) {
    if (!p.roundResults[state.roundIndex]) {
      next = recordSketchRoundResult(next, p.id, false, ROUND_LIMIT_MS, now);
    }
  }
  return {
    ...next,
    phase: 'round_end',
    phaseStartedAt: now,
  };
}

export function advanceSketchRound(
  state: SpeedSketchState,
  now = Date.now()
): SpeedSketchState {
  if (state.phase !== 'round_end') return state;
  if (state.roundIndex + 1 >= state.prompts.length) {
    return {
      ...state,
      phase: 'game_over',
      phaseStartedAt: now,
    };
  }
  return {
    ...state,
    phase: 'playing',
    roundIndex: state.roundIndex + 1,
    phaseStartedAt: now,
  };
}
