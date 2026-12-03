# front (Vite + React)

알칸시아 웹 프론트. 지금 있는 페이지: 홈, 강화 기댓값, 텃밭 배치, 도감.
모험 탐색·독안개·모험 시뮬(파이썬 계산)은 백엔드(`../server`, Spring)가 생기면 추가.

## 실행

```
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ 에 정적 파일
npm run preview  # 빌드 결과 미리 보기
```

`/api/*` 요청은 개발 중 `http://localhost:8080`(Spring)으로 넘어감 (`vite.config.js`). 텃밭 배치의 "유저 텃밭 불러오기"가 `/api/garden?nickname=` 을 씀.

## 구조

- `src/App.jsx` 사이트 틀 (헤더 · 메뉴 · 푸터 · 라우트)
- `src/pages/pages.js` 도구 페이지 목록 (메뉴·홈 카드가 이걸 씀)
- `src/pages/Home.jsx`, `NotFound.jsx`
- `src/components/LegacyPage.jsx` 도구 화면을 띄우는 틀. 한 번 연 화면은 숨기기만 해서 입력이 남음
- `src/pages/html/*.html` 도구 화면 HTML
- `src/legacy/` 도구 계산·그리기 코드 (기존 `sim/gui` 와 같은 코드를 ES 모듈로 옮김)
    - `enhance-core.js` 강화·제작 계산 (alcanbag 식)
    - `enhance-page.js` 강화 기댓값 화면
    - `garden.js` 텃밭 배치
    - `codex.js` 도감
- `src/styles/` 스타일 (`site.css` 는 사이트 틀)
- `public/data/` 게임 데이터 (`craft_data.json`, `garden_data.json`, `codex_data.json`)
