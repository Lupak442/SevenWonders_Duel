import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Clock,
  Copy,
  Globe,
  Link2,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { GameSwitcherBar, NavGameId } from '../components/GameSwitcherBar';
import { PartyBridge } from '../party/types';
import { getSavedPlayerName, savePlayerName } from '../utils/playerName';
import { performGradationAITurn } from './ai';
import {
  advanceAfterReveal,
  COLOR_LABELS,
  createInitialGradationState,
  generateRandomValidPlacement,
  MAX_PER_DIGIT,
  MAX_TOTAL_SUM,
  pickCubeSlot,
  SLOT_COLORS,
  submitPlacement,
  validatePlacement,
} from './engine';
import { GradationDifficulty, GradationState } from './types';
import './gradation.css';

interface GradationAppProps {
  onBackToSevenWonders: () => void;
  onNavigateGame?: (game: NavGameId) => void;
  partyBridge?: PartyBridge<GradationState>;
}

function getDefaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:8080';
  const { protocol, hostname, port, host } = window.location;
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  if (port === '5173') return `ws://${hostname || 'localhost'}:8080`;
  return `${wsProto}//${host}`;
}

const COLOR_HEX: Record<string, string> = {
  black: '#18181b',
  dark: '#52525b',
  light: '#cbd5e1',
  white: '#ffffff',
};

