import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Dices,
  Eye,
  Flag,
  Gamepad2,
  Grid3X3,
  Landmark,
  Link2,
  Play,
  RefreshCw,
  Shuffle,
  Sparkles,
  Users,
} from 'lucide-react';
import { createInitialGameState } from '../engine/game';
import { GameState } from '../engine/types';
import { createInitialGradationState } from '../gradation/engine';
import { GradationApp } from '../gradation/GradationApp';
import { GradationState } from '../gradation/types';
import { createInitialHitStayState } from '../hitstay/engine';
import { HitStayApp } from '../hitstay/HitStayApp';
import { HitStayState, SeatConfig } from '../hitstay/types';
import { createInitialMemoryPokerState } from '../memorypoker/engine';
import { MemoryPokerApp } from '../memorypoker/MemoryPokerApp';
import { MemoryPokerState } from '../memorypoker/types';
import { createInitialWallGoState } from '../wallgo/engine';
import { WallGoApp } from '../wallgo/WallGoApp';
import { WallGoState } from '../wallgo/types';
import { getSavedPlayerName, savePlayerName } from '../utils/playerName';
import { createInitialSpeedSketchState } from '../speedsketch/engine';
import { SpeedSketchApp } from '../speedsketch/SpeedSketchApp';
import { SpeedSketchState } from '../speedsketch/types';
import { createInitialWorldFlagsState } from '../worldflags/engine';
import { WorldFlagsApp } from '../worldflags/WorldFlagsApp';
import { WorldFlagsState } from '../worldflags/types';
import { PartyBridge, PartyGameId, PartyRoomState } from './types';
import './party.css';

interface PartyHubProps {
  onExitParty: () => void;
  renderSevenWonders: (bridge: PartyBridge<GameState>) => React.ReactNode;
}

function getDefaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:8080';
  const { protocol, hostname, port, host } = window.location;
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  if (port === '5173') return `ws://${hostname || 'localhost'}:8080`;
  return `${wsProto}//${host}`;
}

