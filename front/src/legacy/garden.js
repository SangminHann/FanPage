// web/front 로 옮긴 텃밭 배치 (gui/garden.js 와 같은 코드)
import ENH from "./enhance-core.js";

// 텃밭 배치
// - 계산식: 이끼제리 팬페이지 플래너(hellonoa.github.io/alcanthia_fan/planner) 공식을 옮김
// - 화면: 알칸백 플래너(alcanbag.com/planner)처럼 모드 탭 · 문제 표시 · 시간당/하루 · 준비물 · 되돌리기
// - 기본값: 게임 /api/friend/profile (닉네임) 으로 불러온 텃밭·마법·거주지역·켜 둔 포션
const GARDEN = (() => {
  const N = 47, CTR = 23;                    // 작업판 47×47 (20단계 반경 23)
  const PLANT_MAX = 12, ORN_MAX = 40;
  const SKEY = "garden_v1";                  // 지금 배치 (자동 저장)
  const BKEY = "garden_base_v1";             // 기본값 (불러온 텃밭)
  const LKEY = "garden_slots_v1";            // 저장한 배치
  let D = null, started = false;
  let grid = null, opt = null, base = null, profile = null;      // init() 에서 채움
  let undo = [], redo = [];
  let mode = "view", sel = { plant: "herb", orn: "witch_scarecrow", floor: "water_channel", fx: "soil_humid" };
  let enhPlant = 0, enhOrn = 0, enhFx = 0, zoom = 34, pinned = null, hoverCell = null;
  let layers = { cond: true, badge: true, poll: true };
  let iso = false;                           // 입체 보기
  let issueView = { kind: null, locked: false };   // 문제/참고 목록 보기
  const BASE = 32;                           // 판을 배치하는 칸 크기 (확대는 transform 배율)
  let R = null;                              // 마지막 계산 결과

  // ------------------------------------------------------------ 상수
  const EMIT = { dew_root: "humid", sunlight_flower: "sunlit", poison_flower: "poisonous",
    crystal_fountain: "humid", fairy_lantern: "sunlit", witch_scarecrow: "anti_magic" };
  const RANGE_PLANT = new Set(["dew_root", "sunlight_flower", "poison_flower", "star_flower"]);
  const RANGE_ORN = new Set(["crystal_fountain", "fairy_lantern"]);
  const SELF_EMIT = new Set(["sunlight_flower", "crystal_fountain", "fairy_lantern", "star_flower"]);
  // 효과가 퍼지는 길 (칸 사이 경계에 놓인 것에 따라 막힘)
  //   ground(지표): 뿌리장벽에 막힘, 낡은 울타리 통과  — 이슬뿌리·수정 분수 습기, 독꽃 독기, 퇴비함 퇴비
  //   above(지상): 낡은 울타리에 막힘, 뿌리장벽 통과  — 마녀 허수아비 항마, 바람꽃 수분, 마력 분사기 포션 공급, 범위 포션·확산·전염
  //   sun(햇살): 지표·지상 중 하나만 열려 있어도 전달    — 햇살꽃, 요정 등불, (별빛 고원) 별꽃
  //   both(둘 다 열려야): 뿌리장벽·낡은 울타리 모두 막힘 — 너울덩굴 번식
  //   꽃 트렐리스 아치는 모두 통과 (둘러싼 영역은 침입·습격에서 보호)
  const CH_BLOCK = {
    ground: (f) => f.has("root_barrier"),
    above: (f) => f.has("rustic_fence"),
    sun: (f) => f.has("root_barrier") && f.has("rustic_fence"),
    both: (f) => f.has("root_barrier") || f.has("rustic_fence"),
  };
  const CH_KR = { ground: "지표 효과 · 뿌리장벽에 막힘", above: "지상 효과 · 낡은 울타리에 막힘", sun: "햇살 · 울타리 하나로는 안 막힘", both: "지표·지상 모두 열려야 함" };
  const EMIT_CH = { dew_root: "ground", crystal_fountain: "ground", poison_flower: "ground",
    witch_scarecrow: "above", sunlight_flower: "sun", fairy_lantern: "sun", star_flower: "sun" };
  const COND_KR = { humid: "습기", fertile: "비옥", toxic: "독성", poisonous: "유독", sunlit: "햇살",
    anti_magic: "항마", arid: "사막화", composted: "퇴비" };
  const COND_COLOR = { humid: "#3b8ee5", fertile: "#3fbf6b", toxic: "#7aa83a", poisonous: "#9a5ad6",
    sunlit: "#e0b02e", anti_magic: "#a27cff", arid: "#d0742c" };
  const COND_ORDER = ["humid", "fertile", "toxic", "poisonous", "sunlit", "anti_magic", "arid"];
  const PCOND_KR = { poisoned: "중독", poison_immune: "중독 면역", encroached: "잠식", frozen: "결빙", anti_magic: "항마" };
  const PCOND_ORDER = ["poisoned", "poison_immune", "encroached", "frozen", "anti_magic"];
  const FX = [
    { id: "soil_humid", t: "soil", op: "toggle", c: "humid", label: "습기", note: "토양" },
    { id: "soil_fertile", t: "soil", op: "toggle", c: "fertile", label: "비옥", item: "lava_essence", note: "성장시간 ½" },
    { id: "soil_toxic", t: "soil", op: "toggle", c: "toxic", label: "독성", item: "corrosion_potion", note: "독꽃 ×2" },
    { id: "soil_poisonous", t: "soil", op: "toggle", c: "poisonous", label: "유독", note: "중독 부여" },
    { id: "soil_arid", t: "soil", op: "toggle", c: "arid", label: "사막화", item: "heatwave_potion", note: "물 못 줌" },
    { id: "soil_sunlit", t: "soil", op: "toggle", c: "sunlit", label: "햇살", note: "생산 ×1.3" },
    { id: "soil_anti", t: "soil", op: "toggle", c: "anti_magic", label: "항마", note: "자동수확 제외" },
    { id: "soil_steam", t: "soil", op: "remove", c: "arid", label: "증기", item: "steam_potion", note: "사막화 제거" },
    { id: "soil_purify", t: "soil", op: "removeMany", cs: ["toxic", "poisonous"], label: "정화", item: "purification_potion", note: "독성·유독 제거" },
    { id: "plant_poisoned", t: "plant", op: "toggle", c: "poisoned", label: "중독", item: "poison_potion", note: "생산 중단" },
    { id: "plant_antidote", t: "plant", op: "remove", c: "poisoned", label: "해독", item: "antidote_potion", note: "중독 제거" },
    { id: "plant_immune", t: "plant", op: "toggle", c: "poison_immune", label: "면역", item: "slime_potion", note: "중독 방지" },
    // 범위 포션: 누른 칸을 중심으로 햇살꽃(같은 강화도) 범위 안의 작물에 한 번에 씀
    { id: "area_encroach", t: "plant", op: "area", c: "encroached", label: "잠식포션", item: "encroachment_potion",
      note: "햇살꽃 범위만큼 작물 잠식 · 생산 ×2 · 강화하면 범위 커짐", like: "sunlight_flower" },
    { id: "plant_frozen", t: "plant", op: "toggle", c: "frozen", label: "결빙", item: "freeze_potion", note: "생산 0" },
    { id: "plant_anti", t: "plant", op: "toggle", c: "anti_magic", label: "항마", item: "anti_magic_potion", note: "자동수확 제외" },
  ];
  const ZONES = { "": "지역 효과 없음", misty_swamp: "안개 습지", poison_jungle: "독안개 정글", mid_cave: "메아리 동굴",
    advanced_volcano: "용암 협곡", wind_corridor: "바람의 회랑", golden_fields: "금빛 들판", twilight_valley: "어스름 계곡",
    crystal_mine: "수정 갱도", dried_spring: "메마른 샘", sunset_cliff: "석양 절벽",
    // 텃밭 생산 효과는 없지만 거주지로 고를 수 있는 지역 (양조·강화 지역 효과 확인용)
    forgotten_fortress: "잊힌 성터", beginner_forest: "속삭이는 숲", starlight_plateau: "별빛 고원",
    sleeping_roots: "잠든 뿌리", guild_corridor: "결사의 회랑", extraction_abyss: "추출의 심연" };
  const ZONE_NOTE = { "": "텃밭 생산량에 영향을 주는 지역 효과 없음",
    misty_swamp: "모든 칸이 습기", poison_jungle: "중독 식물도 생산, 중독이면 +10%×계수",
    mid_cave: "같은 산물 연속 수확 ⌈5/계수⌉번째마다 2배", advanced_volcano: "물에 약한 작물도 물로 안 죽음",
    wind_corridor: "바람꽃 수분 주기 60초×(1−10%×계수)", golden_fields: "최대 생산 횟수 ×(1+50%×계수)",
    twilight_valley: "이웃 종류 수마다 +5%×계수", crystal_mine: "같은 작물로 가로/세로 줄을 채우면 줄마다 +20%×계수 (과밀 대신)",
    dried_spring: "풍요의 손길 효과 ×(1+계수)", sunset_cliff: "원래 숙성 안 되는 작물도 숙성 가능 (아래 숙성에서 고르기)",
    forgotten_fortress: "텃밭 생산 효과 없음", beginner_forest: "텃밭 생산 효과 없음", starlight_plateau: "별꽃이 햇살꽃처럼 주변에 햇살 (거리도 햇살꽃과 같다고 봄)",
    sleeping_roots: "텃밭 생산 효과 없음", guild_corridor: "텃밭 생산 효과 없음", extraction_abyss: "텃밭 생산 효과 없음" };
  const FENCE_SIDE = { upperRight: "t", lowerRight: "r", lowerLeft: "b", upperLeft: "l" };
  const STEP = { t: [-1, 0], r: [0, 1], b: [1, 0], l: [0, -1] };
  const OPP = { t: "b", r: "l", b: "t", l: "r" };
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  // 옵션: [키, 기본값, 최소, 최대]
  const OPT_FIELDS = [["harvest", false], ["resist", 0, 0, 2], ["zone", ""], ["familiar", 0, 0, 10], ["fog", false],
    ["raid", false], ["echoResonance", false], ["rootDom", 0, 0, 2], ["vein", false],
    ["mossJelly", false], ["venom", false], ["compost", false], ["sturdy", false], ["timeM", 0, 0, 10],
    ["soilM", 0, 0, 10], ["plenty", 0, 0, 3], ["inheritance", 0, 0, 5], ["revival", 0, 0, 3],
    ["uptime", 100, 50, 100], ["gust", false],
    // 양조·강화 (강화 기댓값 탭과 같은 계산)
    ["wick", 0, 0, 10], ["flame", 0, 0, 10], ["luck", 0, 0, 10], ["finish", 0, 0, 10],
    ["cauldronLv", 0, 0, 50], ["craftCauldronLv", 0, 0, 50]];
  // 게임 마법 → 옵션
  const SPELL_OPT = { wick_mastery: "wick", flame_mastery: "flame", luck_mastery: "luck", finish_mastery: "finish",
    root_dominion: "rootDom", overcrowding_resist: "resist", time_mastery: "timeM",
    soil_mastery: "soilM", touch_of_plenty: "plenty", inheritance: "inheritance", revival: "revival",
    familiar_ground: "familiar", vein_reading: "vein", sturdy_stem: "sturdy", fog_liberation: "fog" };
  // 텃밭에 켜 둔 포션(아이템) → 옵션
  const EFFECT_OPT = { red_essence: "harvest", gust_potion: "gust", moss_jelly: "mossJelly", venom_potion: "venom" };
  const MODES = [["view", "보기"], ["plant", "심기"], ["orn", "설치"], ["floor", "바닥·울타리"],
    ["fx", "포션"], ["enh", "강화"], ["erase", "지우기"], ["till", "개간"]];

  function blank() { return Array.from({ length: N }, () => Array(N).fill(null)); }
  function defaultOpt() { return { ...Object.fromEntries(OPT_FIELDS.map(([k, v]) => [k, v])), ripen: {}, renew: {} }; }
  function normOpt(o) {
    const out = {};
    for (const [k, def, min, max] of OPT_FIELDS) {
      const v = o?.[k];
      if (typeof def === "boolean") out[k] = v === true || v === 1 || v === "1";
      else if (k === "zone") out[k] = typeof v === "string" && v in ZONES ? v : "";
      else { const n = Number(v); out[k] = Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : def; }
    }
    // 숙성: { "식물+강화": 숙성할 산물 강화도(0|1) }
    // 노화 처리: { "식물+강화": "replant" } (없으면 회생)
    out.renew = {};
    for (const [k, v] of Object.entries(o?.renew || {})) if (/^[a-z_]+\+\d+$/.test(k) && v === "replant") out.renew[k] = v;
    out.ripen = {};
    for (const [k, v] of Object.entries(o?.ripen || {})) if (/^[a-z_]+\+\d+$/.test(k) && (v === 0 || v === 1)) out.ripen[k] = v;
    return out;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.floor(Number(v) || 0)));
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const el = (id) => document.getElementById(id);

  // ------------------------------------------------------------ 계산 (팬사이트 플래너 공식)
  const zoneCoeff = (o) => o.familiar * 0.1 + (o.fog ? 1 : 0) + (o.raid ? 0.5 : 0);
  const plentyMul = (o) => 1 + 0.05 * o.plenty * (o.zone === "dried_spring" ? 1 + zoneCoeff(o) : 1);
  const effEnh = (cell, cond) => clamp(cell?.e, 0, 99) + Number(Boolean(cell?.p && cond?.has("composted")));
  function emitterRange(id, e, o, composted) {
    const lv = clamp(e, 0, 99);
    if (RANGE_ORN.has(id)) return 1 + lv;
    const root = id === "dew_root" ? clamp(o.rootDom, 0, 2) : 0;
    const vein = o.vein && RANGE_PLANT.has(id) ? lv + Number(Boolean(composted)) : 0;
    const potion = Number((id === "dew_root" && o.mossJelly) || (id === "poison_flower" && o.venom));
    return 1 + root + vein + potion;
  }
  const fenceCode = (f) => (typeof f === "string" ? f : f?.code) || null;
  // 두 칸 사이 경계에 놓인 울타리 종류들 (양쪽 칸에 저장된 것 모두)
  const edgeFences = (a, sa, b, sb) => new Set([fenceCode(a?.fences?.[sa]), fenceCode(b?.fences?.[sb])].filter(Boolean));
  const edgeBlocked = (g, r, c, side, ch) => {
    const [dr, dc] = STEP[side], a = g[r]?.[c], b = g[r + dr]?.[c + dc];
    return !a || !b || CH_BLOCK[ch](edgeFences(a, side, b, OPP[side]));
  };
  function groundChecker(g, ch = "ground") {
    const hz = Array.from({ length: N }, () => new Uint16Array(N));
    const vt = Array.from({ length: N }, () => new Uint16Array(N));
    const blk = CH_BLOCK[ch];
    for (let r = 0; r < N; r++) for (let c = 0; c < N - 1; c++) {
      const a = g[r][c], b = g[r][c + 1];
      hz[r][c + 1] = hz[r][c] + Number(!a || !b || blk(edgeFences(a, "r", b, "l")));
    }
    for (let c = 0; c < N; c++) for (let r = 0; r < N - 1; r++) {
      const a = g[r][c], b = g[r + 1][c];
      vt[c][r + 1] = vt[c][r] + Number(!a || !b || blk(edgeFences(a, "b", b, "t")));
    }
    // 게임은 꺾이는 곳이 한 번인 두 경로만 봄
    return (sr, sc, tr, tc) => {
      const top = Math.min(sr, tr), bot = Math.max(sr, tr), lf = Math.min(sc, tc), rt = Math.max(sc, tc);
      return (vt[sc][bot] === vt[sc][top] && hz[tr][rt] === hz[tr][lf])
        || (hz[sr][rt] === hz[sr][lf] && vt[tc][bot] === vt[tc][top]);
    };
  }
  function conditionMap(g, o, withManual = true) {
    const cm = Array.from({ length: N }, () => Array.from({ length: N }, () => new Set()));
    const reachOf = { ground: groundChecker(g, "ground"), above: groundChecker(g, "above"), sun: groundChecker(g, "sun") };
    const reach = reachOf.ground;
    if (o.compost) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (g[r][c]?.orn !== "compost_bin") continue;
      cm[r][c].add("composted");
      for (const [dr, dc] of Object.values(STEP)) {
        const y = r + dr, x = c + dc;
        if (g[y]?.[x] && reach(r, c, y, x)) cm[y][x].add("composted");
      }
    }
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const cell = g[r][c], id = cell?.p || cell?.orn;
      if (!EMIT[id] && !(id === "star_flower" && o.zone === "starlight_plateau")) continue;   // 별빛 고원: 별꽃도 햇살
      const effect = EMIT[id] || "sunlit", go = reachOf[EMIT_CH[id]];
      const range = emitterRange(id, cell.e, o, cm[r][c].has("composted"));
      if (SELF_EMIT.has(id)) cm[r][c].add(effect);
      for (let dr = -range; dr <= range; dr++) for (let dc = -range; dc <= range; dc++) {
        if ((!dr && !dc) || Math.abs(dr) + Math.abs(dc) > range) continue;
        const y = r + dr, x = c + dc;
        if (y < 0 || y >= N || x < 0 || x >= N) continue;
        if (!go(r, c, y, x)) continue;
        cm[y][x].add(effect);
      }
    }
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (withManual) (g[r][c]?.cond || []).forEach((x) => cm[r][c].add(x));
      const fl = g[r][c]?.floor;
      if (fl === "water_channel") cm[r][c].add("humid");
      else if (fl === "lava_channel") cm[r][c].add("arid");
      if (o.zone === "misty_swamp" && g[r][c]) cm[r][c].add("humid");
      if (cm[r][c].has("arid")) cm[r][c].delete("humid");
    }
    return cm;
  }
  function pollPath(g, r, c, dr, dc) {
    const side = Object.keys(STEP).find((k) => STEP[k][0] === dr && STEP[k][1] === dc);
    const path = [];
    if (!g[r]?.[c]) return path;
    for (let s = 1; s <= 2; s++) {
      const y = r + dr, x = c + dc;
      if (!g[y]?.[x]) break;
      if (edgeBlocked(g, r, c, side, "above")) break;               // 수분 = 지상 효과: 낡은 울타리에 막힘

      path.push([y, x]); r = y; c = x;
    }
    return path;
  }
  const inheritChance = (e, lv) => (e > 0 && lv > 0 ? 1 - Math.pow(1 - 0.03 * clamp(lv, 0, 5), e) : 0);
  const revivalChance = (lv) => 0.05 * clamp(lv, 0, 3);
  const echoThreshold = (zc) => (zc > 0 ? Math.ceil(5 / zc) : Infinity);
  function echoMul(zc, share) {
    const t = echoThreshold(zc);
    share = Math.max(0, Math.min(1, share || 0));
    if (!Number.isFinite(t) || share <= 0) return 1;
    if (share >= 1) return 1 + 1 / t;
    const sp = Math.pow(share, t);
    return 1 + (1 - share) * Math.pow(share, t - 1) / (1 - sp);
  }
  function pollPerHour({ pollMs, growMs, intervalMs, harvests, prodMul = 1, yieldMul = 1, cycleMs, revival = 0 }) {
    pollMs = Math.max(1, pollMs);
    if (!(harvests > 0)) return 0;
    const life = Number.isFinite(cycleMs) ? Math.max(0, cycleMs) : growMs + harvests * intervalMs;
    const rv = Math.max(0, Math.min(0.999999, revival)), stop = 1 - rv;
    let occ = 0, p = stop;
    for (let n = 1; n <= 10000; n++) {
      occ += p * Math.max(1, Math.ceil(n * life / pollMs));
      p *= rv;
      if (p < 1e-14) break;
    }
    return harvests * (1 / stop) * (3600000 / (occ * pollMs)) * prodMul * yieldMul;
  }
  // ------------------------------------------------------------ 숙성
  // 숙성 계수: 석양 절벽 지역 효과 계수 zc 에 따라 3 − 2×zc/3 (zc 2.0 → 1.67배, 2.5 → 1.33배)
  const ripenFactor = (zc) => Math.max(0, 3 - (2 * zc) / 3);
  const ripenKey = (z) => `${z.p}+${z.e || 0}`;
  // 이 식물(종류+강화도)을 숙성시킬 수 있나: 원래 숙성되는 작물(노을목)은 어디서나, 나머지는 석양 절벽에서만
  function canRipen(pid, o, zc) {
    const prod = D.plants[pid]?.produces?.[0];
    if (!prod) return null;
    if (prod.ripen) return "native";
    return o.zone === "sunset_cliff" && zc > 0 ? "cliff" : null;
  }
  // 고른 강화도(k)의 산물만 숙성. 나머지 강화도 산물은 평소대로 (효과 모두 받음).
  // 숙성시키는 산물이 나오는 동안 그 식물은 다음 산물을 못 만듦 → 한 개당 평균 시간으로 계산
  //  - 평소 산물 1개: 효과 받은 생산 시간 tn = 한 생애 ÷ (수확 횟수 × 생산 배율)
  //  - 절벽 숙성 1개: 효과 전부 무시, (기본 생산 시간 + 기본 성장 시간) × 계수  → 강화 +1
  //  - 노을목 숙성 1개: tn + 숙성 10분(고정) → 노을열매, 강화 그대로
  function ripenPlan(st, z, o, zc) {
    const k = o.ripen?.[ripenKey(z)];
    if (k == null || !st.prod || st.paused || !(st.events > 0) || !(st.m > 0)) return null;
    const kind = canRipen(z.p, o, zc);
    if (!kind) return null;
    const q = k === 0 ? 1 - st.inherit : st.inherit;            // 숙성 대상이 나올 확률
    const tn = st.cycle / (st.harvests * st.m);
    // 절벽 숙성 1개 총 시간 = (기본 생산 시간 + 기본 성장 시간) × 계수
    const bProd = st.prod.interval_ms || 0, bGrow = st.p.growTime_ms || 0, b = bProd + bGrow;
    const f = ripenFactor(zc);
    const ripenMs = kind === "native" ? Number(st.prod.ripen.duration_ms) || 0 : b * f;
    const tr = kind === "native" ? tn + ripenMs : ripenMs;
    const T = (1 - q) * tn + q * tr;
    if (!(T > 0)) return null;
    const perHour = (3600000 / T) * (o.uptime / 100);
    const outs = [];
    if (q < 1) outs.push({ code: st.prod.itemCode, enh: k === 0 ? 1 : 0, amount: perHour * (1 - q) * plentyMul(o), ripened: false });
    if (q > 0) outs.push(kind === "native"
      ? { code: st.prod.ripen.itemCode, enh: k, amount: perHour * q * plentyMul(o), ripened: true }
      : { code: st.prod.itemCode, enh: k + 1, amount: perHour * q, ripened: true });
    return { k, kind, q, tn, tr, b, bProd, bGrow, f, ripenMs, outs, before: st.events * st.m * plentyMul(o), itemsPerHour: perHour };
  }
  // 생산 배율과 그 내역
  function multiplier(pid, cond, pc, same, diversity, o, oneShot, line) {
    const parts = [];
    const f = (label, x) => { if (x !== 1) parts.push([label, x]); };
    const zc = zoneCoeff(o);
    f("촉진포션", o.harvest ? 1.5 : 1);
    if (pid === "blue_moss" && cond.has("humid")) f("푸른이끼 습기", 2);
    if (pid === "poison_flower" && cond.has("toxic")) f("독꽃 독성", 2);
    if (pid === "illusion_fern") f(`환영고사리 이웃 ${diversity}종`, Math.max(0, diversity));
    if (cond.has("sunlit")) f("햇살", 1.3);
    if (pc.has("encroached")) f("잠식", 2);
    if (o.zone === "poison_jungle" && pc.has("poisoned")) f("독안개 정글 중독", 1 + 0.1 * zc);
    if (o.zone === "twilight_valley") f(`어스름 계곡 ${diversity}종`, 1 + 0.05 * zc * diversity);
    if (pid === "crystal_succulent") f(`수정다육 같은 작물 ${same}`, 0.5 + 0.5 * same);
    else if (o.zone === "crystal_mine" && line > 0) f(`수정 갱도 줄 ${line}`, 1 + 0.2 * zc * line);
    // 과밀: 지속형 작물 + 밤그늘싹(소모형인데도 받음)
    else if ((!oneShot || pid === "nightshade_sprout") && same > 0) f(`과밀 (같은 작물 ${same})`, 1 - (1 - 0.5 ** same) * Math.max(0, 1 - o.resist * 0.25));
    return { m: parts.reduce((a, [, x]) => a * x, 1), parts };
  }
  const plantConds = (cell, cond) => {
    const pc = new Set(cell?.plantCond || []);
    if (cell?.p === "poison_flower") pc.add("poison_immune");
    if ((cond?.has("poisonous") || cond?.has("toxic")) && !pc.has("poison_immune")) pc.add("poisoned");
    if (pc.has("poison_immune") && cell?.p !== "nightshade_sprout") pc.delete("poisoned");
    return pc;
  };

  function compute() {
    const P = D.plants, o = opt, zc = zoneCoeff(o);
    const cm = conditionMap(grid, o);
    const plantAt = (r, c) => (grid[r]?.[c]?.p ? grid[r][c] : null);
    // 바람꽃 수분: 바람꽃 → 1칸 작물(원천) → 그 너머 빈 칸에 복제
    const virt = new Map(), pollCells = new Set();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const w = plantAt(r, c);
      if (!w || w.p !== "wind_blossom") continue;
      for (const [dr, dc] of DIRS) {
        const path = pollPath(grid, r, c, dr, dc);
        path.forEach(([y, x]) => pollCells.add(y * N + x));
        if (path.length !== 2) continue;
        const [[sr, sc], [tr, tc]] = path;
        const src = plantAt(sr, sc), t = grid[tr][tc];
        if (!src || src.p === "wind_blossom" || !t || t.orn) continue;
        // 이미 복제돼 심겨 있는 칸(같은 일회성 작물)도 수분으로 채워지는 칸으로 봄
        const occupied = Boolean(t.p);
        if (occupied && !(t.p === src.p && P[t.p]?.oneShot)) continue;
        const key = tr * N + tc;
        if (virt.has(key)) continue;
        if (occupied) { virt.set(key, { tr, tc, sr, sc, src, occupied, clone: t }); continue; }
        const pcs = PCOND_ORDER.filter((x) => (src.plantCond || []).includes(x) || (t.plantCond || []).includes(x));
        if (pcs.includes("poison_immune") && pcs.includes("poisoned")) pcs.splice(pcs.indexOf("poisoned"), 1);
        virt.set(key, { tr, tc, sr, sc, src, clone: { p: src.p, e: o.vein ? Math.min(src.e || 0, effEnh(w, cm[r][c])) : 0,
          skinId: src.skinId, plantCond: pcs } });
      }
    }
    // 너울덩굴 번식: 옆(상하좌우) 빈 칸으로. 지표·지상 모두 열려야 함 (뿌리장벽·낡은 울타리에 막힘, 꽃 트렐리스 통과)
    // 번식한 덩굴은 강화 +0 으로 봄. 한 단계(바로 옆)까지만 셈
    const spreadCells = new Set();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const v = plantAt(r, c);
      if (!v || v.p !== "sprawling_vine") continue;
      for (const side of Object.keys(STEP)) {
        const [dr, dc] = STEP[side], tr = r + dr, tc = c + dc, t = grid[tr]?.[tc];
        if (!t || t.p || t.orn || edgeBlocked(grid, r, c, side, "both")) continue;
        const key = tr * N + tc;
        spreadCells.add(key);
        if (virt.has(key)) continue;
        virt.set(key, { tr, tc, sr: r, sc: c, src: v, spread: true, clone: { p: "sprawling_vine", e: 0 } });
      }
    }
    const effAt = (r, c) => virt.get(r * N + c)?.clone || plantAt(r, c);
    const lineBonus = (r, c, z) => {
      const ref = (y, x) => effAt(y, x) || (grid[y]?.[x] ? {} : null);
      const full = (line) => {
        const a = line.findIndex((v) => v !== null);
        if (a < 0) return false;
        let b = line.length - 1;
        while (b >= a && line[b] === null) b--;
        const seg = line.slice(a, b + 1);
        return seg.length >= 2 && seg.every((v) => v?.p === z.p);
      };
      return Number(full(Array.from({ length: N }, (_, x) => ref(r, x)))) + Number(full(Array.from({ length: N }, (_, y) => ref(y, c))));
    };
    const statFor = (r, c, z) => {
      const p = P[z.p];
      if (!p) return null;
      const cond = cm[r][c], pc = plantConds(z, cond);
      const nb = DIRS.map(([dr, dc]) => effAt(r + dr, c + dc)).filter(Boolean);
      const same = nb.filter((x) => x.p === z.p).length, diversity = new Set(nb.map((x) => x.p)).size;
      const line = o.zone === "crystal_mine" ? lineBonus(r, c, z) : 0;
      const { m, parts } = multiplier(z.p, cond, pc, same, diversity, o, p.oneShot, line);
      const prod = p.produces[0];
      const poisonFed = pc.has("poisoned") || cond.has("toxic") || cond.has("poisonous");
      const gated = z.p === "nightshade_sprout" && !(cond.has("humid") && poisonFed);
      const waterKilled = o.zone !== "advanced_volcano" && (p.waterKills || z.p === "fire_vine") && cond.has("humid");
      const aridBlocked = cond.has("arid") && z.p !== "fire_vine";
      const toxicBlocked = cond.has("toxic") && !(z.p === "poison_flower" || z.p === "nightshade_sprout" || pc.has("poison_immune"));
      const poisonPaused = pc.has("poisoned") && z.p !== "nightshade_sprout" && o.zone !== "poison_jungle";
      const frozen = pc.has("frozen");
      const problems = [];
      if (waterKilled) problems.push("물에 약한 작물인데 습기 칸 → 시듦");
      if (aridBlocked) problems.push("사막화 칸 → 물을 못 줘서 멈춤");
      if (toxicBlocked) problems.push("독성 토양 → 독 내성 없어 멈춤");
      if (frozen) problems.push("결빙 → 생산 0");
      if (poisonPaused) problems.push("중독 → 생산 중단");
      if (gated) problems.push("밤그늘싹은 습기 + 독(중독·독성·유독)이 함께 있어야 자람");
      const paused = problems.length > 0;
      const e = effEnh(z, cond), e1 = e + 1;
      const intervalEff = (prod?.interval_ms || 0) * Math.pow(Math.max(0, 1 - 0.01 * o.timeM), e1);
      const growEff = p.growTime_ms * Math.pow(Math.max(0, 1 - 0.05 * o.soilM), e1) * (cond.has("fertile") ? 0.5 : 1);
      const baseH = p.maxHarvests == null ? 1e9 : p.maxHarvests;
      const sturdyH = o.sturdy && e > 0 && baseH < 1e9 ? baseH * e1 : baseH;
      const harvests = o.zone === "golden_fields" && sturdyH < 1e9 ? Math.floor(sturdyH * (1 + 0.5 * zc)) : sturdyH;
      const cycle = growEff + harvests * intervalEff;
      const events = prod && !paused && cycle > 0 ? (harvests / cycle) * 3600000 * (o.uptime / 100) : 0;
      const antiMagic = cond.has("anti_magic") || pc.has("anti_magic");
      const inherit = inheritChance(e, o.inheritance);              // 1강 산물이 나올 확률
      const st = { z, p, cond, pc, same, diversity, m, parts, prod, gated, paused, problems, e, waterKilled,
        intervalEff, growEff, harvests, cycle, events, antiMagic,
        perHour: events * m * plentyMul(o), outputCode: prod?.itemCode, outputEnh: 0, inherit };
      st.ripen = ripenPlan(st, z, o, zc);
      if (st.ripen) st.perHour = st.ripen.outs.reduce((a, x) => a + x.amount, 0);
      return st;
    };
    const totals = new Map(), events = new Map(), stats = new Map();
    const addOne = (map, code, enh, amount) => {
      if (!(amount > 0)) return;
      const k = `${code}+${enh}`;
      const cur = map.get(k) || { code, enh, amount: 0 };
      cur.amount += amount;
      map.set(k, cur);
    };
    const add = (map, st, amount) => {
      if (st.ripen && amount === st.perHour) { st.ripen.outs.forEach((x) => addOne(map, x.code, x.enh, x.amount)); return; }
      const inh = Math.max(0, Math.min(1, st.inherit || 0));
      addOne(map, st.outputCode, st.outputEnh, amount * (1 - inh));
      addOne(map, st.outputCode, st.outputEnh + 1, amount * inh);
    };
    let tilled = 0, planted = 0, problems = 0, notes = 0, blocked = 0;
    const issues = [];   // 문제·참고 칸 목록 (이유 포함)
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const z = grid[r][c];
      if (!z) continue;
      tilled++;
      const plant = z.p ? z : virt.get(r * N + c)?.clone;
      if (!plant || z.orn) continue;
      const st = statFor(r, c, plant);
      if (!st) continue;
      st.virtual = !z.p;
      const pv = virt.get(r * N + c);
      st.pollFed = Boolean(pv && !pv.spread);
      st.spread = Boolean(pv?.spread);
      stats.set(r * N + c, st);
      if (z.p) planted++;
      if (z.p && st.paused) { problems++; issues.push({ kind: "bad", r, c, st, reasons: st.problems }); }
      else if (z.p) {
        const why = [];
        if (st.antiMagic && st.prod) why.push("항마 칸 → 자동수확 안 됨");
        const crowd = st.parts.find(([l]) => l.startsWith("과밀"));
        if (crowd) why.push(`${crowd[0]} → 생산 ×${crowd[1].toFixed(2)}`);
        if (why.length) { notes++; issues.push({ kind: "note", r, c, st, reasons: why }); }
      }
      if (pv?.occupied) continue;             // 수분으로 채워지는 일회성 작물 → 아래 자동화에서 셈
      if (st.perHour > 0 && (z.p || !st.p.oneShot)) {
        if (st.antiMagic) blocked++;
        else { add(totals, st, st.perHour); events.set(st.outputCode, (events.get(st.outputCode) || 0) + st.events); }
      }
    }
    // 일회성 작물 수분 자동화 (항마로 지킨 원천 → 너머 칸에 계속 복제 → 정령의 낫이 수확)
    const auto = new Map();
    const pollMs = 60000 * (o.gust ? 0.5 : 1) * (o.zone === "wind_corridor" ? Math.max(0.01, 1 - 0.1 * zc) : 1);
    for (const v of virt.values()) {
      const sp = P[v.src.p];
      if (!sp.oneShot || !sp.produces[0]) continue;
      const sc = cm[v.sr][v.sc], spc = plantConds(v.src, sc);
      if (!(sc.has("anti_magic") || spc.has("anti_magic"))) continue;
      const st = stats.get(v.tr * N + v.tc);
      if (!st?.prod || st.paused || st.antiMagic) continue;
      const base = { pollMs, growMs: st.growEff, intervalMs: st.intervalEff, harvests: st.harvests, cycleMs: st.cycle,
        revival: revivalChance(o.revival) };
      add(auto, st, pollPerHour({ ...base, prodMul: st.m, yieldMul: plentyMul(o) * (o.uptime / 100) }));
      events.set(st.outputCode, (events.get(st.outputCode) || 0) + pollPerHour({ ...base, yieldMul: o.uptime / 100 }));
    }
    if (o.zone === "mid_cave") {
      const all = [...events.values()].reduce((a, b) => a + b, 0);
      if (all > 0) for (const map of [totals, auto]) for (const t of map.values())
        t.amount *= echoMul(zc, o.echoResonance ? 1 : (events.get(t.code) || 0) / all);
    }
    return { cm, virt, pollCells, spreadCells, stats, totals, auto, tilled, planted, problems, notes, blocked, zc, issues };
  }

  // ------------------------------------------------------------ 게임 프로필 → 배치·옵션
  function parseKey(raw) {
    const key = typeof raw === "string" ? raw : raw?.itemKey;
    if (!key) return null;
    const m = /^([a-z0-9_]+)(?:\+(\d+))?/.exec(key);
    return m ? { code: m[1], e: Number(m[2] || 0) } : null;
  }
  function fromProfile(pf) {
    const src = Array.isArray(pf?.grid) ? pf.grid : [];
    const occ = [];
    src.forEach((row, r) => (row || []).forEach((cell, c) => {
      if (!cell) return;
      const has = cell.cultivated !== false || cell.plant?.id || parseKey(cell.surface)
        || (cell.ornament?.items || []).some(parseKey) || Object.values(cell.edges || {}).some(parseKey);
      if (has) occ.push([r, c, cell]);
    }));
    const g = blank(), skipped = {};
    if (!occ.length) return { grid: g, skipped };
    const rs = occ.map((x) => x[0]), cs = occ.map((x) => x[1]);
    const r0 = Math.min(...rs), c0 = Math.min(...cs);
    const h = Math.max(...rs) - r0 + 1, w = Math.max(...cs) - c0 + 1;
    if (h > N || w > N) throw new Error(`텃밭 ${w}×${h} 가 작업판 ${N}×${N} 보다 큼`);
    const ro = Math.floor((N - h) / 2) - r0, co = Math.floor((N - w) / 2) - c0;
    const skip = (code) => { skipped[code] = (skipped[code] || 0) + 1; };
    const defSkin = pf.defaultPlantSkins || {};
    const gameCond = [];
    for (const [r, c, s] of occ) {
      const t = {};
      const surf = parseKey(s.surface);
      if (surf) { if (D.floors.includes(surf.code)) t.floor = surf.code; else skip(surf.code); }
      for (const [edge, side] of Object.entries(FENCE_SIDE)) {
        const f = parseKey(s.edges?.[edge]);
        if (!f) continue;
        if (D.fences.includes(f.code)) (t.fences ||= {})[side] = f.code; else skip(f.code);
      }
      const items = s.ornament?.items || [];
      const orn = parseKey(items[0]);
      if (orn) {
        if (D.ornaments.includes(orn.code)) {
          t.orn = orn.code;
          if (orn.e) t.e = Math.min(ORN_MAX, orn.e);
          const vid = items[0]?.variantId || s.ornament?.variantId;
          if (vid && D.variants[vid]?.itemCode === orn.code) t.variantId = vid;
        } else skip(orn.code);
      } else if (s.plant?.id) {
        if (D.plants[s.plant.id]) {
          t.p = s.plant.id;
          t.e = clamp(s.plant.enhancement, 0, PLANT_MAX);
          const sk = s.plant.skinId || defSkin[s.plant.id];
          if (sk && D.skins[sk]?.plant === s.plant.id) t.skinId = sk;
          const pcs = (s.plant.effects || []).map((x) => x.type).filter((x) => PCOND_ORDER.includes(x));
          if (pcs.length) t.plantCond = PCOND_ORDER.filter((x) => pcs.includes(x));
        } else skip(s.plant.id);
      }
      const y = r + ro, x = c + co;
      g[y][x] = t;
      const effs = (s.effects || []).map((e) => e.type).filter((e) => COND_ORDER.includes(e));
      if (effs.length) gameCond.push([y, x, effs]);
    }
    return { grid: g, skipped, gameCond };
  }
  function optFromProfile(pf, g) {
    const o = defaultOpt();
    const off = new Set(pf.disabledSpells || []);
    for (const [spell, key] of Object.entries(SPELL_OPT)) {
      const lv = off.has(spell) ? 0 : Number(pf.spellLevels?.[spell] || 0);
      o[key] = typeof o[key] === "boolean" ? lv > 0 : lv;
    }
    o.zone = pf.currentZone in ZONES ? pf.currentZone : "";
    // 솥 강화도는 프로필에 없음 → 강화 기댓값 탭에 넣어 둔 값을 씀
    try {
      const e = JSON.parse(localStorage.getItem("enhanceEnv") || "{}");
      o.cauldronLv = Number(e.eCauldron) || 0; o.craftCauldronLv = Number(e.eCraftCauldron) || 0;
    } catch (err) { /* 없으면 0 */ }
    const now = Date.now();
    for (const ef of pf.effects || []) {
      if (ef.until && ef.until < now) continue;
      if (EFFECT_OPT[ef.itemCode]) o[EFFECT_OPT[ef.itemCode]] = true;
      if (ef.effectKey === "zone_effect_buff") o.raid = true;
    }
    o.compost = g.some((row) => row.some((z) => z?.orn === "compost_bin"));
    return normOpt(o);
  }

  // ------------------------------------------------------------ 저장 · 되돌리기
  const pack = (g) => {
    const out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (g[r][c]) out.push([r, c, g[r][c]]);
    return out;
  };
  const unpack = (list) => { const g = blank(); for (const [r, c, z] of list || []) if (r < N && c < N) g[r][c] = z; return g; };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 계산은 됨 */ } };
  const restore = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const saveNow = () => store(SKEY, { grid: pack(grid), opt, profile: profileBrief() });
  function snapshot() { undo.push(JSON.stringify({ g: pack(grid), o: opt })); if (undo.length > 150) undo.shift(); redo = []; }
  function stepHistory(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify({ g: pack(grid), o: opt }));
    const s = JSON.parse(from.pop());
    grid = unpack(s.g); opt = normOpt(s.o);
    renderEnv(); refresh();
  }
  const profileBrief = () => profile && { nickname: profile.nickname, currentZone: profile.currentZone,
    guild: profile.guild?.name, spellLevels: profile.spellLevels, disabledSpells: profile.disabledSpells,
    loadedAt: profile.loadedAt, source: profile.source };

  // ------------------------------------------------------------ 편집
  const keep = (z) => {
    const k = {};
    if (z?.floor) k.floor = z.floor;
    if (z?.fences) k.fences = z.fences;
    if (z?.cond?.length) k.cond = [...z.cond];
    return k;
  };
  // 누른 곳이 칸의 어느 변에 가까운지. 입체 보기(scaleY(.577) rotate(45deg))면 화면 좌표를 되돌려서 판단
  function sideOf(ev, cellEl) {
    const b = cellEl.getBoundingClientRect();
    let dx = ev.clientX - (b.left + b.width / 2), dy = ev.clientY - (b.top + b.height / 2);
    if (iso) {
      dy /= 0.577;
      const k = Math.SQRT1_2;
      [dx, dy] = [dx * k + dy * k, -dx * k + dy * k];
    }
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "r" : "l";
    return dy > 0 ? "b" : "t";
  }
  // action: 첫 칸에서 정한 "place"/"remove" 를 드래그 내내 유지
  function edit(r, c, action, ev, cellEl) {
    const z = grid[r][c];
    if (mode === "till") {
      if (action === "remove") { if (z && !z.p && !z.orn && !z.floor && !z.fences) grid[r][c] = null; }
      else if (!z) grid[r][c] = {};
      return;
    }
    if (!z) return;
    if (mode === "plant") {
      const same = z.p === sel.plant && (z.e || 0) === enhPlant;
      if (action === "remove") { if (z.p) grid[r][c] = keep(z); }
      else if (!same) grid[r][c] = { p: sel.plant, e: enhPlant, ...keep(z),
        ...(z.p === sel.plant && z.skinId ? { skinId: z.skinId } : {}),
        ...(z.p === sel.plant && z.plantCond ? { plantCond: z.plantCond } : {}) };
    } else if (mode === "orn") {
      const same = z.orn === sel.orn && (z.e || 0) === enhOrn;
      if (action === "remove") { if (z.orn) grid[r][c] = keep(z); }
      else if (!same) grid[r][c] = { orn: sel.orn, ...(enhOrn ? { e: enhOrn } : {}), ...keep(z),
        ...(z.orn === sel.orn && z.variantId ? { variantId: z.variantId } : {}) };
    } else if (mode === "floor") {
      if (D.fences.includes(sel.floor)) {
        const s = sideOf(ev, cellEl), [dr, dc] = STEP[s], nb = grid[r + dr]?.[c + dc];
        const cur = fenceCode(z.fences?.[s]) || fenceCode(nb?.fences?.[OPP[s]]);
        const del = (cell, side) => { if (cell?.fences) { delete cell.fences[side]; if (!Object.keys(cell.fences).length) delete cell.fences; } };
        del(z, s); del(nb, OPP[s]);
        if (cur !== sel.floor) (z.fences ||= {})[s] = sel.floor;
      } else if (action === "remove") delete z.floor;
      else z.floor = sel.floor;
    } else if (mode === "fx") {
      const fx = FX.find((x) => x.id === sel.fx);
      if (!fx) return;
      if (fx.op === "area") {
        for (const [y, x] of areaCells(r, c, fx, enhFx)) {
          const t = grid[y][x];
          if (!t?.p) continue;
          const cur = new Set(t.plantCond || []);
          if (action === "remove") cur.delete(fx.c); else cur.add(fx.c);
          const next = PCOND_ORDER.filter((k) => cur.has(k));
          if (next.length) t.plantCond = next; else delete t.plantCond;
        }
        return;
      }
      if (fx.t === "plant" && !z.p) return;
      const prop = fx.t === "soil" ? "cond" : "plantCond", order = fx.t === "soil" ? COND_ORDER : PCOND_ORDER;
      const cur = new Set(z[prop] || []);
      if (fx.op === "toggle") {
        if (action === "remove") cur.delete(fx.c); else cur.add(fx.c);
        if (fx.c === "poison_immune" && action !== "remove") cur.delete("poisoned");
      } else if (fx.op === "remove") cur.delete(fx.c);
      else fx.cs.forEach((x) => cur.delete(x));
      const next = order.filter((x) => cur.has(x));
      if (next.length) z[prop] = next; else delete z[prop];
    } else if (mode === "enh") {
      const max = z.p ? PLANT_MAX : z.orn ? ORN_MAX : 0;
      if (!max) return;
      z.e = clamp((z.e || 0) + (action === "remove" ? -1 : 1), 0, max);
    } else if (mode === "erase") {
      if (z.p || z.orn) grid[r][c] = keep(z);
      else if (z.floor) delete z.floor;
      else if (z.cond || z.fences) { delete z.cond; delete z.fences; }
      else if (action === "erase-till") grid[r][c] = null;
    }
  }
  // 범위 포션이 닿는 칸: 같은 강화도의 기준 식물(햇살꽃)과 같은 거리. 지상 효과라 낡은 울타리·미개간 칸에서 막힘
  function areaCells(r, c, fx, e) {
    if (!grid[r]?.[c]) return [];
    const range = emitterRange(fx.like, e, opt, false), reach = groundChecker(grid, "above"), out = [[r, c]];   // 범위 포션 = 지상 효과
    for (let dr = -range; dr <= range; dr++) for (let dc = -range; dc <= range; dc++) {
      if ((!dr && !dc) || Math.abs(dr) + Math.abs(dc) > range) continue;
      const y = r + dr, x = c + dc;
      if (grid[y]?.[x] && reach(r, c, y, x)) out.push([y, x]);
    }
    return out;
  }
  function firstAction(r, c) {
    const z = grid[r][c];
    if (mode === "till") return z ? "remove" : "place";
    if (!z) return null;
    if (mode === "plant") return z.p === sel.plant && (z.e || 0) === enhPlant ? "remove" : "place";
    if (mode === "orn") return z.orn === sel.orn && (z.e || 0) === enhOrn ? "remove" : "place";
    if (mode === "floor") return z.floor === sel.floor ? "remove" : "place";
    if (mode === "fx") {
      const fx = FX.find((x) => x.id === sel.fx);
      if (fx?.op === "area") {   // 누른 칸 작물이 이미 잠식이면 범위 전체 해제
        return (z.plantCond || []).includes(fx.c) ? "remove" : "place";
      }
      if (fx?.op !== "toggle") return "place";
      return (z[fx.t === "soil" ? "cond" : "plantCond"] || []).includes(fx.c) ? "remove" : "place";
    }
    return "place";
  }

  // ------------------------------------------------------------ 그리기
  const cdn = (path) => (path ? `${D.cdn}/${path}` : "");
  const itemName = (code) => D.items[code]?.name || D.plants[code]?.name || code;
  const itemIcon = (code) => cdn(D.items[code]?.icon);
  const plantIcon = (pid, skin) => cdn(`plants/sprites/${(skin && D.skins[skin]?.sprite) || D.plants[pid]?.sprite || pid}.png`);
  const ornIcon = (z) => cdn((z.variantId && D.variants[z.variantId]?.icon) || D.items[z.orn]?.icon);
  const img = (src, cls = "") => (src ? `<img class="${cls}" src="${src}" alt="" loading="lazy" onerror="this.remove()">` : "");
  const fmt = (n, d = 1) => (n >= 100 ? Math.round(n).toLocaleString() : n.toFixed(d));
  function fmtMs(ms) {
    if (!(ms > 0)) return "-";
    const s = ms / 1000;
    if (s < 60) return `${+s.toFixed(1)}초`;
    if (s < 3600) return `${Math.floor(s / 60)}분${Math.round(s % 60) ? ` ${Math.round(s % 60)}초` : ""}`;
    const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    return h >= 48 ? `${(s / 86400).toFixed(1)}일` : `${h}시간${m ? ` ${m}분` : ""}`;
  }
  function windowBox() {
    let r0 = N, r1 = -1, c0 = N, c1 = -1;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (grid[r][c]) {
      r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
    }
    if (r1 < 0) { r0 = c0 = CTR - 2; r1 = c1 = CTR + 2; }
    const m = mode === "till" ? 3 : 1;
    return { r0: Math.max(0, r0 - m), r1: Math.min(N - 1, r1 + m), c0: Math.max(0, c0 - m), c1: Math.min(N - 1, c1 + m) };
  }
  function cellHtml(r, c) {
    const z = grid[r][c];
    if (!z) return `<div class="gc void" data-r="${r}" data-c="${c}"></div>`;
    const cls = ["gc"], parts = [];
    if (z.floor) { cls.push("fl-" + z.floor); parts.push(`<span class="g-floor">${img(itemIcon(z.floor))}</span>`); }
    const cond = R.cm[r][c];
    if (layers.cond && cond.size) {
      const list = COND_ORDER.filter((x) => cond.has(x));
      if (list.length) parts.push(`<span class="g-cond" style="box-shadow:${list.map((x, i) => `inset 0 0 0 ${2 * (i + 1)}px ${COND_COLOR[x]}`).join(",")}"></span>`);
    }
    if (layers.poll && R.pollCells.has(r * N + c)) cls.push("poll");
    if (z.fences) for (const [s, f] of Object.entries(z.fences)) parts.push(`<i class="g-fence s-${s} f-${fenceCode(f)}"></i>`);
    const st = R.stats.get(r * N + c);
    if (z.orn) {
      cls.push("orn");
      parts.push(img(ornIcon(z), "g-sp"));
      if (layers.badge && z.e) parts.push(`<b class="g-enh">+${z.e}</b>`);
    } else if (st) {
      const plant = st.z;
      if (st.virtual) cls.push("virt");
      if (st.spread) cls.push("spread");
      if (st.pc.has("encroached")) cls.push("encr");
      if (st.paused && !st.virtual) cls.push("bad");
      else if (st.antiMagic && st.prod && !st.virtual) cls.push("note");
      parts.push(img(plantIcon(plant.p, plant.skinId), "g-sp"));
      if (layers.badge) {
        if (plant.e) parts.push(`<b class="g-enh">+${plant.e}</b>`);
        if (st.prod && Math.abs(st.m - 1) > 1e-9) parts.push(`<b class="g-mul ${st.m > 1 ? "up" : "down"}">×${st.m >= 10 ? st.m.toFixed(0) : st.m.toFixed(1)}</b>`);
        const pcs = PCOND_ORDER.filter((x) => st.pc.has(x));
        if (pcs.length) parts.push(`<span class="g-pc">${pcs.map((x) => `<i class="pc-${x}" title="${PCOND_KR[x]}"></i>`).join("")}</span>`);
      }
    }
    if (pinned && pinned[0] === r && pinned[1] === c) cls.push("pin");
    return `<div class="${cls.join(" ")}" data-r="${r}" data-c="${c}">${parts.join("")}</div>`;
  }
  // 범위 포션 미리보기: 마우스가 있는 칸 기준으로 닿는 칸에 점선
  let prevEls = [];
  function showPreview(at) {
    prevEls.forEach((e) => e.classList.remove("fx-prev"));
    prevEls = [];
    const fx = mode === "fx" ? FX.find((f) => f.id === sel.fx) : null;
    if (!at || fx?.op !== "area") return;
    const board = el("gBoard");
    for (const [y, x] of areaCells(at[0], at[1], fx, enhFx)) {
      const e = board.querySelector(`.gc[data-r="${y}"][data-c="${x}"]`);
      if (e) { e.classList.add("fx-prev"); prevEls.push(e); }
    }
  }
  // 확대·입체는 판 전체에 transform 하나만 걸어서 처리 (칸 배치를 다시 계산하지 않음 → 렉 없음)
  // 판은 늘 BASE px 칸으로 한 번만 배치하고, 바깥 sizer 크기만 변환 뒤 크기로 맞춰서 스크롤 영역을 만듦
  function viewBox(s) {
    const board = el("gBoard"), W = board.offsetWidth, H = board.offsetHeight;
    const pts = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => {
      if (iso) { const k = Math.SQRT1_2; [x, y] = [x * k - y * k, (x * k + y * k) * 0.577]; }
      return [x * s, y * s];
    });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }
  function applyView() {
    const s = zoom / BASE, b = viewBox(s);
    el("gBoard").style.transform = `translate(${-b.x0}px, ${-b.y0}px) scale(${s})${iso ? " scaleY(0.577) rotate(45deg)" : ""}`;
    el("gSizer").style.width = Math.ceil(b.w) + "px";
    el("gSizer").style.height = Math.ceil(b.h) + "px";
  }
  function renderBoard() {
    const w = windowBox(), board = el("gBoard");
    board.style.setProperty("--n", w.c1 - w.c0 + 1);
    board.style.setProperty("--cell", BASE + "px");
    board.classList.toggle("iso", iso);
    applyView();
    let h = "";
    for (let r = w.r0; r <= w.r1; r++) for (let c = w.c0; c <= w.c1; c++) h += cellHtml(r, c);
    board.innerHTML = h;
    board.dataset.mode = mode;
    prevEls = [];
    showPreview(hoverCell);
  }
  // 문제/참고 목록: 같은 식물·같은 이유끼리 묶고, 칸 좌표를 누르면 그 칸으로 이동해서 칸 정보 고정
  let hlEls = [];
  function showIssues(kind) {
    hlEls.forEach((e) => e.classList.remove("g-hl"));
    hlEls = [];
    const box = el("gIssues");
    if (!kind) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    const list = R.issues.filter((x) => x.kind === kind);
    const board = el("gBoard");
    for (const it of list) {
      const e = board.querySelector(`.gc[data-r="${it.r}"][data-c="${it.c}"]`);
      if (e) { e.classList.add("g-hl", "g-hl-" + kind); hlEls.push(e); }
    }
    const groups = new Map();
    for (const it of list) {
      const key = `${it.st.z.p}+${it.st.z.e || 0}|${it.reasons.join(" / ")}`;
      const g = groups.get(key) || { st: it.st, reasons: it.reasons, cells: [] };
      g.cells.push([it.r, it.c]);
      groups.set(key, g);
    }
    const title = kind === "bad" ? "문제: 이대로 두면 못 자라거나 시드는 식물" : "참고: 자라지만 알아 둘 것";
    box.innerHTML = `<div class="g-issues-head">${title} · ${list.length}칸</div>` + (list.length ? [...groups.values()]
      .sort((a, b) => b.cells.length - a.cells.length)
      .map((g) => `<div class="g-issue">${img(plantIcon(g.st.z.p, g.st.z.skinId), "g-ic")}<b>${esc(g.st.p.name)}${g.st.z.e ? ` +${g.st.z.e}` : ""}</b> ×${g.cells.length}
        <div class="g-issue-why">${g.reasons.map(esc).join("<br>")}</div>
        <div class="g-issue-cells">${g.cells.slice(0, 40).map(([r, c]) => `<button type="button" class="mini" data-go="${r},${c}">(${r - CTR}, ${c - CTR})</button>`).join("")}${g.cells.length > 40 ? ` <span class="muted small">외 ${g.cells.length - 40}칸</span>` : ""}</div></div>`).join("")
      : `<p class="muted small">없어요</p>`);
    box.classList.remove("hidden");
    box.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => {
      const [r, c] = b.dataset.go.split(",").map(Number);
      pinned = [r, c];
      renderBoard(); renderDetail(); showIssues(issueView.kind || kind);
      el("gBoard").querySelector(`.gc[data-r="${r}"][data-c="${c}"]`)?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    }));
  }
  function renderSummary() {
    el("gStats").innerHTML = [["개간", R.tilled], ["식물", R.planted], ["문제", R.problems, "bad"], ["참고", R.notes, "note"]]
      .map(([l, v, cls]) => `<div class="g-stat ${v && cls ? cls : ""} ${cls ? "g-stat-btn" : ""} ${cls && issueView.kind === cls && issueView.locked ? "on" : ""}"
        ${cls ? `data-issue="${cls}" role="button" tabindex="0" title="마우스를 올리면 어떤 칸인지 보여요 · 누르면 목록 고정"` : ""}><span>${l}</span><b>${v}</b></div>`).join("");
    el("gStats").querySelectorAll("[data-issue]").forEach((t) => {
      t.addEventListener("mouseenter", () => { if (!issueView.locked) showIssues(t.dataset.issue); });
      t.addEventListener("mouseleave", () => { if (!issueView.locked) showIssues(null); });
      const toggle = () => {
        const same = issueView.locked && issueView.kind === t.dataset.issue;
        issueView = { kind: same ? null : t.dataset.issue, locked: !same };
        showIssues(issueView.kind);
        el("gStats").querySelectorAll("[data-issue]").forEach((x) => x.classList.toggle("on", issueView.locked && x.dataset.issue === issueView.kind));
      };
      t.addEventListener("click", toggle);
      t.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    });
    showIssues(issueView.kind);
    const rows = (map) => [...map.values()].filter((t) => t.amount > 1e-9).sort((a, b) => b.amount - a.amount)
      .map((t) => `<tr><td>${img(itemIcon(t.code), "g-ic")}${esc(itemName(t.code))}${t.enh ? ` <b class="g-enh-inl">+${t.enh}</b>` : ""}</td>
        <td class="num">${fmt(t.amount)}</td><td class="num">${fmt(t.amount * 24, 0)}</td></tr>`).join("");
    const main = rows(R.totals), auto = rows(R.auto);
    const mode2 = (Object.keys(opt.ripen).length ? "숙성 포함 · " : "") + (opt.zone === "mid_cave" ? (opt.echoResonance ? "공명 최적화" : "메아리 추정") : "자동수확");
    el("gProd").innerHTML = (main || auto)
      ? `<table class="g-tbl"><thead><tr><th>산물 <span class="muted small">(${mode2})</span></th><th class="num">시간당</th><th class="num">하루</th></tr></thead>
         <tbody>${main}</tbody>${auto ? `<tbody><tr><th colspan="3" class="g-sub">수분 자동화 (바람꽃 · 항마 원천${opt.revival ? ` · 부활 ${opt.revival * 5}%` : ""})</th></tr>${auto}</tbody>` : ""}</table>
         ${R.blocked ? `<p class="muted small">항마 칸 작물 ${R.blocked}칸은 자동수확이 안 돼서 뺐어요.</p>` : ""}`
      : `<p class="muted">식물을 심으면 시간당·하루 생산량이 나와요.</p>`;
    // 준비물
    const need = new Map(), addN = (k, label, icon, n = 1) => {
      const cur = need.get(k) || { label, icon, n: 0 };
      cur.n += n; need.set(k, cur);
    };
    let fences = 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const z = grid[r][c];
      if (!z) continue;
      if (z.p) { const s = D.plants[z.p].seed; addN(`p:${z.p}:${z.e || 0}`, `${s ? itemName(s) : D.plants[z.p].name}${z.e ? ` +${z.e}` : ""}`, s ? itemIcon(s) : plantIcon(z.p)); }
      if (z.orn) addN(`o:${z.orn}:${z.e || 0}`, `${itemName(z.orn)}${z.e ? ` +${z.e}` : ""}`, ornIcon(z));
      if (z.floor) addN(`f:${z.floor}`, itemName(z.floor), itemIcon(z.floor));
      if (z.fences) for (const f of Object.values(z.fences)) { fences++; addN(`e:${fenceCode(f)}`, itemName(fenceCode(f)), itemIcon(fenceCode(f))); }
    }
    const order = { p: 0, o: 1, f: 2, e: 3 };
    el("gNeed").innerHTML = need.size
      ? `<div class="g-need">${[...need.entries()].sort((a, b) => order[a[0][0]] - order[b[0][0]] || b[1].n - a[1].n)
        .map(([, v]) => `<span>${img(v.icon, "g-ic")}${esc(v.label)} <b>×${v.n}</b></span>`).join("")}</div>`
      : `<p class="muted">식물·설치물을 놓으면 필요한 것이 여기 모여요.</p>`;
  }
  function detailHtml(r, c) {
    const z = grid[r]?.[c];
    if (!z) return `<p class="muted">개간 안 된 칸</p>`;
    const cond = R.cm[r][c], st = R.stats.get(r * N + c);
    const condTxt = cond.size ? [...cond].map((x) => `<span class="g-chip" style="--c:${COND_COLOR[x] || "#888"}">${COND_KR[x] || x}</span>`).join("") : "없음";
    const rows = [];
    if (z.orn) {
      rows.push(`<h4>${img(ornIcon(z), "g-ic")}${esc(itemName(z.orn))}${z.e ? ` +${z.e}` : ""}</h4>`);
      if (D.items[z.orn]?.perk) rows.push(`<p class="muted small">${esc(D.items[z.orn].perk)}</p>`);
      if (EMIT[z.orn]) rows.push(`<div>효과 거리 <b>${emitterRange(z.orn, z.e, opt, cond.has("composted"))}칸</b> (${COND_KR[EMIT[z.orn]]}, 가로+세로) <span class="muted small">${CH_KR[EMIT_CH[z.orn]]}</span></div>`);
      if (z.orn === "compost_bin") rows.push(`<div class="muted small">퇴비: 지표 효과 · 뿌리장벽에 막힘</div>`);
      if (z.orn === "mana_sprayer") rows.push(`<div class="muted small">포션 공급: 지상 효과 · 낡은 울타리에 막힘 (공급 효과는 불러온 칸 효과로만 반영)</div>`);
    } else if (st) {
      const p = st.p;
      rows.push(`<h4>${img(plantIcon(st.z.p, st.z.skinId), "g-ic")}${esc(p.name)}${st.e ? ` +${st.e}` : ""}${st.virtual ? ` <span class="muted small">(바람꽃 수분으로 생기는 칸)</span>` : ""}</h4>`);
      if (st.problems.length) rows.push(`<div class="g-warn">${st.problems.map(esc).join("<br>")}</div>`);
      if (st.antiMagic && st.prod) rows.push(`<div class="g-notice">항마 칸 → 자동수확 안 됨 (수분 원천으로는 쓸 수 있음)</div>`);
      if (p.oneShot && st.pollFed && !st.antiMagic) rows.push(`<div class="muted small">바람꽃 수분으로 계속 다시 채워지는 칸 → 작물량의 "수분 자동화"에서 셈 (원천이 항마 칸일 때만)</div>`);
      else if (p.oneShot && !st.virtual && !st.antiMagic) rows.push(`<div class="muted small">일회성 작물: 수확하면 사라짐 → 바로 다시 심는다고 보고 계산</div>`);
      const emits = EMIT[st.z.p] || (st.z.p === "star_flower" && opt.zone === "starlight_plateau" ? "sunlit" : null);
      if (emits) rows.push(`<div>효과 거리 <b>${emitterRange(st.z.p, st.z.e, opt, cond.has("composted"))}칸</b> (${COND_KR[emits]}) <span class="muted small">${CH_KR[EMIT_CH[st.z.p]]}</span></div>`);
      if (st.z.p === "wind_blossom") rows.push(`<div class="muted small">수분: 지상 효과 · 낡은 울타리에 막힘, 뿌리장벽·꽃 트렐리스 통과</div>`);
      if (st.z.p === "sprawling_vine") rows.push(`<div class="muted small">번식: 옆 빈 칸으로 · 뿌리장벽·낡은 울타리에 막힘, 꽃 트렐리스 통과</div>`);
      if (st.spread) rows.push(`<div class="muted small">옆 너울덩굴이 번식해서 생기는 칸</div>`);
      if (st.prod) {
        rows.push(`<div>산물 ${img(itemIcon(st.outputCode), "g-ic")}${esc(itemName(st.outputCode))}${st.outputEnh ? " +1" : ""}
          · 시간당 <b>${fmt(st.perHour, 2)}</b> · 하루 <b>${fmt(st.perHour * 24)}</b></div>`);
        rows.push(`<div>생산 배율 <b>×${st.m.toFixed(3)}</b>${st.parts.length ? ` <span class="muted small">= ${st.parts.map(([l, x]) => `${esc(l)} ×${+x.toFixed(3)}`).join(" · ")}</span>` : ""}${opt.plenty ? ` <span class="muted small">· 풍요 ×${plentyMul(opt).toFixed(3)}</span>` : ""}</div>`);
        rows.push(`<div class="muted small">자라는 시간 ${fmtMs(st.growEff)} · 생산 간격 ${fmtMs(st.intervalEff)} · 최대 수확 ${st.harvests >= 1e9 ? "∞" : st.harvests.toLocaleString()}회 · 한 생애 ${fmtMs(st.cycle)}</div>`);
        if (st.ripen) {
          const rp = st.ripen;
          rows.push(`<div class="g-ripen-info">숙성: ${rp.k}강 산물 → ${rp.kind === "native" ? `${esc(itemName(st.prod.ripen.itemCode))} +${rp.k} (숙성 10분 고정)` : `+${rp.k + 1} ((기본 생산 ${fmtMs(rp.bProd)} + 기본 성장 ${fmtMs(rp.bGrow)}) × ${rp.f.toFixed(2)}, 효과 무시)`}
            <br>숙성 1개 ${fmtMs(rp.tr)} · 평소 1개 ${fmtMs(rp.tn)} · 숙성 대상 ${(rp.q * 100).toFixed(1)}%
            <br>${rp.outs.map((x) => `${esc(itemName(x.code))} +${x.enh} <b>${fmt(x.amount, 2)}</b>/시간`).join(" · ")} <span class="muted">(숙성 전 ${fmt(rp.before, 2)}/시간)</span></div>`);
        }
        if (st.inherit > 0) rows.push(`<div class="muted small">유전 (산물 +1) 확률 ${(st.inherit * 100).toFixed(1)}%</div>`);
      } else rows.push(`<div class="muted small">산물 없음 (효과용 식물)</div>`);
      rows.push(`<div class="muted small">이웃: 같은 작물 ${st.same} · 종류 ${st.diversity}</div>`);
      const pcs = [...st.pc];
      if (pcs.length) rows.push(`<div>식물 상태 ${pcs.map((x) => `<span class="g-chip">${PCOND_KR[x] || x}</span>`).join("")}</div>`);
    } else rows.push(`<h4>빈 흙${z.floor ? ` · ${esc(itemName(z.floor))}` : ""}</h4>`);
    rows.push(`<div>토양 ${condTxt}</div>`);
    if (z.fences) rows.push(`<div class="muted small">울타리 ${Object.entries(z.fences).map(([s, f]) => `${{ t: "위", r: "오른쪽", b: "아래", l: "왼쪽" }[s]} ${esc(itemName(fenceCode(f)))}`).join(" · ")}</div>`);
    rows.push(`<div class="muted small">칸 (${r - CTR}, ${c - CTR})</div>`);
    return rows.join("");
  }
  function renderDetail() {
    const at = pinned || hoverCell;
    el("gDetail").innerHTML = at ? detailHtml(at[0], at[1]) : `<p class="muted">칸에 마우스를 올리거나, 보기 모드에서 누르면 효과와 상태가 보여요.</p>`;
  }
  function refresh() {
    R = compute();
    renderBoard(); renderSummary(); renderDetail(); renderRipen(); renderRenew(); renderBrew();
    el("gUndo").disabled = !undo.length; el("gRedo").disabled = !redo.length;
    el("gReset").disabled = !base;
    saveNow();
  }

  // ------------------------------------------------------------ 팔레트 · 환경
  function renderPalette() {
    const box = el("gPalette");
    const btn = (key, val, label, icon, extra = "") => `<button type="button" class="g-pi ${sel[key] === val ? "on" : ""}" data-k="${key}" data-v="${val}" title="${esc(extra || label)}">${img(icon, "g-ic")}<span>${esc(label)}</span></button>`;
    let h = "";
    if (mode === "view") h = `<p class="muted small">칸을 누르면 그 칸 정보가 고정돼요. 다시 누르면 풀려요.</p>`;
    else if (mode === "plant") {
      h = `<div class="g-pal">${Object.entries(D.plants).filter(([k]) => !k.startsWith("aging_"))
        .map(([k, p]) => btn("plant", k, p.name, plantIcon(k), `${p.name} · 자라는 시간 ${fmtMs(p.growTime_ms)}${p.produces[0] ? ` · ${itemName(p.produces[0].itemCode)} ${fmtMs(p.produces[0].interval_ms)}마다` : ""}`)).join("")}</div>
        <label class="g-inl">작물 강화 <input id="gEnhPlant" type="number" class="num" min="0" max="${PLANT_MAX}" value="${enhPlant}"></label>
        <span class="muted small">누르거나 끌어서 심기 · 같은 작물(같은 강화)을 누르면 뽑기</span>`;
    } else if (mode === "orn") {
      h = `<div class="g-pal">${D.ornaments.map((k) => btn("orn", k, itemName(k), itemIcon(k), D.items[k]?.perk || "")).join("")}</div>
        <label class="g-inl">설치물 강화 <input id="gEnhOrn" type="number" class="num" min="0" max="${ORN_MAX}" value="${enhOrn}"></label>
        <span class="muted small">수정 분수·요정 등불 거리 = 강화 + 1</span>`;
    } else if (mode === "floor") {
      h = `<div class="g-pal">${D.floors.map((k) => btn("floor", k, itemName(k), itemIcon(k))).join("")}
        ${D.fences.map((k) => btn("floor", k, itemName(k), itemIcon(k), "칸의 가장자리 근처를 누르면 그 변에 설치/제거")).join("")}</div>
        <span class="muted small">물길 = 습기, 용암길 = 사막화 · 울타리는 칸 가장자리를 누르기 · 뿌리장벽 = 지표 효과(습기·독기·퇴비) 막음 · 낡은 울타리 = 지상 효과(항마·수분·포션 범위) 막음 · 햇살은 둘 다 통과 · 꽃 트렐리스는 모두 통과하고 둘러싼 곳을 침입·습격에서 보호</span>`;
    } else if (mode === "fx") {
      const cur = FX.find((f) => f.id === sel.fx);
      h = `<div class="g-pal">${FX.map((f) => btn("fx", f.id, f.op === "area" ? f.label : `${f.t === "soil" ? "토양" : "식물"} ${f.label}`, f.item ? itemIcon(f.item) : "", f.note)).join("")}</div>`;
      if (cur?.op === "area") {
        const range = emitterRange(cur.like, enhFx, opt, false);
        h += `<div class="row wrap"><label class="g-inl">${esc(cur.label)} 강화 <input id="gEnhFx" type="number" class="num" min="0" max="${PLANT_MAX}" value="${enhFx}"></label>
          <span class="small">범위 <b id="gFxRange">${range}</b>칸 (가로+세로, ${esc(D.plants[cur.like]?.name || "")} +${enhFx}와 같음${opt.vein ? "" : " · 맥읽기가 꺼져 있으면 강화해도 안 커짐"})</span></div>
          <span class="muted small">칸을 누르면 그 칸 중심으로 범위 안 작물에 한 번에 써요 (점선 = 닿는 칸) · 이미 잠식된 작물을 누르면 범위 전체 해제 · 지상 효과라 낡은 울타리·미개간 칸에서 막혀요 (뿌리장벽은 통과)</span>`;
      } else h += `<span class="muted small">토양 효과는 칸에, 식물 효과는 심긴 작물에 · 누르면 켜고 끔</span>`;
    } else if (mode === "enh") h = `<p class="muted small">왼쪽 클릭 +1 · 오른쪽 클릭 −1 (작물 최대 ${PLANT_MAX}, 설치물 최대 ${ORN_MAX})</p>`;
    else if (mode === "erase") h = `<p class="muted small">누를 때마다 작물·설치물 → 바닥재 → 울타리·토양 효과 순서로 지워요. 흙은 남아요 (흙은 개간에서 지우기).</p>`;
    else if (mode === "till") {
      const opts = [`<option value="">밭 넓히기 단계 선택</option>`, `<option value="0">기본 5×5 · ${stageTiles(0)}칸</option>`];
      for (let s = 1; s <= 20; s++) opts.push(`<option value="${s + 3}">${s}단계 · ${stageTiles(s + 3)}칸</option>`);
      h = `<p class="muted small">빈 칸을 누르면 개간, 빈 흙을 누르면 되돌리기 (뭔가 있는 칸은 안 지워져요)</p>
        <div class="row wrap"><select id="gStage">${opts.join("")}</select><button type="button" id="gStageApply" class="mini">이 모양으로</button>
        <button type="button" id="gClearAll" class="mini danger">전체 비우기</button></div><div id="gCost" class="muted small"></div>`;
    }
    box.innerHTML = h;
    box.querySelectorAll(".g-pi").forEach((b) => b.addEventListener("click", () => { sel[b.dataset.k] = b.dataset.v; renderPalette(); }));
    el("gEnhPlant")?.addEventListener("input", (e) => { enhPlant = clamp(e.target.value, 0, PLANT_MAX); });
    el("gEnhOrn")?.addEventListener("input", (e) => { enhOrn = clamp(e.target.value, 0, ORN_MAX); });
    el("gEnhFx")?.addEventListener("input", (e) => {
      enhFx = clamp(e.target.value, 0, PLANT_MAX);
      const cur = FX.find((f) => f.id === sel.fx);
      if (cur) el("gFxRange").textContent = emitterRange(cur.like, enhFx, opt, false);
      showPreview(hoverCell);
    });
    if (mode === "till") {
      el("gStage").addEventListener("change", (e) => showCost(e.target.value));
      el("gStageApply").addEventListener("click", () => {
        const v = el("gStage").value;
        if (v === "") return;
        snapshot(); applyStage(+v); refresh();
      });
      el("gClearAll").addEventListener("click", () => {
        if (!confirm("배치를 모두 비울까요? (되돌리기 가능)")) return;
        snapshot(); grid = blank(); applyStage(0); refresh();
      });
    }
  }
  const inStage = (r, c, R2) => (Math.abs(r - CTR) <= 2 && Math.abs(c - CTR) <= 2) || (R2 > 0 && Math.abs(r - CTR) + Math.abs(c - CTR) <= R2);
  function stageTiles(R2) { let n = 0; for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (inStage(r, c, R2)) n++; return n; }
  function applyStage(R2) {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (inStage(r, c, R2)) { if (!grid[r][c]) grid[r][c] = {}; } else grid[r][c] = null;
    }
  }
  function showCost(v) {
    const box = el("gCost");
    if (v === "" || v === undefined) { box.innerHTML = ""; return; }
    const R2 = +v, cost = [];
    for (let r = 4; r <= R2; r++) { const n = stageTiles(r) - stageTiles(r === 4 ? 0 : r - 1); if (n > 0) cost.push([r - 3, n]); }
    const total = cost.reduce((a, [, n]) => a + n, 0);
    box.innerHTML = cost.length ? `${img(itemIcon("engraving_stone"), "g-ic")}각인석 ${cost.map(([e, n]) => `+${e} ×${n}`).join(" · ")} <b>(총 ${total}개)</b> · 지금 배치 밖의 칸은 지워져요`
      : "기본 밭 (각인석 0개) · 지금 배치 밖의 칸은 지워져요";
  }
  function renderEnv() {
    const zc = zoneCoeff(opt);
    const num = (k, label, max, hint = "") => `<label class="g-env-row" title="${esc(hint)}"><span>${label}</span><input type="number" class="num" data-o="${k}" min="0" max="${max}" value="${opt[k]}"></label>`;
    const chk = (k, label, hint = "") => `<label class="check g-env-chk" title="${esc(hint)}"><input type="checkbox" data-o="${k}" ${opt[k] ? "checked" : ""}> ${label}</label>`;
    const live = profile ? `<b>${esc(profile.nickname)}</b> 거주 ${esc(D.zones[profile.currentZone] || profile.currentZone || "-")}` : "";
    el("gEnv").innerHTML = `
      <div class="g-env-sec"><h4>지역</h4>
        ${live ? `<p class="small">${live}</p>` : ""}
        <select data-o="zone">${Object.entries(ZONES).map(([k, v]) => `<option value="${k}" ${opt.zone === k ? "selected" : ""}>${v}</option>`).join("")}</select>
        <p class="muted small">${esc(ZONE_NOTE[opt.zone] || "")}</p>
        ${num("familiar", "낯익은 터", 10, "지역 효과 계수 +0.1/레벨")}
        ${chk("fog", "안개 해방 (+1)")}${chk("raid", "지역 효과 버프 (+0.5)", "습격 방어 성공 · 수호의 향로")}
        <p class="small">지역 효과 계수 <b>${zc.toFixed(2)}</b></p>
        ${opt.zone === "mid_cave" ? chk("echoResonance", "공명포션으로 수확 순서 맞춤") : ""}
      </div>
      <div class="g-env-sec"><h4>마법</h4>
        ${num("rootDom", "뿌리 지배 (이슬뿌리 거리+)", 2)}${num("resist", "과밀 저항", 2)}
        ${num("timeM", "시간 숙련 (생산 간격−)", 10)}${num("soilM", "토양 숙련 (자라는 시간−)", 10)}
        ${num("plenty", "풍요의 손길 (5%/레벨 추가)", 3)}${num("inheritance", "유전 (산물 +1)", 5)}${num("revival", "부활 (수분 자동화)", 3)}
        ${chk("sturdy", "단단한 줄기 (강화 작물 수명 ×(강화+1))")}${chk("vein", "맥읽기 (강화만큼 효과 거리+)")}
      </div>
      <div class="g-env-sec"><h4>양조 · 강화</h4>
        ${num("wick", "심지 숙련 (강화 성공률+)", 10)}${num("flame", "불꽃 숙련 (연성 시간−)", 10)}
        ${num("luck", "행운 숙련 (양조 2배)", 10)}${num("finish", "마감 숙련 (제작 +1)", 10)}
        <p class="muted small">솥 강화도는 포션 양조 카드에서 포션마다 넣어요</p>
        <p class="muted small">${esc(brewZoneNote())}</p>
      </div>
      <div class="g-env-sec"><h4>켜 둔 포션 · 가정</h4>
        ${chk("harvest", "촉진포션 (생산 ×1.5)")}${chk("mossJelly", "이끼젤리 (습기 거리 +1)")}${chk("venom", "맹독포션 (독 거리 +1)")}
        ${chk("gust", "질풍포션 (수분 간격 ½)")}${chk("compost", "퇴비함에 재료 공급 (인접 식물 강화 +1)")}
        ${num("uptime", "가동률 %", 100)}
      </div>
      ${profile?.spellLevels ? `<details class="g-env-sec"><summary>배운 마법 전체 (${Object.keys(profile.spellLevels).length})</summary>
        <div class="g-spells">${Object.entries(profile.spellLevels).sort((a, b) => (D.skills[a[0]] || a[0]).localeCompare(D.skills[b[0]] || b[0]))
          .map(([k, v]) => `<span class="${(profile.disabledSpells || []).includes(k) ? "off" : ""}">${esc(D.skills[k] || k)} <b>${v}</b></span>`).join("")}</div>
        ${(profile.disabledSpells || []).length ? `<p class="muted small">흐린 것은 꺼 둔 마법</p>` : ""}</details>` : ""}`;
    el("gEnv").querySelectorAll("[data-o]").forEach((inp) => inp.addEventListener("change", () => {
      snapshot();
      const k = inp.dataset.o;
      opt = normOpt({ ...opt, [k]: inp.type === "checkbox" ? inp.checked : inp.value });
      renderEnv(); refresh();
    }));
  }
  // ------------------------------------------------------------ 포션 양조 (강화 기댓값 탭의 ENH 계산을 그대로 씀)
  let CD = null;                                         // craft_data.json (ENH.loadCraftData)
  // 만들 포션 목록. want: 시간당 만들 개수, produceMax: "auto" = 텃밭에서 실제로 나오는 최고 강화도, open: 펼침
  let BREWS = [{ key: "explosion_potion", level: 4, want: 1, produceMax: "auto", open: true }];
  // 솥 강화도: 포션마다 직접 입력 (b.cauldron 강화솥 / b.craftCauldron 양조솥).
  // b.perStage 면 단계마다 따로: b.stageC = { "e3": +3→+4 강화솥, "b1": +1 재료 양조솥, ... } (비우면 위 값)
  const brewC = (b, k) => (b && Number.isFinite(b[k]) ? b[k] : k === "cauldron" ? opt.cauldronLv : opt.craftCauldronLv);
  const brewS = (b) => {
    const s = { zone: opt.zone || "none", familiar: opt.familiar, fog: opt.fog, buff: opt.raid,
      wick: opt.wick, flame: opt.flame, luck: opt.luck, finish: opt.finish,
      cauldron: brewC(b, "cauldron"), craftCauldron: brewC(b, "craftCauldron") };
    if (b?.perStage) {
      const st = b.stageC || {};
      s.cauldronAt = (lv) => (Number.isFinite(st["e" + lv]) ? st["e" + lv] : s.cauldron);
      s.craftCauldronAt = (lv) => (Number.isFinite(st["b" + lv]) ? st["b" + lv] : s.craftCauldron);
    }
    return s;
  };
  // 지금 지역의 양조·강화 지역 효과 (포션 기준)
  function brewZoneNote() {
    if (typeof ENH === "undefined") return "";
    const s = brewS(), pow = ENH.zonePower(s);
    const enh = ENH.zoneFx(s, "potion", "enhance"), brew = ENH.zoneFx(s, "potion", "potion");
    const parts = [];
    if (brew.bonusLevel > 0) parts.push(`양조 결과 ${(brew.bonusLevel * 100).toFixed(1)}% 확률로 +1`);
    if (enh.bonusLevel > 0) parts.push(`강화 성공 시 ${(enh.bonusLevel * 100).toFixed(1)}% 확률로 +1 더`);
    if (enh.refund > 0) parts.push(`강화 실패 시 ${(enh.refund * 100).toFixed(0)}% 확률로 재료 모두 반환`);
    if (enh.rateMultiplier !== 1) parts.push(`강화 성공률 ×${enh.rateMultiplier.toFixed(2)}`);
    if (enh.timeMultiplier !== 1) parts.push(`연성 시간 ×${enh.timeMultiplier.toFixed(2)}`);
    const name = ZONES[opt.zone] || "지역 없음";
    return parts.length ? `${name} (지역 효과 ${Math.round(pow * 100)}%): ${parts.join(" · ")}`
      : `${name}: 포션 양조·강화에 지역 효과 없음`;
  }
  // 목표 포션을 꾸준히 만들 때 단계별 솥 수 · 작물 소모
  //   ENH.craft 가 목표 1개당 단계별 양조 시도 수·강화 시도 수(와 1회 시간)를 줌
  //   목표: 시간당 N개. 각 단계 솥 수 = N × (목표 1개당 그 단계 시도 수, 실패 포함) × 1회 시간 ÷ 1시간
  //   → 낮은 강화도는 1회 시간이 절반씩이라 솥이 덜 듦
  //   목표보다 높게 나온 것(석양 절벽 +2 등)은 만든 개수로 안 침 (mode "exact")
  function brewProduceMax(b) {
    if (b.produceMax !== "auto") return clamp(b.produceMax, 0, 5);
    let mx = 0;
    for (const map of [R.totals, R.auto]) for (const t of map.values()) if (t.amount > 1e-9) mx = Math.max(mx, t.enh);
    return mx;
  }
  function brewPlan(b) {
    const item = CD.byKey[b.key];
    if (!item) return null;
    const s = brewS(b);
    const r = ENH.craft(CD, b.key, b.level, s, { mode: "exact", rawMax: 0, produceMax: brewProduceMax(b) });
    if (!r || !r.raw.length) return null;
    const jobs = [];
    for (const st of r.steps) {
      const n = st.node;
      if (!n.leaf && st.tries > 0) jobs.push({ kind: n.recipe.kind === "potion" ? "양조" : "제작", item: n.item, level: n.inputLevels[0],
        label: `${n.item.name} ${n.recipe.kind === "potion" ? "양조" : "제작"} (재료 +${n.inputLevels.join(", +")})`, per: st.tries, ms: n.craftMs, depth: st.depth, order: -1,
        stage: "b" + Math.max(...n.inputLevels), pot: s.craftCauldronAt ? s.craftCauldronAt(Math.max(...n.inputLevels)) : s.craftCauldron });
      if (n.enhance) for (const x of n.enhance.stages) {
        const per = st.count * x.attempts;
        if (per > 0) jobs.push({ kind: "강화", item: n.item, level: x.level, label: `${n.item.name} +${x.level} → +${x.level + 1} 강화`,
          per, ms: x.durationMs, depth: st.depth, order: x.level, stage: "e" + x.level, pot: s.cauldronAt ? s.cauldronAt(x.level) : s.cauldron });
      }
    }
    const tops = jobs.filter((j) => j.item.key === b.key);
    const top = tops.filter((j) => j.kind === "강화").sort((x, y) => y.level - x.level)[0] || tops[0];
    if (!top) return null;
    const perHour = b.want;
    for (const j of jobs) { j.perHour = j.per * perHour; j.cauldrons = (j.per * perHour * j.ms) / 3600000; j.top = j === top; }
    jobs.sort((x, y) => y.depth - x.depth || (x.kind === "강화") - (y.kind === "강화") || x.order - y.order);
    const raw = r.raw.map((x) => ({ ...x, perHour: x.count * perHour }));
    const over = (r.root.enhance?.overshot || 0) * perHour;     // 목표보다 높게 나와서 버려지는(목표로 안 치는) 개수
    const pots = jobs.reduce((a, j) => a + Math.ceil(j.cauldrons - 1e-9), 0);
    return { item, perHour, jobs, raw, r, over, pots };
  }

  // ---- 모자란 작물 → 식물 몇 개 더 심으면 되는지
  // 식물 1개가 낸 산물을 "산물+강화도" 별로
  function plantOuts(st) {
    if (st.ripen) return st.ripen.outs.map((o) => [`${o.code}+${o.enh}`, o.amount]);
    const inh = Math.max(0, Math.min(1, st.inherit || 0));
    return [[`${st.outputCode}+${st.outputEnh}`, st.perHour * (1 - inh)], [`${st.outputCode}+${st.outputEnh + 1}`, st.perHour * inh]];
  }
  // 빈 흙(토양 효과·이웃 없음)에 하나 심었을 때: 지역·마법·켜 둔 포션 효과만
  function hypoStat(pid, e) {
    const p = D.plants[pid], prod = p?.produces?.[0], o = opt, zc = zoneCoeff(o);
    if (!prod) return null;
    const cond = new Set(o.zone === "misty_swamp" ? ["humid"] : []);
    const pc = new Set(pid === "poison_flower" ? ["poison_immune"] : []);
    if (pid === "nightshade_sprout") return null;                               // 습기+독 배치가 따로 필요
    if (o.zone !== "advanced_volcano" && (p.waterKills || pid === "fire_vine") && cond.has("humid")) return null;
    const { m } = multiplier(pid, cond, pc, 0, 0, o, p.oneShot, 0);
    if (!(m > 0)) return null;
    const e1 = e + 1;
    const intervalEff = (prod.interval_ms || 0) * Math.pow(Math.max(0, 1 - 0.01 * o.timeM), e1);
    const growEff = p.growTime_ms * Math.pow(Math.max(0, 1 - 0.05 * o.soilM), e1);
    const baseH = p.maxHarvests == null ? 1e9 : p.maxHarvests;
    const sturdyH = o.sturdy && e > 0 && baseH < 1e9 ? baseH * e1 : baseH;
    const harvests = o.zone === "golden_fields" && sturdyH < 1e9 ? Math.floor(sturdyH * (1 + 0.5 * zc)) : sturdyH;
    const cycle = growEff + harvests * intervalEff;
    const events = cycle > 0 ? (harvests / cycle) * 3600000 * (o.uptime / 100) : 0;
    const st = { p, prod, m, cycle, harvests, events, paused: false, inherit: inheritChance(e, o.inheritance),
      perHour: events * m * plentyMul(o), outputCode: prod.itemCode, outputEnh: 0 };
    st.ripen = ripenPlan(st, { p: pid, e }, o, zc);
    if (st.ripen) st.perHour = st.ripen.outs.reduce((a, x) => a + x.amount, 0);
    return st;
  }
  // 산물 code +enh 를 더 얻으려면: 식물 1개(또는 수분 칸 1개)당 시간당 몇 개인지
  function supplyFor(code, enh) {
    const key = `${code}+${enh}`;
    const pids = Object.keys(D.plants).filter((pid) => !pid.startsWith("aging_")
      && D.plants[pid].produces.some((x) => x.itemCode === code || x.ripen?.itemCode === code));
    if (!pids.length) return null;
    // 1) 지금 텃밭의 같은 식물(자동수확되는 것) 평균 → 토양·이웃·숙성까지 실제와 같게
    let best = null;
    for (const pid of pids) {
      const groups = new Map();
      for (const st of R.stats.values()) {
        if (st.virtual || st.z.p !== pid || st.antiMagic || st.paused || st.pollFed) continue;
        const e = st.z.e || 0, g = groups.get(e) || { n: 0, amt: 0 };
        g.n++;
        for (const [k, a] of plantOuts(st)) if (k === key) g.amt += a;
        groups.set(e, g);
      }
      for (const [e, g] of groups) {
        const per = g.amt / g.n;
        if (per > 1e-9 && (!best || per > best.per)) best = { pid, e, per, how: "avg", n: g.n };
      }
    }
    if (best) return best;
    // 2) 수분 자동화로만 나오는 작물 → 수분 칸 1개당
    let cells = 0, ppid = null;
    for (const st of R.stats.values()) {
      if (!st.pollFed || !st.p.oneShot || st.antiMagic || st.paused || !pids.includes(st.z.p)) continue;
      cells++; ppid = st.z.p;
    }
    const autoAmt = R.auto.get(key)?.amount || 0;
    if (cells && autoAmt > 0) return { pid: ppid, e: null, per: autoAmt / cells, how: "poll", n: cells };
    // 3) 텃밭에 없음 → 빈 흙에 하나 심었다고 보고 (강화도는 텃밭에 흔한 강화도, 없으면 +0)
    for (const pid of pids) {
      const es = [...R.stats.values()].filter((st) => !st.virtual && st.z.p === pid).map((st) => st.z.e || 0);
      const e = es.length ? es.sort((a, b) => es.filter((x) => x === b).length - es.filter((x) => x === a).length)[0] : 0;
      const st = hypoStat(pid, e);
      if (!st) continue;
      const per = plantOuts(st).filter(([k]) => k === key).reduce((a, [, v]) => a + v, 0);
      if (per > 1e-9) return { pid, e, per, how: "hypo" };
    }
    return { pid: pids[0], e: null, per: 0, how: "none" };
  }
  function shortageText(code, enh, lack) {
    const sp = supplyFor(code, enh);
    if (!sp) return `<span class="muted">이 작물을 내는 식물이 없어요</span>`;
    const name = D.plants[sp.pid]?.name || sp.pid;
    if (sp.how === "none") {
      const why = enh > 0 && !opt.inheritance ? "유전 마법이 없으면 +1 이상이 안 나와요"
        : D.plants[sp.pid]?.produces?.[0]?.ripen ? "노을목 숙성을 켜야 나와요" : "이 조건에선 안 나와요";
      return `<span class="muted">${esc(name)}: ${why}</span>`;
    }
    const n = Math.ceil(lack / sp.per - 1e-9);
    if (sp.how === "poll") return `<b>수분 칸 ${n}개</b> 더 <span class="muted small">(${esc(name)} · 칸당 ${fmt(sp.per, 1)}/시간, 바람꽃 + 항마 원천 배치)</span>`;
    const src = sp.how === "avg" ? `지금 심은 ${sp.n}개 평균` : "빈 흙 기준 · 지역·마법·포션 효과";
    return `<b>${esc(name)} +${sp.e} ${n}개</b> 더 심기 <span class="muted small">(1개당 ${fmt(sp.per, 1)}/시간 · ${src})</span>`;
  }

  function renderBrew() {
    const box = el("gBrew");
    if (!box || !CD) return;
    const potions = CD.items.filter((it) => it.type === "potion" && CD.recipes.some((rc) => rc.output === it.key && rc.kind === "potion" && !rc.inputs.includes(it.key)))
      .sort((a, b) => a.name.localeCompare(b.name));
    const have = new Map();
    for (const map of [R.totals, R.auto]) for (const t of map.values()) have.set(`${t.code}+${t.enh}`, (have.get(`${t.code}+${t.enh}`) || 0) + t.amount);
    const need = new Map();                                  // 모든 포션 합친 작물 소모
    let potsAll = 0;
    const items = BREWS.map((b, i) => {
      const plan = brewPlan(b);
      if (plan) {
        potsAll += plan.pots;
        for (const x of plan.raw) {
          const k = `${x.item.key}+${x.level}`, cur = need.get(k) || { item: x.item, level: x.level, perHour: 0 };
          cur.perHour += x.perHour; need.set(k, cur);
        }
      }
      const pname = CD.byKey[b.key]?.name || b.key;
      const head = `${img(itemIcon(b.key) || cdn(`potions/${b.key}.png`), "g-ic")}<b>${esc(pname)} +${b.level}</b>
        <span class="muted">시간당 ${fmt(b.want, 2)}개${plan ? ` · 솥 ${plan.pots}개` : " · 계산 불가"}</span>`;
      let body = `<div class="row wrap g-brew-ctl">
        <select data-b="${i}" data-f="key">${potions.map((p) => `<option value="${p.key}" ${p.key === b.key ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
        <label class="g-inl">목표 강화 <input data-b="${i}" data-f="level" type="number" class="num" min="0" max="20" value="${b.level}"></label>
        <label class="g-inl">시간당 만들 개수 <input data-b="${i}" data-f="want" type="number" class="num" min="0.01" step="any" value="${b.want}"></label>
        <label class="g-inl" title="양조에 넣는 작물은 이 강화도까지 텃밭에서 그대로 나온다고 봄">작물 최대 강화
          <select data-b="${i}" data-f="produceMax"><option value="auto" ${b.produceMax === "auto" ? "selected" : ""}>자동 (텃밭 기준 +${brewProduceMax(b)})</option>
          ${[0, 1, 2, 3].map((v) => `<option value="${v}" ${b.produceMax === v ? "selected" : ""}>+${v}</option>`).join("")}</select></label></div>
        <div class="row wrap g-brew-ctl">
          <label class="g-inl">양조솥 +<input data-b="${i}" data-f="craftCauldron" type="number" class="num" min="0" max="50" value="${brewC(b, "craftCauldron")}"></label>
          <label class="g-inl">강화솥 +<input data-b="${i}" data-f="cauldron" type="number" class="num" min="0" max="50" value="${brewC(b, "cauldron")}"></label>
          <button type="button" class="mini ${b.perStage ? "on" : ""}" data-b="${i}" data-stagebtn="1">${b.perStage ? "단계별 입력 끄기" : "단계별 입력"}</button>
          ${b.perStage ? `<span class="muted small">아래 표의 "솥 강화"에서 단계마다 바꿔요 (비우면 위 값)</span>` : ""}</div>`;
      if (!plan) body += `<p class="muted">계산할 수 없어요 (레시피나 재료를 못 찾음)</p>`;
      else {
        const byKind = (k) => plan.jobs.filter((j) => j.kind === k).reduce((a, j) => a + Math.ceil(j.cauldrons - 1e-9), 0);
        const exactSum = plan.jobs.reduce((a, j) => a + j.cauldrons, 0);
        body += `<div class="g-brew-sum"><span>하루 <b>${fmt(plan.perHour * 24)}</b>개 (평균)</span>
          <span>필요한 솥 <b>${plan.pots}</b>개 (양조 ${byKind("양조") + byKind("제작")} · 강화 ${byKind("강화")}) <span class="muted small">· 딱 맞게 돌리면 ${exactSum.toFixed(2)}개분</span></span>
          ${plan.over > 1e-9 ? `<span class="g-neg">목표보다 높게 나온 +${b.level + 1} 이상 ${fmt(plan.over, 2)}개/시간은 만든 개수로 안 침</span>` : ""}</div>
          <table class="g-tbl"><thead><tr><th>단계</th><th class="num">솥 강화</th><th class="num">1회 시간</th><th class="num">시간당 횟수</th><th class="num">필요 솥</th><th class="num">솥 수</th></tr></thead><tbody>
          ${plan.jobs.map((j) => `<tr class="${j.top ? "g-top" : ""}"><td>${esc(j.label)}${j.top ? ' <span class="g-chip">최종</span>' : ""}</td>
            <td class="num">${b.perStage ? `+<input data-b="${i}" data-stage="${j.stage}" type="number" class="num g-stage-in" min="0" max="50" value="${Number.isFinite(b.stageC?.[j.stage]) ? b.stageC[j.stage] : ""}" placeholder="${j.stage[0] === "e" ? brewC(b, "cauldron") : brewC(b, "craftCauldron")}">` : `+${j.pot}`}</td>
            <td class="num">${fmtMs(j.ms)}</td><td class="num">${fmt(j.perHour, 2)}</td><td class="num">${j.cauldrons.toFixed(2)}</td><td class="num"><b>${Math.ceil(j.cauldrons - 1e-9)}</b></td></tr>`).join("")}
          </tbody></table>
          <p class="muted small">이 포션의 작물 소모: ${plan.raw.map((x) => `${esc(x.item.name)} +${x.level} ${fmt(x.perHour, 2)}/시간`).join(" · ")}</p>`;
      }
      return `<details class="g-brew-item" data-b="${i}" ${b.open ? "open" : ""}><summary>${head}
        <button type="button" class="mini danger g-brew-del" data-del="${i}" title="이 포션 빼기">✕</button></summary>${body}</details>`;
    });
    // 전체 작물 소모 · 부족하면 식물 몇 개 더
    const needRows = [...need.values()].sort((a, b) => b.perHour - a.perHour).map((x) => {
      const code = x.item.key, made = have.get(`${code}+${x.level}`) || 0, left = made - x.perHour;
      return `<tr><td>${img(itemIcon(code), "g-ic")}${esc(x.item.name)} +${x.level}</td><td class="num">${fmt(x.perHour, 2)}</td>
        <td class="num">${made > 0 ? fmt(made, 1) : '<span class="muted">안 나옴</span>'}</td>
        <td class="num ${left < 0 ? "g-neg" : ""}">${left < 0 ? `부족 ${fmt(-left, 1)}` : fmt(left, 1)}</td>
        <td>${left < 0 ? shortageText(code, x.level, -left) : ""}</td></tr>`;
    }).join("");
    box.innerHTML = `<p class="muted small">${esc(brewZoneNote())} · 심지 ${opt.wick} · 불꽃 ${opt.flame} · 행운 ${opt.luck} (숙련은 텃밭 환경에서 바꿈 · 솥 강화도는 포션마다)</p>
      ${items.join("")}
      <button type="button" class="mini" id="gBrewAdd">+ 포션 추가</button>
      ${BREWS.length ? `<h4 class="g-sub-h">전체 (포션 ${BREWS.length}종 · 솥 ${potsAll}개) · 작물 소모 (시간당)</h4>
      <table class="g-tbl"><thead><tr><th>재료</th><th class="num">소모</th><th class="num">텃밭 생산</th><th class="num">남음</th><th>부족하면</th></tr></thead><tbody>${needRows}</tbody></table>
      <p class="muted small">더 심을 식물 수: 지금 텃밭에 같은 식물이 있으면 그 평균(토양 효과·이웃·과밀·숙성까지 실제와 같게), 없으면 빈 흙에 심었다고 보고 지역·마법·켜 둔 포션 효과만 적용. 새로 심는 식물끼리 붙으면 과밀로 더 필요할 수 있어요.</p>` : ""}`;
    const save = () => store("garden_brews", BREWS);
    box.querySelectorAll("[data-f]").forEach((inp) => inp.addEventListener("change", () => {
      const b = BREWS[+inp.dataset.b], f = inp.dataset.f;
      if (f === "key") b.key = inp.value;
      else if (f === "level") b.level = clamp(inp.value, 0, 20);
      else if (f === "want") b.want = Math.max(0.01, Number(inp.value) || 1);
      else if (f === "produceMax") b.produceMax = inp.value === "auto" ? "auto" : clamp(inp.value, 0, 5);
      else if (f === "cauldron" || f === "craftCauldron") b[f] = clamp(inp.value, 0, 50);
      save(); renderBrew();
    }));
    box.querySelectorAll("[data-stagebtn]").forEach((btn) => btn.addEventListener("click", () => {
      const b = BREWS[+btn.dataset.b];
      b.perStage = !b.perStage; save(); renderBrew();
    }));
    box.querySelectorAll("[data-stage]").forEach((inp) => inp.addEventListener("change", () => {
      const b = BREWS[+inp.dataset.b];
      b.stageC = { ...(b.stageC || {}) };
      if (inp.value === "") delete b.stageC[inp.dataset.stage]; else b.stageC[inp.dataset.stage] = clamp(inp.value, 0, 50);
      save(); renderBrew();
    }));
    box.querySelectorAll("details.g-brew-item").forEach((d) => d.addEventListener("toggle", () => { BREWS[+d.dataset.b].open = d.open; save(); }));
    box.querySelectorAll("[data-del]").forEach((btn) => btn.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      BREWS.splice(+btn.dataset.del, 1); save(); renderBrew();
    }));
    el("gBrewAdd").addEventListener("click", () => {
      BREWS.forEach((b) => { b.open = false; });
      BREWS.push({ key: "explosion_potion", level: 4, want: 1, produceMax: "auto", open: true,
        cauldron: opt.cauldronLv, craftCauldron: opt.craftCauldronLv });
      save(); renderBrew();
    });
  }

  // ------------------------------------------------------------ 회생 · 계승
  // 식물 1개가 하루에 몇 번 수명을 다하는지 = 하루 수확 횟수 ÷ 최대 수확 횟수
  //   하루 수확 횟수: 평소엔 생산 이벤트 수(가동률 반영), 숙성하면 숙성 포함 평균 시간으로 나온 개수 (풍요의 손길 추가분은 수명과 무관)
  //   지속형: 수명이 다하면 회생포션 1개 (계승을 고르면 회생 대신 같은 강화도 씨앗 1개로 새로 심음)
  //   일회성(약초 등): 수확하면 사라지므로 씨앗 1개로 다시 심음. 바람꽃 수분으로 채워지는 칸은 씨앗 필요 없음
  //   항마 칸(자동수확 안 됨)·문제 칸·수명 무한(이슬뿌리·햇살꽃)은 셈에서 뺌
  function renewRows() {
    const groups = new Map();
    for (const st of R.stats.values()) {
      if (st.virtual || st.pollFed || st.antiMagic || st.paused || !st.prod) continue;
      if (!(st.harvests > 0 && st.harvests < 1e9)) continue;
      const rate = st.ripen ? st.ripen.itemsPerHour : st.events;
      if (!(rate > 0)) continue;
      const key = ripenKey(st.z), g = groups.get(key) || { pid: st.z.p, e: st.z.e || 0, n: 0, perDay: 0, life: 0, oneShot: st.p.oneShot };
      g.n++;
      g.perDay += (rate * 24) / st.harvests;
      g.life += (st.harvests / rate) * 3600000;
      groups.set(key, g);
    }
    return [...groups.entries()].map(([key, g]) => ({ key, ...g, life: g.life / g.n,
      replant: g.oneShot || opt.renew[key] === "replant" }))
      .sort((a, b) => b.perDay - a.perDay);
  }
  function renderRenew() {
    const box = el("gRenew");
    if (!box) return;
    const rows = renewRows();
    let potions = 0;
    const seeds = new Map();
    for (const r of rows) {
      if (!r.replant) { potions += r.perDay; continue; }
      const seed = D.plants[r.pid].seed, k = `${seed || r.pid}+${r.e}`;
      const cur = seeds.get(k) || { seed, pid: r.pid, e: r.e, n: 0 };
      cur.n += r.perDay; seeds.set(k, cur);
    }
    const seedTxt = [...seeds.values()].sort((a, b) => b.n - a.n)
      .map((x) => `${img(x.seed ? itemIcon(x.seed) : plantIcon(x.pid), "g-ic")}${esc(x.seed ? itemName(x.seed) : D.plants[x.pid].name)} +${x.e} <b>${fmt(x.n, 1)}</b>`).join(" · ");
    box.innerHTML = `<div class="g-brew-sum"><span>${img(cdn("potions/rejuvenation_potion.png"), "g-ic")}회생포션 하루 <b>${fmt(potions, 1)}</b>개</span>
        <span>씨앗 하루 <b>${fmt([...seeds.values()].reduce((a, x) => a + x.n, 0), 1)}</b>개</span></div>
      ${seedTxt ? `<p class="small">${seedTxt}</p>` : ""}
      ${rows.length ? rows.map((r) => `<div class="g-ripen-row"><span>${img(plantIcon(r.pid), "g-ic")}${esc(D.plants[r.pid].name)} +${r.e} <span class="muted small">×${r.n} · 수명 ${fmtMs(r.life)} · 하루 ${fmt(r.perDay, 1)}번</span></span>
          ${r.oneShot ? `<span class="muted small">일회성 → 다시 심기</span>`
            : `<select data-renew="${esc(r.key)}"><option value="">회생</option><option value="replant" ${r.replant ? "selected" : ""}>계승 (새로 심기)</option></select>`}</div>`).join("")
        : `<p class="muted small">수명이 있는 자동수확 식물이 없어요</p>`}
      <p class="muted small">수명 = 최대 수확 횟수 ÷ 시간당 수확 횟수 (단단한 줄기·금빛 들판·숙성·가동률 반영). 항마 칸·문제 칸·바람꽃 수분 칸·수명 무한 식물은 뺌.</p>`;
    box.querySelectorAll("[data-renew]").forEach((s) => s.addEventListener("change", () => {
      snapshot();
      const r = { ...opt.renew };
      if (s.value) r[s.dataset.renew] = "replant"; else delete r[s.dataset.renew];
      opt = normOpt({ ...opt, renew: r });
      refresh();
    }));
  }

  // 숙성: 지금 배치에 있는 식물(종류+강화도)마다 숙성할 산물 강화도 고르기
  function renderRipen() {
    const box = el("gRipen");
    if (!box) return;
    const zc = R.zc, groups = new Map();
    for (const [key, st] of R.stats) {
      if (st.virtual || !st.prod) continue;
      const g = ripenKey(st.z);
      const cur = groups.get(g) || { pid: st.z.p, e: st.z.e || 0, n: 0, outs: new Map(), before: 0, sample: null };
      cur.n++;
      if (st.ripen) {
        cur.sample ||= st.ripen;
        cur.before += st.antiMagic ? 0 : st.ripen.before;
        if (!st.antiMagic) for (const o of st.ripen.outs) cur.outs.set(`${o.code}+${o.enh}`, (cur.outs.get(`${o.code}+${o.enh}`) || 0) + o.amount);
      }
      groups.set(g, cur);
    }
    const f = ripenFactor(zc);
    const head = opt.zone === "sunset_cliff" && zc > 0
      ? `석양 절벽 (계수 ${zc.toFixed(2)}): 숙성 1개 = (기본 생산 시간 + 기본 성장 시간) × <b>${f.toFixed(2)}</b> (포션·과밀·마법 효과 무시)`
      : `석양 절벽이 아니라서 노을목(숙성 10분 고정)만 숙성할 수 있어요.`;
    const rows = [...groups.entries()].sort((a, b) => a[1].pid.localeCompare(b[1].pid) || a[1].e - b[1].e).map(([g, v]) => {
      const p = D.plants[v.pid], prod = p.produces[0], kind = canRipen(v.pid, opt, zc), k = opt.ripen[g];
      const target = (kk) => kind === "native" ? `${itemName(prod.ripen.itemCode)} +${kk}` : `${itemName(prod.itemCode)} +${kk + 1}`;
      const sel = kind
        ? `<select data-ripen="${esc(g)}"><option value="">숙성 안 함</option>
            <option value="0" ${k === 0 ? "selected" : ""}>0강 산물 숙성 → ${esc(target(0))}</option>
            <option value="1" ${k === 1 ? "selected" : ""}>1강 산물 숙성 → ${esc(target(1))}</option></select>`
        : `<span class="muted small">석양 절벽에서만</span>`;
      let info = "";
      if (v.sample && k != null) {
        const s = v.sample;
        info = `<div class="g-ripen-info">숙성 1개 ${fmtMs(s.tr)} · 평소 1개 ${fmtMs(s.tn)} · 숙성 대상 ${(s.q * 100).toFixed(1)}%<br>`
          + [...v.outs.entries()].map(([ck, amt]) => { const [code, enh] = ck.split("+"); return `${img(itemIcon(code), "g-ic")}${esc(itemName(code))} +${enh} <b>${fmt(amt)}</b>/시간`; }).join(" · ")
          + ` <span class="muted">(숙성 전 합계 ${fmt(v.before)}/시간)</span></div>`;
      }
      return `<div class="g-ripen-row"><span>${img(plantIcon(v.pid), "g-ic")}${esc(p.name)} +${v.e} <span class="muted small">×${v.n}</span></span>${sel}</div>${info}`;
    });
    box.innerHTML = `<p class="muted small">${head}</p>${rows.join("") || `<p class="muted small">생산하는 식물이 없어요</p>`}`;
    box.querySelectorAll("[data-ripen]").forEach((s) => s.addEventListener("change", () => {
      snapshot();
      const r = { ...opt.ripen };
      if (s.value === "") delete r[s.dataset.ripen]; else r[s.dataset.ripen] = Number(s.value);
      opt = normOpt({ ...opt, ripen: r });
      refresh();
    }));
  }
  function renderModes() {
    el("gModes").innerHTML = MODES.map(([k, l]) => `<button type="button" class="${mode === k ? "on" : ""}" data-m="${k}">${l}</button>`).join("");
    el("gModes").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.m; if (mode !== "view") pinned = null;
      renderModes(); renderPalette(); refresh();
    }));
  }
  function renderSlots() {
    const slots = restore(LKEY) || {};
    const names = Object.keys(slots).sort((a, b) => (slots[b].at || "").localeCompare(slots[a].at || ""));
    el("gSlots").innerHTML = names.length ? names.map((n) => `<div class="g-slot"><button type="button" class="mini" data-load="${esc(n)}">${esc(n)}</button>
      <span class="muted small">${esc(slots[n].at || "")}</span><button type="button" class="mini danger" data-del="${esc(n)}">삭제</button></div>`).join("")
      : `<p class="muted small">저장한 배치가 없어요 · 이 브라우저에 최대 20개</p>`;
    el("gSlots").querySelectorAll("[data-load]").forEach((b) => b.addEventListener("click", () => {
      const s = (restore(LKEY) || {})[b.dataset.load];
      if (!s) return;
      snapshot(); grid = unpack(s.grid); opt = normOpt(s.opt); renderEnv(); refresh();
    }));
    el("gSlots").querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
      const s = restore(LKEY) || {};
      delete s[b.dataset.del]; store(LKEY, s); renderSlots();
    }));
  }

  // ------------------------------------------------------------ 불러오기
  async function loadUser() {
    const nick = el("gNick").value.trim();
    if (!nick) return;
    try { localStorage.setItem("garden_nick", nick); } catch (e) { /* 무시 */ }
    const st = el("gLoadStatus");
    st.className = "muted small"; st.textContent = "불러오는 중…";
    el("gLoad").disabled = true;
    try {
      let res;
      try {
        const r = await fetch(`/api/garden?nickname=${encodeURIComponent(nick)}`);
        res = await r.json();
      } catch (err) {
        throw new Error("서버에 연결할 수 없어요 (백엔드가 아직 없거나 꺼져 있어요)");
      }
      if (!res.ok) throw new Error(res.error || "실패");
      const pf = res.profile;
      const parsed = fromProfile(pf);
      // 게임 칸 효과 중 배치로 설명되지 않는 것(분사기 포션 등)만 칸에 직접 붙임
      const o = optFromProfile(pf, parsed.grid);
      const derived = conditionMap(parsed.grid, o, false);
      let extra = 0;
      for (const [y, x, effs] of parsed.gameCond || []) {
        const add = effs.filter((e) => !derived[y][x].has(e));
        if (add.length) { parsed.grid[y][x].cond = COND_ORDER.filter((c) => add.includes(c)); extra++; }
      }
      profile = { ...pf, loadedAt: new Date().toLocaleString(), source: res.source };
      snapshot();
      grid = parsed.grid; opt = o;
      base = { grid: pack(grid), opt, profile: profileBrief(), label: `${pf.nickname} 텃밭` };
      store(BKEY, base);
      const skipped = Object.entries(parsed.skipped);
      st.className = "small";
      st.innerHTML = `<b>${esc(pf.nickname)}</b> 텃밭을 기본값으로 불러왔어요 (${esc(res.source)} · ${profile.loadedAt})`
        + `${extra ? ` · 배치로 설명 안 되는 토양 효과 ${extra}칸은 칸에 직접 붙임` : ""}`
        + `${skipped.length ? `<br><span class="muted">못 옮긴 것: ${skipped.map(([k, n]) => `${esc(itemName(k))} ×${n}`).join(", ")}</span>` : ""}`
        + `${pf.profileDetailsVisible === false ? `<br><span class="muted">상세 비공개 유저라 연성 정보는 없음 (텃밭·마법·지역은 받음)</span>` : ""}`;
      pinned = null; renderEnv(); refresh();
    } catch (e) {
      st.className = "small bad-text"; st.textContent = "불러오기 실패: " + e.message;
    } finally { el("gLoad").disabled = false; }
  }

  // ------------------------------------------------------------ 시작
  function bindBoard() {
    const board = el("gBoard");
    let drag = null;
    const at = (ev) => {
      const c = ev.target.closest?.(".gc");
      return c && board.contains(c) ? [Number(c.dataset.r), Number(c.dataset.c), c] : null;
    };
    board.addEventListener("contextmenu", (ev) => { if (mode === "enh") ev.preventDefault(); });
    board.addEventListener("pointerdown", (ev) => {
      const hit = at(ev);
      if (!hit) return;
      const [r, c, cellEl] = hit;
      if (mode === "view") {
        pinned = pinned && pinned[0] === r && pinned[1] === c ? null : [r, c];
        renderBoard(); renderDetail(); return;
      }
      ev.preventDefault();
      if (mode === "enh") {
        snapshot(); edit(r, c, ev.button === 2 ? "remove" : "place"); refresh(); return;
      }
      const action = firstAction(r, c);
      if (!action) return;
      snapshot();
      edit(r, c, action, ev, cellEl);
      drag = { action, seen: new Set([r * N + c]) };
      if (mode === "floor" && D.fences.includes(sel.floor)) drag = null;   // 울타리는 한 번씩
      if (mode === "fx" && FX.find((f) => f.id === sel.fx)?.op === "area") drag = null;   // 범위 포션도 한 번씩
      refresh();
    });
    board.addEventListener("pointermove", (ev) => {
      const hit = at(ev);
      if (!hit) return;
      const [r, c] = hit;
      if (!hoverCell || hoverCell[0] !== r || hoverCell[1] !== c) { hoverCell = [r, c]; showPreview(hoverCell); if (!pinned) renderDetail(); }
      if (!drag || !(ev.buttons & 1) || drag.seen.has(r * N + c)) return;
      drag.seen.add(r * N + c);
      edit(r, c, drag.action, ev, hit[2]);
      refresh();
    });
    window.addEventListener("pointerup", () => { drag = null; });
    board.addEventListener("pointerleave", () => { hoverCell = null; showPreview(null); if (!pinned) renderDetail(); });
  }
  // 오른쪽 카드 접기: 기본은 펼침, 제목 옆 버튼으로 접고 펴기 (브라우저에 기억)
  function setupFold() {
    let folded = {};
    try { folded = JSON.parse(localStorage.getItem("garden_fold") || "{}"); } catch (e) { folded = {}; }
    document.querySelectorAll("#tab-garden .g-side .card").forEach((card) => {
      const h = card.querySelector(":scope > h2");
      if (!h || card.querySelector(":scope > .g-card-body")) return;
      const key = h.textContent.trim();
      const body = document.createElement("div");
      body.className = "g-card-body";
      while (h.nextSibling) body.appendChild(h.nextSibling);
      card.appendChild(body);
      const head = document.createElement("div");
      head.className = "g-card-head";
      h.replaceWith(head);
      head.appendChild(h);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mini g-fold";
      head.appendChild(btn);
      const apply = (on) => {
        card.classList.toggle("folded", on);
        btn.textContent = on ? "펼치기" : "접기";
        btn.title = on ? `${key} 펼치기` : `${key} 접기`;
      };
      apply(Boolean(folded[key]));
      btn.addEventListener("click", () => {
        folded[key] = !card.classList.contains("folded");
        apply(folded[key]);
        try { localStorage.setItem("garden_fold", JSON.stringify(folded)); } catch (e) { /* 무시 */ }
      });
    });
  }
  async function init() {
    if (started) return;
    started = true;
    try { D = await (await fetch(`${import.meta.env.BASE_URL}data/garden_data.json`)).json(); } catch (e) {
      el("gBoard").textContent = "garden_data.json 을 못 읽었어요"; return;
    }
    try { CD = ENH.loadCraftData(await (await fetch(`${import.meta.env.BASE_URL}data/craft_data.json`)).json()); } catch (e) { CD = null; }
    {
      const list = restore("garden_brews"), one = restore("garden_brew");          // 예전 한 개짜리 저장도 옮김
      if (Array.isArray(list)) BREWS = list;
      else if (one?.key) BREWS = [{ key: one.key, level: one.level ?? 4, want: one.want ?? 1, produceMax: one.produceMax ?? "auto", open: true }];
    }
    grid = blank(); opt = defaultOpt();
    const saved = restore(SKEY);
    base = restore(BKEY);
    if (saved?.grid) { grid = unpack(saved.grid); opt = normOpt(saved.opt); }
    else if (base) { grid = unpack(base.grid); opt = normOpt(base.opt); }
    else applyStage(0);
    if (saved?.profile || base?.profile) profile = saved?.profile || base.profile;
    try { el("gNick").value = localStorage.getItem("garden_nick") || ""; } catch (e) { /* 무시 */ }
    if (base) el("gLoadStatus").innerHTML = `기본값: <b>${esc(base.label || "")}</b> (${esc(base.profile?.loadedAt || "")})`;
    el("gLoad").addEventListener("click", loadUser);
    el("gNick").addEventListener("keydown", (e) => { if (e.key === "Enter") loadUser(); });
    el("gReset").addEventListener("click", () => {
      if (!base) return;
      snapshot(); grid = unpack(base.grid); opt = normOpt(base.opt); profile = base.profile || profile;
      pinned = null; renderEnv(); refresh();
    });
    el("gUndo").addEventListener("click", () => stepHistory(undo, redo));
    el("gRedo").addEventListener("click", () => stepHistory(redo, undo));
    document.addEventListener("keydown", (e) => {
      if (!el("tab-garden")?.classList.contains("on") || e.target.matches("input,select,textarea")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); stepHistory(e.shiftKey ? redo : undo, e.shiftKey ? undo : redo); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); stepHistory(redo, undo); }
    });
    const setZoom = (z) => {
      zoom = Math.max(8, Math.min(96, z));
      applyView();
      try { localStorage.setItem("garden_view", JSON.stringify({ zoom, iso })); } catch (e) { /* 무시 */ }
    };
    const fit = () => {
      const wrap = el("gBoardWrap"), b = viewBox(1);
      const availW = wrap.clientWidth - 24, availH = Math.max(320, window.innerHeight * 0.78 - 24);
      setZoom(BASE * Math.min(availW / b.w, iso ? availH / b.h : Infinity));
    };
    el("gZoomIn").addEventListener("click", () => setZoom(zoom * 1.2));
    el("gZoomOut").addEventListener("click", () => setZoom(zoom / 1.2));
    el("gFit").addEventListener("click", fit);
    el("gBoardWrap").addEventListener("wheel", (e) => {          // Ctrl + 휠 확대
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    }, { passive: false });
    el("gIso").addEventListener("click", () => {
      iso = !iso;
      el("gIso").classList.toggle("on", iso);
      el("gIso").textContent = iso ? "평면 보기" : "입체 보기";
      el("gBoard").classList.toggle("iso", iso);
      fit();
    });
    try {
      const v = JSON.parse(localStorage.getItem("garden_view") || "null");
      if (v) { zoom = v.zoom || zoom; iso = Boolean(v.iso); }
    } catch (e) { /* 무시 */ }
    el("gIso").classList.toggle("on", iso);
    el("gIso").textContent = iso ? "평면 보기" : "입체 보기";
    ["cond", "badge", "poll"].forEach((k) => {
      const box = el("gLayer_" + k);
      box.checked = layers[k];
      box.addEventListener("change", () => { layers[k] = box.checked; renderBoard(); });
    });
    el("gSave").addEventListener("click", () => {
      const name = el("gSaveName").value.trim() || new Date().toLocaleString();
      const s = restore(LKEY) || {};
      if (!(name in s) && Object.keys(s).length >= 20) { alert("저장은 20개까지예요. 하나 지우고 저장하세요."); return; }
      s[name] = { grid: pack(grid), opt, at: new Date().toLocaleString() };
      store(LKEY, s); el("gSaveName").value = ""; renderSlots();
    });
    el("gExport").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify({ grid: pack(grid), opt }, null, 0)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "garden_layout.json"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    el("gImport").addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const s = JSON.parse(await f.text());
        snapshot(); grid = unpack(s.grid); opt = normOpt(s.opt); renderEnv(); refresh();
      } catch (err) { alert("배치 파일을 못 읽었어요: " + err.message); }
      e.target.value = "";
    });
    el("gLegend").innerHTML = COND_ORDER.map((k) => `<span class="g-chip" style="--c:${COND_COLOR[k]}">${COND_KR[k]}</span>`).join("")
      + `<span class="g-chip bad">못 자람</span><span class="g-chip note">자동수확 안 됨</span><span class="g-chip virt">수분으로 생김</span><span class="g-chip" style="--c:#7aa83a">너울덩굴 번식</span><span class="g-chip" style="--c:#6c5a6e">잠식 (탁한 색)</span>`;
    setupFold();
    bindBoard(); renderModes(); renderPalette(); renderEnv(); renderSlots(); refresh();
    if (!localStorage.getItem("garden_view")) requestAnimationFrame(fit);
  }
  // 시험용: 주어진 칸 목록·옵션으로만 계산 (지금 배치·옵션은 그대로 둠)
  function _calc(list, o = {}) {
    const keepG = grid, keepO = opt;
    try { grid = unpack(list); opt = normOpt({ ...defaultOpt(), ...o }); return compute(); }
    finally { grid = keepG; opt = keepO; }
  }
  return { init, _compute: () => compute(), _calc, _state: () => ({ grid, opt, R }) };
})();

export default GARDEN;
