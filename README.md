# ❄️ 코지 제설차 (Cozy Snow Plow)

> **Google AI Studio · Gemini API + Three.js**로 만든 무료 3D 힐링 제설 게임
> 눈에 파묻힌 작은 행성을 제설차로 한 바퀴 돌며 눈을 치우세요. 주민 집 앞을 뚫어 주고 선물을 모으면, 눈을 다시 쏟아붓는 보스 '눈사람 왕'이 나타납니다. 행성·주민·보스는 Gemini가 만들고, 끝나면 행성 신문 기사가 나옵니다.

**🔗 바로 플레이:** https://djai32521.github.io/Cozy_Snow_Plow/
**🧪 데모 모드(API 키 없이 모든 AI 기능 체험):** https://djai32521.github.io/Cozy_Snow_Plow/?demo

![코지 제설차 게임 화면](docs/game_ko.png)

## 주요 기능

| 기능 | 설명 |
|---|---|
| 🪐 작은 구형 행성 | Three.js 구체 위를 달리는 제설차. 카메라가 항상 행성 표면을 따라 돌아서 "어린 왕자" 같은 작은 별 느낌 |
| ❄️ 진짜로 치워지는 눈 | 눈 상태를 128×64 격자 + 캔버스 텍스처로 관리하고 **변위 맵(displacement)**으로 눈 두께를 표현 → 지나간 자리가 실제로 파여요 |
| 🏠 주민 퀘스트 | 집 앞 원형 구역을 86% 이상 치우면 주민이 감사 인사. 9개의 선물 상자 수집 |
| 👑 보스전 | 행성 50%를 치우면 눈사람 왕 등장 → 빨간 원으로 예고 후 점프 내려찍기(눈 폭탄). 착지 후 어지러운 3초 동안 핵을 들이받으면 타격 |
| 🤖 AI 행성 생성 | 테마를 적으면 Gemini가 행성 이름·날씨·주민 4명(부탁/감사 대사)·보스(이름·대사·체력·내려찍기 주기·속도)를 **구조화 출력(JSON)**으로 생성 → 눈 내리는 속도, 보스 난이도에 그대로 반영 |
| 📰 AI 행성 신문 | 플레이 기록(시간·제설률·집·선물·보스 타격)으로 Gemini가 동네 신문 기사 작성 |
| 🕹️ 조작 | 키보드(방향키·WASD, Space 부스트) / 터치(화면 버튼) |
| 🔊 효과음 | 음원 파일 없이 WebAudio로 합성 |
| 🌐 한국어 / English | 기본 한국어, 상단 버튼으로 전환 (`?lang=en`) |
| 🔒 개인정보 | 서버 없음. API 키는 브라우저 localStorage에만 저장 |

## 사용 방법

1. 키 없이도 기본 행성 '모카별'에서 **🚜 제설 출동**.
2. AI 기능을 쓰려면 [Google AI Studio](https://aistudio.google.com/apikey)에서 **Get API key → Create API key**로 무료 키를 발급합니다.
3. 오른쪽 위 **API 키** 버튼에 붙여넣고 모델을 고릅니다. (기본 `gemini-4-neon` · 최고 성능 `gemini-4-carbon` · 가벼운 `gemini-helium` · 직접 입력)
4. 테마를 적고 **✨ AI로 행성 만들기** → 플레이 → 끝나면 **기사 받기**.

## 핵심 코드 — 구면 위의 눈 지우기

```js
// 격자 셀마다 단위벡터를 미리 계산해 두고, 블레이드 위치와 각도로 판정
function paint(u, r, add) {
  const ca = Math.cos(r / RAD);
  for (let k = 0; k < cellV.length; k++) if (cellV[k].dot(u) > ca) snow[k] = add ? 1 : 0;
  // 같은 영역을 등장방형(equirectangular) 텍스처에도 칠함 → 색상 맵 + 변위 맵 동시 갱신
  const { px, py, th } = toUV(u);
  SC.globalCompositeOperation = add ? "source-over" : "destination-out";
  SC.ellipse(px, py, rx / Math.max(Math.sin(th), 0.08), ry, 0, 0, Math.PI * 2);
}
// 제설률은 위도별 면적(sinθ) 가중 평균
```

## 로컬 실행

빌드 과정이 없는 순수 HTML/CSS/JS 앱입니다. ES 모듈을 쓰므로 `file://`로 열지 말고 로컬 서버로 실행하세요.

```bash
git clone https://github.com/djai32521/Cozy_Snow_Plow.git
cd Cozy_Snow_Plow
npx serve .        # 또는 python -m http.server 8080
```

## 파일 구조

```
index.html   화면 구조 + SEO 메타태그 + JSON-LD + three.js importmap(0.160.0 고정)
app.js       Three.js 행성·제설차·집·나무·보스, 눈 격자/텍스처, 보스 AI, Gemini(행성 생성·신문)
core.js      공통: 한/영 문구, Gemini REST 호출, API 키 대화상자(모델 선택), WebAudio 효과음
i18n.js      한국어/영어 문구 + 기본 행성 + 데모 데이터
styles.css   포근한 겨울 스타일 (반응형, 모바일 터치 버튼)
```

## 시리즈: AI Studio 게임 31선

7번째 게임입니다. 전체 목록과 다른 게임은 블로그와 [GitHub 프로필](https://github.com/djai32521)에서 확인하세요.

## 라이선스

MIT

---

### English

**Cozy Snow Plow** — a free, relaxing 3D snow-plow game built with Google AI Studio (Gemini API) and Three.js. Drive around a tiny spherical planet and clear the snow — the snow layer really carves away (grid + canvas texture + displacement map). Clear residents' doorways, collect gifts, and once half the planet is clear the Snowman King arrives to bury it again: dodge his telegraphed slams and ram his glowing core while he's dizzy. Gemini designs the planet (name, weather, 4 residents, boss stats) as structured JSON and writes a local newspaper story about your run. Playable without an API key; `?demo` shows every AI feature with pre-generated results. Default model `gemini-4-neon`. Korean by default, English via the top-right toggle.
