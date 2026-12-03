// web/front 로 옮긴 강화 기댓값 화면 (gui/app.js 의 강화 기댓값 부분과 같은 코드)
import ENH from "./enhance-core.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ---------------------------------------------------------------- 강화 기댓값
let EITEMS = null, CDATA = null;
const TYPE_LABEL = { potion: "포션", equipment: "장비", general: "일반", tool: "도구", seed: "씨앗", produce: "농작물" };
function fmtDur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}분`;
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return [d ? `${d}일` : "", h ? `${h}시간` : "", !d && mm ? `${mm}분` : ""].filter(Boolean).join(" ") || "0분";
}
function fmtN(x) {
  if (!isFinite(x)) return "∞";
  return x >= 100 ? Math.round(x).toLocaleString() : x >= 10 ? x.toFixed(1).replace(/\.0$/, "") : x.toFixed(2).replace(/\.?0+$/, "") || "0";
}
const ENV_KEYS = ["eStart", "eWick", "eFlame", "eCauldron", "eFinish", "eLuck", "eCraftCauldron", "eZone", "eFamiliar", "eFog", "eBuff",
  "eItem", "eFrom", "eTo", "eCount", "eMode", "eRawMax", "eProduceMax"];
function saveEnv() {
  const o = {};
  ENV_KEYS.forEach((k) => { const el = $("#" + k); o[k] = el.type === "checkbox" ? el.checked : el.value; });
  try { localStorage.setItem("enhanceEnv", JSON.stringify(o)); } catch (e) { /* 저장 못 해도 계산은 됨 */ }
}
function loadEnv() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem("enhanceEnv") || "{}"); } catch (e) { o = {}; }
  ENV_KEYS.forEach((k) => {
    if (o[k] === undefined) return;
    const el = $("#" + k);
    if (el.type === "checkbox") el.checked = !!o[k]; else el.value = o[k];
  });
}
function fillItems(filter = "") {
  const prev = $("#eItem").value;
  const craftMode = $("#eStart").value === "craft";
  const groups = {};
  EITEMS.filter((it) => (!filter || it.name.includes(filter)) && (craftMode ? CDATA.makeable.has(it.key) : it.type !== "produce"))
    .forEach((it) => (groups[it.type] = groups[it.type] || []).push(it));
  $("#eItem").innerHTML = Object.keys(TYPE_LABEL).filter((t) => groups[t]).map((t) =>
    `<optgroup label="${TYPE_LABEL[t]}">${groups[t].map((it) => `<option value="${it.key}">${esc(it.name)}</option>`).join("")}</optgroup>`).join("");
  if ([...$("#eItem").options].some((o) => o.value === prev)) $("#eItem").value = prev;
}
function showStart() {
  const craftMode = $("#eStart").value === "craft";
  $$("#tab-enhance .only-craft").forEach((el) => el.classList.toggle("hidden", !craftMode));
  $$("#tab-enhance .only-item").forEach((el) => el.classList.toggle("hidden", craftMode));
}
let initPromise = null;
// 처음 한 번만 준비하고, 다시 들어오면 계산만 새로 함
export function initEnhance() {
  if (EITEMS) return calcEnhance();
  return (initPromise ||= setupEnhance());
}
async function setupEnhance() {
  CDATA = ENH.loadCraftData(await (await fetch(`${import.meta.env.BASE_URL}data/craft_data.json`)).json());
  CDATA.makeable = new Set(CDATA.recipes.filter((r) => !r.inputs.includes(r.output)).map((r) => r.output));
  EITEMS = CDATA.items.filter((it) => it.brewDurationMs > 0);
  $("#eZone").innerHTML = ENH.ZONES.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("");
  loadEnv();
  let keep = "";
  try { keep = JSON.parse(localStorage.getItem("enhanceEnv") || "{}").eItem || ""; } catch (e) { keep = ""; }
  fillItems();
  $("#eItem").value = [...$("#eItem").options].some((o) => o.value === keep) ? keep : "freeze_potion";
  showStart();
  $("#eSearch").addEventListener("input", () => { fillItems($("#eSearch").value.trim()); calcEnhance(); });
  $("#eStart").addEventListener("change", () => { showStart(); fillItems($("#eSearch").value.trim()); });
  const changeKeys = ["eStart", "eItem", "eZone", "eMode", "eFog", "eBuff"];
  ENV_KEYS.forEach((k) => $("#" + k).addEventListener(changeKeys.includes(k) ? "change" : "input", calcEnhance));
  calcEnhance();
}
function readEnv() {
  const num = (id, lo, hi) => Math.min(hi, Math.max(lo, Math.round(+$(id).value || 0)));
  return {
    num,
    s: {
      wick: num("#eWick", 0, 10), flame: num("#eFlame", 0, 10), cauldron: num("#eCauldron", 0, 50),
      finish: num("#eFinish", 0, 10), luck: num("#eLuck", 0, 10), craftCauldron: num("#eCraftCauldron", 0, 50),
      zone: $("#eZone").value, familiar: num("#eFamiliar", 0, 10), fog: $("#eFog").checked, buff: $("#eBuff").checked,
    },
  };
}
function calcEnhance() {
  const it = EITEMS.find((x) => x.key === $("#eItem").value);
  const { num, s } = readEnv();
  const zone = ENH.ZONES.find((z) => z[0] === s.zone);
  $("#eZoneNote").textContent = s.zone === "none" ? "" :
    `${zone[2]} · 지역 효과 ${Math.round(ENH.zonePower(s) * 100)}% (낯익은 터 Lv×10% + 안개 해방 100% + 지역효과 +50%)`;
  saveEnv();
  if ($("#eStart").value === "craft") return calcCraft(it, s, num);
  if (!it) { $("#eSummary").innerHTML = '<p class="muted">아이템을 고르세요.</p>'; $("#eTable tbody").innerHTML = ""; return; }
  const from = num("#eFrom", 0, 30), to = num("#eTo", 0, 30), cnt = Math.max(1, num("#eCount", 1, 1e6));
  const r = ENH.run(it, from, to, s, $("#eMode").value);
  if (!r) {
    $("#eSummary").innerHTML = '<p class="muted">목표 강화도가 시작 강화도보다 높아야 해요.</p>';
    $("#eTable tbody").innerHTML = "";
    return;
  }
  const o = r.stages[0].odds;
  const fail = o.refund > 0 ? `실패 ${(o.failure * 100).toFixed(1)}% · ${(o.refund * 100).toFixed(1)}% 확률로 모두 반환, 아니면 1개 반환`
    : `실패 ${(o.failure * 100).toFixed(1)}% · 재료 1개 반환`;
  const plus2 = o.plusTwo > 0 ? ` · +2 ${(o.plusTwo * 100).toFixed(1)}%` : "";
  const over = r.overshot > 0 ? `<span>목표보다 높게 나온 것 <b>${fmtN(r.overshot * cnt)}</b>개</span>` : "";
  $("#eSummary").innerHTML = `<div class="summary">
      <span>${esc(it.name)}+${to} ${cnt}개에 필요한 ${esc(it.name)}+${from} <b>${fmtN(r.needed * cnt)}</b>개</span>
      <span>강화 시도 <b>${fmtN(r.attempts * cnt)}</b>회</span>
      <span>걸리는 시간 <b>${fmtDur(r.totalMs * cnt)}</b></span>
      <span>즉시 완료 <b>${fmtN(r.dia * cnt)}</b>다이아</span>${over}</div>
    <p class="muted small">1회 강화 (+${from} + +${from}): +1 ${(o.plusOne * 100).toFixed(1)}%${plus2} · ${fail} · 1회 ${fmtDur(r.stages[0].durationMs)} · 즉시 완료 ${ENH.dia(r.stages[0].durationMs)}다이아</p>`;
  $("#eTable tbody").innerHTML = r.stages.map((x) => `<tr><td>+${x.level}</td>
    <td class="num">${(x.odds.success * 100).toFixed(1)}%</td><td class="num">${fmtN(x.stock * cnt)}</td>
    <td class="num">${fmtN(x.attempts * cnt)}</td><td class="num">${fmtDur(x.durationMs)}</td>
    <td class="num">${fmtN(x.toNext * cnt)}${x.toSkip > 0 ? ` (+2로 ${fmtN(x.toSkip * cnt)})` : ""}</td></tr>`).join("") +
    `<tr><td>+${to}</td><td colspan="5">${cnt}개</td></tr>`;
}

function calcCraft(it, s, num) {
  if (!it) { $("#cSummary").innerHTML = '<p class="muted">아이템을 고르세요.</p>'; $("#cRaw tbody").innerHTML = ""; $("#cSteps tbody").innerHTML = ""; return; }
  const to = num("#eTo", 0, 30), cnt = Math.max(1, num("#eCount", 1, 1e6));
  const r = ENH.craft(CDATA, it.key, to, s, {
    mode: $("#eMode").value, rawMax: num("#eRawMax", 0, 20), produceMax: num("#eProduceMax", 0, 2),
  });
  const nm = (n) => `${esc(n.item.name)}+${n.level}`;
  const total = r.raw.reduce((a, x) => a + x.count, 0);
  const root = r.root;
  const how = root.leaf ? "레시피 없음 · 구해서 강화" : root.recipe.kind === "potion" ? "양조" : "제작";
  $("#cSummary").innerHTML = `<div class="summary">
      <span>${esc(it.name)}+${to} ${cnt}개 · 원재료 <b>${fmtN(total * cnt)}</b>개 (${r.raw.length}종)</span>
      <span>제작·양조 <b>${fmtN(r.craftTries * cnt)}</b>회</span>
      <span>강화 시도 <b>${fmtN(r.enhanceAttempts * cnt)}</b>회</span>
      <span>걸리는 시간 <b>${fmtDur(Math.max(r.craftMs, r.enhanceMs) * cnt)}</b></span></div>
    <p class="muted small">제작 ${fmtDur(r.craftMs * cnt)} · 강화 ${fmtDur(r.enhanceMs * cnt)} (제작용 솥, 강화용 솥 하나씩 동시에) · 마지막 단계: ${how}</p>`;
  $("#cRaw tbody").innerHTML = r.raw.map((x) => `<tr><td>${esc(x.item.name)}+${x.level}</td><td class="num">${fmtN(x.count * cnt)}</td>
    <td class="muted small">${CDATA.sourced.has(x.item.key) ? "농사·지역·상점" : "레시피 재료 (구한다고 봄)"}</td></tr>`).join("");
  $("#cSteps tbody").innerHTML = r.steps.map((st) => {
    const n = st.node;
    let desc;
    if (n.leaf) {
      desc = n.startFrom !== undefined && n.startFrom < n.level ? `${esc(n.item.name)}+${n.startFrom}을(를) 구해서 +${n.level}까지 강화` : "구함";
    } else {
      const [a, b] = n.recipe.inputs.map((k) => CDATA.byKey[k]);
      const kind = n.recipe.kind === "potion" ? "양조" : "제작";
      const rate = n.rate < 1 ? ` (성공률 ${(n.rate * 100).toFixed(1)}%)` : "";
      const up = n.enhance ? ` → 나온 것끼리 +${n.level}까지 강화` : "";
      desc = `${esc(a.name)}+${n.inputLevels[0]} + ${esc(b.name)}+${n.inputLevels[1]} ${kind}${rate}${up}`;
    }
    return `<tr><td>${"&nbsp;&nbsp;".repeat(st.depth)}${nm(n)}</td><td class="num">${fmtN(st.count * cnt)}</td><td>${desc}</td>
      <td class="num">${st.tries ? fmtN(st.tries * cnt) : ""}</td><td class="num">${st.enhanceAttempts ? fmtN(st.enhanceAttempts * cnt) : ""}</td></tr>`;
  }).join("");
}
