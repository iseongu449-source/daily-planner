const { fmt, parse, addDays, nextDate, parseQuick, dday } = Lib;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const DOWS = ["일", "월", "화", "수", "목", "금", "토"];

// ---------- 저장 ----------
const KEY = "todo-app-v2";
// 저장/가져온 데이터는 형식이 틀려도 화면이 죽지 않게 항상 이 함수를 거친다
const norm = t => {
  t = { id: crypto.randomUUID(), title: "", note: "", date: "", time: "", end: "", prio: 0, tags: [], repeat: "none", list: "", sub: [], pomos: 0, done: false, src: "", srcDue: "", mod: 0, ...t };
  if (!/^\d{2}:\d{2}$/.test(t.end)) t.end = "";
  t.tags = Array.isArray(t.tags) ? t.tags.map(String) : [];
  t.sub = Array.isArray(t.sub) ? t.sub.filter(s => s && typeof s.t === "string") : [];
  return t;
};
const clean = d => {
  const s = { todos: [], lists: ["개인", "업무"], theme: "dark", log: [], ignored: [], gone: {}, told: [], focus: [], yptSkip: [], ddays: [], fixed: [], days: {}, look: 0, war: null, warLast: null, ...(d && typeof d === "object" ? d : {}) };
  s.todos = Array.isArray(s.todos) ? s.todos.filter(t => t && typeof t === "object").map(norm) : [];
  s.lists = Array.isArray(s.lists) ? s.lists.map(String) : [];
  s.log = Array.isArray(s.log) ? s.log.filter(x => typeof x === "string") : [];
  s.ignored = Array.isArray(s.ignored) ? s.ignored.filter(x => typeof x === "string") : [];
  s.gone = s.gone && typeof s.gone === "object" && !Array.isArray(s.gone) ? s.gone : {};
  s.told = Array.isArray(s.told) ? s.told.filter(x => typeof x === "string") : [];
  s.focus = Array.isArray(s.focus) ? s.focus.filter(x => x && x.s > 0 && x.e > x.s).slice(-2000) : []; // 집중한 시간 { s, e, label }. 열품타에서 온 것은 y(시작 시각)와 d(날짜)도 있다
  s.yptSkip = Array.isArray(s.yptSkip) ? s.yptSkip.filter(Number.isFinite).slice(-2000) : [];
  s.days = s.days && typeof s.days === "object" && !Array.isArray(s.days) ? s.days : {}; // 날짜별 { goal, memo }
  s.ddays = Array.isArray(s.ddays) ? s.ddays.filter(d => d && typeof d.title === "string" && typeof d.date === "string") : []; // 폰에서 보려고 자비스 D-day 를 베껴 둔 것
  s.fixed = Array.isArray(s.fixed) ? s.fixed.filter(f => f && typeof f.id === "string" && typeof f.name === "string" && Array.isArray(f.dow) && [f.s, f.e].every(x => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)))
    .map(f => ({ ...f, dow: f.dow.filter(d => DOWS[d]), skip: Array.isArray(f.skip) ? f.skip.filter(d => typeof d === "string") : [] })) : []; // 매주 고정된 시간 { id, name, dow, s, e, skip: 뺀 날짜 }
  if (s.look !== 2) { s.look = 2; s.theme = "light"; } // 플래너 디자인으로 바뀐 첫 실행은 흰 속지로
  const war = w => w && Array.isArray(w.items) && Array.isArray(w.notes) && w.len > 0 ? w : null;
  s.war = war(s.war); s.warLast = war(s.warLast);
  s.theme = s.theme === "light" ? "light" : "dark";
  return s;
};
let S;
try { S = clean(JSON.parse(localStorage.getItem(KEY))); } catch { S = clean(null); }
let base = Lib.snapshot(S.todos); // 지난번 저장한 모습: 바뀐 할 일에만 수정 시각을 남기려고
let afterSave = () => {}; // sync.js 가 채운다
const save = () => { const now = Date.now(); base = Lib.stamp(S, base, now); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast("저장 공간이 부족해 저장하지 못했어요"); } afterSave(now); };

