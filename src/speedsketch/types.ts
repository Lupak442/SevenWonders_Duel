export interface SketchGuess {
  word: string;
  confidence: number;
}

export interface SketchRoundPrompt {
  target: string;
  candidates: string[];
}

export interface SketchPlayerState {
  id: number;
  name: string;
  totalScore: number;
  solvedCount: number;
  /** roundIndex (0..4) -> { solved, timeMs, points, drawingUrl } */
  roundResults: Record<
    number,
    { solved: boolean; timeMs: number; points: number; drawingUrl?: string }
  >;
}

export interface SpeedSketchState {
  mode: 'solo' | 'online';
  phase: 'playing' | 'round_end' | 'game_over';
  roundIndex: number; // 0..4
  prompts: SketchRoundPrompt[];
  players: SketchPlayerState[];
  phaseStartedAt: number;
}
