// 굿노트 스터디 플래너 형식의 하루 화면: 목표 · 중요한 일 · 메모 · 과목별 할 일 · 10분 시간표 · 날짜 줄. app.js 보다 먼저 읽힌다.
const { DAY_START } = Lib; // 하루는 새벽 6시부터 다음 날 5시 59분까지
const TEN = 600000;

// ---------- 집중 기록: 타이머가 돈 시간을 시간표에 칠한다 ----------
function startSeg() {
  if (P.mode !== "work") return;
  const t = find(P.task);
  P.seg = { s: Date.now(), label: t ? subject(t) : "" };
}
function logFocus(end = Date.now()) {
  const g = P.seg;
  P.seg = null;
  if (g && end - g.s >= 60000) { S.focus.push({ s: g.s, e: end, label: g.label }); S.focus = S.focus.slice(-2000); save(); } // 1분도 안 되면 잘못 누른 것
}
function focusOn(id) { const on = P.running; logFocus(); P.task = id; if (on) startSeg(); } // 타이머는 그대로 두고 하는 일만 바꿈
window.addEventListener("beforeunload", () => logFocus());

const focusOf = day => {
  const from = Lib.parse(day).setHours(DAY_START), to = Lib.parse(Lib.addDays(day, 1)).setHours(DAY_START);
  return [...S.focus, ...(P.seg ? [{ ...P.seg, e: Date.now() }] : [])].filter(f => f.e > from && f.s < to).map(f => ({ ...f, i: S.focus.indexOf(f), s: Math.max(f.s, from), e: Math.min(f.e, to) })); // i: 고칠 때 쓰는 번호 (지금 재는 중이면 -1)
};

// 과목별로 합친 시간. 앱 타이머와 열품타 기록을 함께 센다
function subjectsHtml(day) {
  const by = Map.groupBy(focusOf(day), f => f.label || "");
  return [...by].map(([name, list]) => [name, Lib.covered(list)]).sort((a, b) => b[1] - a[1])
    .map(([name, ms]) => `<li><i class="hl c${colorOf(name)}"></i><span>${esc(name) || "과목 없음"}</span><b>${hours(ms)}</b></li>`).join("");
}
const hours = ms => { const min = Math.floor(ms / 60000); return `${Math.floor(min / 60)}시간 ${min % 60}분`; };

