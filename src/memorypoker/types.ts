export type Suit = 'S' | 'H' | 'D' | 'C';

export interface PlayingCard {
  id: string; // e.g. 'AS', '10H'
  suit: Suit;
  rank: number; // 2..14 (14 = A)
}

export type MemoryPokerMode = 'ai' | 'local' | 'online';
export type MemoryPokerDifficulty = 'easy' | 'normal' | 'master';
export type MemoryPokerPhase = 'memorize' | 'select' | 'reveal' | 'game_over';

export interface HandEval {
  category: number; // 9 = Royal Flush .. 0 = High Card
  label: string;
  tiebreakers: number[];
}

export interface MemoryPokerPlayer {
  id: 0 | 1;
  name: string;
  isAI: boolean;
  wins: number;
  pickedIndices: number[] | null; // 2 indices from 0..15
}

export interface MemoryPokerRoundResult {
  roundNumber: number;
  p0Eval: HandEval;
  p1Eval: HandEval;
  winner: 0 | 1 | null; // null = draw (void round, replay)
}

export interface MemoryPokerState {
  mode: MemoryPokerMode;
  difficulty: MemoryPokerDifficulty;
  phase: MemoryPokerPhase;
  roundNumber: number;
  phaseStartedAt: number;
  board16: PlayingCard[]; // A..P (0..15)
  community3: PlayingCard[]; // 3 community cards
  players: [MemoryPokerPlayer, MemoryPokerPlayer];
  lastResult: MemoryPokerRoundResult | null;
  winner: 0 | 1 | null;
  showTop5?: boolean;
}
