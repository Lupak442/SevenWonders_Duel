import { describe, expect, it } from 'vitest';
import { WORLD_FLAG_CODES } from '../flagsData';
import {
  advancePhase,
  createInitialWorldFlagsState,
  generateRoundData,
  getRankedPlayers,
  SELECT_DURATION_MS,
  submitPlayerAnswers,
} from '../engine';

describe('WorldFlags engine', () => {
  it('contains exactly 195 unique UN + observer country codes (including va and ps)', () => {
    expect(WORLD_FLAG_CODES.length).toBe(195);
    expect(new Set(WORLD_FLAG_CODES).size).toBe(195);
    expect(WORLD_FLAG_CODES).toContain('va');
    expect(WORLD_FLAG_CODES).toContain('ps');
  });

  it('generates valid round data: 10 unique sequence, 5 answers from sequence, 20 decoys outside sequence, 25 options', () => {
    const r = generateRoundData(1);
    expect(r.sequence10.length).toBe(10);
    expect(new Set(r.sequence10).size).toBe(10);
    expect(r.answers5.length).toBe(5);
    expect(r.options25.length).toBe(25);
    expect(new Set(r.options25).size).toBe(25);

    const seqSet = new Set(r.sequence10);
    const ansSet = new Set(r.answers5);
    for (const a of r.answers5) {
      expect(seqSet.has(a)).toBe(true);
      expect(r.options25).toContain(a);
    }
    // Decoys (options not in answers5) must not be in sequence10
    const decoys = r.options25.filter((c) => !ansSet.has(c));
    expect(decoys.length).toBe(20);
    for (const d of decoys) {
      expect(seqSet.has(d)).toBe(false);
    }
  });

  it('scores accurately with no penalty, handles timeout (0pt / 60000ms), and ranks by score then time', () => {
    let s = createInitialWorldFlagsState({
      mode: 'online',
      playerNames: ['Alice', 'Bob', 'Charlie'],
      now: 1000,
    });
    s = advancePhase(s, 31_000); // memorize -> select
    expect(s.phase).toBe('select');

    const r1 = s.rounds[0];
    const wrong = r1.options25.filter((c) => !r1.answers5.includes(c));

    // Alice gets 3 right + 2 wrong in 12,000ms -> 3 pts
    s = submitPlayerAnswers(s, 0, [...r1.answers5.slice(0, 3), wrong[0], wrong[1]], 12_000, false, 43_000);
    // Bob gets 3 right in 8,500ms -> 3 pts (faster than Alice!)
    s = submitPlayerAnswers(s, 1, r1.answers5.slice(0, 3), 8_500, false, 39_500);
    // Charlie times out -> 0 pts, 60,000ms
    s = advancePhase(s, 91_000);
    expect(s.phase).toBe('result');

    const ranked = getRankedPlayers(s.players);
    expect(ranked.map((p) => p.name)).toEqual(['Bob', 'Alice', 'Charlie']);
    expect(ranked[0].totalScore).toBe(3);
    expect(ranked[0].totalTimeMs).toBe(8_500);
    expect(ranked[1].totalScore).toBe(3);
    expect(ranked[1].totalTimeMs).toBe(12_000);
    expect(ranked[2].totalScore).toBe(0);
    expect(ranked[2].totalTimeMs).toBe(SELECT_DURATION_MS);
  });
});
