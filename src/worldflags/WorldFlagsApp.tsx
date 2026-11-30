import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Flag,
  Globe,
  Link2,
  Play,
  RotateCcw,
  Trophy,
  User,
} from 'lucide-react';
import { GameSwitcherBar, NavGameId } from '../components/GameSwitcherBar';
import { PartyBridge } from '../party/types';
import { getSavedPlayerName, savePlayerName } from '../utils/playerName';
import {
  advancePhase,
  createInitialWorldFlagsState,
  getRankedPlayers,
  MAX_PICKS,
  MEMORIZE_DURATION_MS,
  RESULT_DURATION_MS,
  SELECT_DURATION_MS,
  submitPlayerAnswers,
  TOTAL_ROUNDS,
} from './engine';
import { getCountryNameKo, getFlagEmoji, getFlagImageUrl } from './flagsData';
import { WorldFlagsState } from './types';
import './worldflags.css';

interface WorldFlagsAppProps {
  onBackToSevenWonders: () => void;
  onNavigateGame?: (game: NavGameId) => void;
  partyBridge?: PartyBridge<WorldFlagsState>;
}

function getDefaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:8080';
  const { protocol, hostname, port, host } = window.location;
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  if (port === '5173') return `ws://${hostname || 'localhost'}:8080`;
  return `${wsProto}//${host}`;
}