// ---------- 시간 ----------
const today = () => fmt(new Date());
const nowKey = () => { const d = new Date(); return `${fmt(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const when = t => t.date ? `${t.date}T${t.time || "00:00"}` : "9999";
const isLate = t => !t.done && t.date && (t.time ? when(t) < nowKey() : t.date < today());
const dateLabel = d => d === today() ? "오늘" : d === addDays(today(), 1) ? "내일" : d === addDays(today(), -1) ? "어제" : d.slice(5).replace("-", "/");
const mmss = s => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;

// ---------- 화면 상태 ----------
let view = "today", search = "";
let planDay = ""; // 플래너에서 고른 날. 비어 있으면 오늘 (자정이 지나면 저절로 넘어가게)
const plan = () => planDay || today();
let calMonth = today().slice(0, 7) + "-01", selDay = today();
let toastTimer;

const NAV = [["today", "오늘"], ["upcoming", "예정"], ["calendar", "월간"], ["study", "기록"], ["all", "전체"], ["done", "완료"], ["war", "워룸"], ["dday", "D-day"]];
const open = () => S.todos.filter(t => !t.done);
const COUNT = {
  today: () => open().filter(t => t.date && t.date <= today()).length,
  upcoming: () => open().filter(t => t.date > today()).length,
  all: () => open().length,
  dday: () => J.ddays.filter(d => d.date >= today()).length,
};

// 날짜 → 끌어서 정한 순서 → 시간 → 우선순위
const byDue = (a, b) => (a.date || "9999").localeCompare(b.date || "9999") || (a.order || 0) - (b.order || 0)
  || (a.time || "").localeCompare(b.time || "") || b.prio - a.prio;

function visible() {
  const q = search.toLowerCase();
  return S.todos.filter(t => {
    if (q && !`${t.title} ${t.note} ${t.tags.join(" ")}`.toLowerCase().includes(q)) return false;
    if (view === "done") return t.done;
    if (view === "today" && !q) return t.date === plan() || (!t.done && plan() === today() && t.date && t.date < today()); // 끝낸 일도 체크된 채 남는다
    if (t.done) return false;
    if (view === "today") return t.date && t.date <= today();
    if (view === "upcoming") return t.date > today();
    if (view.startsWith("list:")) return t.list === view.slice(5);
    return true;
  }).sort(byDue);
}

// ---------- 렌더 ----------
// 형광펜 이름표: 클래스룸 과제는 수업 이름, 제목이 과목으로 시작하면 그 과목, 나머지는 목록 이름
const COLORS = 8;
const course = t => t.src ? /^\[(.+?)\]\s*/.exec(t.title) : null;
const SUBJECT = /^(국어|영어|수학|한국사|과학|사회|역사|물리|화학|생명과학|지구과학|스페인어|중국어|일본어|한문|정보|미술|음악|체육)(?=\s|$)/;
const subject = t => course(t)?.[1] || SUBJECT.exec(t.title)?.[1] || t.list || "";
const shortTitle = t => { const c = course(t); return c ? t.title.slice(c[0].length) || t.title : t.title; };
const colorOf = name => name ? [...new Set([...S.lists, ...S.todos.map(subject), ...S.focus.map(f => f.label)].filter(Boolean))].indexOf(name) % COLORS : -1;
const icon = id => `<svg class="ic" aria-hidden="true"><use href="#i-${id}"></use></svg>`;

function taskHtml(t, same, day) { // same: 바로 윗줄과 같은 과목이라 이름표를 비운다. day: 플래너의 날짜라 다시 적지 않는다
  const subDone = t.sub.filter(s => s.done).length, name = subject(t);
  const due = Lib.dueOf(t).date, dd = !t.done && due !== day && dday(due, today());
  const meta = [
    t.prio && `<span class="prio${t.prio}">${["", "낮음", "중간", "높음"][t.prio]}</span>`,
    t.date && (t.date !== day || t.time) && `<span class="due">${t.date !== day ? dateLabel(t.date) + " " : ""}${t.time}${t.end && Lib.endPos(t) ? "~" + t.end : ""}</span>`,
    due !== t.date && `<span>마감 ${dateLabel(due)}</span>`,
    dd && `<span class="dday${dd.days < 0 ? " over" : ""}">${dd.label}</span>`,
    t.repeat !== "none" && `<span>${{ daily: "매일", weekly: "매주", monthly: "매월" }[t.repeat]}</span>`,
    ...t.tags.map(g => `<span>#${esc(g)}</span>`),
    t.sub.length && `<span>하위 ${subDone}/${t.sub.length}</span>`,
    t.note && `<span>메모</span>`,
    t.pomos && `<span>집중 ${t.pomos}회</span>`,
  ].filter(Boolean).join("");
  return `<li class="task${t.done ? " done" : ""}${isLate(t) ? " late" : ""}" data-id="${t.id}"${t.done ? "" : ' draggable="true"'}>
    <span class="label">${same ? "" : name ? `<span class="hl c${colorOf(name)}" title="${esc(name)}">${esc(name)}</span>` : "기타"}</span>
    <div class="body" data-a="edit"><span class="t">${esc(shortTitle(t))}</span><span class="meta">${meta}</span></div>
    ${t.done ? "" : `<button data-a="when" title="날짜 바꾸기" aria-label="날짜 바꾸기">${icon("date")}</button><button data-a="pomo" title="이 할 일로 집중 시작" aria-label="이 할 일로 집중 시작">${icon("timer")}</button>`}<button data-a="del" title="삭제" aria-label="삭제">${icon("x")}</button>
    <input type="checkbox" data-a="toggle" aria-label="완료: ${esc(t.title)}" ${t.done ? "checked" : ""}></li>`;
}
const listHtml = (arr, empty, day) => arr.length
  ? `<ul>${arr.map((t, i) => taskHtml(t, i > 0 && subject(arr[i - 1]) === subject(t), day)).join("")}</ul>` : `<div class="empty">${empty}</div>`;

