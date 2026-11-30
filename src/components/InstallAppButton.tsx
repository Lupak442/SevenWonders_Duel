import React, { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const InstallAppButton: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
    } else {
      setShowGuide(true);
    }
  };

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isKakao = /KAKAOTALK/i.test(ua);

  return (
    <>
      <button
        type="button"
        className="game-switch-pill"
        style={{
          borderColor: 'rgba(56, 189, 248, 0.55)',
          background: 'rgba(14, 165, 233, 0.16)',
          color: '#bae6fd',
        }}
        onClick={handleClick}
      >
        <Download size={14} />
        <span>📲 바로가기 설치</span>
      </button>

      {showGuide && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(0, 0, 0, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setShowGuide(false)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 420,
              background: '#0f172a',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              borderRadius: 18,
              padding: 20,
              color: '#f8fafc',
              boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <strong style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '1.02rem' }}>
                <Smartphone size={18} color="#38bdf8" /> 바탕화면 / 홈 화면에 바로가기 추가
              </strong>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {isKakao && (
              <div
                style={{
                  background: 'rgba(234, 179, 8, 0.16)',
                  border: '1px solid rgba(250, 204, 21, 0.45)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  fontSize: '0.84rem',
                  color: '#fef08a',
                  marginBottom: 12,
                }}
              >
                ⚠️ 카카오톡 내부 브라우저에서는 바로가기 설치가 제한됩니다.
                <br />
                우측 하단/상단 <strong>⋮ (메뉴) → 다른 브라우저로 열기 (Chrome / Safari)</strong>를 먼저 눌러 주세요!
              </div>
            )}

            <div style={{ fontSize: '0.88rem', lineHeight: 1.65, color: '#cbd5e1' }}>
              {isIOS ? (
                <ol style={{ paddingLeft: 18, margin: 0 }}>
                  <li>
                    Safari 하단 가운데 <strong>공유 버튼 (⬆️)</strong> 탭
                  </li>
                  <li>
                    아래로 내려서 <strong>「홈 화면에 추가」</strong> 선택 → <strong>추가</strong>
                  </li>
                </ol>
              ) : (
                <ul style={{ paddingLeft: 18, margin: 0 }}>
                  <li style={{ marginBottom: 6 }}>
                    <strong>PC (Chrome / Edge)</strong>: 주소창 오른쪽 끝{' '}
                    <strong>설치 아이콘 (⬇️)</strong> 클릭 → 바탕화면에 앱 아이콘 생성!
                  </li>
                  <li style={{ marginBottom: 6 }}>
                    <strong>안드로이드 (Chrome)</strong>: 우측 상단 <strong>⋮ → 앱 설치 / 홈 화면에 추가</strong>
                  </li>
                  <li>
                    <strong>아이폰 (Safari)</strong>: 하단 <strong>공유 (⬆️) → 홈 화면에 추가</strong>
                  </li>
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              style={{
                marginTop: 16,
                width: '100%',
                padding: '10px',
                borderRadius: 10,
                border: 'none',
                background: '#38bdf8',
                color: '#082f49',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              확인
            </button>
          </div>
        </div>
      )}
    </>
  );
};
