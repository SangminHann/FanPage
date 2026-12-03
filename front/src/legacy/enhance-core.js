// 강화 기댓값 계산 (alcanbag.com/enhance 계산식을 그대로 옮김)
//
// 강화 1회: 같은 강화도 2개를 합쳐 시도
//   기본 성공률 = 0.5 × 0.5^|두 재료 강화도 차이|  (같은 강화도면 50%)
//   심지 숙련 보너스 = (1 - (1 - 0.005 × 심지Lv)^(강화솥+1)) × 기본 성공률
//   성공률 = min(1, min(0.75, 기본 + 보너스) × 지역 성공률 배수)
//   성공: 2개 소모 → 강화도 +1 1개 (지역 효과로 확률적으로 +2)
//   실패: 1개 소모 (1개 반환). 잊힌 성터는 확률로 2개 모두 반환
//   1회 시간 = 아이템 기본 시간 × 2^강화도 × (1 - 0.01 × 불꽃Lv)^(강화솥+1) × 지역 시간 배수
//   즉시 완료 다이아 = ceil(시간 ÷ 10초)
//
// 기댓값: 강화도 e 재료 N개 → 시도 N ÷ (2×성공 + 실패×(1-반환)), 다음 단계로 시도×성공
const ENH = (() => {
  const skill = (rate, lv, cauldron) => (lv <= 0 ? 0 : 1 - (1 - rate * lv) ** (Math.max(0, cauldron) + 1));
  // 솥 강화도: 단계(강화도)마다 다르게 줄 수 있음 (s.cauldronAt / s.craftCauldronAt 함수가 있으면 그걸 씀)
  const cOf = (s, lv) => (typeof s.cauldronAt === "function" ? s.cauldronAt(lv) : s.cauldron);
  const ccOf = (s, lv) => (typeof s.craftCauldronAt === "function" ? s.craftCauldronAt(lv) : s.craftCauldron);
  const zonePower = (s) => 0.1 * Math.max(0, s.familiar) + (s.fog ? 1 : 0) + 0.5 * (s.buff ? 1 : 0);

  function zoneFx(s, type, kind = "enhance") {
    const o = zonePower(s);
    return {
      bonusLevel: Math.min(1, s.zone === "sunset_cliff" ? 0.05 * o
        : s.zone === "mid_cave" && kind === "enhance" && type === "general" ? 0.04 * o
        : s.zone === "misty_swamp" && kind === "potion" ? 0.05 * o : 0),
      refund: s.zone === "forgotten_fortress" && kind === "enhance" ? Math.min(1, 0.1 * o) : 0,
      rateMultiplier: s.zone === "wind_corridor" && kind === "enhance" && type === "seed" ? 1 + 0.05 * o
        : s.zone === "golden_fields" && kind === "craft" ? 1 + 0.5 * o : 1,
      timeMultiplier: s.zone === "sunset_cliff" ? 2 : s.zone === "advanced_volcano" ? Math.max(0, 1 - 0.06 * o) : 1,
    };
  }

  function odds(a, b, s, type) {
    const base = 0.5 * 0.5 ** Math.abs(a - b);
    const bonus = skill(0.005, s.wick, cOf(s, Math.max(a, b))) * base;
    const z = zoneFx(s, type, "enhance");
    const p = Math.min(1, Math.min(0.75, base + bonus) * z.rateMultiplier);
    return { level: Math.max(a, b) + 1, plusOne: p * (1 - z.bonusLevel), plusTwo: p * z.bonusLevel,
      success: p, failure: 1 - p, refund: z.refund };
  }

  function duration(item, level, s) {
    const ms = (item.brewDurationMs || 0) * 2 ** level;
    return Math.round(ms * (1 - 0.01 * Math.max(0, s.flame)) ** (Math.max(0, cOf(s, level)) + 1) * zoneFx(s, item.type).timeMultiplier);
  }
  const dia = (ms) => (ms <= 0 ? 0 : Math.ceil(ms / 1e4));

  // "가치 환산" 모드: 목표보다 높게 나온 것을 목표 몇 개로 칠지
  function valueRatio(to, s, type) {
    const o = odds(to, to, s, type);
    const used = 2 * o.success + o.failure * (1 - o.refund);
    if (used <= 0) return 1;
    const d = o.plusOne / used;
    const p = (d + Math.sqrt(d * d + 4 * (o.plusTwo / used))) / 2;
    return p > 0 ? 1 / p : 1;
  }

  // from 강화도 1개에서 시작해 to 까지. mode: atleast(목표 이상 1개로) / exact(정확히 목표) / value(가치 환산)
  function run(item, from, to, s, mode = "atleast") {
    if (!(to > from) || from < 0) return null;
    return runDist(item, { [from]: 1 }, to, s, mode);
  }

  // 강화도 분포(예: 제작 결과 +0 90%, +1 10%)에서 시작해 to 까지
  function runDist(item, dist, to, s, mode = "atleast") {
    const levels = Object.keys(dist).map(Number);
    const from = Math.min(...levels);
    if (!levels.length || from < 0) return null;
    const stock = Array(Math.max(to, ...levels) + 3).fill(0);
    for (const [lv, n] of Object.entries(dist)) stock[Number(lv)] += n;
    const stages = [];
    for (let e = from; e < to; e++) {
      const o = odds(e, e, s, item.type);
      const used = 2 * o.success + o.failure * (1 - o.refund);
      const have = stock[e];
      const tries = used > 0 ? have / used : 0;
      const next = tries * o.plusOne, skip = tries * o.plusTwo;
      stock[e + 1] += next;
      stock[e + 2] += skip;
      stages.push({ level: e, odds: o, durationMs: duration(item, e, s), stock: have, attempts: tries, toNext: next, toSkip: skip });
    }
    const over = stock.slice(to + 1).reduce((a, b) => a + b, 0);
    const ratio = mode === "value" && over > 0 ? valueRatio(to, s, item.type) : 1;
    const got = mode === "exact" ? stock[to] : mode === "atleast" ? stock[to] + over
      : stock.slice(to).reduce((a, v, n) => a + v * ratio ** n, 0);
    if (got <= 0) return null;
    const k = 1 / got;
    const st = stages.map((x) => ({ ...x, stock: x.stock * k, attempts: x.attempts * k, toNext: x.toNext * k, toSkip: x.toSkip * k }));
    return {
      from, to, needed: k, stages: st,
      attempts: st.reduce((a, x) => a + x.attempts, 0),
      totalMs: st.reduce((a, x) => a + x.attempts * x.durationMs, 0),
      dia: st.reduce((a, x) => a + x.attempts * dia(x.durationMs), 0),
      overshot: mode === "atleast" ? 0 : over * k, ratio,
    };
  }

  const ZONES = [
    ["none", "기타 (효과 없음)", ""],
    ["sunset_cliff", "석양 절벽", "성공 시 확률로 결과 +1 · 연성 시간 2배"],
    ["forgotten_fortress", "잊힌 성터", "강화 실패 시 확률로 재료 모두 반환"],
    ["mid_cave", "메아리 동굴", "소재(일반) 강화 성공 시 확률로 +1 더"],
    ["wind_corridor", "바람의 회랑", "씨앗 강화 성공률 증가"],
    ["advanced_volcano", "용암 협곡", "연성 시간 감소"],
    ["golden_fields", "금빛 들판", "제작 성공률 증가 (강화엔 효과 없음)"],
    ["misty_swamp", "안개 습지", "양조 결과 확률로 +1 (강화엔 효과 없음)"],
  ];
  // ---------------------------------------------------------------- 제작부터 (재료 개수 기준)
  // alcanbag.com 의 제작 트리 계산을 옮김. 가격 대신 "원재료 개수 합"이 가장 적은 방법을 고름
  //   양조(포션): 두 재료 강화도 같게 넣음 (+e, +e) → 포션 +e (안개 습지는 확률로 +e+1)
  //              행운 숙련: 결과물 2배 확률 = 1 - (1 - 0.01 × 행운Lv)^(제작솥+1)
  //   제작: 두 재료 강화도 합이 필요 강화도보다 1 낮을 때마다 성공률 1/4 (금빛 들판은 성공률 증가)
  //         결과 강화도: 마감 숙련 확률로 +1, 석양 절벽 확률로 +1 (기본 +0)
  //   실패 시 재료: 같은 재료 2개면 1개 잃음, 다른 재료면 둘 중 하나를 잃음 (반씩)
  //   목표 강화도까지는 강화로 올림 (위 강화 계산 그대로)
  //   농사·지역·상점으로 얻는 재료는 만들지 않고 구해서 씀
  //   강화되는 재료는 +rawMax 까지 그대로 구한다고 보고(기본 +0), 그 위는 강화해서 씀
  //   농작물(강화 불가)은 +0 ~ +produceMax 그대로 구한다고 봄
  const timeOf = (pairs, s, kind) => {
    const ms = Math.max(...pairs.map(({ item, level }) => (item.brewDurationMs || 0) * 2 ** level));
    const lv = Math.max(...pairs.map((x) => x.level));
    const c = kind === "enhance" ? cOf(s, lv) : ccOf(s, lv);
    return Math.round(ms * (1 - 0.01 * Math.max(0, s.flame)) ** (Math.max(0, c) + 1) * zoneFx(s, pairs[0].item.type, kind).timeMultiplier);
  };
  const luckMult = (s, lv = 0) => 1 + skill(0.01, s.luck, ccOf(s, lv));
  const craftLevels = (s, type, lv = 0) => {
    const i = skill(0.005, s.finish, ccOf(s, lv)), o = zoneFx(s, type, "craft").bonusLevel, u = {};
    const add = (k, v) => { if (v > 0) u[k] = (u[k] || 0) + v; };
    add(0, (1 - i) * (1 - o)); add(1, (1 - i) * o + i * (1 - o)); add(2, i * o);
    return u;
  };
  const brewLevels = (lv, s) => {
    const n = zoneFx(s, "potion", "potion").bonusLevel;
    return n > 0 ? { [lv]: 1 - n, [lv + 1]: n } : { [lv]: 1 };
  };
  const craftRate = (req, sum, s, type) => Math.min(1, 0.25 ** Math.max(0, req - sum) * zoneFx(s, type, "craft").rateMultiplier);

  function craft(data, rootKey, to, s, opts = {}) {
    const produceMax = opts.produceMax ?? 2, rawMax = opts.rawMax ?? 0, mode = opts.mode || "atleast";
    const expand = new Set(opts.expand || []), stop = new Set(opts.stop || []);
    const enh = (t) => t !== "produce";
    const cap = (it, t) => (enh(it.type) ? t : it.type === "produce" ? Math.min(produceMax, t) : 0);
    const avail = (it, lv) => lv === 0 || enh(it.type) || (it.type === "produce" && lv <= produceMax);
    const recipesFor = (k) => data.recipes.filter((r) => r.output === k && !r.inputs.includes(k));
    const memo = new Map();
    const addVec = (into, vec, k) => { for (const [key, n] of vec) into.set(key, (into.get(key) || 0) + n * k); };
    const metric = (vec) => [...vec.values()].reduce((a, b) => a + b, 0);

    function leaf(it, lv) {
      const base = { item: it, level: lv, leaf: true, expandable: recipesFor(it.key).length > 0, sourced: data.sourced.has(it.key) };
      if (lv === 0 || !enh(it.type)) { const vec = new Map([[`${it.key}+${lv}`, 1]]); return { ...base, vec, metric: 1 }; }
      // 재료는 rawMax 강화도까지 그대로 구한다고 보고, 그 위는 강화해서 씀
      const from = Math.min(lv, rawMax);
      if (from === lv) { const vec = new Map([[`${it.key}+${lv}`, 1]]); return { ...base, vec, metric: 1 }; }
      const e = run(it, from, lv, s, "atleast");
      const vec = new Map([[`${it.key}+${from}`, e ? e.needed : Infinity]]);
      return { ...base, startFrom: from, enhance: e || undefined, vec, metric: metric(vec) };
    }

    function node(key, t, visiting, isRoot) {
      const it = data.byKey[key];
      const id = `${key}+${t}`;
      if (memo.has(id)) return memo.get(id);
      const M = recipesFor(key).filter((r) => r.inputs.every((x) => !visiting.has(x)));
      const sourced = data.sourced.has(key);
      if (!isRoot && (M.length === 0 || stop.has(key) || (sourced && !expand.has(key)))) {
        const l = leaf(it, t); memo.set(id, l); return l;
      }
      const F = new Set(visiting).add(key);
      let best = null;
      for (const r of M) {
        const a = data.byKey[r.inputs[0]], d = data.byKey[r.inputs[1]];
        if (!a || !d) continue;
        const pairs = [];
        if (r.kind === "potion") {
          const c = Math.min(cap(a, t), cap(d, t));
          for (let e = 0; e <= c; e++) if (e === 0 || (avail(a, e) && avail(d, e))) pairs.push([e, e]);
        } else {
          const la = cap(a, r.requiredLevel);
          for (let e = 0; e <= la; e++) {
            if (!avail(a, e)) continue;
            const n = Math.min(cap(d, r.requiredLevel), Math.max(0, r.requiredLevel - e));
            for (let f = 0; f <= n; f++) if (avail(d, f)) pairs.push([e, f]);
          }
        }
        for (const [i, f] of pairs) {
          const rate = r.kind === "potion" ? 1 : craftRate(r.requiredLevel, i + f, s, it.type);
          if (rate <= 0) continue;
          const same = a.key === d.key && i === f;
          const dist = r.kind === "potion" ? brewLevels(i, s) : craftLevels(s, it.type, Math.max(i, f));
          const O = same ? 2 + (1 - rate) / rate : 1 + (1 - rate) / (2 * rate);
          const G = same ? 0 : O;
          let z = 1, en;
          if (t > Math.min(...Object.keys(dist).map(Number))) {
            en = runDist(it, dist, t, s, isRoot ? mode : "atleast");
            if (!en) continue;
            z = en.needed;
          }
          if (r.kind === "potion") z /= luckMult(s, i);
          const B = node(a.key, i, F, false), A = same ? B : node(d.key, f, F, false);
          const vec = new Map();
          addVec(vec, B.vec, z * O);
          if (!same) addVec(vec, A.vec, z * G);
          const m = metric(vec);
          if (!best || m < best.metric) {
            best = {
              item: it, level: t, leaf: false, recipe: r, inputLevels: [i, f], rate, crafts: z, enhance: en, vec, metric: m,
              children: same ? [{ node: B, perUnit: z * O }] : [{ node: B, perUnit: z * O }, { node: A, perUnit: z * G }],
              craftMs: timeOf([{ item: a, level: i }, { item: d, level: f }], s, r.kind === "potion" ? "potion" : "craft"),
            };
          }
        }
      }
      const out = best || leaf(it, t);
      memo.set(id, out);
      return out;
    }

    const root = node(rootKey, to, new Set(), true);
    // 단계별로 펼치기 (같은 아이템·강화도는 합침)
    const steps = new Map();
    let craftTries = 0, craftMs = 0, enhanceAttempts = 0, enhanceMs = 0;
    const walk = (n, need, depth) => {
      const id = `${n.item.key}+${n.level}`;
      const st = steps.get(id) || { node: n, count: 0, crafts: 0, tries: 0, enhanceAttempts: 0, enhanceMs: 0, depth };
      st.count += need;
      st.depth = Math.min(st.depth, depth);
      if (!n.leaf) {
        const tries = need * n.crafts / n.rate;
        st.crafts += need * n.crafts;
        st.tries += tries;
        craftTries += tries;
        craftMs += tries * n.craftMs;
      }
      if (n.enhance) {
        for (const x of n.enhance.stages) {
          const at = need * (n.leaf ? 1 : 1) * x.attempts;
          st.enhanceAttempts += at;
          st.enhanceMs += at * x.durationMs;
          enhanceAttempts += at;
          enhanceMs += at * x.durationMs;
        }
      }
      steps.set(id, st);
      for (const c of n.children || []) walk(c.node, need * c.perUnit, depth + 1);
    };
    walk(root, 1, 0);
    const raw = [...root.vec].map(([k, n]) => {
      const [key, lv] = k.split("+");
      return { item: data.byKey[key], level: Number(lv), count: n };
    }).sort((x, y) => y.count - x.count);
    return { root, raw, steps: [...steps.values()].sort((x, y) => x.depth - y.depth), craftTries, craftMs, enhanceAttempts, enhanceMs };
  }

  function loadCraftData(d) {
    const items = d.items.map(([key, name, type, ms]) => ({ key, name, type, brewDurationMs: ms }));
    return {
      items, byKey: Object.fromEntries(items.map((x) => [x.key, x])),
      recipes: d.recipes.map(([kind, a, b, output, requiredLevel, irreversible]) => ({ kind, inputs: [a, b], output, requiredLevel, irreversible: !!irreversible })),
      sourced: new Set(d.sourced),
    };
  }

  return { odds, duration, dia, run, runDist, craft, loadCraftData, zoneFx, zonePower, ZONES };
})();

export default ENH;
