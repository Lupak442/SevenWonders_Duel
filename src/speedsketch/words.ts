export const SKETCH_WORDS_KO: readonly string[] = [
  '고양이 (Cat)', '강아지 (Dog)', '토끼 (Rabbit)', '펭귄 (Penguin)', '문어 (Octopus)',
  '나비 (Butterfly)', '물고기 (Fish)', '오리 (Duck)', '코끼리 (Elephant)', '기린 (Giraffe)',
  '피자 (Pizza)', '햄버거 (Hamburger)', '아이스크림 (Ice Cream)', '케이크 (Cake)', '사과 (Apple)',
  '바나나 (Banana)', '수박 (Watermelon)', '도넛 (Donut)', '커피잔 (Coffee Cup)', '포도 (Grapes)',
  '자동차 (Car)', '자전거 (Bicycle)', '비행기 (Airplane)', '로켓 (Rocket)', '배 (Ship)',
  '기차 (Train)', '헬리콥터 (Helicopter)', '열기구 (Hot Air Balloon)',
  '우산 (Umbrella)', '안경 (Glasses)', '왕관 (Crown)', '시계 (Clock)', '카메라 (Camera)',
  '열쇠 (Key)', '가위 (Scissors)', '연필 (Pencil)', '책 (Book)', '전구 (Light Bulb)',
  '기타 (Guitar)', '피아노 (Piano)', '마이크 (Microphone)', '헤드폰 (Headphones)',
  '축구공 (Soccer Ball)', '농구공 (Basketball)', '트로피 (Trophy)', '선물상자 (Gift Box)',
  '집 (House)', '성 (Castle)', '에펠탑 (Eiffel Tower)', '다리 (Bridge)', '텐트 (Tent)',
  '등대 (Lighthouse)', '풍차 (Windmill)',
  '태양 (Sun)', '달 (Moon)', '별 (Star)', '구름 (Cloud)', '번개 (Lightning)',
  '무지개 (Rainbow)', '눈사람 (Snowman)', '선인장 (Cactus)', '나무 (Tree)', '꽃 (Flower)', '산 (Mountain)',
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