function calendarHtml() {
  const first = parse(calMonth), y = first.getFullYear(), m = first.getMonth();
  const lead = first.getDay(), days = new Date(y, m + 1, 0).getDate();
  const byDay = {};
  for (const t of open()) if (t.date) (byDay[t.date] ||= []).push(t);
  const spent = key => Lib.covered(focusOf(key));
  let cells = DOWS.map(d => `<div class="dow">${d}</div>`).join("");
  for (let i = 0; i < Math.ceil((lead + days) / 7) * 7; i++) {
    const d = new Date(y, m, 1 - lead + i), key = fmt(d), ts = byDay[key] || [], ms = spent(key);
    cells += `<div class="day l${level(ms)}${d.getMonth() !== m ? " out" : ""}${key === today() ? " today" : ""}${key === selDay ? " sel" : ""}" data-day="${key}">
      <span class="d">${d.getDate()}</span>${ms >= 60000 ? `<span class="spent" title="공부 ${hours(ms)}">${short(ms)}</span>` : ""}${ts.slice(0, 3).map(t => `<div class="chip hl c${colorOf(subject(t))}" data-id="${t.id}" draggable="true">${esc(shortTitle(t))}</div>`).join("")}${ts.length > 3 ? `<div class="more">+${ts.length - 3}</div>` : ""}</div>`;
  }
  const dayTasks = open().filter(t => t.date === selDay).sort(byDue);
  return `<div class="cal-head"><button class="ghost" data-a="prev" aria-label="이전 달">이전</button><b>${y}년 ${m + 1}월</b><button class="ghost" data-a="next" aria-label="다음 달">다음</button></div>
    <div class="cal">${cells}</div>${heatKey}<h3>${selDay} 일정</h3>${listHtml(dayTasks, "이 날은 일정이 없어요")}<h3>${selDay} 공부</h3><ul class="subjects">${subjectsHtml(selDay) || "<li>공부 기록이 없어요</li>"}</ul>`;
}

function contentHtml() {
  if (search) return listHtml(visible(), "찾는 할 일이 없어요");
  if (view === "calendar") return calendarHtml();
  if (view === "study") return studyHtml();
  if (view === "war") return warHtml();
  if (view === "dday") return ddayHtml();
  if (view === "today") return dailyHtml();
  return listHtml(visible(), view === "done" ? "완료한 일이 아직 없어요" : "할 일이 없어요. 위에 적어 추가하세요") + outsideHtml();
}

