export type PartyGameId =
  | 'hub'
  | 'seven'
  | 'wallgo'
  | 'hitstay'
  | 'gradation'
  | 'worldflags'
  | 'memorypoker'
  | 'speedsketch';

export interface PartyMember {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
}

export interface PartyRoomState {
  code: string;
  activeGame: PartyGameId;
  /** Ordered list of member IDs participating as active players in the current game */
  participants: string[];
  gameState: unknown;
  members: PartyMember[];
}

export interface PartyBridge<T> {
  /** Player seat index (0, 1, 2, 3), or null if this member is a Spectator */
  mySeatIndex: number | null;
  isHost: boolean;
  syncedState: T;
  onSyncState: (nextState: T) => void;
  onReturnToHub: () => void;
}
