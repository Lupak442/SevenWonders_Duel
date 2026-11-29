import {
  GradationColor,
  GradationDifficulty,
  GradationMode,
  GradationPlayer,
  GradationRoundRecord,
  GradationSlot,
  GradationState,
} from './types';

export const SLOT_COLORS: GradationColor[] = [
  'black',
  'dark',
  'light',
  'white',
  'light',
  'dark',
  'black',
];

export const COLOR_LABELS: Record<GradationColor, string> = {
  black: '검정',
  dark: '진회색',
  light: '연회색',
  white: '흰색',
};

export const MAX_TOTAL_SUM = 30;
export const MAX_PER_DIGIT = 2;

export function createEmptySlots(): GradationSlot[] {
  return SLOT_COLORS.map((color, index) => ({
    index,
    color,
    value: null,
    used: false,
  }));
}

export interface PlacementValidation {
  valid: boolean;
  sum: number;
  error: string | null;
}

export function validatePlacement(values: (number | null)[]): PlacementValidation {
  if (values.length !== 7) {
    return { valid: false, sum: 0, error: '7개의 통을 모두 채워야 합니다.' };
  }
  const nums: number[] = [];
  const counts = new Array(10).fill(0);
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const v = values[i];
    if (v === null || !Number.isInteger(v) || v < 0 || v > 9) {
      return { valid: false, sum, error: `${i + 1}번 통에 0~9 숫자를 넣어 주세요.` };
    }
    counts[v] += 1;
    if (counts[v] > MAX_PER_DIGIT) {
      return {
        valid: false,
        sum,
        error: `숫자 ${v}는 최대 ${MAX_PER_DIGIT}개까지만 사용할 수 있습니다.`,
      };
    }
    nums.push(v);
    sum += v;
  }

  for (let i = 0; i < 6; i++) {
    if (nums[i] > nums[i + 1]) {
      return {
        valid: false,
        sum,
        error: '왼쪽에서 오른쪽으로 갈수록 숫자가 크거나 같아야(오름차순) 합니다.',
      };
    }
  }

  if (sum > MAX_TOTAL_SUM) {
    return {
      valid: false,
      sum,
      error: `7개 숫자의 총합(${sum})이 ${MAX_TOTAL_SUM} 이하가 되어야 합니다.`,
    };
  }

  return { valid: true, sum, error: null };
}