function render() {
  const fx = fxBefore();
  const scroll = $("#content").scrollTop; // 주기적으로 다시 그려도 스크롤 위치 유지
  if (document.documentElement.dataset.theme !== S.theme) { document.documentElement.dataset.theme = S.theme; window.desk?.theme(S.theme); }
  const navBtn = (v, icon, label, n, extra = "") =>
    `<button data-v="${esc(v)}" class="${view === v ? "on" : ""}"${view === v ? ' aria-current="page"' : ""}>${icon}<span class="l">${esc(label)}</span><span class="n">${n ?? ""}</span>${extra}</button>`;
  $("#nav").innerHTML = NAV.map(([v, l]) => navBtn(v, "", l, COUNT[v]?.() || "")).join("");
  $("#lists").innerHTML = S.lists.map(l =>
    navBtn("list:" + l, `<i class="hl c${colorOf(l)}"></i>`, l, open().filter(t => t.list === l).length || "", `<span class="x" data-rm="${esc(l)}" title="목록 삭제">×</span>`)).join("");

  const nav = NAV.find(n => n[0] === view);
  const daily = view === "today" && !search;
  $("#title").textContent = daily ? `${parse(plan()).getMonth() + 1}월 ${parse(plan()).getDate()}일` : search ? "검색" : nav ? nav[1] : view.slice(5);
  renderDaily(daily);
  $("#quick").hidden = !search && ["war", "dday", "study"].includes(view);
  // 메모나 D-day 이름을 쓰는 중에는 다시 그리지 않는다 (쓰던 글이 지워지지 않게)
  if (!$("#content").contains(document.activeElement) || !document.activeElement.matches("input:not([type=checkbox])")) { $("#content").innerHTML = contentHtml(); placeBlocks(); }

  const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6)).map(d => [d, S.log.filter(x => x === d).length]);
  const most = Math.max(1, ...days.map(d => d[1]));
  $("#week").innerHTML = days.map(([d, n]) => `<li class="${d === today() ? "now" : ""}" title="${d} · ${n}개"><span>${n || ""}</span><span class="track"><i></i></span>${DOWS[parse(d).getDay()]}</li>`).join("");
  $("#week").querySelectorAll("i").forEach((el, i) => { el.style.height = `${days[i][1] / most * 100}%`; }); // CSP 때문에 style 속성 대신 여기서
  const week = new Set(Array.from({ length: 7 }, (_, i) => addDays(today(), -i)));
  $("#stats").textContent = `오늘 완료 ${S.log.filter(d => d === today()).length} · 최근 7일 ${S.log.filter(d => week.has(d)).length}`;
  $("#content").scrollTop = scroll;
  renderPomo();
  fxAfter(fx);
}

// ---------- 할 일 동작 ----------
const find = id => S.todos.find(t => t.id === id);

function toggle(t) {
  S.log.push(today());
  S.log = S.log.slice(-2000);
  const before = structuredClone(t), day = today(), finished = !t.done;
  if (!t.done && t.repeat !== "none") { // 반복 일정은 완료 대신 다음 날짜로 넘긴다
    t.date = nextDate(t.date || today(), t.repeat);
    t.sub.forEach(s => (s.done = false));
    toast(`완료했어요. 다음 일정: ${dateLabel(t.date)}`, "되돌리기", back);
  } else {
    t.done = !t.done;
    if (!t.done) S.log.pop();
    else toast("완료했어요", "되돌리기", back);
  }
  save(); render();
  function back() { // 완료 전 모습으로. 완료 기록도 하나 뺀다
    const now = find(before.id), i = S.log.lastIndexOf(day);
    if (!now || !finished) return;
    Object.assign(now, { done: before.done, date: before.date, sub: before.sub });
    if (i >= 0) S.log.splice(i, 1);
    const mine = S.war?.items.find(x => x.id === t.id);
    if (mine) mine.done = false;
    save(); render();
  }
}

let lastRemoved = null;
function restore() {
  const t = lastRemoved;
  if (!t || find(t.id)) return;
  lastRemoved = null;
  S.todos.push(t); S.ignored = S.ignored.filter(k => k !== t.src); save(); render();
}
function remove(t) {
  S.todos = S.todos.filter(x => x !== t);
  if (t.src) S.ignored.push(t.src); // 지운 클래스룸 과제는 다음 동기화 때 다시 생기지 않게
  lastRemoved = t;
  save(); render();
  toast("삭제했어요", "되돌리기", restore);
}

function toast(msg, label, fn) {
  const el = $("#toast");
  el.innerHTML = `<span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ""}`;
  el.hidden = false;
  if (label) el.querySelector("button").onclick = () => { fn(); el.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 4000);
}

// 빠른 추가 문장 하나를 할 일로. 날짜가 없으면 fallback 날짜를 쓴다. 제목이 없으면 false
function addTask(text, fallback, list) {
  const r = parseQuick(text);
  if (!r.title) return false;
  S.todos.push({
    id: crypto.randomUUID(), title: r.title, note: "", date: r.date || fallback, time: r.time, prio: r.prio,
    tags: r.tags, repeat: r.repeat, list, sub: [], pomos: 0, done: false,
  });
  save(); render();
  return true;
}
$("#quick").onsubmit = e => {
  e.preventDefault();
  const fallback = view === "today" ? plan() : view === "calendar" ? selDay : "";
  if (addTask($("#quickInput").value, fallback, view.startsWith("list:") ? view.slice(5) : "")) $("#quickInput").value = "";
};

