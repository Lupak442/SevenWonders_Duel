import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Eraser,
  Pencil,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Undo2,
} from 'lucide-react';
import { GameSwitcherBar, NavGameId } from '../components/GameSwitcherBar';
import { PartyBridge } from '../party/types';
import { getSavedPlayerName, savePlayerName } from '../utils/playerName';
import {
  advanceSketchRound,
  createInitialSpeedSketchState,
  finalizeSketchRoundTimeout,
  recordSketchRoundResult,
  ROUND_LIMIT_MS,
  TOTAL_SKETCH_ROUNDS,
} from './engine';
import { SketchGuess, SpeedSketchState } from './types';
import './speedsketch.css';

interface SpeedSketchAppProps {
  onBackToSevenWonders: () => void;
  onNavigateGame?: (game: NavGameId) => void;
  partyBridge?: PartyBridge<SpeedSketchState>;
}

function getApiBase(): string {
  if (typeof window === 'undefined') return '';
  if (window.location.port === '5173') {
    return `http://${window.location.hostname || 'localhost'}:8080`;
  }
  return '';
}

type StrokePoint = { x: number; y: number };

export const SpeedSketchApp: React.FC<SpeedSketchAppProps> = ({
  onBackToSevenWonders,
  onNavigateGame,
  partyBridge,
}) => {
  const [state, setState] = useState<SpeedSketchState | null>(
    partyBridge ? partyBridge.syncedState : null
  );
  const [playerName, setPlayerName] = useState(() => getSavedPlayerName('플레이어 1'));

  // Canvas & drawing state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<StrokePoint[][]>([]);
  const isDrawingRef = useRef(false);
  const hasNewInkRef = useRef(false);
  const guessingRef = useRef(false);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const localPhaseStartRef = useRef<number>(Date.now());
  const lastPhaseKeyRef = useRef<string>('');
  const [guesses, setGuesses] = useState<SketchGuess[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (!partyBridge) return;
    setState(partyBridge.syncedState);
  }, [partyBridge?.syncedState]);

  const applyAndSync = useCallback(
    (updater: (prev: SpeedSketchState) => SpeedSketchState) => {
      setState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        if (partyBridge) {
          partyBridge.onSyncState(next);
        }
        return next;
      });
    },
    [partyBridge]
  );

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of strokesRef.current) {
      if (stroke.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i].x, stroke[i].y);
      }
      ctx.stroke();
    }
  }, []);

  const clearCanvas = useCallback(() => {
    strokesRef.current = [];
    hasNewInkRef.current = false;
    setGuesses([]);
    redrawCanvas();
  }, [redrawCanvas]);

  const undoStroke = () => {
    strokesRef.current.pop();
    hasNewInkRef.current = strokesRef.current.length > 0;
    redrawCanvas();
  };

  // Reset canvas & local clock on new round
  useEffect(() => {
    if (!state) return;
    const key = `${state.roundIndex}-${state.phase}`;
    if (key !== lastPhaseKeyRef.current) {
      lastPhaseKeyRef.current = key;
      localPhaseStartRef.current = Date.now();
      setNowMs(Date.now());
      if (state.phase === 'playing') {
        clearCanvas();
        setAiError(null);
      }
    }
  }, [state?.roundIndex, state?.phase, clearCanvas]);

  const mySeat = partyBridge ? partyBridge.mySeatIndex : 0;
  const isHostController = partyBridge ? partyBridge.isHost : true;
  const myResult =
    state && mySeat !== null ? state.players[mySeat]?.roundResults[state.roundIndex] : undefined;

  // Countdown timer
  useEffect(() => {
    if (!state || state.phase !== 'playing') return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const elapsed = now - localPhaseStartRef.current;
      if (isHostController && elapsed >= ROUND_LIMIT_MS) {
        applyAndSync((prev) =>
          prev.phase === 'playing' ? finalizeSketchRoundTimeout(prev, now) : prev
        );
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [state, isHostController, applyAndSync]);

  // Periodic AI recognition loop (throttled every 1.4s while drawing to save free-tier quota)
  useEffect(() => {
    if (!state || state.phase !== 'playing' || mySeat === null || myResult) return;
    const prompt = state.prompts[state.roundIndex];
    if (!prompt) return;

    const id = window.setInterval(async () => {
      if (!hasNewInkRef.current || guessingRef.current || !canvasRef.current) return;
      hasNewInkRef.current = false;
      guessingRef.current = true;
      try {
        const imageBase64 = canvasRef.current.toDataURL('image/png');
        const res = await fetch(`${getApiBase()}/api/sketch/guess`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            candidates: prompt.candidates,
            targetWord: prompt.target,
          }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          setAiError(data.error || 'AI 추론 오류');
        } else {
          setAiError(null);
          setGuesses(data.guesses || []);
          if (data.matched) {
            const elapsed = Date.now() - localPhaseStartRef.current;
            applyAndSync((prev) =>
              recordSketchRoundResult(prev, mySeat, true, elapsed, Date.now())
            );
          }
        }
      } catch {
        setAiError('서버와 연결할 수 없습니다.');
      } finally {
        guessingRef.current = false;
      }
    }, 1400);

    return () => window.clearInterval(id);
  }, [state, mySeat, myResult, applyAndSync]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!state || state.phase !== 'playing' || mySeat === null || myResult) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasPoint(e);
    strokesRef.current.push([pt]);
    hasNewInkRef.current = true;
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const pt = getCanvasPoint(e);
    const current = strokesRef.current[strokesRef.current.length - 1];
    if (current) {
      current.push(pt);
      hasNewInkRef.current = true;
      redrawCanvas();
    }
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const ranked = useMemo(() => {
    if (!state) return [];
    return [...state.players].sort((a, b) => b.totalScore - a.totalScore);
  }, [state]);

  // ======================== LOBBY VIEW ========================
  if (!state) {
    return (
      <div className="ss-screen">
        {onNavigateGame ? (
          <GameSwitcherBar currentGame="speedsketch" onNavigate={onNavigateGame} />
        ) : (
          <div style={{ width: '100%', maxWidth: 760, marginBottom: 12 }}>
            <button type="button" className="ss-btn-secondary" onClick={onBackToSevenWonders}>
              <ArrowLeft size={14} /> 메인 로비로
            </button>
          </div>
        )}

        <div className="ss-card">
          <div className="game-lobby-banner-wrap">
            <img
              src="/art/speedsketch_hero.jpg"
              alt="스피드 스케치"
              className="game-lobby-banner-img"
            />
            <div className="game-lobby-banner-scrim" />
            <div className="game-lobby-emblem">
              <Pencil size={14} /> SPEED SKETCH · Gemini AI 실시간 그림 맞히기
            </div>
          </div>

          <div className="ss-hero">
            <h1>스피드 스케치 (SPEED SKETCH)</h1>
            <p>
              20초 안에 제시어를 그리면 Gemini AI가 실시간으로 그림을 맞힙니다!
              <br />
              총 5라운드 · 빠르게 맞힐수록 높은 점수를 획득하며, 파티 룸에서 최대 6인 동시 대결도 가능합니다.
            </p>
          </div>

          <div style={{ maxWidth: 380, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                내 닉네임 (자동 저장됨)
              </label>
              <input
                className="mp-input"
                value={playerName}
                onChange={(e) => {
                  setPlayerName(e.target.value);
                  savePlayerName(e.target.value);
                }}
                maxLength={14}
              />
            </div>

            <button
              type="button"
              className="ss-btn-primary"
              onClick={() => {
                savePlayerName(playerName);
                setState(
                  createInitialSpeedSketchState({
                    mode: 'solo',
                    playerNames: [playerName.trim() || '플레이어 1'],
                  })
                );
              }}
            >
              <Play size={16} /> 솔로 타임어택 시작 (5라운드)
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ======================== ACTIVE GAME VIEW ========================
  const prompt = state.prompts[state.roundIndex];
  const elapsed = Math.max(0, nowMs - localPhaseStartRef.current);
  const leftSec = Math.max(0, Math.ceil((ROUND_LIMIT_MS - elapsed) / 1000));

  return (
    <div className="ss-screen">
      {!partyBridge && (
        <div style={{ width: '100%', maxWidth: 760, marginBottom: 10 }}>
          <button type="button" className="ss-btn-secondary" onClick={() => setState(null)}>
            <ArrowLeft size={14} /> 스피드 스케치 로비
          </button>
        </div>
      )}

      <div className="ss-card">
        <div className="ss-hud">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} color="#38bdf8" />
            <strong>
              라운드 {state.roundIndex + 1} / {TOTAL_SKETCH_ROUNDS}
            </strong>
            <span style={{ color: '#fde047', fontWeight: 800 }}>
              {mySeat !== null ? `${state.players[mySeat]?.totalScore ?? 0}점` : '관전 중'}
            </span>
          </div>
          {state.phase === 'playing' && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontWeight: 900,
                fontSize: '1.1rem',
                color: leftSec <= 5 ? '#f87171' : '#fde047',
              }}
            >
              <Clock size={16} /> {leftSec}초
            </div>
          )}
        </div>

        {state.phase === 'playing' && prompt && (
          <>
            <div className="ss-prompt-banner">
              <div style={{ fontSize: '0.78rem', color: '#cbd5e1', fontWeight: 700 }}>
                제시어를 20초 안에 그려 주세요!
              </div>
              <div className="ss-prompt-word">「 {prompt.target} 」</div>
            </div>

            <div className={`ss-ai-bubble ${myResult?.solved ? 'solved' : ''}`}>
              {myResult?.solved ? (
                <>
                  🎉 정답! AI가 {(myResult.timeMs / 1000).toFixed(1)}초 만에 「{prompt.target}」을(를) 맞혔습니다! (+{myResult.points}점)
                </>
              ) : aiError ? (
                <span style={{ color: '#fca5a5' }}>⚠️ {aiError}</span>
              ) : guesses.length > 0 ? (
                <>
                  <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                    🤖 AI 실시간 Top 3 인식률 (1순위 45% 이상 시 정답!)
                  </div>
                  <div className="ss-guess-bars">
                    {guesses.slice(0, 3).map((g, i) => {
                      const pct = Math.round(g.confidence * 100);
                      const isTarget =
                        g.word.split('(')[0].trim() === prompt.target.split('(')[0].trim();
                      return (
                        <div key={`${g.word}-${i}`} className="ss-guess-row">
                          <span className={`ss-guess-word ${isTarget ? 'is-target' : ''}`}>
                            {i + 1}. {g.word.split('(')[0].trim()}
                          </span>
                          <div className="ss-guess-track">
                            <div
                              className={`ss-guess-fill ${isTarget ? 'is-target' : ''}`}
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                          <span className="ss-guess-pct">{pct}%</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                '🎨 아래 흰 캔버스에 그림을 그리면 AI가 실시간 Top 3 확률을 보여줍니다!'
              )}
            </div>

            <div className="ss-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={480}
                height={360}
                className="ss-canvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
              />
            </div>

            <div className="ss-tools-row">
              <button type="button" className="ss-btn-secondary" onClick={undoStroke}>
                <Undo2 size={14} /> 되돌리기
              </button>
              <button type="button" className="ss-btn-secondary" onClick={clearCanvas}>
                <Eraser size={14} /> 전체 지우기
              </button>
            </div>
          </>
        )}

        {state.phase === 'round_end' && prompt && (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <h2 style={{ margin: '0 0 8px', color: '#fde047' }}>
              라운드 {state.roundIndex + 1} 종료 — 제시어: 「{prompt.target}」
            </h2>
            <table className="wf-table" style={{ marginBottom: 16 }}>
              <thead>
                <tr>
                  <th>플레이어</th>
                  <th>결과</th>
                  <th>누적 점수</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((p) => {
                  const r = p.roundResults[state.roundIndex];
                  return (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 700 }}>{p.name}</td>
                      <td>
                        {r?.solved
                          ? `✅ ${(r.timeMs / 1000).toFixed(1)}초 (+${r.points}점)`
                          : '❌ 시간 초과 (0점)'}
                      </td>
                      <td style={{ color: '#fde047', fontWeight: 800 }}>{p.totalScore}점</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {isHostController && (
              <button
                type="button"
                className="ss-btn-primary"
                onClick={() => applyAndSync((prev) => advanceSketchRound(prev, Date.now()))}
              >
                {state.roundIndex + 1 >= TOTAL_SKETCH_ROUNDS ? '최종 결과 보기' : '다음 라운드 시작'}
              </button>
            )}
          </div>
        )}

        {state.phase === 'game_over' && (
          <div style={{ textAlign: 'center', padding: '18px 0' }}>
            <Trophy size={40} color="#facc15" style={{ marginBottom: 8 }} />
            <h2 style={{ margin: '0 0 8px' }}>
              🏆 최종 우승: {ranked[0]?.name} ({ranked[0]?.totalScore}점)
            </h2>
            <table className="wf-table" style={{ marginBottom: 18 }}>
              <thead>
                <tr>
                  <th>순위</th>
                  <th>플레이어</th>
                  <th>성공</th>
                  <th>총점</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((p, idx) => (
                  <tr key={p.id}>
                    <td style={{ fontWeight: 900 }}>{idx + 1}위</td>
                    <td style={{ fontWeight: 700 }}>{p.name}</td>
                    <td>
                      {p.solvedCount} / {TOTAL_SKETCH_ROUNDS}
                    </td>
                    <td style={{ color: '#fde047', fontWeight: 900 }}>{p.totalScore}점</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              {isHostController && (
                <button
                  type="button"
                  className="ss-btn-primary"
                  onClick={() =>
                    applyAndSync((prev) =>
                      createInitialSpeedSketchState({
                        mode: prev.mode,
                        playerNames: prev.players.map((p) => p.name),
                      })
                    )
                  }
                >
                  <RotateCcw size={15} /> 다시 하기
                </button>
              )}
              {partyBridge && partyBridge.isHost && (
                <button
                  type="button"
                  className="ss-btn-secondary"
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
