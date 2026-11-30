import { compareHandEvals, evaluate5CardHand } from './pokerEval';
import {
  MemoryPokerDifficulty,
  MemoryPokerMode,
  MemoryPokerPlayer,
  MemoryPokerState,
  PlayingCard,
  Suit,
} from './types';

export const MEMORIZE_MS = 20_000; // 20s
export const SELECT_MS = 30_000; // 30s
export const TARGET_WINS = 3; // Best of 5 (first to 3 wins)
export const CELL_LABELS = [
  'A', 'B', 'C', 'D',
  'E', 'F', 'G', 'H',
  'I', 'J', 'K', 'L',
  'M', 'N', 'O', 'P',
];

const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

export function createShuffledDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({ id: `${rank}${suit}`, suit, rank });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function dealRoundCards(): {
  board16: PlayingCard[];
  community3: PlayingCard[];
} {
  const deck = createShuffledDeck();
  return {
    board16: deck.slice(0, 16),
    community3: deck.slice(16, 19),
  };
}

export function createInitialMemoryPokerState(options: {
  mode: MemoryPokerMode;
  difficulty?: MemoryPokerDifficulty;
  p0Name?: string;
  p1Name?: string;
  showTop5?: boolean;
  now?: number;
}): MemoryPokerState {
  const {
    mode,
    difficulty = 'normal',
    p0Name = '플레이어 1',
    p1Name = mode === 'ai' ? '기억 봇' : '플레이어 2',
    showTop5 = true,
    now = Date.now(),
  } = options;

  const { board16, community3 } = dealRoundCards();

  return {
    mode,
    difficulty,
    phase: 'memorize',
    roundNumber: 1,
    phaseStartedAt: now,
    board16,
    community3,
    players: [
      { id: 0, name: p0Name.trim() || '플레이어 1', isAI: false, wins: 0, pickedIndices: null },
      {
        id: 1,
        name: p1Name.trim() || (mode === 'ai' ? '기억 봇' : '플레이어 2'),
        isAI: mode === 'ai',
        wins: 0,
        pickedIndices: null,
      },
    ],
    lastResult: null,
    winner: null,
    showTop5,
  };
}

export interface TopHandCombo {
  indices: [number, number];
  coords: [string, string];
  cards: [PlayingCard, PlayingCard];
  handEval: ReturnType<typeof evaluate5CardHand>;
}

export function getAllRankedHands(
  board16: readonly PlayingCard[],
  community3: readonly PlayingCard[]
): TopHandCombo[] {
  const all: TopHandCombo[] = [];
  for (let i = 0; i < board16.length; i++) {
    for (let j = i + 1; j < board16.length; j++) {
      const handEval = evaluate5CardHand([...community3, board16[i], board16[j]]);
      all.push({
        indices: [i, j],
        coords: [CELL_LABELS[i], CELL_LABELS[j]],
        cards: [board16[i], board16[j]],
        handEval,
      });
    }
  }
  all.sort((a, b) => compareHandEvals(b.handEval, a.handEval));
  return all;
}

export function getTop5PossibleHands(
  board16: readonly PlayingCard[],
  community3: readonly PlayingCard[]
): TopHandCombo[] {
  return getAllRankedHands(board16, community3).slice(0, 5);
}

/** Dense rank among distinct hand tiers (e.g. rank 3 out of 48 distinct hand strengths). */
export function getComboRank(
  sortedAll: readonly TopHandCombo[],
  targetEval: ReturnType<typeof evaluate5CardHand>
): { rank: number; totalRanks: number } {
  let totalRanks = 0;
  let rank = 1;
  let found = false;

  for (let i = 0; i < sortedAll.length; i++) {
    const isNewTier =
      i === 0 || compareHandEvals(sortedAll[i - 1].handEval, sortedAll[i].handEval) !== 0;
    if (isNewTier) {
      totalRanks += 1;
    }
    if (!found && compareHandEvals(sortedAll[i].handEval, targetEval) === 0) {
      rank = totalRanks;
      found = true;
    }
  }

  return { rank, totalRanks };
}

export function startSelectPhase(
  state: MemoryPokerState,
  now = Date.now()
): MemoryPokerState {
  if (state.phase !== 'memorize') return state;
  return {
    ...state,
    phase: 'select',
    phaseStartedAt: now,
  };
}

export function pickAIPair(state: MemoryPokerState): [number, number] {
  const recallProb =
    state.difficulty === 'easy' ? 0.45 : state.difficulty === 'normal' ? 0.7 : 0.9;
  const rememberedIndices: number[] = [];
  for (let i = 0; i < 16; i++) {
    if (Math.random() < recallProb) rememberedIndices.push(i);
  }
  // Ensure at least 2 indices
  while (rememberedIndices.length < 2) {
    const r = Math.floor(Math.random() * 16);
    if (!rememberedIndices.includes(r)) rememberedIndices.push(r);
  }

  let bestPair: [number, number] = [rememberedIndices[0], rememberedIndices[1]];
  let bestEval = evaluate5CardHand([
    ...state.community3,
    state.board16[bestPair[0]],
    state.board16[bestPair[1]],
  ]);

  for (let a = 0; a < rememberedIndices.length; a++) {
    for (let b = a + 1; b < rememberedIndices.length; b++) {
      const i = rememberedIndices[a];
      const j = rememberedIndices[b];
      const ev = evaluate5CardHand([
        ...state.community3,
        state.board16[i],
        state.board16[j],
      ]);
      if (compareHandEvals(ev, bestEval) > 0) {
        bestEval = ev;
        bestPair = [i, j];
      }
    }
  }
  return bestPair;
}