// ---------- 클릭 처리 ----------
$("#content").onclick = e => {
  if (e.target.closest("[data-x]")) return outsideClick(e.target.closest("[data-x]"));
  const day = e.target.closest("[data-day]");
  if (day) { selDay = day.dataset.day; return render(); }
  const a = e.target.closest("[data-a]")?.dataset.a;
  if (a === "prev" || a === "next") {
    const d = parse(calMonth); d.setMonth(d.getMonth() + (a === "next" ? 1 : -1)); calMonth = fmt(d); return render();
  }
  const t = find(e.target.closest("[data-id]")?.dataset.id);
  if (!t) return;
  if (a === "toggle") toggle(t);
  else if (a === "when") whenTask(t);
  else if (a === "del") remove(t);
  else if (a === "pomo") { P.task = t.id; P.mode = "work"; P.running = false; P.work = P.left = workLen(); pomoStart(); }
  else if (a === "edit") openEdit(t);
};

const whenTask = t => openWhen({ title: t.title, date: t.date, task: t, move: d => { t.date = d; save(); render(); } });

// ---------- 끌어서 옮기기 ----------
// 할 일 위에 놓으면 그 자리로 순서를 옮기고 날짜도 그 할 일과 같게, 캘린더 날짜 칸에 놓으면 그 날로 옮긴다
let dragId = null;
const dropAt = e => {
  const day = e.target.closest("[data-day]"), row = e.target.closest(".tr");
  if (day) return { day };
  if (row) return { row, p: timeAt(e) };
  const li = e.target.closest("li[data-id]");
  if (!li || li.dataset.id === dragId) return null;
  const r = li.getBoundingClientRect();
  return { li, after: e.clientY > r.top + r.height / 2 };
};
const clearMarks = () => document.querySelectorAll(".drop-before,.drop-after,.drop").forEach(el => el.classList.remove("drop-before", "drop-after", "drop"));
$("#content").ondragstart = e => {
  dragId = e.target.closest?.("[draggable][data-id]")?.dataset.id || null;
  if (dragId) e.dataTransfer.effectAllowed = "move";
};
$("#content").ondragover = e => {
  if (!dragId) return;
  const at = dropAt(e);
  clearMarks();
  if (!at) return;
  e.preventDefault();
  at.day || at.row ? (at.day || at.row).classList.add("drop") : at.li.classList.add(at.after ? "drop-after" : "drop-before");
};
$("#content").ondragleave = e => { if (!$("#content").contains(e.relatedTarget)) clearMarks(); };
$("#content").ondragend = () => { dragId = null; clearMarks(); };
$("#content").ondrop = e => {
  e.preventDefault();
  const t = find(dragId), at = dropAt(e);
  dragId = null; clearMarks();
  if (!t || !at) return;
  if (at.row) return setSlot(t, at.p, at.p + (Lib.endPos(t) ? Lib.endPos(t) - Lib.pos(t.time) : 60));
  if (at.day) {
    t.date = at.day.dataset.day;
    toast(`${dateLabel(t.date)}(으)로 옮겼어요`);
  } else {
    const target = find(at.li.dataset.id);
    const ids = [...$("#content").querySelectorAll("li[data-id]")].map(li => li.dataset.id).filter(id => id !== t.id);
    ids.splice(ids.indexOf(target.id) + (at.after ? 1 : 0), 0, t.id);
    ids.forEach((id, i) => { const x = find(id); if (x) x.order = i + 1; });
    t.date = target.date;
  }
  save(); render();
};

function removeList(name) {
  S.todos.forEach(t => { if (t.list === name) t.list = ""; });
  S.lists = S.lists.filter(l => l !== name);
  if (view === "list:" + name) view = "today";
  save(); render();
}
$("#nav").onclick = $("#lists").onclick = e => {
  const rm = e.target.dataset.rm;
  if (rm) return removeList(rm);
  const b = e.target.closest("[data-v]");
  if (b) { view = b.dataset.v; planDay = ""; render(); }
};

