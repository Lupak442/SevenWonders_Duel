export type WorldFlagsMode = 'solo' | 'online';

export type WorldFlagsPhase = 'memorize' | 'select' | 'result' | 'game_over';

export interface WorldFlagsRoundData {
  round: number; // 1..3
  sequence10: string[]; // 10 unique ISO2 codes shown in order x3
  answers5: string[]; // 5 chosen from sequence10
  options25: string[]; // answers5 + 20 decoys, shuffled
}

export interface WorldFlagsSubmission {
  selected: string[];
  score: number;
  elapsedMs: number;
  timedOut: boolean;
}

export interface WorldFlagsPlayer {
  id: number;
  name: string;
  totalScore: number;
  totalTimeMs: number;
  /** roundNumber (1..3) -> submission */
  submissions: Record<number, WorldFlagsSubmission>;
}

export interface WorldFlagsState {
  mode: WorldFlagsMode;
  phase: WorldFlagsPhase;
  round: number; // 1..3
  phaseStartedAt: number; // epoch ms
  rounds: WorldFlagsRoundData[]; // pre-generated 3 rounds
  players: WorldFlagsPlayer[];
}
