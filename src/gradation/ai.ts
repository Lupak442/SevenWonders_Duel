import { pickCubeSlot } from './engine';
import { GradationColor, GradationState } from './types';

function estimateOpponentValue(
  state: GradationState,
  oppId: 0 | 1,
  color: GradationColor
): number {
  // Use public history of opponent's revealed slots to bound possible values for this color
  const revealedByIndex = new Map<number, number>();
  for (const r of state.history) {
    if (oppId === 0) revealedByIndex.set(r.p0SlotIndex, r.p0Value);
    else revealedByIndex.set(r.p1SlotIndex, r.p1Value);
  }

  const candidateIndices =
    color === 'black'
      ? [0, 6]
      : color === 'dark'
        ? [1, 5]
        : color === 'light'
          ? [2, 4]
          : [3];

  const unusedCandidates = candidateIndices.filter((idx) => !revealedByIndex.has(idx));
  const targetIndices = unusedCandidates.length > 0 ? unusedCandidates : candidateIndices;

  let totalExpected = 0;
  for (const idx of targetIndices) {
    let low = 0;
    let high = 9;
    for (const [rIdx, rVal] of revealedByIndex.entries()) {
      if (rIdx < idx) low = Math.max(low, rVal);
      if (rIdx > idx) high = Math.min(high, rVal);
    }
    // Prior expectation based on slot position (0..6 -> ~1..7.5)
    const prior = Math.min(9, Math.max(0, 1 + idx * 1.1));
    const bounded = Math.min(high, Math.max(low, prior));
    totalExpected += bounded;
  }

  return totalExpected / targetIndices.length;
}

export function performGradationAITurn(state: GradationState): GradationState {
  const aiId: 0 | 1 =
    state.phase === 'lead_pick'
      ? state.leadPlayer
      : state.leadPlayer === 0
        ? 1
        : 0;
  const ai = state.players[aiId];
  if (!ai.isAI) return state;

  const available = ai.slots.filter((s) => !s.used && s.value !== null);
  if (available.length === 0) return state;

  if (state.difficulty === 'easy') {
    const pick = available[Math.floor(Math.random() * available.length)];
    return pickCubeSlot(state, aiId, pick.index);
  }

  if (state.phase === 'lead_pick') {
    // Lead strategy: mix mid-high or bluff with black/dark slots
    if (state.difficulty === 'master') {
      // Prefer symmetric outer slots early to maximize opponent uncertainty
      const sorted = [...available].sort((a, b) => {
        const distA = Math.abs(a.index - 3);
        const distB = Math.abs(b.index - 3);
        return distB - distA;
      });
      const topPool = sorted.slice(0, Math.min(3, sorted.length));
      const pick = topPool[Math.floor(Math.random() * topPool.length)];
      return pickCubeSlot(state, aiId, pick.index);
    }
    const pick = available[Math.floor(Math.random() * available.length)];
    return pickCubeSlot(state, aiId, pick.index);
  }

  // Follow strategy: deduce opponent's expected number from their submitted color
  const oppId: 0 | 1 = aiId === 0 ? 1 : 0;
  const oppSlotIdx = state.pendingLeadSlot;
  if (oppSlotIdx === null) {
    return pickCubeSlot(state, aiId, available[0].index);
  }
  const oppColor = state.players[oppId].slots[oppSlotIdx].color;
  const expectedOpp = estimateOpponentValue(state, oppId, oppColor);

  // Find smallest value that beats expectedOpp; if none, sacrifice smallest value
  const sortedAsc = [...available].sort((a, b) => (a.value ?? 0) - (b.value ?? 0));
  const winners = sortedAsc.filter((s) => (s.value ?? 0) > expectedOpp);

  if (winners.length > 0) {
    // Pick the cheapest winning cube
    return pickCubeSlot(state, aiId, winners[0].index);
  }
  // Otherwise dump lowest cube to save high cubes for future rounds
  return pickCubeSlot(state, aiId, sortedAsc[0].index);
}