export const GradationApp: React.FC<GradationAppProps> = ({
  onBackToSevenWonders,
  onNavigateGame,
  partyBridge,
}) => {
  const initialRoomParam =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('gd') || '').toUpperCase().trim()
      : '';

  const [state, setState] = useState<GradationState | null>(
    partyBridge ? partyBridge.syncedState : null
  );
  const [tab, setTab] = useState<'ai' | 'local' | 'online'>(
    initialRoomParam ? 'online' : 'ai'
  );
  const [difficulty, setDifficulty] = useState<GradationDifficulty>('normal');
  const [p0Name, setP0Name] = useState(() => getSavedPlayerName('플레이어 1'));
  const [p1Name, setP1Name] = useState('플레이어 2');
  const [serverUrl] = useState(getDefaultWsUrl);
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomParam);

  // Online room state
  const wsRef = useRef<WebSocket | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [myOnlineIdx, setMyOnlineIdx] = useState<0 | 1 | null>(null);
  const [joinedCount, setJoinedCount] = useState(1);
  const [onlineStatus, setOnlineStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  // Setup draft state
  const [draft, setDraft] = useState<(number | null)[]>(Array(7).fill(null));
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [setupSeconds, setSetupSeconds] = useState<number>(300);
  const [localHandoff, setLocalHandoff] = useState<string | null>(null);

  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setRoomCode(null);
    setMyOnlineIdx(null);
    setJoinedCount(1);
  }, []);

  // Sync with PartyHub when embedded
  useEffect(() => {
    if (!partyBridge) return;
    setState(partyBridge.syncedState);
    const s = partyBridge.mySeatIndex;
    setMyOnlineIdx(s === 0 || s === 1 ? s : null);
  }, [partyBridge?.syncedState, partyBridge?.mySeatIndex]);

  const applyAndSync = useCallback(
    (updater: (prev: GradationState) => GradationState) => {
      setState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        if (partyBridge) {
          partyBridge.onSyncState(next);
        } else if (next.mode === 'online' && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'sync_state', state: next }));
        }
        return next;
      });
    },
    [partyBridge]
  );

  // Reset setup draft & 5-min timer on new match
  useEffect(() => {
    if (state?.phase === 'setup') {
      setSetupSeconds(300);
    }
  }, [state?.phase, state?.matchNumber]);

  useEffect(() => {
    if (!state || state.phase !== 'setup') return;
    const id = window.setInterval(() => {
      setSetupSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [state?.phase]);

  // AI turn loop
  useEffect(() => {
    if (!state) return;
    if (state.phase !== 'lead_pick' && state.phase !== 'follow_pick') return;
    const activeId: 0 | 1 =
      state.phase === 'lead_pick'
        ? state.leadPlayer
        : state.leadPlayer === 0
          ? 1
          : 0;
    if (!state.players[activeId].isAI) return;

    const timer = window.setTimeout(() => {
      applyAndSync((prev) => performGradationAITurn(prev));
    }, 750);
    return () => window.clearTimeout(timer);
  }, [state, applyAndSync]);

  const startOffline = (mode: 'ai' | 'local') => {
    closeSocket();
    setDraft(Array(7).fill(null));
    setSelectedSlot(0);
    setLocalHandoff(null);
    setState(
      createInitialGradationState({
        mode,
        difficulty,
        p0Name,
        p1Name: mode === 'ai' ? '데블스 봇' : p1Name,
      })
    );
  };

  const createOnlineRoom = () => {
    closeSocket();
    setOnlineStatus('방 생성 중...');
    const initial = createInitialGradationState({
      mode: 'online',
      p0Name,
      p1Name: '상대 대기 중...',
    });
    const ws = new WebSocket(serverUrl);
    wsRef.current = ws;
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'create_room',
          playerName: p0Name.trim() || '플레이어 1',
          maxPlayers: 2,
          initialState: initial,
        })
      );
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'room_created') {
        setRoomCode(msg.code);
        setMyOnlineIdx(0);
        setJoinedCount(1);
        setState(initial);
        setDraft(Array(7).fill(null));
        setOnlineStatus(null);
      } else if (msg.type === 'player_joined') {
        setJoinedCount(msg.count || 2);
        if (msg.playerName) {
          applyAndSync((prev) => ({
            ...prev,
            players: [
              prev.players[0],
              { ...prev.players[1], name: msg.playerName },
            ],
          }));
        }
      } else if (msg.type === 'state_update' && msg.state) {
        setState(msg.state);
      } else if (msg.type === 'error') {
        setOnlineStatus(msg.message);
      }
    };
    ws.onerror = () => setOnlineStatus('서버 연결 실패');
  };

  const joinOnlineRoom = () => {
    const code = roomCodeInput.trim().toUpperCase();
    if (!code) {
      setOnlineStatus('방 코드를 입력해 주세요.');
      return;
    }
    closeSocket();
    setOnlineStatus('입장 중...');
    const ws = new WebSocket(serverUrl);
    wsRef.current = ws;
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join_room',
          code,
          playerName: p0Name.trim() || '플레이어 2',
        })
      );
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'room_joined') {
        setRoomCode(msg.code);
        setMyOnlineIdx((msg.playerIndex as 0 | 1) ?? 1);
        setJoinedCount(2);
        if (msg.state) setState(msg.state);
        setDraft(Array(7).fill(null));
        setOnlineStatus(null);
      } else if (msg.type === 'state_update' && msg.state) {
        setState(msg.state);
      } else if (msg.type === 'error') {
        setOnlineStatus(msg.message);
      }
    };
    ws.onerror = () => setOnlineStatus('서버 연결 실패');
  };

  const draftCounts = useMemo(() => {
    const counts = new Array(10).fill(0);
    for (const v of draft) {
      if (v !== null) counts[v] += 1;
    }
    return counts;
  }, [draft]);

  const draftValidation = useMemo(() => validatePlacement(draft), [draft]);

  const placeDigit = (digit: number) => {
    if (draftCounts[digit] >= MAX_PER_DIGIT) return;
    setDraft((prev) => {
      const next = [...prev];
      next[selectedSlot] = digit;
      return next;
    });
    setSelectedSlot((s) => (s < 6 ? s + 1 : 6));
  };

  const clearSlot = (idx: number) => {
    setDraft((prev) => {
      const next = [...prev];
      next[idx] = null;
      return next;
    });
    setSelectedSlot(idx);
  };

  const sortDraftAscending = () => {
    const nums = draft.filter((v): v is number => v !== null).sort((a, b) => a - b);
    const next: (number | null)[] = Array(7).fill(null);
    nums.forEach((n, i) => {
      next[i] = n;
    });
    setDraft(next);
  };

  const applyPreset = (style: 'balanced' | 'bluff' | 'random') => {
    setDraft(generateRandomValidPlacement(style));
  };

  // ======================== LOBBY VIEW ========================
  if (!state) {
    return (
      <div className="gd-screen">
        {onNavigateGame ? (
          <GameSwitcherBar currentGame="gradation" onNavigate={onNavigateGame} />
        ) : (
          <div className="gd-topbar">
            <button type="button" className="gd-pill-btn" onClick={onBackToSevenWonders}>
              <ArrowLeft size={14} /> 메인 로비로
            </button>
          </div>
        )}

        <div className="gd-card">
          <div className="game-lobby-banner-wrap">
            <img src="/art/gradation_hero.jpg" alt="그라데이션" className="game-lobby-banner-img" />
            <div className="game-lobby-banner-scrim" />
            <div className="game-lobby-emblem">
              <Sparkles size={14} /> GRADATION · 데블스 플랜 S3
            </div>
          </div>
          <div className="gd-hero">
            <div style={{ fontSize: '0.78rem', color: '#facc15', fontWeight: 700 }}>
              데블스 플랜: 데드 어게인 · 1:1 숫자 &amp; 색깔 추리 심리전
            </div>
            <h1>그라데이션 (GRADATION)</h1>
            <p>
              7개의 대칭 그라데이션 통에 오름차순·총합 30 이하로 숫자를 숨기고,
              <br />
              상대가 낸 통의 색깔만으로 숫자를 추리해 7라운드 승부를 겨루세요.
            </p>
            <div className="gd-spectrum-preview">
              {SLOT_COLORS.map((c, i) => (
                <div key={i} className={`gd-cube gd-cube-${c} gd-cube-sm`}>
                  {i + 1}
                </div>
              ))}
            </div>
          </div>

          <div className="gd-tabs">
            <button
              type="button"
              className={`gd-tab ${tab === 'ai' ? 'active' : ''}`}
              onClick={() => setTab('ai')}
            >
              <Bot size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              AI 대전
            </button>
            <button
              type="button"
              className={`gd-tab ${tab === 'local' ? 'active' : ''}`}
              onClick={() => setTab('local')}
            >
              <Users size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              로컬 2인전
            </button>
            <button
              type="button"
              className={`gd-tab ${tab === 'online' ? 'active' : ''}`}
              onClick={() => setTab('online')}
            >
              <Globe size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              온라인 1:1
            </button>
          </div>

          <div style={{ maxWidth: 420, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>플레이어 1 닉네임</label>
              <input
                className="gd-input"
                value={p0Name}
                onChange={(e) => {
                  setP0Name(e.target.value);
                  savePlayerName(e.target.value);
                }}
                maxLength={14}
              />
            </div>

            {tab === 'ai' && (
              <>
                <div style={{ display: 'flex', gap: 8 }}>
                  {(['easy', 'normal', 'master'] as GradationDifficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className="gd-btn-secondary"
                      style={{
                        flex: 1,
                        borderColor: difficulty === d ? '#facc15' : undefined,
                        color: difficulty === d ? '#fde047' : undefined,
                      }}
                      onClick={() => setDifficulty(d)}
                    >
                      {d === 'easy' ? '쉬움' : d === 'normal' ? '보통' : '마스터'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="gd-btn-primary"
                  onClick={() => startOffline('ai')}
                >
                  <Sparkles size={16} /> AI 대전 시작
                </button>
              </>
            )}

            {tab === 'local' && (
              <>
                <div>
                  <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>플레이어 2 닉네임</label>
                  <input
                    className="gd-input"
                    value={p1Name}
                    onChange={(e) => setP1Name(e.target.value)}
                    maxLength={14}
                  />
                </div>
                <button
                  type="button"
                  className="gd-btn-primary"
                  onClick={() => startOffline('local')}
                >
                  <Users size={16} /> 로컬 2인전 시작
                </button>
              </>
            )}

            {tab === 'online' && (
              <>
                <button type="button" className="gd-btn-primary" onClick={createOnlineRoom}>
                  ➕ 온라인 방 만들기
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="gd-input"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="방 코드 (예: AB12)"
                    maxLength={6}
                  />
                  <button
                    type="button"
                    className="gd-btn-secondary"
                    style={{ whiteSpace: 'nowrap' }}
                    onClick={joinOnlineRoom}
                  >
                    입장
                  </button>
                </div>
                {onlineStatus && (
                  <div style={{ textAlign: 'center', color: '#fca5a5', fontSize: '0.84rem' }}>
                    {onlineStatus}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ======================== ACTIVE GAME VIEW ========================
  const isSpectator = Boolean(partyBridge && partyBridge.mySeatIndex === null);
  const mySeat: 0 | 1 | null = partyBridge
    ? partyBridge.mySeatIndex === 0 || partyBridge.mySeatIndex === 1
      ? partyBridge.mySeatIndex
      : null
    : state.mode === 'online'
      ? myOnlineIdx
      : state.mode === 'ai'
        ? 0
        : state.phase === 'setup'
          ? state.players[0].ready
            ? 1
            : 0
          : state.phase === 'lead_pick'
            ? state.leadPlayer
            : state.phase === 'follow_pick'
              ? state.leadPlayer === 0
                ? 1
                : 0
              : 0;

  const selfId: 0 | 1 = mySeat ?? 0;
  const oppId: 0 | 1 = selfId === 0 ? 1 : 0;

  const isWaitingOnline = !partyBridge && state.mode === 'online' && joinedCount < 2;

  const handleConfirmSetup = () => {
    if (!draftValidation.valid || mySeat === null) return;
    const nums = draft as number[];
    applyAndSync((prev) => submitPlacement(prev, mySeat, nums));
    if (state.mode === 'local' && mySeat === 0) {
      setDraft(Array(7).fill(null));
      setSelectedSlot(0);
      setLocalHandoff(`${state.players[1].name}에게 화면을 넘겨 주세요!`);
    }
  };

  const handleRematch = () => {
    setDraft(Array(7).fill(null));
    setSelectedSlot(0);
    setLocalHandoff(null);
    applyAndSync((prev) =>
      createInitialGradationState({
        mode: prev.mode,
        difficulty: prev.difficulty,
        p0Name: prev.players[0].name,
        p1Name: prev.players[1].name,
        matchNumber: prev.matchNumber + 1,
      })
    );
  };

  const copyText = (text: string, kind: 'code' | 'link') => {
    navigator.clipboard?.writeText(text);
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1600);
  };

  const mins = Math.floor(setupSeconds / 60);
  const secs = String(setupSeconds % 60).padStart(2, '0');

  const activeTurnId: 0 | 1 | null =
    state.phase === 'lead_pick'
      ? state.leadPlayer
      : state.phase === 'follow_pick'
        ? state.leadPlayer === 0
          ? 1
          : 0
        : null;

  const canPickCube =
    !isSpectator &&
    !isWaitingOnline &&
    mySeat !== null &&
    activeTurnId === mySeat &&
    !state.players[mySeat].isAI;

  const lastRecord = state.history[state.history.length - 1] ?? null;

  return (
    <div className="gd-screen">
      {!partyBridge && (
        <div className="gd-topbar">
          <button
            type="button"
            className="gd-pill-btn"
            onClick={() => {
              closeSocket();
              setState(null);
            }}
          >
            <ArrowLeft size={14} /> 그라데이션 로비
          </button>
          {roomCode && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ color: '#fde047', fontWeight: 800, fontSize: '0.88rem' }}>
                방 {roomCode}
              </span>
              <button
                type="button"
                className="gd-pill-btn"
                onClick={() => copyText(roomCode, 'code')}
              >
                {copied === 'code' ? <Check size={12} /> : <Copy size={12} />} 코드
              </button>
              <button
                type="button"
                className="gd-pill-btn"
                onClick={() =>
                  copyText(`${window.location.origin}/?gd=${roomCode}`, 'link')
                }
              >
                {copied === 'link' ? <Check size={12} /> : <Link2 size={12} />} 링크
              </button>
            </div>
          )}
        </div>
      )}

      <div className="gd-card">
        {/* Scoreboard */}
        <div className="gd-scoreboard">
          <div className="gd-player-box">
            <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
              {state.players[0].name}
              {state.leadPlayer === 0 && state.phase !== 'setup' && (
                <span className="gd-lead-tag">선</span>
              )}
            </div>
            <div className="gd-score-num">{state.players[0].score}점</div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: 700 }}>
              제{state.matchNumber}경기
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#f8fafc' }}>
              {state.phase === 'setup'
                ? '숫자 배치'
                : state.phase === 'game_over'
                  ? '경기 종료'
                  : `${state.round} / 7 라운드`}
            </div>
          </div>

          <div className="gd-player-box right">
            <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
              {state.leadPlayer === 1 && state.phase !== 'setup' && (
                <span className="gd-lead-tag" style={{ marginLeft: 0, marginRight: 6 }}>
                  선
                </span>
              )}
              {state.players[1].name}
            </div>
            <div className="gd-score-num">{state.players[1].score}점</div>
          </div>
        </div>

        {/* Local Handoff Privacy Screen */}
        {localHandoff ? (
          <div className="gd-arena" style={{ padding: '36px 16px' }}>
            <h2 style={{ margin: '0 0 10px' }}>🔒 화면 전환</h2>
            <p style={{ color: '#cbd5e1', marginBottom: 18 }}>{localHandoff}</p>
            <button
              type="button"
              className="gd-btn-primary"
              onClick={() => setLocalHandoff(null)}
            >
              준비 완료 (화면 열기)
            </button>
          </div>
        ) : state.phase === 'setup' ? (
          /* ======================== SETUP PHASE ======================== */
          isSpectator ? (
            <div className="gd-arena" style={{ padding: '32px 16px' }}>
              <h3 style={{ margin: '0 0 8px' }}>👁️ 관전 중 — 선수들이 숫자를 배치하고 있습니다</h3>
              <p style={{ color: '#94a3b8', margin: 0 }}>
                {state.players[0].name}: {state.players[0].ready ? '✅ 배치 완료' : '⏳ 배치 중'} ·{' '}
                {state.players[1].name}: {state.players[1].ready ? '✅ 배치 완료' : '⏳ 배치 중'}
              </p>
            </div>
          ) : mySeat !== null && state.players[mySeat].ready ? (
            <div className="gd-arena" style={{ padding: '32px 16px' }}>
              <h3 style={{ margin: '0 0 8px', color: '#4ade80' }}>✅ 내 숫자 배치 완료!</h3>
              <p style={{ color: '#94a3b8', margin: 0 }}>
                상대방({state.players[oppId].name})이 배치를 마칠 때까지 기다리는 중...
              </p>
            </div>
          ) : (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
                  {mySeat !== null ? state.players[mySeat].name : ''} — 7개 통에 숫자 배치
                </div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    color: setupSeconds < 30 ? '#f87171' : '#fde047',
                    fontWeight: 800,
                    fontSize: '0.9rem',
                  }}
                >
                  <Clock size={15} /> {mins}:{secs}
                </div>
              </div>

              <div className="gd-slots-row">
                {SLOT_COLORS.map((color, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`gd-cube gd-cube-${color} gd-cube-slot ${
                      selectedSlot === idx ? 'is-selected' : ''
                    }`}
                    onClick={() =>
                      draft[idx] !== null && selectedSlot === idx
                        ? clearSlot(idx)
                        : setSelectedSlot(idx)
                    }
                  >
                    <span className="gd-cube-val">{draft[idx] ?? '·'}</span>
                    <span className="gd-cube-label">{COLOR_LABELS[color]}</span>
                  </button>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  margin: '10px 0',
                  fontSize: '0.84rem',
                }}
              >
                <span
                  style={{
                    fontWeight: 800,
                    color: draftValidation.sum > MAX_TOTAL_SUM ? '#f87171' : '#38bdf8',
                  }}
                >
                  총합: {draftValidation.sum} / {MAX_TOTAL_SUM}
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="gd-btn-secondary" onClick={sortDraftAscending}>
                    오름차순 정렬
                  </button>
                  <button
                    type="button"
                    className="gd-btn-secondary"
                    onClick={() => applyPreset('bluff')}
                  >
                    양극단 블러핑형
                  </button>
                  <button
                    type="button"
                    className="gd-btn-secondary"
                    onClick={() => applyPreset('balanced')}
                  >
                    균형형
                  </button>
                  <button
                    type="button"
                    className="gd-btn-secondary"
                    onClick={() => applyPreset('random')}
                  >
                    <Shuffle size={13} /> 랜덤
                  </button>
                </div>
              </div>

              <div className="gd-pool-grid">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                  const left = MAX_PER_DIGIT - draftCounts[d];
                  return (
                    <button
                      key={d}
                      type="button"
                      className="gd-num-btn"
                      disabled={left <= 0}
                      onClick={() => placeDigit(d)}
                    >
                      <span>{d}</span>
                      <span className="gd-num-left">남음 {left}</span>
                    </button>
                  );
                })}
              </div>

              {draftValidation.error && (
                <div
                  style={{
                    textAlign: 'center',
                    color: '#fca5a5',
                    fontSize: '0.82rem',
                    marginBottom: 10,
                  }}
                >
                  ⚠️ {draftValidation.error}
                </div>
              )}

              <button
                type="button"
                className="gd-btn-primary"
                style={{ width: '100%', padding: '13px' }}
                disabled={!draftValidation.valid}
                onClick={handleConfirmSetup}
              >
                <Check size={17} /> 배치 완료 (게임 시작)
              </button>
            </div>
          )
        ) : (
          /* ======================== BATTLE / REVEAL / GAME OVER ======================== */
          <>
            {/* Opponent Cubes (Numbers Always Hidden!) */}
            <div style={{ fontSize: '0.8rem', color: '#94a3b8', fontWeight: 700 }}>
              상대 ({state.players[oppId].name}) 남은 통
            </div>
            <div className="gd-slots-row">
              {state.players[oppId].slots.map((s) => (
                <div
                  key={s.index}
                  className={`gd-cube gd-cube-${s.color} gd-cube-slot ${
                    s.used ? 'is-used' : ''
                  }`}
                >
                  <span className="gd-cube-val">{s.used ? '✓' : '?'}</span>
                  <span className="gd-cube-label">{COLOR_LABELS[s.color]}</span>
                </div>
              ))}
            </div>

            {/* Center Arena */}
            <div className="gd-arena">
              {state.phase === 'lead_pick' && (
                <div>
                  <div style={{ fontWeight: 800, color: '#fde047', marginBottom: 4 }}>
                    {state.players[state.leadPlayer].name}(선)의 차례
                  </div>
                  <div style={{ fontSize: '0.86rem', color: '#cbd5e1' }}>
                    {canPickCube
                      ? '아래 내 통 중 1개를 선택해 중앙에 제출하세요.'
                      : '상대가 제출할 통을 고르고 있습니다...'}
                  </div>
                </div>
              )}

              {state.phase === 'follow_pick' && state.pendingLeadSlot !== null && (
                <div>
                  <div style={{ fontWeight: 800, color: '#38bdf8', marginBottom: 6 }}>
                    {state.players[state.leadPlayer].name}(선)이{' '}
                    <strong style={{ color: '#fef08a' }}>
                      [{COLOR_LABELS[state.players[state.leadPlayer].slots[state.pendingLeadSlot].color]}]
                    </strong>{' '}
                    통을 제출했습니다!
                  </div>
                  <div className="gd-clash-row">
                    <div
                      className={`gd-cube gd-cube-${
                        state.players[state.leadPlayer].slots[state.pendingLeadSlot].color
                      } gd-clash-cube`}
                    >
                      <span className="gd-cube-val">?</span>
                      <span className="gd-cube-label">
                        {COLOR_LABELS[state.players[state.leadPlayer].slots[state.pendingLeadSlot].color]}
                      </span>
                    </div>
                    <span className="gd-vs">VS</span>
                    <div
                      className="gd-cube gd-clash-cube"
                      style={{
                        border: '2px dashed rgba(148,163,184,0.45)',
                        color: '#94a3b8',
                      }}
                    >
                      <span className="gd-cube-val">?</span>
                      <span className="gd-cube-label">대응 대기</span>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: '#cbd5e1' }}>
                    {canPickCube
                      ? '상대의 통 색깔을 추리해 대응할 내 통을 선택하세요!'
                      : '후 플레이어가 대응 통을 고르고 있습니다...'}
                  </div>
                </div>
              )}

              {state.phase === 'reveal' && lastRecord && (
                <div>
                  <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#fde047' }}>
                    {lastRecord.winner === null
                      ? `🤝 ${lastRecord.round}라운드 무승부! (선 유지)`
                      : `🏆 ${state.players[lastRecord.winner].name} ${lastRecord.round}라운드 승리! (+1점)`}
                  </div>
                  <div className="gd-clash-row">
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>
                        {state.players[0].name}
                      </div>
                      <div className={`gd-cube gd-cube-${lastRecord.p0Color} gd-clash-cube`}>
                        <span className="gd-cube-val">{lastRecord.p0Value}</span>
                        <span className="gd-cube-label">{COLOR_LABELS[lastRecord.p0Color]}</span>
                      </div>
                    </div>
                    <span className="gd-vs">VS</span>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: 4 }}>
                        {state.players[1].name}
                      </div>
                      <div className={`gd-cube gd-cube-${lastRecord.p1Color} gd-clash-cube`}>
                        <span className="gd-cube-val">{lastRecord.p1Value}</span>
                        <span className="gd-cube-label">{COLOR_LABELS[lastRecord.p1Color]}</span>
                      </div>
                    </div>
                  </div>
                  {!isSpectator && (
                    <button
                      type="button"
                      className="gd-btn-primary"
                      onClick={() => applyAndSync((prev) => advanceAfterReveal(prev))}
                    >
                      {state.round >= 7 ? '최종 결과 보기' : `${state.round + 1}라운드로 진행`}
                    </button>
                  )}
                </div>
              )}

              {state.phase === 'game_over' && (
                <div>
                  <Trophy size={34} color="#facc15" style={{ marginBottom: 6 }} />
                  <h2 style={{ margin: '0 0 6px' }}>
                    {state.winner === null
                      ? `동점! (${state.players[0].score} : ${state.players[1].score})`
                      : `${state.players[state.winner].name} 최종 승리! (${state.players[0].score} : ${state.players[1].score})`}
                  </h2>
                  <p style={{ color: '#94a3b8', fontSize: '0.86rem', margin: '0 0 14px' }}>
                    {state.winner === null
                      ? '규칙에 따라 처음부터 큐브를 다시 배치해 재대결을 펼칩니다.'
                      : '7라운드 그라데이션 대결이 종료되었습니다.'}
                  </p>
                  <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                    {(!partyBridge || partyBridge.isHost) && (
                      <button type="button" className="gd-btn-primary" onClick={handleRematch}>
                        <RotateCcw size={15} />{' '}
                        {state.winner === null ? '재대결 (다시 배치)' : '다시 하기'}
                      </button>
                    )}
                    {partyBridge && partyBridge.isHost && (
                      <button
                        type="button"
                        className="gd-btn-secondary"
                        onClick={partyBridge.onReturnToHub}
                      >
                        🎮 다른 게임 하기
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* My Cubes (Spectators see '?' so private numbers stay hidden) */}
            <div style={{ fontSize: '0.8rem', color: '#94a3b8', fontWeight: 700 }}>
              {isSpectator
                ? `${state.players[selfId].name} 남은 통`
                : `내 통 (${state.players[selfId].name}) — ${canPickCube ? '클릭해서 제출' : '대기 중'}`}
            </div>
            <div className="gd-slots-row">
              {state.players[selfId].slots.map((s) => (
                <button
                  key={s.index}
                  type="button"
                  disabled={!canPickCube || s.used}
                  className={`gd-cube gd-cube-${s.color} gd-cube-slot ${
                    s.used ? 'is-used' : ''
                  }`}
                  onClick={() => {
                    if (!canPickCube || mySeat === null) return;
                    applyAndSync((prev) => pickCubeSlot(prev, mySeat, s.index));
                    if (state.mode === 'local' && state.phase === 'lead_pick') {
                      const nextName = state.players[oppId].name;
                      setLocalHandoff(`${nextName}(후)에게 화면을 넘겨 주세요!`);
                    }
                  }}
                >
                  <span className="gd-cube-val">
                    {s.used ? '✓' : isSpectator ? '?' : s.value}
                  </span>
                  <span className="gd-cube-label">{COLOR_LABELS[s.color]}</span>
                </button>
              ))}
            </div>

            {/* Round History / Deduction Board */}
            {state.history.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <div style={{ fontSize: '0.82rem', color: '#94a3b8', fontWeight: 700 }}>
                  📊 라운드 공개 기록 (추리 참고)
                </div>
                <table className="gd-history-table">
                  <thead>
                    <tr>
                      <th>R</th>
                      <th>{state.players[0].name}</th>
                      <th>{state.players[1].name}</th>
                      <th>결과</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.history.map((r) => (
                      <tr key={r.round}>
                        <td>{r.round}R</td>
                        <td>
                          <span
                            className="gd-color-dot"
                            style={{ background: COLOR_HEX[r.p0Color] }}
                          />
                          {COLOR_LABELS[r.p0Color]} · <strong>{r.p0Value}</strong>
                        </td>
                        <td>
                          <span
                            className="gd-color-dot"
                            style={{ background: COLOR_HEX[r.p1Color] }}
                          />
                          {COLOR_LABELS[r.p1Color]} · <strong>{r.p1Value}</strong>
                        </td>
                        <td style={{ color: r.winner === null ? '#94a3b8' : '#fde047', fontWeight: 700 }}>
                          {r.winner === null ? '무승부' : state.players[r.winner].name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