function addList(n) {
  if (!n || S.lists.includes(n)) return false;
  S.lists.push(n); save();
  return true;
}
$("#listForm").onsubmit = e => {
  e.preventDefault();
  const n = e.target.n.value.trim();
  if (addList(n)) view = "list:" + n;
  e.target.reset(); render();
};
$("#search").oninput = e => { search = e.target.value.trim(); render(); };
$("#theme").onclick = () => { S.theme = S.theme === "dark" ? "light" : "dark"; save(); render(); };

// 폰에서는 왼쪽 칸을 서랍처럼 연다
const drawer = on => { document.body.classList.toggle("menu", on); $("#menuBtn").setAttribute("aria-expanded", on); };
$("#menuBtn").onclick = () => drawer(true);
$("#paper").addEventListener("click", e => { if (e.target.id === "paper" || e.target.closest("#lists [data-v]")) drawer(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) drawer(false); });
$("#bar").hidden = !window.desk;

// ---------- 편집 창 ----------
let editing = null, subs = [];
const F = () => $("#editForm").elements;

function renderSubs() {
  $("#subs").innerHTML = subs.map((s, i) =>
    `<div class="row"><input type="checkbox" data-i="${i}" ${s.done ? "checked" : ""}><input type="text" data-i="${i}" value="${esc(s.t)}" maxlength="200"><button type="button" class="ghost" data-rm="${i}" aria-label="하위 작업 빼기">×</button></div>`).join("");
}
$("#subs").oninput = e => { const s = subs[e.target.dataset.i]; if (s) e.target.type === "checkbox" ? (s.done = e.target.checked) : (s.t = e.target.value); };
$("#subs").onclick = e => { if (e.target.dataset.rm) { subs.splice(e.target.dataset.rm, 1); renderSubs(); } };
$("#addSub").onclick = () => { subs.push({ t: "", done: false }); renderSubs(); $("#subs").lastElementChild?.querySelector("input[type=text]").focus(); };