// ---------- 가운데: 과목별 할 일, 오른쪽: 시간표 ----------
function dailyHtml() {
  const rows = visible(), order = [...new Set(rows.map(subject))]; // 같은 과목끼리 모은다
  rows.sort((a, b) => order.indexOf(subject(a)) - order.indexOf(subject(b)));
  return `${ddayStrip()}<div class="daily"><section><h3>할 일</h3>${listHtml(rows, "이 날은 할 일이 없어요. 위에 적어 추가하세요", plan())}${outsideHtml()}<div class="ruled"></div></section>${timeHtml()}</div>`;
}
const planned = day => Lib.lanes(S.todos.filter(t => t.time && t.date === (+t.time.slice(0, 2) < DAY_START ? Lib.addDays(day, 1) : day)).map(t => {
  const d = slotDrag?.id === t.id ? slotDrag : null, s = d ? d.s : Lib.pos(t.time), end = d ? d.e : Lib.endPos(t);
  return { t, s, end, e: end || (Math.floor(s / 60) + 1) * 60 }; // 끝이 없으면 그 시간 줄 끝까지 자리를 잡는다
}));
function timeHtml() {
  const day = plan(), focus = focusOf(day), start = Lib.parse(day).setHours(DAY_START), plans = planned(day);
  let html = `<div class="th"><span>시간</span>${[10, 20, 30, 40, 50, 60].map(n => `<span>${n}</span>`).join("")}</div>`;
  for (let i = 0; i < 24; i++) {
    const h = (DAY_START + i) % 24, from = i * 60;
    const cells = Array.from({ length: 6 }, (_, k) => {
      const s = start + i * 6 * TEN + k * TEN, p = from + k * 10;
      const hit = focus.find(f => Math.min(f.e, s + TEN) - Math.max(f.s, s) >= TEN / 2); // 10분 칸의 절반 넘게 했으면 칠한다
      const pick = slotDrag?.kind === "new" && p >= slotDrag.s && p < slotDrag.e;
      return `<i class="${hit ? `on c${colorOf(hit.label)}` : ""}${pick ? " pick" : ""}"${hit?.i >= 0 ? ` data-f="${hit.i}" title="집중 ${esc(hit.label)}: 눌러서 고치기"` : ""}></i>`;
    }).join("");
    const evs = plans.filter(x => x.s < from + 60 && x.e > from).map(x => {
      const first = x.s >= from, last = x.e <= from + 60, range = `${Lib.clock(x.s)}${x.end ? "~" + Lib.clock(x.end) : ""}`;
      return `<button type="button" class="ev c${colorOf(subject(x.t))}${x.t.done ? " done" : ""}${x.end ? "" : " point"}${first ? " first" : ""}" data-ev="${esc(x.t.id)}" data-box="${Math.max(x.s, from) - from},${Math.min(x.e, from + 60) - from},${x.lane},${x.n}"
        title="${range} ${esc(x.t.title)}&#10;끌어서 옮기고, 눌러서 고치세요"${first ? ` aria-label="${range} ${esc(x.t.title)} 고치기"` : ' tabindex="-1" aria-hidden="true"'}>${first ? esc(shortTitle(x.t)) : ""}${last ? "<b data-size></b>" : ""}</button>`;
    }).join("");
    html += `<div class="tr" data-row="${i}"><button type="button" class="hr" data-hour="${i}" aria-label="${h}시에 일정 추가" title="${h}시에 일정 추가">${h}</button>${cells}<div class="evs">${evs}</div></div>`;
  }
  return `<section class="time" aria-label="시간표"><ul class="subjects">${subjectsHtml(day)}</ul>${html}</section>`;
}
function placeBlocks() { // CSP 때문에 style 속성 대신 여기서
  for (const el of document.querySelectorAll(".ev")) {
    const [s, e, lane, n] = el.dataset.box.split(",").map(Number);
    Object.assign(el.style, { left: `${s / 0.6}%`, width: `${(e - s) / 0.6}%`, top: `${lane / n * 100}%`, height: `${100 / n}%` });
  }
}

