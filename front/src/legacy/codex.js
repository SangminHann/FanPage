// 도감 (데이터: codex_data.json ← 이끼제리 팬페이지 gamedata/names, tools/build_codex_data.py 로 만듦)
// 작물·포션·아이템은 "아이템" 하나로 합침. 나머지: 스킬, 몬스터, 모험가, 업적, 변성
const CODEX = (() => {
  let C = null, started = false;
  let cat = "items", itemCat = "전체", q = "", focus = null;
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (n) => (n == null ? "-" : Number(n).toLocaleString());
  const cdn = (p) => (p ? `${C.cdn}/${p}` : "");
  const img = (src, cls = "cx-ic") => (src ? `<img class="${cls}" src="${src}" alt="" loading="lazy" onerror="this.remove()">` : `<span class="${cls}"></span>`);
  const itemImg = (code, cls) => img(cdn(C.icons[code]), cls);
  const name = (code) => C.names[code] || code;
  function dur(ms) {
    if (ms == null || !Number.isFinite(+ms)) return "-";
    let s = Math.max(0, Math.round(ms / 1000));
    const d = Math.floor(s / 86400); s %= 86400;
    const h = Math.floor(s / 3600); s %= 3600;
    const m = Math.floor(s / 60); s %= 60;
    return [d && `${d}일`, h && `${h}시간`, m && `${m}분`, s && `${s}초`].filter(Boolean).join(" ") || "0초";
  }
  // 포션 효과 식 (게임 도우미 함수 그대로: wn=e+1, gi=⌊(e+2)/2⌋, Jt=4(e+1), YP=4^e, Oh=2e, uy=25)
  const PHF = { wn: (e) => e + 1, ku: (e) => e + 1, gi: (e) => Math.floor((e + 2) / 2), Jt: (e) => 4 * (e + 1), YP: (e) => 4 ** e, Oh: (e) => e * 2, uy: () => 25 };
  function evalExpr(x, e) {
    try {
      const v = new Function("e", "Math", "wn", "ku", "gi", "Jt", "YP", "Oh", "uy", `return (${x})`)(e, Math, PHF.wn, PHF.ku, PHF.gi, PHF.Jt, PHF.YP, PHF.Oh, PHF.uy);
      return typeof v === "number" ? (Number.isInteger(v) ? v : +v.toFixed(2)) : String(v);
    } catch (err) { return "?"; }
  }
  function evalEff(tpl, e) {
    let out = "", i = 0;
    while (i < tpl.length) {
      const st = tpl.indexOf("${", i);
      if (st < 0) { out += tpl.slice(i); break; }
      out += tpl.slice(i, st);
      let depth = 0, j = st + 2;
      for (; j < tpl.length; j++) {
        if (tpl[j] === "{") depth++;
        else if (tpl[j] === "}") { if (depth === 0) break; depth--; }
      }
      out += evalExpr(tpl.slice(st + 2, j), e);
      i = j + 1;
    }
    return out;
  }
  const fmtFormula = (x) => (x ? String(x).replace(/\$\{([^}]+)\}/g, (_, ex) => ex.replace(/\be\b/g, "Lv").replace(/\*/g, "×").trim()).replace(/\|/g, "/") : "—");
  const effText = (f, base, e) => (f && f.includes("${") ? evalEff(f, e) : f ? fmtFormula(f) : base || "");
  const TARGET = { self: "자신", enemy_one: "적 단일", enemy_all: "적 전체", ally_one: "아군", ally_all: "아군 전체" };
  const ITEM_CATS = ["전체", "작물", "포션", "소재", "씨앗", "도구", "장비"];   // 게임 아이템 종류 그대로 (전체 포함 7개)

  // 제작·양조 시간 (불꽃 숙련 0 기준): 양조 = 재료 기본 시간 중 큰 것, 제작 = 필요 강화도를 시간이 덜 늘게 나눠 넣었을 때
  const brewMs = (code) => C.byKey[code]?.brewMs || 0;
  function recipeMs(r) {
    const t = r.inputs.map(brewMs), e = t.map(() => 0);
    for (let k = 0; k < (r.req || 0); k++) {
      let mi = 0;
      for (let j = 1; j < t.length; j++) if (t[j] * 2 ** e[j] < t[mi] * 2 ** e[mi]) mi = j;
      e[mi]++;
    }
    return t.length ? Math.max(...t.map((b, j) => b * 2 ** e[j])) : 0;
  }

  // ------------------------------------------------------------ 카드
  const card = (head, rows, extra = "", attrs = "") => `<div class="cx-card" ${attrs}>
    <div class="cx-head">${head}</div>
    ${rows.length ? `<div class="cx-rows">${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>` : ""}${extra}</div>`;
  const link = (code) => `<a href="#" class="cx-link" data-go="${esc(code)}">${itemImg(code, "cx-iic")}${esc(name(code))}</a>`;
  const enhCtrl = (key) => `<div class="cx-enh"><span>강화</span><button type="button" class="mini" data-enh="${key}" data-d="-1">−</button><b data-lv="${key}">+0</b><button type="button" class="mini" data-enh="${key}" data-d="1">+</button></div>`;

  function plantRows(p) {
    const rows = [["식물", `${img(cdn(`plants/sprites/${p.sprite}.png`), "cx-iic")}${esc(p.name)}`], ["성장", dur(p.growMs)],
      ["수명", p.oneShot ? "1회성 (수확하면 사라짐)" : p.maxHarvests == null ? "무한" : `${fmt(p.maxHarvests)}회`]];
    if (p.produce) {
      rows.push(["생산", `${link(p.produce.item)}${p.produce.intervalMs > 1 ? ` · ${dur(p.produce.intervalMs)}마다` : ""}${p.produce.max > 1 ? ` · 회당 최대 ${p.produce.max}개` : ""}`]);
      if (p.produce.ripen) rows.push(["숙성", `${p.produce.ripen.duration_ms ? dur(p.produce.ripen.duration_ms) : "익으면"} → ${link(p.produce.ripen.itemCode)}`]);
    }
    if (p.waterKills) rows.push(["주의", "습기에 약함 (물을 주면 시듦)"]);
    if (p.perk) rows.push(["특성", esc(p.perk)]);
    return rows;
  }
  function itemCard(it) {
    const rows = [["분류", it.cat]];
    if (it.recipes.length) {
      const t = Math.min(...it.recipes.map(recipeMs));
      if (t > 0) rows.push([it.recipes[0].kind === "양조" ? "양조 시간" : "제작 시간", dur(t)]);
      const reqs = it.recipes.filter((r) => r.kind === "제작").map((r) => `+${r.req || 0}`);
      if (reqs.length) rows.push(["필요 강화 합", reqs.join(" / ")]);
    }
    if (it.sell != null) rows.push(["상점 판매가", `<span data-sell="${esc(it.key)}">${fmt(it.sell)}</span> G`]);
    if (it.buy != null) rows.push(["상점 구매가", `${fmt(it.buy)} G`]);
    let extra = "";
    const p = it.potion;
    const enhDep = (p && (p.duration || [p.use?.formula, p.combat?.formula].some((f) => f && f.includes("${")))) || it.equip
      || (it.sell != null && it.type !== "produce");
    if (enhDep) extra += enhCtrl(it.key) + `<div class="cx-rows" data-eff="${esc(it.key)}"></div>`;
    else if (p) {
      const r = [];
      if (p.use) r.push(["사용", esc(effText(p.use.formula, p.use.base, 0))]);
      if (p.combat) r.push(["전투", esc(effText(p.combat.formula, p.combat.base, 0))]);
      extra += `<div class="cx-rows">${r.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>`;
    }
    for (const r of it.recipes) extra += `<div class="cx-ings"><span class="cx-lbl">${r.kind}${r.req ? ` (강화 합 +${r.req})` : ""}</span>${r.inputs.map(link).join('<span class="cx-plus">+</span>')}</div>`;
    if (it.plant) extra += `<div class="cx-sub-h">심으면</div><div class="cx-rows">${plantRows(it.plant).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>`;
    for (const fp of it.fromPlants || []) extra += `<div class="cx-sub-h">나오는 식물</div><div class="cx-rows">${plantRows(fp).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>`;
    if (it.uses.length) extra += `<div class="cx-uses"><span class="cx-lbl">재료로 쓰는 곳</span>${it.uses.map((u) => `<span class="cx-use">${u.kind} ${link(u.out)}</span>`).join("")}</div>`;
    if (it.sources.length) extra += `<div class="cx-src"><span class="cx-lbl">얻는 곳</span>${it.sources.map(esc).join(" · ")}</div>`;
    if (it.note) extra += `<div class="cx-src muted">${esc(it.note)}</div>`;
    if (p?.transmute) extra += `<div class="cx-perk">변성 · ${esc(p.transmute)}</div>`;
    if (it.perk) extra += `<div class="cx-perk">${esc(fmtFormula(it.perk))}</div>`;
    if (it.gem) extra += `<div class="cx-perk">세공 효과 · <b>${esc(it.gem.name)}</b> ${esc(fmtFormula(it.gem.desc))}</div>`;
    if (it.skins) extra += `<div class="cx-src"><span class="cx-lbl">외형 ${it.skins.length}종</span>${it.skins.map(esc).join(" · ")}</div>`;
    if (it.desc) extra += `<div class="cx-flavor">“${esc(it.desc)}”</div>`;
    return card(`${itemImg(it.key)}<div><b>${esc(it.name)}</b><span class="cx-chip">${it.cat}</span></div>`, rows, extra,
      `data-item="${esc(it.key)}"`);
  }
  // 강화도에 따라 바뀌는 줄 (포션 효과·지속시간·판매가, 장비 스탯)
  function updEnh(key, e) {
    const it = C.byKey[key], box = document.querySelector(`[data-eff="${CSS.escape(key)}"]`);
    document.querySelectorAll(`[data-lv="${CSS.escape(key)}"]`).forEach((x) => { x.textContent = `+${e}`; });
    const sell = document.querySelector(`[data-sell="${CSS.escape(key)}"]`);
    if (sell && it.sell != null) sell.textContent = fmt(it.sell * 2 ** e);
    if (!box) return;
    const r = [];
    const p = it.potion;
    if (p?.use || p?.duration) r.push(["사용", `${esc(effText(p.use?.formula, p.use?.base, e))}${p.duration ? ` <i>(${dur(10 * 2 ** e * 60000)} 지속)</i>` : ""}`]);
    if (p?.combat) {
      const tgt = (p.combat.targets || []).map((t) => TARGET[t] || t).join(", ");
      const v = effText(p.combat.formula, p.combat.base, e);
      r.push(["전투", esc(v) + (tgt && !/자신|아군|적/.test(v) ? ` (${tgt})` : "")]);
    }
    if (it.equip) {
      const m = e + 1, s = it.equip, parts = [];
      for (const k of ["atk", "def", "hp", "mp"]) if (s[k]) parts.push(`${k.toUpperCase()} ${Math.round(s[k] * m)}`);
      r.push(["스탯", parts.join(" · ")]);
    }
    box.innerHTML = r.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("");
  }

  // ------------------------------------------------------------ 탭별
  const match = (...xs) => !q || xs.some((x) => String(x || "").toLowerCase().includes(q.toLowerCase()));
  function renderItems() {
    const list = C.items.filter((it) => (itemCat === "전체" || it.cat === itemCat) && match(it.name, it.key, it.perk, it.desc));
    const counts = Object.fromEntries(ITEM_CATS.map((c) => [c, c === "전체" ? C.items.length : C.items.filter((it) => it.cat === c).length]));
    return `<div class="cx-chips">${ITEM_CATS.filter((c) => counts[c]).map((c) => `<button type="button" class="mini ${c === itemCat ? "on" : ""}" data-icat="${c}">${c} <span class="muted">${counts[c]}</span></button>`).join("")}</div>
      <div class="cx-grid">${list.map(itemCard).join("") || '<p class="muted">결과 없음</p>'}</div>`;
  }
  function renderSkills() {
    const tree = { farming: "재배", brewing: "연성", mana: "마나", contract: "계약", harvest: "수확", growth: "성장", crafting: "제작" };
    const groups = {};
    for (const s of C.skills) if (match(s.name, s.formula, s.description)) (groups[s.treeId] ||= []).push(s);
    return Object.entries(groups).map(([t, ss]) => `<h3 class="cx-group">${tree[t] || t} <small>(${ss.length})</small></h3><div class="cx-grid">${ss.map((s) => {
      const pre = (s.prereqs || []).map((p) => `${C.skillName[p.id] || p.id} Lv${p.level}`).join(", ");
      return card(`${img(cdn(`skills/${s.id}.png`))}<div><b>${esc(s.name)}</b></div>`, [["최대 레벨", s.maxLevel], ["효과", esc(fmtFormula(s.formula || s.description))]],
        `${pre ? `<div class="cx-src"><span class="cx-lbl">선행</span>${esc(pre)}</div>` : ""}${s.flavor ? `<div class="cx-flavor">“${esc(s.flavor)}”</div>` : ""}`);
    }).join("")}</div>`).join("") || '<p class="muted">결과 없음</p>';
  }
  function renderMonsters() {
    const groups = new Map();
    for (const m of C.monsters) {
      if (!match(m.name, ...(m.skills || []).map((s) => s.name))) continue;
      const k = m.zone ? `Lv${m.zone.lv} · ${m.zone.name}` : "기타 (특수)";
      if (!groups.has(k)) groups.set(k, { lv: m.zone?.lv ?? 999, list: [] });
      groups.get(k).list.push(m);
    }
    return [...groups.entries()].sort((a, b) => a[1].lv - b[1].lv).map(([k, g]) => `<h3 class="cx-group">${esc(k)} <small>(${g.list.length})</small></h3><div class="cx-grid">${g.list.sort((a, b) => (a.hp || 0) - (b.hp || 0)).map((m) =>
      card(`${img(cdn(`monsters/${m.sprite}.png`))}<div><b>${esc(m.name)}${m.boss ? " 👑" : ""}</b></div>`, [["HP", fmt(m.hp)], ["ATK", fmt(m.atk)], ["DEF", fmt(m.def)], ["MP", fmt(m.mp)]],
        (m.skills || []).map((s) => `<div class="cx-skill"><b>${esc(s.name)}</b> ${esc(s.desc || "")}${[s.coef != null && `계수 ${s.coef}`, s.cd && `쿨 ${s.cd}`, s.mp && `MP ${s.mp}`].filter(Boolean).length ? ` <span class="muted">${[s.coef != null && `계수 ${s.coef}`, s.cd && `쿨 ${s.cd}`, s.mp && `MP ${s.mp}`].filter(Boolean).join(" · ")}</span>` : ""}</div>`).join(""))).join("")}</div>`).join("") || '<p class="muted">결과 없음</p>';
  }
  function renderAdventurers() {
    const ROLE = { dealer: "딜러", nuker: "마법 딜러", tank: "탱커", support: "서포터", healer: "힐러" };
    const rank = { tank: 0, dealer: 1, nuker: 2, support: 3, healer: 4 };
    const TYPE = { attack: "공격", attack_aoe: "전체 공격", attack_aoe_mp_burn: "전체 공격", status: "상태", heal: "회복", heal_aoe: "전체 회복", resurrect_one: "부활" };
    const cost = (c) => (!c || c.amount == null ? "-" : c.type === "gold" ? `${fmt(c.amount)}G` : c.type === "dia" ? `${fmt(c.amount)} 다이아` : `${fmt(c.amount)} ${c.type || ""}`);
    return `<div class="cx-grid">${[...C.adventurers].sort((a, b) => (a.grade || 0) - (b.grade || 0) || (rank[a.type] ?? 9) - (rank[b.type] ?? 9))
      .filter((a) => match(a.name, a.title, ROLE[a.type], ...(a.skills || []).map((s) => s.name)))
      .map((a) => card(`${img(cdn(`npc/${a.spriteKey || a.id}.png`))}<div><b>${esc(a.name)}</b> <span class="muted small">${esc(a.title || "")}</span></div>`,
        [["역할", `${ROLE[a.type] || a.type || "-"} · ★${a.grade || "-"}`], ["고용비", cost(a.cost)], ["스탯", `ATK ${fmt(a.atk)} · DEF ${fmt(a.def)} · HP ${fmt(a.hp)} · MP ${fmt(a.mp)}`],
          ...(a.personality ? [["성격", esc(a.personality)]] : [])],
        (a.skills || []).map((s) => `<div class="cx-skill"><b>${esc(s.name)}</b> ${esc(s.description || "")} <span class="muted">${[TYPE[s.type] || s.type, s.coefficient && `계수 ${s.coefficient}`, s.mpCost && `MP ${s.mpCost}`, s.cooldown && `쿨 ${s.cooldown}`].filter(Boolean).join(" · ")}</span></div>`).join("")
        + (a.introduction ? `<div class="cx-flavor">“${esc(a.introduction)}”</div>` : ""))).join("")}</div>`;
  }
  function renderAchievements() {
    return `<div class="cx-grid">${C.achievements.map((a) => {
      const hidden = a.hidden || a.secret, title = hidden ? "???" : a.modifier || a.id, desc = hidden ? "???" : a.description || "—";
      if (!match(title, desc)) return "";
      return card(`${!hidden && a.icon ? img(cdn(`ui/icons/${a.icon}.png`)) : '<span class="cx-ic cx-emoji">🏅</span>'}<div><b>${esc(title)}</b></div>`,
        [["조건", esc(desc)], ...(!hidden && a.progressLabel ? [["진행도", esc(a.progressLabel)]] : [])], !hidden && a.note ? `<div class="cx-src">${esc(a.note)}</div>` : "");
    }).join("")}</div>`;
  }
  function renderTransmute() {
    return `<p class="muted small">가마솥에 변성 도구와 대상을 함께 넣어 바꿔요.</p><div class="cx-grid">${C.transmute.filter((t) => match(name(t.code), t.desc))
      .map((t) => card(`${itemImg(t.code)}<div><b>${esc(name(t.code))}</b></div>`, [["대상", t.target], ["효과", esc(t.desc)]], "", `data-item="${esc(t.code)}"`)).join("")}</div>`;
  }

  const CATS = [["items", "아이템", renderItems], ["skills", "스킬", renderSkills], ["monsters", "몬스터", renderMonsters],
    ["adventurers", "모험가", renderAdventurers], ["achievements", "업적", renderAchievements], ["transmute", "변성", renderTransmute]];
  function render() {
    el("cxCats").innerHTML = CATS.map(([k, l]) => `<button type="button" class="${k === cat ? "on" : ""}" data-cat="${k}">${l}</button>`).join("");
    el("cxBody").innerHTML = CATS.find(([k]) => k === cat)[2]();
    el("cxBody").querySelectorAll("[data-eff]").forEach((b) => updEnh(b.dataset.eff, 0));
    if (focus) {
      const target = el("cxBody").querySelector(`[data-item="${CSS.escape(focus)}"]`);
      if (target) { target.classList.add("cx-focus"); target.scrollIntoView({ block: "center", behavior: "smooth" }); }
      focus = null;
    }
  }
  function bind() {
    el("cxCats").addEventListener("click", (e) => {
      const b = e.target.closest("[data-cat]");
      if (!b) return;
      cat = b.dataset.cat; render();
    });
    el("cxQ").addEventListener("input", () => { q = el("cxQ").value.trim(); render(); });
    el("cxBody").addEventListener("click", (e) => {
      const ic = e.target.closest("[data-icat]");
      if (ic) { itemCat = ic.dataset.icat; render(); return; }
      const en = e.target.closest("[data-enh]");
      if (en) {
        const key = en.dataset.enh, lvEl = document.querySelector(`[data-lv="${CSS.escape(key)}"]`);
        const e2 = Math.max(0, Math.min(40, (parseInt((lvEl?.textContent || "+0").slice(1), 10) || 0) + Number(en.dataset.d)));
        updEnh(key, e2); return;
      }
      const go = e.target.closest("[data-go]");
      if (go) {                                         // 재료·산물 이름을 누르면 그 아이템 카드로
        e.preventDefault();
        cat = "items"; itemCat = "전체"; q = ""; el("cxQ").value = ""; focus = go.dataset.go; render();
      }
    });
  }
  async function init() {
    if (started) return;
    started = true;
    C = await (await fetch(`${import.meta.env.BASE_URL}data/codex_data.json`)).json();
    C.byKey = Object.fromEntries(C.items.map((x) => [x.key, x]));
    C.skillName = Object.fromEntries(C.skills.map((s) => [s.id, s.name]));
    bind(); render();
  }
  return { init };
})();

export default CODEX;
