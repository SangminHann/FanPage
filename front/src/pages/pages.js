// 사이트 페이지 목록 (메뉴·라우트·홈 카드가 모두 이걸 씀)
// 서버(파이썬) 계산이 필요한 모험 탐색·독안개·모험 시뮬은 백엔드가 생기면 추가
import enhanceHtml from "./html/enhance.html?raw";
import gardenHtml from "./html/garden.html?raw";
import codexHtml from "./html/codex.html?raw";
import { initEnhance } from "../legacy/enhance-page.js";
import GARDEN from "../legacy/garden.js";
import CODEX from "../legacy/codex.js";

export const TOOL_PAGES = [
  {
    path: "/enhance", id: "enhance", label: "강화 기댓값", html: enhanceHtml, onShow: () => initEnhance(),
    desc: "같은 강화도 2개를 합치는 강화를 목표까지 하려면 재료·시도·시간이 얼마나 드는지. 제작부터 계산도 돼요.",
  },
  {
    path: "/garden", id: "garden", label: "텃밭 배치", html: gardenHtml, onShow: () => GARDEN.init(),
    desc: "식물과 설치물을 놓아 보고 습기·햇살·독·항마가 어디까지 닿는지, 시간당·하루 생산량, 숙성·회생·포션 양조까지.",
  },
  {
    path: "/codex", id: "codex", label: "도감", html: codexHtml, onShow: () => CODEX.init(),
    desc: "작물·포션·아이템을 한곳에 모은 아이템 도감과 스킬·몬스터·모험가·업적·변성.",
  },
];
