import { describe, expect, it } from 'vitest';
import {
  advanceAfterReveal,
  createInitialGradationState,
  generateRandomValidPlacement,
  pickCubeSlot,
  SLOT_COLORS,
  submitPlacement,
  validatePlacement,
} from '../engine';

describe('Gradation engine', () => {
  it('validates ascending order, sum <= 30, and max 2 per digit', () => {
    expect(validatePlacement([1, 2, 4, 4, 5, 7, 7]).valid).toBe(true);
    expect(validatePlacement([1, 3, 2, 4, 5, 6, 7]).valid).toBe(false); // not ascending
    expect(validatePlacement([5, 5, 6, 6, 7, 7, 8]).valid).toBe(false); // sum 44 > 30
    expect(validatePlacement([1, 1, 1, 2, 3, 4, 5]).valid).toBe(false); // three 1s
  });

  it('has symmetric 7-slot gradation colors and generates valid random placements', () => {
    expect(SLOT_COLORS).toEqual([
      'black',
      'dark',
      'light',
      'white',
      'light',
      'dark',
      'black',
    ]);
    for (let i = 0; i < 15; i++) {
      const p = generateRandomValidPlacement('random');
      expect(validatePlacement(p).valid).toBe(true);
    }
  });

  it('plays 7 rounds, awards points, updates lead on win, keeps lead on tie', () => {
    let s = createInitialGradationState({
      mode: 'local',
      firstLead: 0,
      p0Name: 'A',
      p1Name: 'B',
    });
    s = submitPlacement(s, 0, [0, 2, 3, 4, 5, 7, 9]);
    s = submitPlacement(s, 1, [1, 2, 3, 4, 6, 6, 8]);
    expect(s.phase).toBe('lead_pick');

    // Round 1: P0 plays 0, P1 plays 1 -> P1 wins, becomes lead
    s = pickCubeSlot(s, 0, 0);
    s = pickCubeSlot(s, 1, 0);
    expect(s.phase).toBe('reveal');
    expect(s.players[1].score).toBe(1);
    s = advanceAfterReveal(s);
    expect(s.leadPlayer).toBe(1);

    // Round 2: P1 plays 2, P0 plays 2 -> Tie, P1 stays lead
    s = pickCubeSlot(s, 1, 1);
    s = pickCubeSlot(s, 0, 1);
    expect(s.players[0].score).toBe(0);
    expect(s.players[1].score).toBe(1);
    s = advanceAfterReveal(s);
    expect(s.leadPlayer).toBe(1);

    // Play remaining 5 rounds (indices 2..6)
    for (let idx = 2; idx <= 6; idx++) {
      const lead = s.leadPlayer;
      const follow = lead === 0 ? 1 : 0;
      s = pickCubeSlot(s, lead, idx);
      s = pickCubeSlot(s, follow, idx);
      s = advanceAfterReveal(s);
    }

    expect(s.phase).toBe('game_over');
    // P0 won indices 5 (7>6) and 6 (9>8) = 2; P1 won indices 0 (1>0) and 4 (6>5) = 2 -> Tie!
    expect(s.players[0].score).toBe(2);
    expect(s.players[1].score).toBe(2);
    expect(s.winner).toBeNull();
  });
});