function openEdit(t) {
  editing = t; subs = t.sub.map(s => ({ ...s }));
  const f = F();
  f.title.value = t.title; f.note.value = t.note; f.date.value = t.date; f.time.value = t.time; f.end.value = Lib.endPos(t) ? Lib.clock(Lib.endPos(t)) : "";
  f.end.setCustomValidity("");
  f.prio.value = t.prio; f.repeat.value = t.repeat; f.tags.value = t.tags.join(" ");
  f.list.innerHTML = ["", ...S.lists].map(l => `<option value="${esc(l)}">${l ? esc(l) : "받은 편지함"}</option>`).join("");
  f.list.value = t.list;
  renderSubs(); $("#dlg").showModal();
}
$("#editForm").onsubmit = e => {
  e.preventDefault();
  const f = F(), title = f.title.value.trim();
  if (!title) return;
  const time = f.time.value, end = time && f.end.value;
  if (end && !Lib.endPos({ title: "", time, end })) { f.end.setCustomValidity("끝 시간은 시작보다 늦어야 해요"); return f.end.reportValidity(); }
  const moved = time !== editing.time || end !== (Lib.endPos(editing) ? Lib.clock(Lib.endPos(editing)) : "");
  Object.assign(editing, {
    title: moved ? Lib.retitle(title, end) : title, end, note: f.note.value, date: f.date.value, time, prio: +f.prio.value, repeat: f.repeat.value,
    list: f.list.value, tags: f.tags.value.split(/[\s,#]+/).filter(Boolean),
    sub: subs.filter(s => s.t.trim()).map(s => ({ t: s.t.trim(), done: s.done })),
  });
  save(); $("#dlg").close(); render();
};
F().end.oninput = F().time.oninput = () => F().end.setCustomValidity("");
$("#dlgCancel").onclick = () => $("#dlg").close();
$("#dlgDel").onclick = () => { $("#dlg").close(); remove(editing); };

// ---------- 집중 타이머(뽀모도로) ----------
const WORK = 25 * 60, REST = 5 * 60;
const RESTS = { 25: REST, 50: 10 * 60, 90: 15 * 60 };
const workLen = () => S.war ? S.war.len * 60 : WORK; // 워룸이 켜져 있으면 고른 길이로
const restLen = () => S.war ? RESTS[S.war.len] || REST : REST;
const P = { mode: "work", work: workLen(), left: workLen(), end: 0, running: false, task: null, seg: null }; // work: 이번 집중의 전체 길이, seg: 시간표에 칠할 지금 구간
let pomoTick;

function renderPomo() {
  $("#pomoTime").textContent = mmss(P.left);
  $("#pomoGo").textContent = P.running ? "일시정지" : "시작";
  const t = find(P.task);
  $("#pomoInfo").textContent = `${P.mode === "work" ? "집중" : "휴식"}${t ? " · " + t.title : ""}`;
  renderWarClock();
  publish();
}
function pomoStart() {
  logFocus();
  P.end = Date.now() + P.left * 1000; P.running = true; startSeg();
  clearInterval(pomoTick); pomoTick = setInterval(pomoStep, 500); renderPomo();
}
function pomoStep() {
  P.left = Math.max(0, Math.round((P.end - Date.now()) / 1000));
  if (P.left > 0) return renderPomo();
  clearInterval(pomoTick); P.running = false; logFocus(P.end);
  if (P.mode === "work") { const t = find(P.task); if (t) t.pomos = (t.pomos || 0) + 1; if (S.war) S.war.focus += P.work; save(); }
  notify(P.mode === "work" ? `집중 시간 끝! ${restLen() / 60}분 쉬세요` : "휴식 끝! 다시 집중해 볼까요?", find(P.task)?.title || "");
  P.mode = P.mode === "work" ? "rest" : "work"; P.work = workLen(); P.left = P.mode === "work" ? P.work : restLen();
  render();
}
$("#pomoGo").onclick = () => {
  if (P.running) { clearInterval(pomoTick); pomoStep(); P.running = false; logFocus(); render(); } else pomoStart();
};
$("#pomoReset").onclick = () => { clearInterval(pomoTick); logFocus(); Object.assign(P, { mode: "work", work: workLen(), left: workLen(), running: false }); renderPomo(); };

// ---------- 알림 ----------
const notified = new Set();
function notify(title, body = "") { try { new Notification(title, { body }).onclick = () => window.desk?.show(); } catch { toast(title); } }
setInterval(() => {
  for (const t of open()) {
    const k = t.id + when(t);
    if (t.date && t.time && when(t) === nowKey() && !notified.has(k)) { notified.add(k); notify(t.title, `${t.date} ${t.time}`); }
  }
  { // 자비스가 켜져 있으면 마감은 자비스가 알린다. 공부 시간을 잡아 날짜가 옮겨진 과제의 진짜 마감은 자비스가 모르므로 여기서
    S.told = S.told.filter(k => k.startsWith(today()));
    const found = Lib.deadlines(new Date(), J.tellsDeadline ? S.todos.filter(t => Lib.dueOf(t).date !== t.date) : S.todos, S.told);
    for (const d of found) { S.told.push(d.key); notify(d.title, d.body); }
    if (found.length) save();
  }
  refreshJarvis();
  if (!dragId && !slotDrag) render(); // 시간이 지나 '지연'으로 바뀌는 항목을 반영 (끄는 중에는 다시 그리지 않음)
}, 20000);

// ---------- 내보내기 / 가져오기 ----------
$("#export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }));
  a.download = `todo-backup-${today()}.json`; a.click(); URL.revokeObjectURL(a.href);
};
$("#import").onclick = () => $("#file").click();
$("#file").onchange = async e => {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(d.todos) || !confirm(`할 일 ${d.todos.length}개를 불러옵니다. 현재 데이터는 사라져요. 계속할까요?`)) throw 0;
    S = clean({ ...d, gone: { ...S.gone, ...d.gone } }); save(); render();
  } catch { toast("가져올 수 없는 파일이에요"); }
  e.target.value = "";
};

// ---------- Google Classroom ----------
const cls = window.classroom;
const clsErr = e => String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

async function syncClassroom(manual) {
  try {
    const { items, failed } = await cls.sync();
    const r = Lib.mergeClassroom(S, items, norm, today());
    save(); render();
    const warn = failed.length ? ` · 못 가져온 수업: ${failed.join(", ")}` : "";
    if (manual || r.added || r.updated || r.done || warn) toast(`Classroom: 새 과제 ${r.added} · 변경 ${r.updated} · 제출 완료 ${r.done}${warn}`);
    $("#clsStatus").textContent = `연결됨 · 마지막 동기화 ${new Date().toTimeString().slice(0, 5)}`;
  } catch (e) {
    const st = await clsRefresh().catch(() => ({})); // 로그인이 만료돼 연결이 풀렸으면 상태에 반영
    if (st.connected) $("#clsStatus").textContent = "동기화 실패";
    if (manual || !st.connected) toast(clsErr(e));
  }
}