export const PartyHub: React.FC<PartyHubProps> = ({
  onExitParty,
  renderSevenWonders,
}) => {
  const initialPartyParam =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('party') || '')
          .toUpperCase()
          .trim()
      : '';

  const [playerName, setPlayerName] = useState(() => getSavedPlayerName('플레이어'));
  const [joinCode, setJoinCode] = useState(initialPartyParam);
  const [serverUrl] = useState(getDefaultWsUrl);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const [myMemberId, setMyMemberId] = useState<string | null>(null);
  const [room, setRoom] = useState<PartyRoomState | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  // Host game picker state
  const [selectedGame, setSelectedGame] = useState<
    'seven' | 'wallgo' | 'hitstay' | 'gradation' | 'worldflags' | 'memorypoker' | 'speedsketch'
  >('hitstay');
  const [wallGoMode, setWallGoMode] = useState<2 | 3>(2);
  const [fillBots, setFillBots] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [lastParticipants, setLastParticipants] = useState<string[]>([]);

  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setRoom(null);
    setMyMemberId(null);
  }, []);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const connectAndSend = useCallback(
    (payload: Record<string, unknown>) => {
      closeSocket();
      setErrorMsg(null);
      setConnecting(true);
      try {
        const ws = new WebSocket(serverUrl);
        wsRef.current = ws;
        ws.onopen = () => {
          ws.send(JSON.stringify(payload));
        };
        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'party_joined') {
            setMyMemberId(msg.memberId);
            setConnecting(false);
          } else if (msg.type === 'party_update') {
            setRoom({
              code: msg.code,
              activeGame: msg.activeGame as PartyGameId,
              participants: msg.participants || [],
              gameState: msg.gameState,
              members: msg.members || [],
            });
            setConnecting(false);
          } else if (msg.type === 'party_state_update') {
            setRoom((prev) => (prev ? { ...prev, gameState: msg.state } : prev));
          } else if (msg.type === 'error') {
            setErrorMsg(msg.message || '파티 룸 연결 오류');
            setConnecting(false);
          }
        };
        ws.onerror = () => {
          setErrorMsg('서버에 연결할 수 없습니다.');
          setConnecting(false);
        };
        ws.onclose = () => {
          setConnecting(false);
        };
      } catch {
        setErrorMsg('웹소켓 연결 실패');
        setConnecting(false);
      }
    },
    [closeSocket, serverUrl]
  );

  const handleCreateParty = () => {
    const clean = playerName.trim() || '방장';
    savePlayerName(clean);
    connectAndSend({ type: 'party_create', playerName: clean });
  };

  const handleJoinParty = () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setErrorMsg('파티 코드를 입력해 주세요.');
      return;
    }
    const clean = playerName.trim() || '게스트';
    savePlayerName(clean);
    connectAndSend({ type: 'party_join', code, playerName: clean });
  };

  const isHost = useMemo(() => {
    if (!room || !myMemberId) return false;
    return room.members.some((m) => m.id === myMemberId && m.isHost);
  }, [room, myMemberId]);

  const maxPlayers =
    selectedGame === 'seven' || selectedGame === 'gradation' || selectedGame === 'memorypoker'
      ? 2
      : selectedGame === 'wallgo'
        ? wallGoMode
        : selectedGame === 'worldflags' || selectedGame === 'speedsketch'
          ? 6
          : 4;
  const minPlayers =
    selectedGame === 'seven' || selectedGame === 'gradation' || selectedGame === 'memorypoker'
      ? 2
      : 2;

  // Keep selectedIds valid when members or maxPlayers change
  useEffect(() => {
    if (!room) return;
    const validIds = new Set(room.members.map((m) => m.id));
    setSelectedIds((prev) => {
      const kept = prev.filter((id) => validIds.has(id)).slice(0, maxPlayers);
      if (kept.length > 0) return kept;
      return room.members.slice(0, maxPlayers).map((m) => m.id);
    });
  }, [room?.members, maxPlayers]);

  const toggleParticipant = (id: string) => {
    if (!isHost) return;
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= maxPlayers) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleRandomPick = () => {
    if (!room || !isHost) return;
    const shuffled = [...room.members].sort(() => Math.random() - 0.5);
    setSelectedIds(shuffled.slice(0, maxPlayers).map((m) => m.id));
  };

  const handleRotateSpectators = () => {
    if (!room || !isHost) return;
    const prevSet = new Set(lastParticipants);
    const spectatorsFirst = [
      ...room.members.filter((m) => !prevSet.has(m.id)),
      ...room.members.filter((m) => prevSet.has(m.id)),
    ];
    setSelectedIds(spectatorsFirst.slice(0, maxPlayers).map((m) => m.id));
  };

  const handleStartSelectedGame = () => {
    if (!room || !isHost || wsRef.current?.readyState !== WebSocket.OPEN) return;
    const chosenMembers = selectedIds
      .map((id) => room.members.find((m) => m.id === id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));

    if (
      (selectedGame === 'seven' ||
        selectedGame === 'gradation' ||
        selectedGame === 'memorypoker') &&
      chosenMembers.length < 2
    ) {
      setErrorMsg('이 게임은 2명의 출전자가 필요합니다.');
      return;
    }
    if (selectedGame === 'wallgo' && chosenMembers.length < 2 && !fillBots) {
      setErrorMsg('벽바둑 2는 최소 2명이 필요합니다.');
      return;
    }
    if (selectedGame === 'hitstay' && chosenMembers.length < 1) {
      setErrorMsg('최소 1명 이상 선택해 주세요.');
      return;
    }

    setErrorMsg(null);
    let initialState: unknown = null;

    if (selectedGame === 'seven') {
      initialState = createInitialGameState({
        mode: 'online',
        aiDifficulty: 'normal',
        p0Name: chosenMembers[0].name,
        p1Name: chosenMembers[1].name,
        firstPlayer: 'random',
      });
    } else if (selectedGame === 'gradation') {
      initialState = createInitialGradationState({
        mode: 'online',
        difficulty: 'normal',
        p0Name: chosenMembers[0].name,
        p1Name: chosenMembers[1].name,
        firstLead: 'random',
      });
    } else if (selectedGame === 'worldflags') {
      initialState = createInitialWorldFlagsState({
        mode: 'online',
        playerNames: chosenMembers.map((m) => m.name),
      });
    } else if (selectedGame === 'memorypoker') {
      initialState = createInitialMemoryPokerState({
        mode: 'online',
        difficulty: 'normal',
        p0Name: chosenMembers[0].name,
        p1Name: chosenMembers[1].name,
      });
    } else if (selectedGame === 'speedsketch') {
      initialState = createInitialSpeedSketchState({
        mode: 'online',
        playerNames: chosenMembers.map((m) => m.name),
      });
    } else if (selectedGame === 'wallgo') {
      const targetCount = wallGoMode;
      const names: string[] = [];
      const aiSeats: number[] = [];
      for (let i = 0; i < targetCount; i++) {
        if (chosenMembers[i]) {
          names.push(chosenMembers[i].name);
        } else {
          names.push(`벽바둑 봇 ${i + 1}`);
          aiSeats.push(i);
        }
      }
      initialState = createInitialWallGoState({
        mode: 'online',
        playerCount: targetCount,
        difficulty: 'normal',
        playerNames: names,
        aiSeats,
      });
    } else {
      const targetCount = Math.max(2, fillBots ? Math.max(chosenMembers.length, 3) : chosenMembers.length);
      const clampedCount = Math.min(4, targetCount);
      const seats: SeatConfig[] = [];
      for (let i = 0; i < clampedCount; i++) {
        if (chosenMembers[i]) {
          seats.push({ name: chosenMembers[i].name, isAI: false });
        } else {
          seats.push({ name: `포커 봇 ${i + 1}`, isAI: true });
        }
      }
      initialState = createInitialHitStayState({
        mode: 'online',
        difficulty: 'normal',
        seats,
        showDeckCounter: true,
      });
    }

    const participantIds = chosenMembers.map((m) => m.id);
    setLastParticipants(participantIds);
    wsRef.current.send(
      JSON.stringify({
        type: 'party_start_game',
        game: selectedGame,
        participants: participantIds,
        state: initialState,
      })
    );
  };

  const handleSyncState = useCallback((nextState: unknown) => {
    setRoom((prev) => (prev ? { ...prev, gameState: nextState } : prev));
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'party_sync_state', state: nextState }));
    }
  }, []);

  const handleReturnToHub = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'party_return_hub' }));
    }
  }, []);

  const copyText = (text: string, kind: 'code' | 'link') => {
    navigator.clipboard?.writeText(text);
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1800);
  };

  // Active embedded game view
  if (room && room.activeGame !== 'hub' && room.gameState) {
    const idx = myMemberId ? room.participants.indexOf(myMemberId) : -1;
    const mySeatIndex = idx >= 0 ? idx : null;
    const spectatorCount = Math.max(0, room.members.length - room.participants.length);

    return (
      <div className="party-active-wrapper">
        <div className="party-live-strip">
          <div className="party-live-left">
            <strong style={{ color: '#fde047' }}>🎉 파티 {room.code}</strong>
            <span style={{ color: '#cbd5e1' }}>
              인원 {room.members.length}명
              {spectatorCount > 0 ? ` (관전 ${spectatorCount}명)` : ''}
            </span>
            {mySeatIndex !== null ? (
              <span className="party-live-badge player">
                <Gamepad2 size={13} /> 플레이어 {mySeatIndex + 1}P
              </span>
            ) : (
              <span className="party-live-badge spectator">
                <Eye size={13} /> 실시간 관전 중
              </span>
            )}
          </div>
          {isHost && (
            <button
              type="button"
              className="party-live-btn"
              onClick={handleReturnToHub}
            >
              <RefreshCw size={13} /> 이 멤버로 다른 게임 하기
            </button>
          )}
        </div>

        {room.activeGame === 'wallgo' && (
          <WallGoApp
            onBackToSevenWonders={handleReturnToHub}
            partyBridge={{
              mySeatIndex,
              isHost,
              syncedState: room.gameState as WallGoState,
              onSyncState: handleSyncState,
              onReturnToHub: handleReturnToHub,
            }}
          />
        )}

        {room.activeGame === 'hitstay' && (
          <HitStayApp
            onBackToSevenWonders={handleReturnToHub}
            partyBridge={{
              mySeatIndex,
              isHost,
              syncedState: room.gameState as HitStayState,
              onSyncState: handleSyncState,
              onReturnToHub: handleReturnToHub,
            }}
          />
        )}

        {room.activeGame === 'gradation' && (
          <GradationApp
            onBackToSevenWonders={handleReturnToHub}
            partyBridge={{
              mySeatIndex,
              isHost,
              syncedState: room.gameState as GradationState,
              onSyncState: handleSyncState,
              onReturnToHub: handleReturnToHub,
            }}
          />
        )}

        {room.activeGame === 'worldflags' && (
          <WorldFlagsApp
            onBackToSevenWonders={handleReturnToHub}
            partyBridge={{
              mySeatIndex,
              isHost,
              syncedState: room.gameState as WorldFlagsState,
              onSyncState: handleSyncState,
              onReturnToHub: handleReturnToHub,
            }}
          />
        )}

        {room.activeGame === 'memorypoker' && (
          <MemoryPokerApp
            onBackToSevenWonders={handleReturnToHub}
            partyBridge={{
              mySeatIndex,
              isHost,
              syncedState: room.gameState as MemoryPokerState,
              onSyncState: handleSyncState,
              onReturnToHub: handleReturnToHub,
            }}
          />
        )}

        {room.activeGame === 'speedsketch' && (
          <SpeedSketchApp
            onBackToSevenWonders={handleReturnToHub}
            partyBridge={{
              mySeatIndex,
              isHost,
              syncedState: room.gameState as SpeedSketchState,
              onSyncState: handleSyncState,
              onReturnToHub: handleReturnToHub,
            }}
          />
        )}

        {room.activeGame === 'seven' &&
          renderSevenWonders({
            mySeatIndex,
            isHost,
            syncedState: room.gameState as GameState,
            onSyncState: handleSyncState,
            onReturnToHub: handleReturnToHub,
          })}
      </div>
    );
  }

  // Party Entry or Hub
  return (
    <div className="party-screen">
      <div className="party-topbar">
        <button
          type="button"
          className="party-back-btn"
          onClick={() => {
            closeSocket();
            onExitParty();
          }}
        >
          <ArrowLeft size={15} /> 메인 로비로
        </button>
        {room && (
          <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
            연결됨 · {room.members.length}명 대기 중
          </span>
        )}
      </div>

      <div className="party-card">
        <div className="game-lobby-banner-wrap">
          <img src="/art/party_hero.jpg" alt="통합 파티 룸" className="game-lobby-banner-img" />
          <div className="game-lobby-banner-scrim" />
          <div className="game-lobby-emblem">
            <Sparkles size={14} /> PARTY LOUNGE · 6종 보드게임 통합 허브
          </div>
        </div>
        {!room ? (
          <>
            <div className="party-hero">
              <div className="party-badge">
                <Sparkles size={13} /> 통합 파티 룸 (최대 6명 · 실시간 관전 지원)
              </div>
              <h1>이 멤버 그대로, 모든 게임을 한 방에서</h1>
              <p>
                방 코드 하나로 친구들과 모여 세븐 원더스 듀얼, 벽바둑 2, 힛 &amp; 스테이를
                자유롭게 오가세요.
                <br />
                3~4인 게임에서 2인 게임으로 바꿀 때는 출전자를 고르고, 나머지 친구는 실시간으로 관전합니다.
              </p>
            </div>

            <div className="party-input-group" style={{ maxWidth: 360, margin: '0 auto 12px' }}>
              <label>내 닉네임</label>
              <input
                className="party-input"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="닉네임을 입력하세요"
                maxLength={14}
              />
            </div>

            <div className="party-form-grid">
              <div className="party-panel">
                <h3>
                  <Crown size={17} color="#facc15" /> 새 파티 만들기
                </h3>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#94a3b8' }}>
                  방장이 되어 친구들을 초대하고, 원하는 게임과 출전자를 선택합니다.
                </p>
                <button
                  type="button"
                  className="party-btn-primary"
                  onClick={handleCreateParty}
                  disabled={connecting}
                  style={{ marginTop: 'auto' }}
                >
                  <Users size={16} /> {connecting ? '연결 중...' : '파티 룸 만들기'}
                </button>
              </div>

              <div className="party-panel">
                <h3>
                  <Gamepad2 size={17} color="#38bdf8" /> 파티 코드로 참가
                </h3>
                <div className="party-input-group">
                  <label>파티 코드 (4자리)</label>
                  <input
                    className="party-input"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="예: AB12"
                    maxLength={6}
                  />
                </div>
                <button
                  type="button"
                  className="party-btn-secondary"
                  onClick={handleJoinParty}
                  disabled={connecting}
                >
                  <Play size={15} /> {connecting ? '입장 중...' : '파티 참가하기'}
                </button>
              </div>
            </div>

            {errorMsg && <div className="party-error">{errorMsg}</div>}
          </>
        ) : (
          <>
            <div className="party-hub-header">
              <div className="party-code-box">
                <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: 700 }}>
                  파티 코드
                </span>
                <span className="party-code-pill">{room.code}</span>
                <button
                  type="button"
                  className="party-btn-secondary"
                  onClick={() => copyText(room.code, 'code')}
                >
                  {copied === 'code' ? <Check size={14} /> : <Copy size={14} />}
                  {copied === 'code' ? '복사됨' : '코드 복사'}
                </button>
                <button
                  type="button"
                  className="party-btn-secondary"
                  onClick={() =>
                    copyText(`${window.location.origin}/?party=${room.code}`, 'link')
                  }
                >
                  {copied === 'link' ? <Check size={14} /> : <Link2 size={14} />}
                  {copied === 'link' ? '링크 복사됨' : '초대 링크'}
                </button>
              </div>
            </div>

            <div className="party-section-title">
              <span>
                파티 멤버 ({room.members.length}명) —{' '}
                {isHost
                  ? `출전자 클릭 선택 (최대 ${maxPlayers}명, 미선택은 자동 관전)`
                  : '방장이 게임과 출전자를 선택 중입니다'}
              </span>
              {isHost && room.members.length > maxPlayers && (
                <div className="party-quick-actions">
                  <button
                    type="button"
                    className="party-btn-secondary"
                    onClick={handleRandomPick}
                    style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                  >
                    <Shuffle size={12} /> 랜덤 추첨
                  </button>
                  {lastParticipants.length > 0 && (
                    <button
                      type="button"
                      className="party-btn-secondary"
                      onClick={handleRotateSpectators}
                      style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                    >
                      <RefreshCw size={12} /> 관전자 교대
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="party-members-grid">
              {room.members.map((m) => {
                const isSelected = selectedIds.includes(m.id);
                const seatNum = selectedIds.indexOf(m.id) + 1;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`party-member-chip ${isHost ? 'selectable' : ''} ${
                      isSelected ? 'selected' : 'spectator'
                    }`}
                    onClick={() => toggleParticipant(m.id)}
                    disabled={!isHost}
                  >
                    <span className={`party-dot ${m.connected ? '' : 'offline'}`} />
                    {m.isHost && <Crown size={13} color="#facc15" />}
                    <span>
                      {m.name}
                      {m.id === myMemberId ? ' (나)' : ''}
                    </span>
                    {isHost && (
                      <span className={`party-role-tag ${isSelected ? 'player' : 'spec'}`}>
                        {isSelected ? `출전 ${seatNum}P` : '👁️ 관전'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {isHost ? (
              <>
                <div className="party-section-title">
                  <span>플레이할 게임 선택</span>
                </div>
                <div className="party-games-grid">
                  <button
                    type="button"
                    className={`party-game-card ${selectedGame === 'seven' ? 'active' : ''}`}
                    onClick={() => setSelectedGame('seven')}
                  >
                    <img src="/art/party_hero.jpg" alt="" className="party-game-thumb" />
                    <div className="party-game-body">
                      <div className="party-game-card-title">
                        <Landmark size={16} color="#facc15" /> 세븐 원더스 듀얼
                      </div>
                      <div className="party-game-card-meta">2인 전략 대결 · 나머지 관전</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`party-game-card ${selectedGame === 'wallgo' ? 'active' : ''}`}
                    onClick={() => setSelectedGame('wallgo')}
                  >
                    <img src="/assets/wallgo/wg-lobby-hero.jpg" alt="" className="party-game-thumb" />
                    <div className="party-game-body">
                      <div className="party-game-card-title">
                        <Grid3X3 size={16} color="#38bdf8" /> 벽바둑 2
                      </div>
                      <div className="party-game-card-meta">2인/3인전 · 봇 채우기 가능</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`party-game-card ${selectedGame === 'hitstay' ? 'active' : ''}`}
                    onClick={() => setSelectedGame('hitstay')}
                  >
                    <img src="/art/memorypoker_hero.jpg" alt="" className="party-game-thumb" />
                    <div className="party-game-body">
                      <div className="party-game-card-title">
                        <Dices size={16} color="#f87171" /> 힛 &amp; 스테이
                      </div>
                      <div className="party-game-card-meta">2~4인 생존 포커 · 봇 채우기 가능</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`party-game-card ${selectedGame === 'gradation' ? 'active' : ''}`}
                    onClick={() => setSelectedGame('gradation')}
                  >
                    <img src="/art/gradation_hero.jpg" alt="" className="party-game-thumb" />
                    <div className="party-game-body">
                      <div className="party-game-card-title">
                        <Sparkles size={16} color="#e2e8f0" /> 그라데이션
                      </div>
                      <div className="party-game-card-meta">2인 숫자·색깔 추리 · 나머지 관전</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`party-game-card ${selectedGame === 'worldflags' ? 'active' : ''}`}
                    onClick={() => setSelectedGame('worldflags')}
                  >
                    <img src="/art/worldflags_hero.jpg" alt="" className="party-game-thumb" />
                    <div className="party-game-body">
                      <div className="party-game-card-title">
                        <Flag size={16} color="#38bdf8" /> 만국기
                      </div>
                      <div className="party-game-card-meta">최대 6인 동시 출전 · 195개국 암기</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`party-game-card ${selectedGame === 'memorypoker' ? 'active' : ''}`}
                    onClick={() => setSelectedGame('memorypoker')}
                  >
                    <img src="/art/memorypoker_hero.jpg" alt="" className="party-game-thumb" />
                    <div className="party-game-body">
                      <div className="party-game-card-title">
                        <Gamepad2 size={16} color="#34d399" /> 기억 포커
                      </div>
                      <div className="party-game-card-meta">2인 5판 3선승 · 나머지 관전</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`party-game-card ${selectedGame === 'speedsketch' ? 'active' : ''}`}
                    onClick={() => setSelectedGame('speedsketch')}
                  >
                    <img src="/art/speedsketch_hero.jpg" alt="" className="party-game-thumb" />
                    <div className="party-game-body">
                      <div className="party-game-card-title">
                        <Sparkles size={16} color="#38bdf8" /> 스피드 스케치
                      </div>
                      <div className="party-game-card-meta">최대 6인 동시 출전 · AI 그림 맞히기</div>
                    </div>
                  </button>
                </div>

                {(selectedGame === 'wallgo' || selectedGame === 'hitstay') && (
                  <div className="party-options-row">
                    {selectedGame === 'wallgo' && (
                      <>
                        <span style={{ fontSize: '0.82rem', color: '#cbd5e1', fontWeight: 700 }}>
                          인원 모드:
                        </span>
                        <button
                          type="button"
                          className={`party-btn-secondary ${wallGoMode === 2 ? 'active' : ''}`}
                          style={
                            wallGoMode === 2
                              ? { borderColor: '#facc15', color: '#fde047' }
                              : undefined
                          }
                          onClick={() => setWallGoMode(2)}
                        >
                          2인전
                        </button>
                        <button
                          type="button"
                          className={`party-btn-secondary ${wallGoMode === 3 ? 'active' : ''}`}
                          style={
                            wallGoMode === 3
                              ? { borderColor: '#facc15', color: '#fde047' }
                              : undefined
                          }
                          onClick={() => setWallGoMode(3)}
                        >
                          3인전
                        </button>
                      </>
                    )}
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.84rem',
                        color: '#cbd5e1',
                        cursor: 'pointer',
                        marginLeft: 'auto',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={fillBots}
                        onChange={(e) => setFillBots(e.target.checked)}
                      />
                      부족한 자리 AI 봇으로 채우기
                    </label>
                  </div>
                )}

                {errorMsg && <div className="party-error">{errorMsg}</div>}

                <button
                  type="button"
                  className="party-btn-primary"
                  style={{ width: '100%', padding: '14px', fontSize: '1.02rem' }}
                  onClick={handleStartSelectedGame}
                  disabled={
                    selectedGame === 'seven' ||
                    selectedGame === 'gradation' ||
                    selectedGame === 'memorypoker'
                      ? selectedIds.length < minPlayers
                      : selectedIds.length < 1
                  }
                >
                  <Play size={18} />
                  {selectedGame === 'seven'
                    ? `세븐 원더스 듀얼 시작 (${selectedIds.length}명 출전)`
                    : selectedGame === 'gradation'
                      ? `그라데이션 시작 (${selectedIds.length}명 출전)`
                      : selectedGame === 'memorypoker'
                        ? `기억 포커 시작 (${selectedIds.length}명 출전)`
                        : selectedGame === 'speedsketch'
                          ? `스피드 스케치 시작 (${selectedIds.length}명 전원 출전)`
                          : selectedGame === 'worldflags'
                          ? `만국기 시작 (${selectedIds.length}명 전원 출전)`
                          : selectedGame === 'wallgo'
                            ? `벽바둑 2 (${wallGoMode}인전) 시작 (${selectedIds.length}명 출전)`
                            : `힛 & 스테이 시작 (${selectedIds.length}명 출전)`}
                </button>
              </>
            ) : (
              <div
                style={{
                  textAlign: 'center',
                  padding: '20px 14px',
                  background: 'rgba(30, 41, 59, 0.5)',
                  borderRadius: 14,
                  color: '#cbd5e1',
                  fontSize: '0.92rem',
                }}
              >
                방장이 게임을 시작하면 자동으로 입장합니다. 잠시만 기다려 주세요!
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
