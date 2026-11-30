import { HandEval, PlayingCard } from './types';

export function rankLabel(rank: number): string {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

/**
 * Evaluate a 5-card poker hand (no suit tiebreakers).
 * Category:
 *  9: Royal Straight Flush
 *  8: Straight Flush
 *  7: Four of a Kind
 *  6: Full House
 *  5: Flush
 *  4: Straight (includes A-2-3-4-5 wheel as 5-high)
 *  3: Three of a Kind
 *  2: Two Pair
 *  1: One Pair
 *  0: High Card
 */
export function evaluate5CardHand(cards: readonly PlayingCard[]): HandEval {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);

  // Count frequencies
  const freq = new Map<number, number>();
  for (const r of ranks) {
    freq.set(r, (freq.get(r) ?? 0) + 1);
  }
  const groups = Array.from(freq.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1]; // higher count first
    return b[0] - a[0]; // higher rank first
  });

  // Check straight
  let straightHigh: number | null = null;
  if (groups.length === 5) {
    if (ranks[0] - ranks[4] === 4) {
      straightHigh = ranks[0];
    } else if (
      ranks[0] === 14 &&
      ranks[1] === 5 &&
      ranks[2] === 4 &&
      ranks[3] === 3 &&
      ranks[4] === 2
    ) {
      // Back straight (A-2-3-4-5)
      straightHigh = 5;
    }
  }

  if (isFlush && straightHigh !== null) {
    if (straightHigh === 14) {
      return {
        category: 9,
        label: '로열 스트레이트 플러시',
        tiebreakers: [14],
      };
    }
    return {
      category: 8,
      label: `스트레이트 플러시 (${rankLabel(straightHigh)} 하이)`,
      tiebreakers: [straightHigh],
    };
  }

  if (groups[0][1] === 4) {
    return {
      category: 7,
      label: `포카드 (${rankLabel(groups[0][0])})`,
      tiebreakers: [groups[0][0], groups[1][0]],
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    return {
      category: 6,
      label: `풀하우스 (${rankLabel(groups[0][0])}, ${rankLabel(groups[1][0])})`,
      tiebreakers: [groups[0][0], groups[1][0]],
    };
  }

  if (isFlush) {
    return {
      category: 5,
      label: `플러시 (${rankLabel(ranks[0])} 하이)`,
      tiebreakers: ranks,
    };
  }

  if (straightHigh !== null) {
    return {
      category: 4,
      label:
        straightHigh === 5
          ? '백스트레이트 (A-2-3-4-5)'
          : `스트레이트 (${rankLabel(straightHigh)} 하이)`,
      tiebreakers: [straightHigh],
    };
  }

  if (groups[0][1] === 3) {
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: 3,
      label: `트리플 (${rankLabel(groups[0][0])})`,
      tiebreakers: [groups[0][0], ...kickers],
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    return {
      category: 2,
      label: `투페어 (${rankLabel(groups[0][0])}, ${rankLabel(groups[1][0])})`,
      tiebreakers: [groups[0][0], groups[1][0], groups[2][0]],
    };
  }

  if (groups[0][1] === 2) {
    const kickers = groups.slice(1).map((g) => g[0]);
    return {
      category: 1,
      label: `원페어 (${rankLabel(groups[0][0])})`,
      tiebreakers: [groups[0][0], ...kickers],
    };
  }

  return {
    category: 0,
    label: `하이카드 (${rankLabel(ranks[0])})`,
    tiebreakers: ranks,
  };
}

/**
 * Returns >0 if a beats b, <0 if b beats a, 0 if exact tie.
 */
export function compareHandEvals(a: HandEval, b: HandEval): number {
  if (a.category !== b.category) return a.category - b.category;
  const len = Math.max(a.tiebreakers.length, b.tiebreakers.length);
  for (let i = 0; i < len; i++) {
    const av = a.tiebreakers[i] ?? 0;
    const bv = b.tiebreakers[i] ?? 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}
