export const SKETCH_WORDS_KO: readonly string[] = [
  '고양이', '강아지', '토끼', '펭귄', '문어', '나비', '물고기', '오리', '코끼리', '기린',
  '피자', '햄버거', '아이스크림', '케이크', '사과', '바나나', '수박', '도넛', '커피잔', '포도',
  '자동차', '자전거', '비행기', '로켓', '배', '기차', '헬리콥터', '열기구',
  '우산', '안경', '왕관', '시계', '카메라', '열쇠', '가위', '연필', '책', '전구',
  '기타', '피아노', '마이크', '헤드폰', '축구공', '농구공', '트로피', '선물상자',
  '집', '성', '에펠탑', '다리', '텐트', '등대', '풍차',
  '태양', '달', '별', '구름', '번개', '무지개', '눈사람', '선인장', '나무', '꽃', '산',
] as const;

export function pickRoundPrompts(count = 5): { target: string; candidates: string[] }[] {
  const pool = [...SKETCH_WORDS_KO];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const targets = pool.slice(0, count);
  return targets.map((target) => {
    const others = SKETCH_WORDS_KO.filter((w) => w !== target);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    const candidates = [target, ...others.slice(0, 15)];
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    return { target, candidates };
  });
}
