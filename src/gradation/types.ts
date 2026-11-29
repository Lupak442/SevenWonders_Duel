export type GradationColor = 'black' | 'dark' | 'light' | 'white';

export type GradationDifficulty = 'easy' | 'normal' | 'master';

export type GradationMode = 'ai' | 'local' | 'online';

export type GradationPhase =
  | 'setup'
  | 'lead_pick'
  | 'follow_pick'
  | 'reveal'
  | 'game_over';

export interface GradationSlot {
  index: number;
  color: GradationColor;
  value: number | null;
  used: boolean;
}

export interface GradationPlayer {
  id: 0 | 1;
  name: string;
  isAI: boolean;
  slots: GradationSlot[];
  ready: boolean;
  score: number;
}

export interface GradationRoundRecord {
  round: number;
  leadPlayer: 0 | 1;
  p0SlotIndex: number;
  p0Color: GradationColor;
  p0Value: number;
  p1SlotIndex: number;
  p1Color: GradationColor;
  p1Value: number;
  winner: 0 | 1 | null;
}

export interface GradationState {
  mode: GradationMode;
  difficulty: GradationDifficulty;
  phase: GradationPhase;
  round: number; // 1..7
  leadPlayer: 0 | 1;
  players: [GradationPlayer, GradationPlayer];
  pendingLeadSlot: number | null;
  pendingFollowSlot: number | null;
  history: GradationRoundRecord[];
  winner: 0 | 1 | null; // null on draw or ongoing
  matchNumber: number;
  logs: string[];
}