async function clsRefresh() {
  const st = await cls.status();
  $("#cls").hidden = false;
  $("#clsSync").hidden = !st.connected;
  $("#clsStatus").textContent = st.connected ? "연결됨" : st.hasCreds ? "로그인이 필요해요" : "설정에서 연결하세요";
  return st;
}
const clsMsg = m => { $("#clsMsg").textContent = m; };
const clsDo = async (fn, ok) => { try { clsMsg("진행 중..."); await fn(); clsMsg(ok); await clsRefresh(); } catch (e) { clsMsg(clsErr(e)); } };

if (cls) {
  $("#clsSetup").onclick = () => { clsMsg(""); $("#clsForm").reset(); $("#clsDlg").showModal(); };
  $("#clsClose").onclick = () => $("#clsDlg").close();
  $("#clsSync").onclick = () => syncClassroom(true);
  $("#clsSave").onclick = () => clsDo(() => cls.saveCreds($("#clsForm").cid.value, $("#clsForm").csecret.value), "키를 저장했어요. 이제 구글 로그인을 누르세요");
  $("#clsConnect").onclick = () => clsDo(async () => { await cls.connect(); $("#clsDlg").close(); await syncClassroom(true); }, "연결됐어요");
  $("#clsOff").onclick = () => clsDo(() => cls.disconnect(), "연결을 해제했어요");
  clsRefresh().then(st => st.connected && syncClassroom(false));
  // 앱을 켠 뒤에 연결해도 30분마다 동기화되도록 타이머는 항상 둔다
  setInterval(() => cls.status().then(st => st.connected && syncClassroom(false)).catch(() => {}), 30 * 60 * 1000);
}

// ---------- 자비스 홈 연결 ----------
// 홈에는 할 일·목록·완료 기록·타이머만 보낸다 (로그인 정보 없음). 바뀐 때만 보낸다.
const jv = window.jarvis;
let published = "";
function publish() {
  if (!jv) return;
  const pomo = { mode: P.mode, running: P.running, end: P.running ? P.end : 0, left: P.running ? 0 : P.left, task: P.task };
  const data = { todos: S.todos, lists: S.lists, log: S.log, pomo };
  const text = JSON.stringify(data);
  if (text !== published) { published = text; jv.publish(data); }
}

// 홈에서 온 명령. 앱 화면의 버튼과 같은 함수를 쓰고, 값은 다시 확인한다.
function onCommand(c) {
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
  const date = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const t = find(c.id);
  if (c.op === "add") addTask(str(c.text, 200), date(c.date), S.lists.includes(c.list) ? c.list : "");
  else if (c.op === "toggle" && t) toggle(t);
  else if (c.op === "del" && t) remove(t);
  else if (c.op === "undo") restore();
  else if (c.op === "edit" && t && str(c.title, 200).trim()) {
    Object.assign(t, {
      title: str(c.title, 200).trim(), note: str(c.note, 2000), date: date(c.date),
      end: c.time === t.time ? t.end : "", time: /^\d{2}:\d{2}$/.test(c.time) ? c.time : "", prio: [0, 1, 2, 3].includes(c.prio) ? c.prio : 0,
      repeat: ["none", "daily", "weekly", "monthly"].includes(c.repeat) ? c.repeat : "none",
      list: S.lists.includes(c.list) ? c.list : "",
      sub: (Array.isArray(c.sub) ? c.sub : []).slice(0, 50).filter(s => s && str(s.t, 200).trim()).map(s => ({ t: str(s.t, 200).trim(), done: !!s.done })),
    });
    save(); render();
  }
  else if (c.op === "listAdd") { if (addList(str(c.name, 20).trim())) render(); }
  else if (c.op === "listRemove" && S.lists.includes(c.name)) removeList(c.name);
  else if (c.op === "pomo") {
    if (c.action === "start" && t) { P.task = t.id; P.mode = "work"; P.running = false; P.work = P.left = workLen(); pomoStart(); }
    else if (c.action === "toggle") $("#pomoGo").onclick();
    else if (c.action === "reset") $("#pomoReset").onclick();
  }
  else if (c.op === "sync" && cls) syncClassroom(true);
}
if (jv) jv.onCommand(onCommand);

// ---------- 단축키 ----------
document.onkeydown = e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || document.querySelector("dialog[open]")) return;
  if (e.key === "n") { e.preventDefault(); $("#quickInput").focus(); }
  else if (e.key === "/") { e.preventDefault(); $("#search").focus(); }
};

refreshJarvis();
refreshOthers();
setInterval(refreshOthers, 10 * 60 * 1000);
render();
