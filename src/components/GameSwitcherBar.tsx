import React from 'react';
import { Dices, Flag, Grid3X3, Landmark, Pencil, Sparkles, Swords, Users } from 'lucide-react';
import { InstallAppButton } from './InstallAppButton';

export type NavGameId =
  | 'seven'
  | 'wallgo'
  | 'hitstay'
  | 'gradation'
  | 'worldflags'
  | 'memorypoker'
  | 'speedsketch'
  | 'party';

interface GameSwitcherBarProps {
  currentGame: Exclude<NavGameId, 'party'>;
  onNavigate: (game: NavGameId) => void;
}

const GAMES: {
  id: Exclude<NavGameId, 'party'>;
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: 'seven', label: '세븐 원더스', icon: <Landmark size={13} /> },
  { id: 'wallgo', label: '벽바둑 2', icon: <Grid3X3 size={13} /> },
  { id: 'hitstay', label: '힛 & 스테이', icon: <Dices size={13} /> },
  { id: 'gradation', label: '그라데이션', icon: <Sparkles size={13} /> },
  { id: 'worldflags', label: '만국기', icon: <Flag size={13} /> },
  { id: 'memorypoker', label: '기억 포커', icon: <Swords size={13} /> },
  { id: 'speedsketch', label: '스피드 스케치', icon: <Pencil size={13} /> },
];

export const GameSwitcherBar: React.FC<GameSwitcherBarProps> = ({
  currentGame,
  onNavigate,
}) => {
  return (
    <div className="top-game-switchers">
      <div className="top-primary-actions">
        <button
          type="button"
          className="game-switch-pill"
          style={{
            borderColor: 'rgba(250, 204, 21, 0.55)',
            background: 'rgba(234, 179, 8, 0.16)',
            color: '#fef08a',
          }}
          onClick={() => onNavigate('party')}
        >
          <Users size={14} />
          <span>🎉 통합 파티 룸</span>
        </button>
        <InstallAppButton />
      </div>

      <div className="top-games-grid">
        {GAMES.map((g) => {
          const isCurrent = g.id === currentGame;
          return (
            <button
              key={g.id}
              type="button"
              className={`game-switch-pill ${isCurrent ? 'is-current-game' : ''}`}
              onClick={() => !isCurrent && onNavigate(g.id)}
              disabled={isCurrent}
            >
              {g.icon}
              <span>{g.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