// ---------- 시간표에서 바로 고치기: 빈칸을 끌면 추가, 일정을 끌면 이동, 끝을 끌면 길이, 누르면 고치기 ----------
let slotDrag = null; // { kind: new | move | size, id, s, e, grab, from, moved }
function timeAt(e) { // 마우스 자리의 시각 (10분 단위)
  const rows = [...document.querySelectorAll(".tr")], r = rows.map(x => x.getBoundingClientRect());
  let i = r.findIndex(b => e.clientY < b.bottom);
  if (i < 0) i = 23;
  const box = rows[i].querySelector(".evs").getBoundingClientRect();
  return i * 60 + Math.min(5, Math.max(0, Math.floor((e.clientX - box.left) / box.width * 6))) * 10;
}
function drawTime() { document.querySelector(".time").outerHTML = timeHtml(); placeBlocks(); }
function setSlot(t, s, e) { // 고른 날의 s~e 로 옮긴다 (분, 6시부터). e 가 0 이면 끝 시간 없음
  s = Math.min(s, 1430); e = e && Math.min(e, 1440);
  const old = { date: t.date, time: t.time, end: t.end, title: t.title }, end = e ? Lib.clock(e) : "";
  Object.assign(t, { date: s >= (24 - DAY_START) * 60 ? Lib.addDays(plan(), 1) : plan(), time: Lib.clock(s), end, title: Lib.retitle(t.title, end) });
  save(); render();
  toast(`${t.time}${end ? "~" + end : ""}(으)로 바꿨어요`, "되돌리기", () => { const now = find(t.id); if (now) { Object.assign(now, old); save(); render(); } });
}
document.getElementById("content").addEventListener("pointerdown", e => {
  const cell = e.target.closest(".tr"), ev = e.target.closest("[data-ev]");
  if (!cell || e.button || e.target.closest("[data-hour],[data-f]")) return;
  const p = timeAt(e), from = { x: e.clientX, y: e.clientY };
  if (!ev) slotDrag = { kind: "new", s: p, e: p + 10, grab: p, from };
  else {
    const t = find(ev.dataset.ev), s = Lib.pos(t.time), end = Lib.endPos(t);
    slotDrag = { kind: e.target.closest("[data-size]") ? "size" : "move", id: t.id, s, e: end, grab: p - s, from };
  }
});
document.addEventListener("pointermove", e => {
  const d = slotDrag;
  if (!d || (!d.moved && Math.hypot(e.clientX - d.from.x, e.clientY - d.from.y) < 5)) return;
  if (!d.moved && e.pointerType === "touch" && Math.abs(e.clientY - d.from.y) > Math.abs(e.clientX - d.from.x)) { slotDrag = null; return; } // 손가락을 위아래로 밀면 화면 넘기기
  if (!d.moved) { d.moved = true; if (d.kind === "size" && !d.e) d.e = d.s + 10; }
  const p = timeAt(e);
  if (d.kind === "new") { d.s = Math.min(p, d.grab); d.e = Math.max(p, d.grab) + 10; }
  else if (d.kind === "size") d.e = Math.max(d.s + 10, p + 10);
  else {
    const len = d.e ? d.e - d.s : 0, s = Math.max(0, Math.min(1440 - (len || 10), p - d.grab));
    d.s = s; d.e = len && s + len;
  }
  drawTime();
});
document.addEventListener("pointerup", () => {
  const d = slotDrag, t = d && find(d.id);
  slotDrag = null;
  if (!d) return;
  if (d.kind === "new") { drawTime(); openSlot({ s: d.s, e: d.moved ? d.e : Math.min(1440, d.s + 60) }); }
  else if (t && d.moved) setSlot(t, d.s, d.e);
  else if (t) openEdit(t);
});
const dragStop = () => { if (slotDrag) { slotDrag = null; render(); } };
document.addEventListener("pointercancel", dragStop);
document.addEventListener("keydown", e => { if (e.key === "Escape") dragStop(); });
document.getElementById("content").addEventListener("click", e => {
  const { hour, f, ev } = e.target.closest("[data-hour],[data-f],[data-ev]")?.dataset || {};
  if (hour) openSlot({ s: hour * 60, e: hour * 60 + 60 });
  else if (f) openSlot({ focus: S.focus[f] });
  else if (ev && !e.detail) openEdit(find(ev)); // 키보드로 눌렀을 때. 마우스는 pointerup 에서
});

