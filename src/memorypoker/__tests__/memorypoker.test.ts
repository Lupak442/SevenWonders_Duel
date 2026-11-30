import { describe, expect, it } from 'vitest';
import {
  createInitialMemoryPokerState,
  startNextRound,
  startSelectPhase,
  submitPlayerPick,
} from '../engine';
import { compareHandEvals, evaluate5CardHand } from '../pokerEval';
import { PlayingCard, Suit } from '../types';

function c(rank: number, suit: Suit): PlayingCard {
  return { id: `${rank}${suit}`, rank, suit };
}

describe('MemoryPoker poker evaluator & engine', () => {
  it('ranks all 10 poker hand categories in strict order including A-2-3-4-5 wheel', () => {
    const hands = [
      evaluate5CardHand([c(14, 'S'), c(13, 'S'), c(12, 'S'), c(11, 'S'), c(10, 'S')]), // 9 Royal
      evaluate5CardHand([c(9, 'H'), c(8, 'H'), c(7, 'H'), c(6, 'H'), c(5, 'H')]), // 8 SF
      evaluate5CardHand([c(13, 'S'), c(13, 'H'), c(13, 'D'), c(13, 'C'), c(2, 'S')]), // 7 4K
      evaluate5CardHand([c(12, 'S'), c(12, 'H'), c(12, 'D'), c(7, 'C'), c(7, 'S')]), // 6 FH
      evaluate5CardHand([c(14, 'D'), c(10, 'D'), c(8, 'D'), c(5, 'D'), c(2, 'D')]), // 5 Flush
      evaluate5CardHand([c(14, 'S'), c(5, 'H'), c(4, 'D'), c(3, 'C'), c(2, 'S')]), // 4 Wheel
      evaluate5CardHand([c(11, 'S'), c(11, 'H'), c(11, 'D'), c(9, 'C'), c(3, 'S')]), // 3 3K
      evaluate5CardHand([c(10, 'S'), c(10, 'H'), c(6, 'D'), c(6, 'C'), c(14, 'S')]), // 2 2P
      evaluate5CardHand([c(13, 'S'), c(13, 'H'), c(9, 'D'), c(5, 'C'), c(2, 'S')]), // 1 1P
      evaluate5CardHand([c(14, 'S'), c(12, 'H'), c(8, 'D'), c(4, 'C'), c(2, 'S')]), // 0 High
    ];

    for (let i = 0; i < hands.length - 1; i++) {
      expect(compareHandEvals(hands[i], hands[i + 1])).toBeGreaterThan(0);
    }
  });

  it('compares kickers accurately and returns 0 on exact tie (no suit tiebreaker)', () => {
    const kPairA = evaluate5CardHand([c(13, 'S'), c(13, 'H'), c(14, 'D'), c(5, 'C'), c(2, 'S')]);
    const kPairQ = evaluate5CardHand([c(13, 'D'), c(13, 'C'), c(12, 'S'), c(5, 'H'), c(2, 'D')]);
    expect(compareHandEvals(kPairA, kPairQ)).toBeGreaterThan(0);

    const tie1 = evaluate5CardHand([c(10, 'S'), c(9, 'H'), c(8, 'D'), c(7, 'C'), c(6, 'S')]);
    const tie2 = evaluate5CardHand([c(10, 'D'), c(9, 'C'), c(8, 'S'), c(7, 'H'), c(6, 'D')]);
    expect(compareHandEvals(tie1, tie2)).toBe(0);
  });

  it('handles duplicate cell picks as a draw (void round) and replays the same round number', () => {
    let s = createInitialMemoryPokerState({ mode: 'local', p0Name: 'P1', p1Name: 'P2' });
    expect(s.board16.length).toBe(16);
    expect(s.community3.length).toBe(3);

    s = startSelectPhase(s);
    // Both pick exact same 2 cells -> guaranteed tie!
    s = submitPlayerPick(s, 0, [0, 1]);
    s = submitPlayerPick(s, 1, [0, 1]);
    expect(s.phase).toBe('reveal');
    expect(s.lastResult?.winner).toBeNull();
    expect(s.players[0].wins).toBe(0);
    expect(s.players[1].wins).toBe(0);

    s = startNextRound(s);
    expect(s.phase).toBe('memorize');
    expect(s.roundNumber).toBe(1); // void round replayed
  });
});