function fillRandomTwo(existing: number[] | null): [number, number] {
  const arr = existing ? Array.from(new Set(existing)).slice(0, 2) : [];
  while (arr.length < 2) {
    const r = Math.floor(Math.random() * 16);
    if (!arr.includes(r)) arr.push(r);
  }
  return [arr[0], arr[1]];
}

function resolveShowdown(
  state: MemoryPokerState,
  players: [MemoryPokerPlayer, MemoryPokerPlayer],
  now: number
): MemoryPokerState {
  const p0Picks = fillRandomTwo(players[0].pickedIndices);
  const p1Picks = fillRandomTwo(players[1].pickedIndices);

  const p0Eval = evaluate5CardHand([
    ...state.community3,
    state.board16[p0Picks[0]],
    state.board16[p0Picks[1]],
  ]);
  const p1Eval = evaluate5CardHand([
    ...state.community3,
    state.board16[p1Picks[0]],
    state.board16[p1Picks[1]],
  ]);

  const cmp = compareHandEvals(p0Eval, p1Eval);
  const roundWinner: 0 | 1 | null = cmp > 0 ? 0 : cmp < 0 ? 1 : null;

  const updatedPlayers: [MemoryPokerPlayer, MemoryPokerPlayer] = [
    {
      ...players[0],
      pickedIndices: p0Picks,
      wins: players[0].wins + (roundWinner === 0 ? 1 : 0),
    },
    {
      ...players[1],
      pickedIndices: p1Picks,
      wins: players[1].wins + (roundWinner === 1 ? 1 : 0),
    },
  ];

  const matchWinner: 0 | 1 | null =
    updatedPlayers[0].wins >= TARGET_WINS
      ? 0
      : updatedPlayers[1].wins >= TARGET_WINS
        ? 1
        : null;

  return {
    ...state,
    players: updatedPlayers,
    phase: matchWinner !== null ? 'game_over' : 'reveal',
    phaseStartedAt: now,
    lastResult: {
      roundNumber: state.roundNumber,
      p0Eval,
      p1Eval,
      winner: roundWinner,
    },
    winner: matchWinner,
  };
}

export function submitPlayerPick(
  state: MemoryPokerState,
  playerId: 0 | 1,
  indices: number[],
  now = Date.now()
): MemoryPokerState {
  if (state.phase !== 'select') return state;
  const pair = fillRandomTwo(indices);

  const players: [MemoryPokerPlayer, MemoryPokerPlayer] = [
    { ...state.players[0] },
    { ...state.players[1] },
  ];
  players[playerId] = { ...players[playerId], pickedIndices: pair };

  // If AI opponent hasn't picked yet, let AI pick now
  const otherId: 0 | 1 = playerId === 0 ? 1 : 0;
  if (players[otherId].isAI && !players[otherId].pickedIndices) {
    players[otherId] = { ...players[otherId], pickedIndices: pickAIPair(state) };
  }

  if (players[0].pickedIndices && players[1].pickedIndices) {
    return resolveShowdown(state, players, now);
  }

  return {
    ...state,
    players,
  };
}

export function forceTimeoutSelection(
  state: MemoryPokerState,
  now = Date.now()
): MemoryPokerState {
  if (state.phase !== 'select') return state;
  const players: [MemoryPokerPlayer, MemoryPokerPlayer] = [
    {
      ...state.players[0],
      pickedIndices: fillRandomTwo(state.players[0].pickedIndices),
    },
    {
      ...state.players[1],
      pickedIndices: state.players[1].pickedIndices
        ? fillRandomTwo(state.players[1].pickedIndices)
        : state.players[1].isAI
          ? pickAIPair(state)
          : fillRandomTwo(null),
    },
  ];
  return resolveShowdown(state, players, now);
}

export function startNextRound(
  state: MemoryPokerState,
  now = Date.now()
): MemoryPokerState {
  if (state.phase !== 'reveal') return state;
  const wasDraw = state.lastResult?.winner === null;
  const { board16, community3 } = dealRoundCards();
  return {
    ...state,
    phase: 'memorize',
    roundNumber: wasDraw ? state.roundNumber : state.roundNumber + 1,
    phaseStartedAt: now,
    board16,
    community3,
    players: [
      { ...state.players[0], pickedIndices: null },
      { ...state.players[1], pickedIndices: null },
    ],
    lastResult: null,
  };
}