// 일정이나 집중 기록 하나를 적는 창
let slot = null; // { kind, focus: 고치는 기록, day }
const slotForm = document.getElementById("slotForm").elements;
const focusPos = (day, ms) => Math.round((ms - Lib.parse(day).setHours(DAY_START)) / 60000);
function openSlot({ s, e, focus, kind = focus ? "focus" : "task" }) {
  const get = id => document.getElementById(id), day = plan();
  if (focus) { s = Math.max(0, focusPos(day, focus.s)); e = Math.min(1440, focusPos(day, focus.e)); }
  slotForm.s.value = Lib.clock(s); slotForm.e.value = Lib.clock(e);
  slot = { focus, day, was: slotForm.s.value + slotForm.e.value };
  slotForm.name.value = focus?.label || "";
  slotForm.e.setCustomValidity("");
  get("slotKind").hidden = !!focus; get("slotDel").hidden = !focus;
  get("slotNames").innerHTML = [...new Set([...S.todos.map(subject), ...S.lists].filter(Boolean))].map(n => `<option value="${esc(n)}"></option>`).join("");
  slotKind(kind);
  get("slotDlg").showModal(); slotForm.name.focus();
}
function slotKind(kind) {
  const task = kind === "task";
  slot.kind = kind;
  document.getElementById("slotTitle").textContent = slot.focus ? "집중 기록 고치기" : task ? "일정 추가" : "집중 기록 추가";
  slotForm.name.placeholder = task ? "무엇을 하나요?" : "과목 (비워도 돼요)";
  slotForm.name.required = task;
  for (const b of document.querySelectorAll("#slotKind button")) b.setAttribute("aria-pressed", b.dataset.k === kind);
}
document.getElementById("slotKind").onclick = e => { if (e.target.dataset.k) slotKind(e.target.dataset.k); };
slotForm.s.oninput = slotForm.e.oninput = () => slotForm.e.setCustomValidity("");
document.getElementById("slotForm").onsubmit = e => {
  e.preventDefault();
  const name = slotForm.name.value.trim(), s = Lib.pos(slotForm.s.value), end = Lib.pos(slotForm.e.value) || 1440;
  if (slot.kind === "task" && !name) return;
  if (end <= s) { slotForm.e.setCustomValidity("끝 시간은 시작보다 늦어야 해요 (하루는 새벽 6시부터)"); return slotForm.e.reportValidity(); }
  if (slot.kind === "task") {
    S.todos.push(norm({ title: name, date: s >= (24 - DAY_START) * 60 ? Lib.addDays(slot.day, 1) : slot.day, time: Lib.clock(s), end: Lib.clock(end) }));
  } else {
    const at = p => Lib.parse(slot.day).setHours(DAY_START, p), rec = { s: at(s), e: at(end), label: name };
    const f = slot.focus;
    if (f && slot.was === slotForm.s.value + slotForm.e.value) Object.assign(rec, { s: f.s, e: f.e }); // 과목만 고치면 초 단위 시간은 그대로
    if (f) { S.focus = S.focus.filter(x => x !== f); if (f.y) S.yptSkip.push(f.y); } // 고친 열품타 기록은 내 기록이 되어 다시 덮이지 않는다
    S.focus.push(rec);
  }
  closeSlot();
};
function closeSlot() { document.getElementById("slotDlg").close(); save(); render(); if (document.getElementById("focusDlg").open) renderFocus(); }
document.getElementById("slotCancel").onclick = () => document.getElementById("slotDlg").close();
document.getElementById("slotDel").onclick = () => {
  const f = slot.focus;
  S.focus = S.focus.filter(x => x !== f); if (f.y) S.yptSkip.push(f.y); closeSlot();
  toast("집중 기록을 삭제했어요", "되돌리기", () => { S.yptSkip = S.yptSkip.filter(y => y !== f.y); if (!f.y || !S.focus.some(x => x.y === f.y)) S.focus.push(f); save(); render(); });
};