export function generateRandomValidPlacement(
  style: 'balanced' | 'bluff' | 'random' = 'random'
): number[] {
  if (style === 'bluff') {
    const presets = [
      [0, 1, 3, 4, 6, 7, 9],
      [0, 2, 3, 4, 5, 7, 9],
      [0, 0, 4, 5, 6, 6, 9],
      [0, 1, 2, 5, 6, 8, 8],
    ];
    return [...presets[Math.floor(Math.random() * presets.length)]];
  }
  if (style === 'balanced') {
    const presets = [
      [1, 2, 4, 4, 5, 7, 7],
      [1, 3, 4, 5, 5, 6, 6],
      [2, 2, 3, 5, 6, 6, 6],
      [0, 3, 4, 5, 5, 6, 7],
    ];
    return [...presets[Math.floor(Math.random() * presets.length)]];
  }

  // Random valid draw from 20 cubes (0..9 x2) with sum <= 30
  for (let attempt = 0; attempt < 200; attempt++) {
    const pool: number[] = [];
    for (let d = 0; d <= 9; d++) {
      pool.push(d, d);
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const picked = pool.slice(0, 7).sort((a, b) => a - b);
    const sum = picked.reduce((a, b) => a + b, 0);
    if (sum <= MAX_TOTAL_SUM) return picked;
  }
  return [1, 2, 4, 4, 5, 7, 7];
}

export interface CreateGradationOptions {
  mode: GradationMode;
  difficulty?: GradationDifficulty;
  p0Name?: string;
  p1Name?: string;
  firstLead?: 0 | 1 | 'random';
  matchNumber?: number;
}

export function createInitialGradationState(
  options: CreateGradationOptions
): GradationState {
  const {
    mode,
    difficulty = 'normal',
    p0Name = '플레이어 1',
    p1Name = mode === 'ai' ? '데블스 봇' : '플레이어 2',
    firstLead = 'random',
    matchNumber = 1,
  } = options;

  const leadPlayer: 0 | 1 =
    firstLead === 'random' ? (Math.random() < 0.5 ? 0 : 1) : firstLead;

  const p0: GradationPlayer = {
    id: 0,
    name: p0Name.trim() || '플레이어 1',
    isAI: false,
    slots: createEmptySlots(),
    ready: false,
    score: 0,
  };

  const p1IsAI = mode === 'ai';
  const aiPlacement = p1IsAI
    ? generateRandomValidPlacement(
        difficulty === 'master' ? 'bluff' : difficulty === 'normal' ? 'random' : 'balanced'
      )
    : null;

  const p1: GradationPlayer = {
    id: 1,
    name: p1Name.trim() || (p1IsAI ? '데블스 봇' : '플레이어 2'),
    isAI: p1IsAI,
    slots: createEmptySlots().map((s, idx) =>
      aiPlacement ? { ...s, value: aiPlacement[idx] } : s
    ),
    ready: p1IsAI,
    score: 0,
  };

  return {
    mode,
    difficulty,
    phase: 'setup',
    round: 1,
    leadPlayer,
    players: [p0, p1],
    pendingLeadSlot: null,
    pendingFollowSlot: null,
    history: [],
    winner: null,
    matchNumber,
    logs: [
      `그라데이션 제${matchNumber}경기 시작! 7개 통에 오름차순·총합 30 이하로 숫자를 배치하세요.`,
    ],
  };
}

export function submitPlacement(
  state: GradationState,
  playerId: 0 | 1,
  values: number[]
): GradationState {
  if (state.phase !== 'setup') return state;
  const check = validatePlacement(values);
  if (!check.valid) return state;

  const players: [GradationPlayer, GradationPlayer] = [
    { ...state.players[0] },
    { ...state.players[1] },
  ];
  players[playerId] = {
    ...players[playerId],
    slots: createEmptySlots().map((s, idx) => ({ ...s, value: values[idx] })),
    ready: true,
  };

  const bothReady = players[0].ready && players[1].ready;
  const logs = [...state.logs, `${players[playerId].name} 배치 완료!`];
  if (bothReady) {
    logs.push(
      `1라운드 시작! 선 플레이어: ${players[state.leadPlayer].name}`
    );
  }

  return {
    ...state,
    players,
    phase: bothReady ? 'lead_pick' : 'setup',
    logs,
  };
}

export function pickCubeSlot(
  state: GradationState,
  playerId: 0 | 1,
  slotIndex: number
): GradationState {
  if (slotIndex < 0 || slotIndex > 6) return state;
  const player = state.players[playerId];
  const slot = player.slots[slotIndex];
  if (!slot || slot.used || slot.value === null) return state;

  if (state.phase === 'lead_pick') {
    if (playerId !== state.leadPlayer) return state;
    const colorLabel = COLOR_LABELS[slot.color];
    return {
      ...state,
      pendingLeadSlot: slotIndex,
      phase: 'follow_pick',
      logs: [
        ...state.logs,
        `[${state.round}R] ${player.name}(선)이 [${colorLabel}] 통을 제출했습니다.`,
      ],
    };
  }

  if (state.phase === 'follow_pick') {
    const followPlayer: 0 | 1 = state.leadPlayer === 0 ? 1 : 0;
    if (playerId !== followPlayer || state.pendingLeadSlot === null) return state;

    const leadId = state.leadPlayer;
    const leadSlotIdx = state.pendingLeadSlot;
    const followSlotIdx = slotIndex;

    const p0SlotIdx = leadId === 0 ? leadSlotIdx : followSlotIdx;
    const p1SlotIdx = leadId === 1 ? leadSlotIdx : followSlotIdx;

    const p0Slot = state.players[0].slots[p0SlotIdx];
    const p1Slot = state.players[1].slots[p1SlotIdx];
    const v0 = p0Slot.value ?? 0;
    const v1 = p1Slot.value ?? 0;

    let roundWinner: 0 | 1 | null = null;
    if (v0 > v1) roundWinner = 0;
    else if (v1 > v0) roundWinner = 1;

    const players: [GradationPlayer, GradationPlayer] = [
      {
        ...state.players[0],
        score: state.players[0].score + (roundWinner === 0 ? 1 : 0),
        slots: state.players[0].slots.map((s) =>
          s.index === p0SlotIdx ? { ...s, used: true } : s
        ),
      },
      {
        ...state.players[1],
        score: state.players[1].score + (roundWinner === 1 ? 1 : 0),
        slots: state.players[1].slots.map((s) =>
          s.index === p1SlotIdx ? { ...s, used: true } : s
        ),
      },
    ];

    const record: GradationRoundRecord = {
      round: state.round,
      leadPlayer: leadId,
      p0SlotIndex: p0SlotIdx,
      p0Color: p0Slot.color,
      p0Value: v0,
      p1SlotIndex: p1SlotIdx,
      p1Color: p1Slot.color,
      p1Value: v1,
      winner: roundWinner,
    };

    const resultText =
      roundWinner === null
        ? `무승부! (${v0} vs ${v1})`
        : `${players[roundWinner].name} 승리! (${v0} vs ${v1})`;

    return {
      ...state,
      players,
      pendingFollowSlot: followSlotIdx,
      history: [...state.history, record],
      phase: 'reveal',
      logs: [
        ...state.logs,
        `[${state.round}R] 공개: ${players[0].name}[${COLOR_LABELS[p0Slot.color]}:${v0}] vs ${players[1].name}[${COLOR_LABELS[p1Slot.color]}:${v1}] → ${resultText}`,
      ],
    };
  }

  return state;
}

export function advanceAfterReveal(state: GradationState): GradationState {
  if (state.phase !== 'reveal') return state;
  const last = state.history[state.history.length - 1];
  const nextLead: 0 | 1 = last && last.winner !== null ? last.winner : state.leadPlayer;

  if (state.round >= 7) {
    const s0 = state.players[0].score;
    const s1 = state.players[1].score;
    const winner: 0 | 1 | null = s0 > s1 ? 0 : s1 > s0 ? 1 : null;
    const endLog =
      winner === null
        ? `최종 ${s0} : ${s1} 동점! 재대결이 필요합니다.`
        : `최종 승리: ${state.players[winner].name} (${s0} : ${s1})`;
    return {
      ...state,
      phase: 'game_over',
      winner,
      pendingLeadSlot: null,
      pendingFollowSlot: null,
      logs: [...state.logs, endLog],
    };
  }

  return {
    ...state,
    round: state.round + 1,
    leadPlayer: nextLead,
    pendingLeadSlot: null,
    pendingFollowSlot: null,
    phase: 'lead_pick',
    logs: [
      ...state.logs,
      `${state.round + 1}라운드 시작! 선 플레이어: ${state.players[nextLead].name}`,
    ],
  };
}
