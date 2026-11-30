import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  Clock,
  Copy,
  Globe,
  Link2,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { GameSwitcherBar, NavGameId } from '../components/GameSwitcherBar';
import { PartyBridge } from '../party/types';
import { getSavedPlayerName, savePlayerName } from '../utils/playerName';
import {
  CELL_LABELS,
  createInitialMemoryPokerState,
  forceTimeoutSelection,
  getAllRankedHands,
  getComboRank,
  MEMORIZE_MS,
  SELECT_MS,
  startNextRound,
  startSelectPhase,
  submitPlayerPick,
  TARGET_WINS,
} from './engine';
import { rankLabel } from './pokerEval';
import {
  MemoryPokerDifficulty,
  MemoryPokerState,
  PlayingCard,
  Suit,
} from './types';
import './memorypoker.css';

interface MemoryPokerAppProps {
  onBackToSevenWonders: () => void;
  onNavigateGame?: (game: NavGameId) => void;
  partyBridge?: PartyBridge<MemoryPokerState>;
}

function getDefaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:8080';
  const { protocol, hostname, port, host } = window.location;
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  if (port === '5173') return `ws://${hostname || 'localhost'}:8080`;
  return `${wsProto}//${host}`;
}

const SUIT_SYMBOL: Record<Suit, string> = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
};

const POKER_GUIDE_ROWS = [
  { rank: '1위', name: '로열 스트레이트 플러시', example: '10♠ J♠ Q♠ K♠ A♠', desc: '같은 무늬 10-J-Q-K-A (최강!)' },
  { rank: '2위', name: '스트레이트 플러시', example: '5♥ 6♥ 7♥ 8♥ 9♥', desc: '같은 무늬 연속 5장' },
  { rank: '3위', name: '포카드 (Four of a Kind)', example: 'K♠ K♥ K♦ K♣ 4♠', desc: '같은 숫자 4장' },
  { rank: '4위', name: '풀하우스 (Full House)', example: 'Q♠ Q♥ Q♦ 7♣ 7♠', desc: '같은 숫자 3장 + 같은 숫자 2장' },
  { rank: '5위', name: '플러시 (Flush)', example: 'A♦ 10♦ 7♦ 5♦ 2♦', desc: '무늬가 모두 같은 5장' },
  { rank: '6위', name: '스트레이트 (Straight)', example: '6♠ 7♥ 8♦ 9♣ 10♠', desc: '무늬 무관 연속 5장 (A-2-3-4-5 가능)' },
  { rank: '7위', name: '트리플 (Three of a Kind)', example: 'J♠ J♥ J♦ 9♣ 3♠', desc: '같은 숫자 3장' },
  { rank: '8위', name: '투페어 (Two Pair)', example: '10♠ 10♥ 6♦ 6♣ A♠', desc: '같은 숫자 2장 세트 2개' },
  { rank: '9위', name: '원페어 (One Pair)', example: 'K♠ K♥ 9♦ 5♣ 2♠', desc: '같은 숫자 2장' },
  { rank: '10위', name: '하이카드 (High Card)', example: 'A♠ Q♥ 8♦ 4♣ 2♠', desc: '위 족보 없을 때 가장 큰 숫자(A > K > ... > 2)' },
];

function PokerHandGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 210,
        background: 'rgba(0,0,0,0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: '86vh',
          overflowY: 'auto',
          background: '#0f172a',
          border: '1px solid rgba(52, 211, 153, 0.45)',
          borderRadius: 18,
          padding: 18,
          color: '#f8fafc',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <strong style={{ fontSize: '1.05rem', color: '#6ee7b7' }}>
            📖 5장 포커 족보 도우미 (높은 순)
          </strong>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
          >
            <X size={18} />
          </button>
        </div>
        <p style={{ fontSize: '0.8rem', color: '#94a3b8', margin: '0 0 12px' }}>
          무늬 우열은 없으며, 같은 족보면 주력 숫자 → 남은 카드(키커) 순으로 비교합니다.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {POKER_GUIDE_ROWS.map((row) => (
            <div
              key={row.rank}
              style={{
                background: 'rgba(30, 41, 59, 0.75)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
                borderRadius: 10,
                padding: '8px 10px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 800 }}>
                  <span style={{ color: '#fde047', marginRight: 6 }}>{row.rank}</span>
                  {row.name}
                </div>
                <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{row.desc}</div>
              </div>
              <div
                style={{
                  fontFamily: 'ui-monospace, monospace',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  color: '#e2e8f0',
                  background: 'rgba(15, 23, 42, 0.9)',
                  padding: '4px 7px',
                  borderRadius: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                {row.example}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CardFace({
  card,
  coord,
  faceUp,
  className = '',
  ownerTag,
  onClick,
  disabled,
}: {
  card: PlayingCard;
  coord?: string;
  faceUp: boolean;
  className?: string;
  ownerTag?: 'p0' | 'p1' | 'both' | null;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const isRed = card.suit === 'H' || card.suit === 'D';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      disabled={onClick ? disabled : undefined}
      className={`mp-playing-card ${faceUp ? `face-up ${isRed ? 'is-red' : ''}` : 'face-down'} ${className}`}
    >
      {coord && <span className="mp-card-coord">{coord}</span>}
      {faceUp ? (
        <>
          <span className="mp-card-rank">{rankLabel(card.rank)}</span>
          <span className="mp-card-suit">{SUIT_SYMBOL[card.suit]}</span>
        </>
      ) : (
        <span style={{ fontSize: '1.25rem', fontWeight: 900 }}>{coord || '?'}</span>
      )}
      {ownerTag && (
        <span className={`mp-owner-pill ${ownerTag}`}>
          {ownerTag === 'both' ? '공통' : ownerTag === 'p0' ? '1P' : '2P'}
        </span>
      )}
    </Tag>
  );
}

export const MemoryPokerApp: React.FC<MemoryPokerAppProps> = ({
  onBackToSevenWonders,
  onNavigateGame,
  partyBridge,
}) => {
  const initialRoomParam =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('mp') || '').toUpperCase().trim()
      : '';

  const [state, setState] = useState<MemoryPokerState | null>(
    partyBridge ? partyBridge.syncedState : null
  );
  const [tab, setTab] = useState<'ai' | 'local' | 'online'>(
    initialRoomParam ? 'online' : 'ai'
  );
  const [difficulty, setDifficulty] = useState<MemoryPokerDifficulty>('normal');
  const [p0Name, setP0Name] = useState(() => getSavedPlayerName('플레이어 1'));
  const [p1Name, setP1Name] = useState('플레이어 2');
  const [serverUrl] = useState(getDefaultWsUrl);
  const [roomCodeInput, setRoomCodeInput] = useState(initialRoomParam);

  // Online standalone state
  const wsRef = useRef<WebSocket | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [myOnlineIdx, setMyOnlineIdx] = useState<0 | 1 | null>(null);
  const [joinedCount, setJoinedCount] = useState(1);
  const [onlineStatus, setOnlineStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  // Active turn local UI
  const [nowMs, setNowMs] = useState(() => Date.now());
  const localPhaseStartRef = useRef<number>(Date.now());
  const lastPhaseKeyRef = useRef<string>('');
  const [selectedCells, setSelectedCells] = useState<number[]>([]);
  const [localHandoff, setLocalHandoff] = useState<string | null>(null);
  const [showHandGuide, setShowHandGuide] = useState(false);
  const [lobbyShowTop5, setLobbyShowTop5] = useState(true);

  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setRoomCode(null);
    setMyOnlineIdx(null);
    setJoinedCount(1);
  }, []);

  // Merge incoming online/party state safely to prevent simultaneous-pick overwrites
  const mergeIncomingState = useCallback((incoming: MemoryPokerState) => {
    setState((prev) => {
      if (
        prev &&
        prev.roundNumber === incoming.roundNumber &&
        prev.phase === 'select' &&
        incoming.phase === 'select'
      ) {
        const p0 = incoming.players[0].pickedIndices ?? prev.players[0].pickedIndices;
        const p1 = incoming.players[1].pickedIndices ?? prev.players[1].pickedIndices;
        if (p0 && p1) {
          let merged = submitPlayerPick(incoming, 0, p0, Date.now());
          merged = submitPlayerPick(merged, 1, p1, Date.now());
          return merged;
        }
        return {
          ...incoming,
          players: [
            { ...incoming.players[0], pickedIndices: p0 },
            { ...incoming.players[1], pickedIndices: p1 },
          ],
        };
      }
      return incoming;
    });
  }, []);

  useEffect(() => {
    if (!partyBridge) return;
    mergeIncomingState(partyBridge.syncedState);
    const s = partyBridge.mySeatIndex;
    setMyOnlineIdx(s === 0 || s === 1 ? s : null);
  }, [partyBridge?.syncedState, partyBridge?.mySeatIndex, mergeIncomingState]);

  const applyAndSync = useCallback(
    (updater: (prev: MemoryPokerState) => MemoryPokerState) => {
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

  useEffect(() => {
    setSelectedCells([]);
    if (!state) return;
    const key = `${state.roundNumber}-${state.phase}`;
    if (key !== lastPhaseKeyRef.current) {
      lastPhaseKeyRef.current = key;
      localPhaseStartRef.current = Date.now();
      setNowMs(Date.now());
    }
  }, [state?.roundNumber, state?.phase]);

  const isWaitingOnline = Boolean(
    !partyBridge && state && state.mode === 'online' && joinedCount < 2
  );

  const isHostController = partyBridge
    ? partyBridge.isHost
    : state?.mode !== 'online' || myOnlineIdx === 0;

  // Timer loop for 20s memorize & 30s select (uses local phase clock to prevent cross-device clock skew!)
  useEffect(() => {
    if (!state || isWaitingOnline || localHandoff) return;
    if (state.phase !== 'memorize' && state.phase !== 'select') return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const elapsed = now - localPhaseStartRef.current;
      if (!isHostController) return;

      if (state.phase === 'memorize' && elapsed >= MEMORIZE_MS) {
        applyAndSync((prev) =>
          prev.phase === 'memorize' ? startSelectPhase(prev, now) : prev
        );
      } else if (state.phase === 'select' && elapsed >= SELECT_MS) {
        applyAndSync((prev) =>
          prev.phase === 'select' ? forceTimeoutSelection(prev, now) : prev
        );
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [state, isWaitingOnline, localHandoff, isHostController, applyAndSync]);

  const startOffline = (mode: 'ai' | 'local') => {
    closeSocket();
    savePlayerName(p0Name);
    setSelectedCells([]);
    setLocalHandoff(null);
    setState(
      createInitialMemoryPokerState({
        mode,
        difficulty,
        p0Name,
        p1Name: mode === 'ai' ? '기억 봇' : p1Name,
        showTop5: lobbyShowTop5,
      })
    );
  };

  const createOnlineRoom = () => {
    closeSocket();
    savePlayerName(p0Name);
    setOnlineStatus('방 생성 중...');
    const initial = createInitialMemoryPokerState({
      mode: 'online',
      p0Name,
      p1Name: '상대 대기 중...',
      showTop5: lobbyShowTop5,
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
        setOnlineStatus(null);
      } else if (msg.type === 'player_joined') {
        setJoinedCount(msg.count || 2);
        applyAndSync((prev) => ({
          ...prev,
          phaseStartedAt: Date.now(),
          players: [
            prev.players[0],
            { ...prev.players[1], name: msg.playerName || '플레이어 2' },
          ],
        }));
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
    savePlayerName(p0Name);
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

  // ======================== LOBBY VIEW ========================
  if (!state) {
    return (
      <div className="mp-screen">
        {onNavigateGame ? (
          <GameSwitcherBar currentGame="memorypoker" onNavigate={onNavigateGame} />
        ) : (
          <div className="mp-topbar">
            <button type="button" className="mp-pill-btn" onClick={onBackToSevenWonders}>
              <ArrowLeft size={14} /> 메인 로비로
            </button>
          </div>
        )}

        <div className="mp-card">
          <div className="game-lobby-banner-wrap">
            <img src="/art/memorypoker_hero.jpg" alt="기억 포커" className="game-lobby-banner-img" />
            <div className="game-lobby-banner-scrim" />
            <div className="game-lobby-emblem">
              <Sparkles size={14} /> MEMORY POKER · 5판 3선승
            </div>
          </div>
          <div className="mp-hero">
            <div style={{ fontSize: '0.78rem', color: '#34d399', fontWeight: 700 }}>
              4×4 암기 + 공유 카드 3장 · 5판 3선승제 족보 심리전
            </div>
            <h1>기억 포커 (MEMORY POKER)</h1>
            <p>
              20초 동안 16장의 카드를 외운 뒤, 공개된 공유 카드 3장과 조합해
              <br />
              가장 강한 5장 포커 족보를 만들 2칸을 기억에 의존해 선택하세요!
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 16 }}>
            <button
              type="button"
              className="mp-btn-secondary"
              style={tab === 'ai' ? { borderColor: '#34d399', color: '#6ee7b7' } : undefined}
              onClick={() => setTab('ai')}
            >
              <Bot size={14} /> AI 대전
            </button>
            <button
              type="button"
              className="mp-btn-secondary"
              style={tab === 'local' ? { borderColor: '#34d399', color: '#6ee7b7' } : undefined}
              onClick={() => setTab('local')}
            >
              <Users size={14} /> 로컬 2인전 (폰 1대)
            </button>
            <button
              type="button"
              className="mp-btn-secondary"
              style={tab === 'online' ? { borderColor: '#34d399', color: '#6ee7b7' } : undefined}
              onClick={() => setTab('online')}
            >
              <Globe size={14} /> 온라인 1:1
            </button>
          </div>

          <div style={{ maxWidth: 420, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                플레이어 1 닉네임 (자동 저장됨)
              </label>
              <input
                className="mp-input"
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
                  {(['easy', 'normal', 'master'] as MemoryPokerDifficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className="mp-btn-secondary"
                      style={{
                        flex: 1,
                        borderColor: difficulty === d ? '#34d399' : undefined,
                        color: difficulty === d ? '#6ee7b7' : undefined,
                      }}
                      onClick={() => setDifficulty(d)}
                    >
                      {d === 'easy' ? '쉬움 (45%)' : d === 'normal' ? '보통 (70%)' : '마스터 (90%)'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="mp-btn-primary"
                  onClick={() => startOffline('ai')}
                >
                  <Sparkles size={16} /> AI 대전 시작 (5판 3선승)
                </button>
              </>
            )}

            {tab === 'local' && (
              <>
                <div>
                  <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>플레이어 2 닉네임</label>
                  <input
                    className="mp-input"
                    value={p1Name}
                    onChange={(e) => setP1Name(e.target.value)}
                    maxLength={14}
                  />
                </div>
                <button
                  type="button"
                  className="mp-btn-primary"
                  onClick={() => startOffline('local')}
                >
                  <Users size={16} /> 로컬 2인전 시작
                </button>
              </>
            )}

            {tab === 'online' && (
              <>
                <button type="button" className="mp-btn-primary" onClick={createOnlineRoom}>
                  ➕ 온라인 방 만들기
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="mp-input"
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="방 코드 (예: AB12)"
                    maxLength={6}
                  />
                  <button
                    type="button"
                    className="mp-btn-secondary"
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
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                fontSize: '0.84rem',
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={lobbyShowTop5}
                onChange={(e) => setLobbyShowTop5(e.target.checked)}
              />
              라운드 종료 시 최고 조합 TOP 5 공개 (초보자 학습용)
            </label>

            <button
              type="button"
              className="mp-btn-secondary"
              onClick={() => setShowHandGuide(true)}
            >
              <BookOpen size={15} /> 📖 5장 포커 족보 도우미 보기
            </button>
          </div>
        </div>
        {showHandGuide && <PokerHandGuideModal onClose={() => setShowHandGuide(false)} />}
      </div>
    );
  }

  // ======================== ACTIVE GAME VIEW ========================
  const isSpectator = Boolean(partyBridge && partyBridge.mySeatIndex === null);
  const activeSeat: 0 | 1 | null = partyBridge
    ? partyBridge.mySeatIndex === 0 || partyBridge.mySeatIndex === 1
      ? partyBridge.mySeatIndex
      : null
    : state.mode === 'online'
      ? myOnlineIdx
      : state.mode === 'ai'
        ? 0
        : state.players[0].pickedIndices === null
          ? 0
          : 1;

  const alreadyPicked =
    activeSeat !== null && state.players[activeSeat].pickedIndices !== null;

  const elapsed = Math.max(0, nowMs - localPhaseStartRef.current);
  const memLeft = Math.max(0, Math.ceil((MEMORIZE_MS - elapsed) / 1000));
  const selLeft = Math.max(0, Math.ceil((SELECT_MS - elapsed) / 1000));

  const toggleCell = (idx: number) => {
    if (isSpectator || state.phase !== 'select' || alreadyPicked) return;
    setSelectedCells((prev) => {
      if (prev.includes(idx)) return prev.filter((x) => x !== idx);
      if (prev.length >= 2) return [prev[1], idx];
      return [...prev, idx];
    });
  };

  const confirmPick = () => {
    if (activeSeat === null || selectedCells.length !== 2) return;
    const picks = [...selectedCells];
    applyAndSync((prev) => submitPlayerPick(prev, activeSeat, picks, Date.now()));
    setSelectedCells([]);
    if (state.mode === 'local' && activeSeat === 0) {
      setLocalHandoff(`${state.players[1].name}에게 폰을 넘겨 주세요!`);
    }
  };

  const handleRestartMatch = () => {
    setSelectedCells([]);
    setLocalHandoff(null);
    applyAndSync((prev) =>
      createInitialMemoryPokerState({
        mode: prev.mode,
        difficulty: prev.difficulty,
        p0Name: prev.players[0].name,
        p1Name: prev.players[1].name,
      })
    );
  };

  const showBoardFaceUp = state.phase === 'memorize' || state.phase === 'reveal' || state.phase === 'game_over';
  const showCommunityFaceUp = state.phase !== 'memorize';

  const allRankedCombos = useMemo(() => {
    if (!state || (state.phase !== 'reveal' && state.phase !== 'game_over')) return [];
    if (state.showTop5 === false) return [];
    return getAllRankedHands(state.board16, state.community3);
  }, [state?.phase, state?.board16, state?.community3, state?.showTop5]);

  const top5Combos = allRankedCombos.slice(0, 5);
  const p0Rank =
    allRankedCombos.length > 0 && state?.lastResult
      ? getComboRank(allRankedCombos, state.lastResult.p0Eval)
      : null;
  const p1Rank =
    allRankedCombos.length > 0 && state?.lastResult
      ? getComboRank(allRankedCombos, state.lastResult.p1Eval)
      : null;

  return (
    <div className="mp-screen">
      <div className="mp-topbar">
        {!partyBridge ? (
          <button
            type="button"
            className="mp-pill-btn"
            onClick={() => {
              closeSocket();
              setState(null);
            }}
          >
            <ArrowLeft size={14} /> 기억 포커 로비
          </button>
        ) : (
          <span />
        )}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="mp-pill-btn"
            onClick={() => setShowHandGuide(true)}
          >
            <BookOpen size={13} /> 족보 도우미
          </button>
          {isHostController && (
            <button
              type="button"
              className="mp-pill-btn"
              style={
                state.showTop5 !== false
                  ? { borderColor: '#34d399', color: '#6ee7b7' }
                  : { opacity: 0.7 }
              }
              onClick={() =>
                applyAndSync((prev) => ({ ...prev, showTop5: prev.showTop5 === false }))
              }
            >
              TOP 5: {state.showTop5 !== false ? 'ON' : 'OFF'}
            </button>
          )}
          {!partyBridge && roomCode && (
            <>
              <span style={{ color: '#fde047', fontWeight: 800, fontSize: '0.84rem' }}>
                방 {roomCode}
              </span>
              <button
                type="button"
                className="mp-pill-btn"
                onClick={() => copyText(roomCode, 'code')}
              >
                {copied === 'code' ? <Check size={12} /> : <Copy size={12} />} 코드
              </button>
              <button
                type="button"
                className="mp-pill-btn"
                onClick={() =>
                  copyText(`${window.location.origin}/?mp=${roomCode}`, 'link')
                }
              >
                {copied === 'link' ? <Check size={12} /> : <Link2 size={12} />} 링크
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mp-card">
        {/* Scoreboard */}
        <div className="mp-scoreboard">
          <div>
            <div style={{ fontWeight: 800, color: '#38bdf8' }}>{state.players[0].name}</div>
            <div className="mp-wins-dots">
              {Array.from({ length: TARGET_WINS }).map((_, i) => (
                <span
                  key={i}
                  className={`mp-win-dot ${i < state.players[0].wins ? 'filled' : ''}`}
                />
              ))}
            </div>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '0.74rem', color: '#94a3b8', fontWeight: 700 }}>
              제{state.roundNumber}라운드 (3선승)
            </div>
            {!isWaitingOnline && (state.phase === 'memorize' || state.phase === 'select') && (
              <div
                className={`mp-timer ${
                  (state.phase === 'memorize' ? memLeft : selLeft) <= 5 ? 'urgent' : ''
                }`}
              >
                <Clock size={15} />
                {state.phase === 'memorize' ? `${memLeft}초` : `${selLeft}초`}
              </div>
            )}
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: 800, color: '#fb7185' }}>{state.players[1].name}</div>
            <div className="mp-wins-dots" style={{ justifyContent: 'flex-end' }}>
              {Array.from({ length: TARGET_WINS }).map((_, i) => (
                <span
                  key={i}
                  className={`mp-win-dot ${i < state.players[1].wins ? 'filled' : ''}`}
                />
              ))}
            </div>
          </div>
        </div>

        {isWaitingOnline ? (
          <div className="mp-result-banner" style={{ padding: '32px 14px' }}>
            <h2 style={{ margin: '0 0 8px' }}>상대방 입장 대기 중...</h2>
            <p style={{ color: '#94a3b8', margin: 0 }}>
              상대가 입장하면 20초 카드 암기가 바로 시작됩니다.
            </p>
          </div>
        ) : localHandoff ? (
          <div className="mp-result-banner" style={{ padding: '36px 14px' }}>
            <h2 style={{ margin: '0 0 8px' }}>🔒 화면 전환</h2>
            <p style={{ color: '#cbd5e1', marginBottom: 16 }}>{localHandoff}</p>
            <button
              type="button"
              className="mp-btn-primary"
              onClick={() => {
                setLocalHandoff(null);
                // Reset 30s timer for P2 in local pass-and-play
                setState((prev) => (prev ? { ...prev, phaseStartedAt: Date.now() } : prev));
              }}
            >
              준비 완료 (2P 선택 시작)
            </button>
          </div>
        ) : (
          <>
            {/* Community 3 Cards */}
            <div className="mp-community-box">
              <div style={{ fontSize: '0.8rem', color: '#6ee7b7', fontWeight: 800 }}>
                {showCommunityFaceUp
                  ? '공유 카드 3장 (공개됨 — 아래 16칸 중 2장을 골라 5장 족보 완성!)'
                  : '공유 카드 3장 (암기 종료 후 공개)'}
              </div>
              <div className="mp-community-row">
                {state.community3.map((c) => (
                  <CardFace key={c.id} card={c} faceUp={showCommunityFaceUp} />
                ))}
              </div>
            </div>

            {/* Result / Game Over Banner */}
            {(state.phase === 'reveal' || state.phase === 'game_over') && state.lastResult && (
              <div className="mp-result-banner">
                {state.phase === 'game_over' && state.winner !== null ? (
                  <>
                    <Trophy size={32} color="#facc15" style={{ marginBottom: 4 }} />
                    <h2 style={{ margin: '0 0 6px' }}>
                      🏆 {state.players[state.winner].name} 최종 승리! ({state.players[0].wins} :{' '}
                      {state.players[1].wins})
                    </h2>
                  </>
                ) : (
                  <h3 style={{ margin: '0 0 6px', color: '#fde047' }}>
                    {state.lastResult.winner === null
                      ? '🤝 완전 동점! 무효 처리 — 새 카드로 재진행합니다'
                      : `🎉 ${state.players[state.lastResult.winner].name} 라운드 승리!`}
                  </h3>
                )}

                <div className="mp-hands-compare">
                  <div
                    className={`mp-hand-box ${state.lastResult.winner === 0 ? 'winner' : ''}`}
                  >
                    <div style={{ fontSize: '0.82rem', color: '#38bdf8', fontWeight: 800 }}>
                      {state.players[0].name} (
                      {state.players[0].pickedIndices?.map((i) => CELL_LABELS[i]).join(', ')})
                    </div>
                    <div style={{ fontSize: '0.96rem', fontWeight: 900, marginTop: 4 }}>
                      {state.lastResult.p0Eval.label}
                    </div>
                    {p0Rank !== null && (
                      <div style={{ fontSize: '0.76rem', color: '#fde047', fontWeight: 800, marginTop: 3 }}>
                        ({p0Rank.rank}순위 패 / {p0Rank.totalRanks}조합 중)
                      </div>
                    )}
                  </div>
                  <div
                    className={`mp-hand-box ${state.lastResult.winner === 1 ? 'winner' : ''}`}
                  >
                    <div style={{ fontSize: '0.82rem', color: '#fb7185', fontWeight: 800 }}>
                      {state.players[1].name} (
                      {state.players[1].pickedIndices?.map((i) => CELL_LABELS[i]).join(', ')})
                    </div>
                    <div style={{ fontSize: '0.96rem', fontWeight: 900, marginTop: 4 }}>
                      {state.lastResult.p1Eval.label}
                    </div>
                    {p1Rank !== null && (
                      <div style={{ fontSize: '0.76rem', color: '#fde047', fontWeight: 800, marginTop: 3 }}>
                        ({p1Rank.rank}순위 패 / {p1Rank.totalRanks}조합 중)
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {state.phase === 'reveal' && isHostController && (
                    <button
                      type="button"
                      className="mp-btn-primary"
                      onClick={() => applyAndSync((prev) => startNextRound(prev, Date.now()))}
                    >
                      {state.lastResult.winner === null
                        ? '새 카드로 라운드 재진행'
                        : `${state.roundNumber + 1}라운드 시작`}
                    </button>
                  )}
                  {state.phase === 'game_over' && isHostController && (
                    <button
                      type="button"
                      className="mp-btn-primary"
                      onClick={handleRestartMatch}
                    >
                      <RotateCcw size={15} /> 다시 하기
                    </button>
                  )}
                  {state.phase === 'game_over' && partyBridge && partyBridge.isHost && (
                    <button
                      type="button"
                      className="mp-btn-secondary"
                      onClick={partyBridge.onReturnToHub}
                    >
                      🎮 다른 게임 하기
                    </button>
                  )}
                </div>

                {top5Combos.length > 0 && (
                  <div
                    style={{
                      marginTop: 14,
                      paddingTop: 12,
                      borderTop: '1px solid rgba(148, 163, 184, 0.2)',
                      textAlign: 'left',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 800,
                        color: '#6ee7b7',
                        marginBottom: 8,
                        textAlign: 'center',
                      }}
                    >
                      💡 이 판에서 만들 수 있던 최고 족보 TOP 5
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {top5Combos.map((combo, i) => (
                        <div
                          key={`${combo.indices[0]}-${combo.indices[1]}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: 'rgba(15, 23, 42, 0.72)',
                            border: '1px solid rgba(148, 163, 184, 0.16)',
                            borderRadius: 8,
                            padding: '6px 10px',
                            fontSize: '0.8rem',
                          }}
                        >
                          <span>
                            <strong style={{ color: '#fde047', marginRight: 6 }}>
                              #{i + 1}
                            </strong>
                            <span style={{ color: '#38bdf8', fontWeight: 800 }}>
                              [{combo.coords[0]}, {combo.coords[1]}]
                            </span>{' '}
                            <span style={{ color: '#cbd5e1' }}>
                              ({rankLabel(combo.cards[0].rank)}
                              {SUIT_SYMBOL[combo.cards[0].suit]},{' '}
                              {rankLabel(combo.cards[1].rank)}
                              {SUIT_SYMBOL[combo.cards[1].suit]})
                            </span>
                          </span>
                          <strong style={{ color: '#f8fafc' }}>{combo.handEval.label}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Phase Status & Action */}
            {state.phase === 'memorize' && (
              <div style={{ textAlign: 'center', fontSize: '0.86rem', color: '#fde047', fontWeight: 700 }}>
                👀 16장 카드의 위치(A~P)를 기억하세요! ({memLeft}초 후 뒤집힙니다)
              </div>
            )}

            {state.phase === 'select' && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <span style={{ fontSize: '0.86rem', color: '#cbd5e1', fontWeight: 700 }}>
                  {isSpectator
                    ? '👁️ 관전 중 — 선수들이 2칸을 고르고 있습니다'
                    : alreadyPicked
                      ? '✅ 선택 완료! 상대방이 고르기를 기다리는 중...'
                      : `${activeSeat !== null ? state.players[activeSeat].name : ''} 차례 — 2칸 선택 (${selectedCells.length}/2)`}
                </span>
                {!isSpectator && !alreadyPicked && (
                  <button
                    type="button"
                    className="mp-btn-primary"
                    style={{ padding: '8px 16px' }}
                    disabled={selectedCells.length !== 2}
                    onClick={confirmPick}
                  >
                    <Check size={16} /> 선택 확정
                  </button>
                )}
              </div>
            )}

            {/* 4x4 Grid (A..P) */}
            <div className="mp-grid-16">
              {state.board16.map((card, idx) => {
                const isSelfPicked =
                  state.phase === 'select' && selectedCells.includes(idx);
                const p0Picked =
                  (state.phase === 'reveal' || state.phase === 'game_over') &&
                  state.players[0].pickedIndices?.includes(idx);
                const p1Picked =
                  (state.phase === 'reveal' || state.phase === 'game_over') &&
                  state.players[1].pickedIndices?.includes(idx);

                const ownerTag =
                  p0Picked && p1Picked
                    ? 'both'
                    : p0Picked
                      ? 'p0'
                      : p1Picked
                        ? 'p1'
                        : null;

                const highlightCls = isSelfPicked
                  ? 'picked-self'
                  : ownerTag === 'both'
                    ? 'picked-both'
                    : ownerTag === 'p0'
                      ? 'picked-p0'
                      : ownerTag === 'p1'
                        ? 'picked-p1'
                        : '';

                return (
                  <CardFace
                    key={card.id}
                    card={card}
                    coord={CELL_LABELS[idx]}
                    faceUp={showBoardFaceUp}
                    ownerTag={ownerTag}
                    className={`mp-grid-cell ${highlightCls}`}
                    onClick={
                      state.phase === 'select' && !isSpectator && !alreadyPicked
                        ? () => toggleCell(idx)
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </>
        )}
      </div>
      {showHandGuide && <PokerHandGuideModal onClose={() => setShowHandGuide(false)} />}
    </div>
  );
};