// 왼쪽 "집중한 시간"을 누르면 그날 기록 목록
function renderFocus() {
  const day = plan(), hm = ms => Lib.clock(focusPos(day, ms));
  document.getElementById("focusTitle").textContent = `${Lib.parse(day).getMonth() + 1}월 ${Lib.parse(day).getDate()}일 집중 기록`;
  document.getElementById("focusList").innerHTML = focusOf(day).filter(f => f.i >= 0).sort((a, b) => a.s - b.s)
    .map(f => `<li><button type="button" data-f="${f.i}"><i class="hl c${colorOf(f.label)}"></i><span>${esc(f.label) || "과목 없음"}${f.y ? " <small>열품타</small>" : ""}</span><span>${hm(f.s)}~${hm(f.e)}</span></button></li>`).join("") || `<li class="empty">아직 기록이 없어요. 타이머를 돌리거나 직접 추가하세요</li>`;
}
document.getElementById("hoursBtn").onclick = () => { renderFocus(); document.getElementById("focusDlg").showModal(); };
document.getElementById("focusList").onclick = e => { const b = e.target.closest("[data-f]"); if (b) openSlot({ focus: S.focus[b.dataset.f] }); };
document.getElementById("focusAdd").onclick = () => {
  const now = Math.floor(focusPos(plan(), Date.now()) / 10) * 10, e = now >= 60 && now <= 1440 ? now : 240; // 오늘이면 방금 한 시간
  openSlot({ s: e - 60, e, kind: "focus" });
};
document.getElementById("focusClose").onclick = () => document.getElementById("focusDlg").close();

// ---------- 왼쪽 칸과 날짜 줄 ----------
function renderDaily(on) {
  const get = id => document.getElementById(id), day = plan(), d = Lib.parse(day);
  get("daily").hidden = get("days").hidden = get("strip").hidden = !on;
  if (!on) return;
  for (const key of ["goal", "memo"]) {
    const box = get(key);
    if (box === document.activeElement && box.dataset.day === day) continue; // 쓰는 중에는 건드리지 않는다
    box.dataset.day = day;
    box.value = String(S.days[day]?.[key] || "");
  }
  get("hours").textContent = hours(Lib.covered(focusOf(day)));
  get("subjects").innerHTML = subjectsHtml(day);
  const top = visible().filter(t => t.prio > 1).sort((a, b) => a.done - b.done || b.prio - a.prio).slice(0, 5);
  get("top").innerHTML = top.map(t => `<li class="${t.done ? "done" : ""}"><span title="${esc(t.title)}">${esc(shortTitle(t))}</span><input type="checkbox" data-top="${esc(t.id)}" aria-label="완료: ${esc(t.title)}" ${t.done ? "checked" : ""}></li>`).join("")
    + "<li></li>".repeat(Math.max(0, 3 - top.length));

  const go = (date, text, cls = "") => `<button data-go="${date}" class="${cls}${date === day ? " sel" : ""}${date === today() ? " now" : ""}"${date === day ? ' aria-current="date"' : ""} aria-label="${date}">${text}</button>`;
  get("days").innerHTML = DOWS.map((w, i) => go(Lib.addDays(day, i - d.getDay()), w)).join("");
  const y = d.getFullYear(), m = d.getMonth(), busy = new Set(open().map(t => t.date));
  get("strip").innerHTML = go(Lib.fmt(new Date(y, m, 0)), "이전", "move") + `<b>${m + 1}월</b>`
    + Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => { const x = Lib.fmt(new Date(y, m, i + 1)); return go(x, i + 1, busy.has(x) ? "busy" : ""); }).join("")
    + go(Lib.fmt(new Date(y, m + 1, 1)), "다음", "move");
  const strip = get("strip"), sel = strip.querySelector(".sel"); // 폰에서는 날짜 줄이 옆으로 넘어가므로 고른 날이 보이게
  if (strip.dataset.day !== day && sel) { strip.dataset.day = day; strip.scrollLeft = sel.offsetLeft - strip.offsetLeft - strip.clientWidth / 2; }
}
for (const id of ["days", "strip"]) document.getElementById(id).onclick = e => {
  const b = e.target.closest("[data-go]");
  if (b) { planDay = b.dataset.go === today() ? "" : b.dataset.go; render(); }
};
document.getElementById("top").onclick = e => { const t = find(e.target.dataset.top); if (t) toggle(t); };
for (const key of ["goal", "memo"]) document.getElementById(key).oninput = e => {
  const day = e.target.dataset.day, now = { ...S.days[day], [key]: e.target.value };
  if (now.goal || now.memo) S.days[day] = now; else delete S.days[day];
  save();
};