export const WorldFlagsApp: React.FC<WorldFlagsAppProps> = ({
  onBackToSevenWonders,
  onNavigateGame,
  partyBridge,
}) => {
  const initialRoomParam =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('wf') || '').toUpperCase().trim()
      : '';

  const [state, setState] = useState<WorldFlagsState | null>(
    partyBridge ? partyBridge.syncedState : null
  );
  const [tab, setTab] = useState<'solo' | 'online'>(initialRoomParam ? 'online' : 'solo');
  const [playerName, setPlayerName] = useState(() => getSavedPlayerName('플레이어 1'));
  const [maxOnlinePlayers, setMaxOnlinePlayers] = useState<number>(4);
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomParam);
  const [serverUrl] = useState(getDefaultWsUrl);

  // Online standalone state
  const wsRef = useRef<WebSocket | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [myOnlineIdx, setMyOnlineIdx] = useState<number | null>(null);
  const [joinedCount, setJoinedCount] = useState(1);
  const [onlineStatus, setOnlineStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  // Local UI state for current round (uses local phase clock + 3s preload buffer before memorize)
  const PREPARE_MS = 3000;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const localPhaseStartRef = useRef<number>(Date.now());
  const lastPhaseKeyRef = useRef<string>('');
  const [picked, setPicked] = useState<string[]>([]);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const updatePlayerName = (val: string) => {
    setPlayerName(val);
    savePlayerName(val);
  };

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
    setMyOnlineIdx(partyBridge.mySeatIndex);
  }, [partyBridge?.syncedState, partyBridge?.mySeatIndex]);

  const applyAndSync = useCallback(
    (updater: (prev: WorldFlagsState) => WorldFlagsState) => {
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

  // Preload current round's 10 memorize flags + 25 option flags
  const currentRoundData = state ? state.rounds[state.round - 1] : null;
  useEffect(() => {
    if (!currentRoundData) return;
    const codes = Array.from(
      new Set([...currentRoundData.sequence10, ...currentRoundData.options25])
    );
    codes.forEach((c) => {
      const img = new Image();
      img.src = getFlagImageUrl(c);
    });
  }, [currentRoundData]);

  // Reset local picks & phase clock whenever round/phase changes
  useEffect(() => {
    setPicked([]);
    if (!state) return;
    const key = `${state.round}-${state.phase}`;
    if (key !== lastPhaseKeyRef.current) {
      lastPhaseKeyRef.current = key;
      localPhaseStartRef.current = Date.now();
      setNowMs(Date.now());
    }
  }, [state?.round, state?.phase]);

  const isWaitingOnline = Boolean(
    !partyBridge && state && state.mode === 'online' && joinedCount < state.players.length
  );

  const isHostController = partyBridge
    ? partyBridge.isHost
    : state?.mode === 'solo' || myOnlineIdx === 0;

  // High-frequency clock for memorize slideshow (3s preload + 1.0s per flag x30) & timers
  useEffect(() => {
    if (!state || isWaitingOnline || state.phase === 'game_over') return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const elapsed = now - localPhaseStartRef.current;
      if (!isHostController) return;

      if (state.phase === 'memorize' && elapsed >= PREPARE_MS + MEMORIZE_DURATION_MS) {
        applyAndSync((prev) =>
          prev.phase === 'memorize' ? advancePhase(prev, now) : prev
        );
      } else if (state.phase === 'select' && elapsed >= SELECT_DURATION_MS) {
        applyAndSync((prev) =>
          prev.phase === 'select' ? advancePhase(prev, now) : prev
        );
      } else if (state.phase === 'result' && elapsed >= RESULT_DURATION_MS) {
        applyAndSync((prev) =>
          prev.phase === 'result' ? advancePhase(prev, now) : prev
        );
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [state, isWaitingOnline, isHostController, applyAndSync]);

  const startSolo = () => {
    closeSocket();
    savePlayerName(playerName);
    setPicked([]);
    setState(
      createInitialWorldFlagsState({
        mode: 'solo',
        playerNames: [playerName.trim() || '플레이어 1'],
      })
    );
  };

  const createOnlineRoom = () => {
    closeSocket();
    savePlayerName(playerName);
    setOnlineStatus('방 생성 중...');
    const names = Array.from({ length: maxOnlinePlayers }, (_, i) =>
      i === 0 ? playerName.trim() || '방장' : `대기 중 ${i + 1}`
    );
    const initial = createInitialWorldFlagsState({
      mode: 'online',
      playerNames: names,
    });
    const ws = new WebSocket(serverUrl);
    wsRef.current = ws;
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'create_room',
          playerName: playerName.trim() || '방장',
          maxPlayers: maxOnlinePlayers,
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
        setOnlineStatus(null);
      } else if (msg.type === 'player_joined') {
        const cnt = msg.count || 2;
        setJoinedCount(cnt);
        applyAndSync((prev) => {
          const players = prev.players.map((p, idx) =>
            idx === cnt - 1 && msg.playerName ? { ...p, name: msg.playerName } : p
          );
          return {
            ...prev,
            players,
            // Reset memorize start timer once everyone has joined!
            phaseStartedAt: cnt >= prev.players.length ? Date.now() : prev.phaseStartedAt,
          };
        });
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
    savePlayerName(playerName);
    setOnlineStatus('입장 중...');
    const ws = new WebSocket(serverUrl);
    wsRef.current = ws;
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join_room',
          code,
          playerName: playerName.trim() || '게스트',
        })
      );
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'room_joined') {
        setRoomCode(msg.code);
        setMyOnlineIdx(msg.playerIndex ?? 1);
        setJoinedCount(msg.count || 2);
        if (msg.state) setState(msg.state);
        setOnlineStatus(null);
      } else if (msg.type === 'state_update' && msg.state) {
        setState(msg.state);
      } else if (msg.type === 'error') {
        setOnlineStatus(msg.message);
      }
    };
    ws.onerror = () => setOnlineStatus('서버 연결 실패');
  };

  const copyText = (text: string, kind: 'code' | 'link') => {
    navigator.clipboard?.writeText(text);
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1600);
  };

  const ranked = useMemo(
    () => (state ? getRankedPlayers(state.players) : []),
    [state]
  );

  // ======================== LOBBY VIEW ========================
  if (!state) {
    return (
      <div className="wf-screen">
        {onNavigateGame ? (
          <GameSwitcherBar currentGame="worldflags" onNavigate={onNavigateGame} />
        ) : (
          <div className="wf-topbar">
            <button type="button" className="wf-pill-btn" onClick={onBackToSevenWonders}>
              <ArrowLeft size={14} /> 메인 로비로
            </button>
          </div>
        )}

        <div className="wf-card">
          <div className="game-lobby-banner-wrap">
            <img src="/art/worldflags_hero.jpg" alt="만국기" className="game-lobby-banner-img" />
            <div className="game-lobby-banner-scrim" />
            <div className="game-lobby-emblem">
              <Flag size={14} /> WORLD FLAGS · 195개국 암기
            </div>
          </div>
          <div className="wf-hero">
            <div style={{ fontSize: '0.78rem', color: '#38bdf8', fontWeight: 700 }}>
              195개국 UN 회원국 + 옵서버 2개국 · 3라운드 암기 &amp; 스피드 배틀
            </div>
            <h1>만국기 (WORLD FLAGS)</h1>
            <p>
              10개 국기를 1초씩 3바퀴(30초) 암기한 뒤, 5×5 보기 25개 중
              <br />
              방금 본 국기 5장을 60초 안에 빠르고 정확하게 찾아내세요!
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 18 }}>
            <button
              type="button"
              className="wf-btn-secondary"
              style={tab === 'solo' ? { borderColor: '#38bdf8', color: '#bae6fd' } : undefined}
              onClick={() => setTab('solo')}
            >
              <User size={14} /> 솔로 연습
            </button>
            <button
              type="button"
              className="wf-btn-secondary"
              style={tab === 'online' ? { borderColor: '#38bdf8', color: '#bae6fd' } : undefined}
              onClick={() => setTab('online')}
            >
              <Globe size={14} /> 온라인 (최대 6인)
            </button>
          </div>

          <div style={{ maxWidth: 420, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                내 닉네임 (자동 저장됨)
              </label>
              <input
                className="wf-input"
                value={playerName}
                onChange={(e) => updatePlayerName(e.target.value)}
                maxLength={14}
              />
            </div>

            {tab === 'solo' ? (
              <button type="button" className="wf-btn-primary" onClick={startSolo}>
                <Play size={16} /> 솔로 연습 시작 (3라운드)
              </button>
            ) : (
              <>
                <div>
                  <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                    방 인원 수 (2~6명)
                  </label>
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    {[2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="wf-btn-secondary"
                        style={{
                          flex: 1,
                          padding: '7px 0',
                          borderColor: maxOnlinePlayers === n ? '#38bdf8' : undefined,
                          color: maxOnlinePlayers === n ? '#bae6fd' : undefined,
                        }}
                        onClick={() => setMaxOnlinePlayers(n)}
                      >
                        {n}인
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" className="wf-btn-primary" onClick={createOnlineRoom}>
                  ➕ {maxOnlinePlayers}인 온라인 방 만들기
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="wf-input"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="방 코드 (예: AB12)"
                    maxLength={6}
                  />
                  <button
                    type="button"
                    className="wf-btn-secondary"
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
  const mySeat: number | null = partyBridge
    ? partyBridge.mySeatIndex
    : state.mode === 'solo'
      ? 0
      : myOnlineIdx;
  const isSpectator = mySeat === null;
  const mySubmission =
    mySeat !== null ? state.players[mySeat]?.submissions[state.round] : undefined;

  const elapsed = Math.max(0, nowMs - localPhaseStartRef.current);
  const isPreparing = state.phase === 'memorize' && elapsed < PREPARE_MS;
  const prepareCount = Math.max(1, Math.ceil((PREPARE_MS - elapsed) / 1000));
  const memElapsed = Math.max(0, elapsed - PREPARE_MS);
  const memorizeSec = Math.min(29, Math.floor(memElapsed / 1000));
  const memorizeLoop = Math.floor(memorizeSec / 10) + 1;
  const memorizeFlagIdx = memorizeSec % 10;
  const currentMemCode = currentRoundData?.sequence10[memorizeFlagIdx] ?? 'kr';

  const selectLeftSec = Math.max(0, Math.ceil((SELECT_DURATION_MS - elapsed) / 1000));
  const resultLeftSec = Math.max(0, Math.ceil((RESULT_DURATION_MS - elapsed) / 1000));

  const togglePick = (code: string) => {
    if (isSpectator || mySubmission || state.phase !== 'select') return;
    setPicked((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= MAX_PICKS) return prev;
      return [...prev, code];
    });
  };

  const handleSubmit = () => {
    if (mySeat === null || mySubmission || state.phase !== 'select') return;
    const submitElapsed = Math.max(0, Date.now() - localPhaseStartRef.current);
    applyAndSync((prev) =>
      submitPlayerAnswers(prev, mySeat, picked, submitElapsed, false, Date.now())
    );
  };

  const handleRestart = () => {
    setPicked([]);
    applyAndSync((prev) =>
      createInitialWorldFlagsState({
        mode: prev.mode,
        playerNames: prev.players.map((p) => p.name),
      })
    );
  };

  const answerSet = new Set(currentRoundData?.answers5 ?? []);
  const myPickedSet = new Set(mySubmission?.selected ?? picked);

  return (
    <div className="wf-screen">
      {!partyBridge && (
        <div className="wf-topbar">
          <button
            type="button"
            className="wf-pill-btn"
            onClick={() => {
              closeSocket();
              setState(null);
            }}
          >
            <ArrowLeft size={14} /> 만국기 로비
          </button>
          {roomCode && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ color: '#fde047', fontWeight: 800, fontSize: '0.88rem' }}>
                방 {roomCode} ({joinedCount}/{state.players.length}명)
              </span>
              <button
                type="button"
                className="wf-pill-btn"
                onClick={() => copyText(roomCode, 'code')}
              >
                {copied === 'code' ? <Check size={12} /> : <Copy size={12} />} 코드
              </button>
              <button
                type="button"
                className="wf-pill-btn"
                onClick={() =>
                  copyText(`${window.location.origin}/?wf=${roomCode}`, 'link')
                }
              >
                {copied === 'link' ? <Check size={12} /> : <Link2 size={12} />} 링크
              </button>
            </div>
          )}
        </div>
      )}

      <div className="wf-card">
        <div className="wf-hud">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flag size={18} color="#38bdf8" />
            <strong>
              라운드 {state.round} / {TOTAL_ROUNDS}
            </strong>
            <span style={{ color: '#94a3b8', fontSize: '0.84rem' }}>
              {state.phase === 'memorize'
                ? '국기 암기 구간'
                : state.phase === 'select'
                  ? '정답 5장 선택'
                  : state.phase === 'result'
                    ? '채점 및 순위'
                    : '최종 결과'}
            </span>
          </div>

          {!isWaitingOnline && state.phase !== 'game_over' && (
            <div
              className={`wf-timer ${
                state.phase === 'select' && selectLeftSec <= 10 ? 'urgent' : ''
              }`}
            >
              <Clock size={16} />
              {state.phase === 'memorize'
                ? `${Math.max(0, Math.ceil((MEMORIZE_DURATION_MS - elapsed) / 1000))}초`
                : state.phase === 'select'
                  ? `${selectLeftSec}초`
                  : `${resultLeftSec}초`}
            </div>
          )}
        </div>

        {isWaitingOnline ? (
          <div className="wf-memorize-stage">
            <h2 style={{ margin: '0 0 8px' }}>참가자 대기 중 ({joinedCount}/{state.players.length}명)</h2>
            <p style={{ color: '#94a3b8', margin: 0 }}>
              모든 참가자가 입장하면 1라운드 국기 암기가 자동으로 시작됩니다.
            </p>
          </div>
        ) : state.phase === 'memorize' && currentRoundData ? (
          isPreparing ? (
            <div className="wf-memorize-stage">
              <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#38bdf8' }}>
                국기 이미지 프리로딩 중... 집중하세요!
              </div>
              <div
                style={{
                  fontSize: '4.5rem',
                  fontWeight: 900,
                  color: '#fde047',
                  margin: '28px 0',
                  lineHeight: 1,
                }}
              >
                {prepareCount}
              </div>
              <p style={{ fontSize: '0.82rem', color: '#94a3b8', margin: 0 }}>
                잠시 후 10개 국기가 1초씩 총 3바퀴 연속 재생됩니다.
              </p>
            </div>
          ) : (
            <div className="wf-memorize-stage">
              <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#38bdf8' }}>
                {memorizeLoop} / 3바퀴 · {memorizeFlagIdx + 1} / 10번째 국기
              </div>
              <div className="wf-big-flag-wrap">
                {failedImages[currentMemCode] ? (
                  <span style={{ fontSize: '6rem' }}>{getFlagEmoji(currentMemCode)}</span>
                ) : (
                  <img
                    key={`${memorizeLoop}-${currentMemCode}`}
                    src={getFlagImageUrl(currentMemCode)}
                    alt=""
                    className="wf-big-flag-img"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [currentMemCode]: true }))
                    }
                  />
                )}
              </div>
              <div className="wf-progress-bar">
                <div
                  className="wf-progress-fill"
                  style={{ width: `${Math.min(100, (memElapsed / MEMORIZE_DURATION_MS) * 100)}%` }}
                />
              </div>
              <p style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: 10 }}>
                국가명 없이 10개 국기가 1초씩 총 3번 반복됩니다. 집중해서 기억하세요!
              </p>
            </div>
          )
        ) : state.phase === 'select' && currentRoundData ? (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <span style={{ fontSize: '0.88rem', color: '#cbd5e1', fontWeight: 700 }}>
                {isSpectator
                  ? '👁️ 관전 중 — 참가자들이 정답을 고르고 있습니다'
                  : mySubmission
                    ? `✅ 제출 완료! (${(mySubmission.elapsedMs / 1000).toFixed(2)}초) 다른 참가자 대기 중...`
                    : `방금 본 10개 국기 중 포함된 5장을 고르세요 (${picked.length} / ${MAX_PICKS})`}
              </span>
              {!isSpectator && !mySubmission && (
                <button
                  type="button"
                  className="wf-btn-primary"
                  style={{ padding: '8px 16px' }}
                  disabled={picked.length === 0}
                  onClick={handleSubmit}
                >
                  <Check size={16} /> 제출 완료 ({picked.length}/{MAX_PICKS})
                </button>
              )}
            </div>

            <div className="wf-grid-25">
              {currentRoundData.options25.map((code) => {
                const isPicked = myPickedSet.has(code);
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={isSpectator || Boolean(mySubmission)}
                    className={`wf-flag-tile ${isPicked ? 'is-picked' : ''}`}
                    onClick={() => togglePick(code)}
                  >
                    <div className="wf-tile-img-wrap">
                      {failedImages[code] ? (
                        <span style={{ fontSize: '2.2rem' }}>{getFlagEmoji(code)}</span>
                      ) : (
                        <img
                          src={getFlagImageUrl(code)}
                          alt=""
                          className="wf-tile-img"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [code]: true }))
                          }
                        />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : state.phase === 'result' && currentRoundData ? (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <strong style={{ color: '#fde047' }}>
                {state.round}라운드 정답 공개 (초록: 맞힘 · 빨강: 오답 · 노란 점선: 놓친 정답)
              </strong>
              {isHostController && (
                <button
                  type="button"
                  className="wf-btn-secondary"
                  onClick={() => applyAndSync((prev) => advancePhase(prev, Date.now()))}
                >
                  {state.round >= TOTAL_ROUNDS ? '최종 순위 보기' : '다음 라운드 바로 시작'}
                </button>
              )}
            </div>

            <div className="wf-grid-25">
              {currentRoundData.options25.map((code) => {
                const isAnswer = answerSet.has(code);
                const isMine = myPickedSet.has(code);
                const cls =
                  isAnswer && isMine
                    ? 'is-correct'
                    : !isAnswer && isMine
                      ? 'is-wrong'
                      : isAnswer
                        ? 'is-missed'
                        : '';
                return (
                  <div key={code} className={`wf-flag-tile ${cls}`}>
                    {isAnswer && isMine && <span className="wf-tile-badge ok">✓</span>}
                    {!isAnswer && isMine && <span className="wf-tile-badge err">✕</span>}
                    {isAnswer && !isMine && <span className="wf-tile-badge miss">정답</span>}
                    <div className="wf-tile-img-wrap">
                      <img src={getFlagImageUrl(code)} alt="" className="wf-tile-img" />
                    </div>
                    <div className="wf-tile-name">{getCountryNameKo(code)}</div>
                  </div>
                );
              })}
            </div>

            <table className="wf-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th>플레이어</th>
                  <th>이번 라운드</th>
                  <th>누적 점수</th>
                  <th>누적 시간</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((p, idx) => {
                  const sub = p.submissions[state.round];
                  return (
                    <tr key={p.id}>
                      <td>{idx + 1}위</td>
                      <td style={{ fontWeight: 700 }}>{p.name}</td>
                      <td>
                        {sub
                          ? sub.timedOut
                            ? '시간초과 (0점)'
                            : `${sub.score}점 (${(sub.elapsedMs / 1000).toFixed(2)}초)`
                          : '-'}
                      </td>
                      <td style={{ color: '#fde047', fontWeight: 800 }}>{p.totalScore}점</td>
                      <td>{(p.totalTimeMs / 1000).toFixed(2)}초</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* ======================== GAME OVER ======================== */
          <div style={{ textAlign: 'center', padding: '14px 0' }}>
            <Trophy size={40} color="#facc15" style={{ marginBottom: 8 }} />
            <h2 style={{ margin: '0 0 6px' }}>
              🏆 최종 우승: {ranked[0]?.name} ({ranked[0]?.totalScore} / 15점)
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '0.86rem', margin: '0 0 16px' }}>
              동점 시 3라운드 누적 제출 시간이 더 짧은 플레이어가 상위 순위를 차지합니다.
            </p>

            <table className="wf-table">
              <thead>
                <tr>
                  <th>최종 순위</th>
                  <th>플레이어</th>
                  <th>총점 (최대 15점)</th>
                  <th>총 제출 시간</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((p, idx) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 900, color: idx === 0 ? '#fde047' : undefined }}>
                      {idx + 1}위
                    </td>
                    <td style={{ fontWeight: 700 }}>{p.name}</td>
                    <td style={{ color: '#fde047', fontWeight: 900 }}>{p.totalScore}점</td>
                    <td>{(p.totalTimeMs / 1000).toFixed(2)}초</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20, flexWrap: 'wrap' }}>
              {isHostController && (
                <button type="button" className="wf-btn-primary" onClick={handleRestart}>
                  <RotateCcw size={15} /> 다시 하기
                </button>
              )}
              {partyBridge && partyBridge.isHost && (
                <button
                  type="button"
                  className="wf-btn-secondary"
                  onClick={partyBridge.onReturnToHub}
                >
                  🎮 다른 게임 하기
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
