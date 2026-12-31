// 자비스에서 온 기능: 알림 · D-day · 다른 앱의 할 일 · 빠른 날짜 · 워룸. app.js 보다 먼저 읽히고, 함수는 app.js 의 S · P · render 등을 실행 중에 쓴다.
const jx = window.jarvisData;
let J = { installed: false, tellsDeadline: false, reminders: [], ddays: [] };
let others = { items: [], problems: [] };
const keepDdays = () => { const d = J.ddays.map(({ id, title, date }) => ({ id, title, date })); if (J.installed && JSON.stringify(d) !== JSON.stringify(S.ddays)) { S.ddays = d; save(); } };
const jxErr = e => toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));

const jarvisNow = d => { const same = JSON.stringify(d) === JSON.stringify(J); J = d; keepDdays(); if (!same && !dragId) render(); };
const refreshJarvis = () => jx && jx.read().then(jarvisNow).catch(() => {});
const refreshOthers = () => jx && jx.others().then(d => { others = d; if (!dragId) render(); }).catch(() => {});
window.addEventListener("focus", refreshJarvis);

const remind = (body, msg, undo) => jx.reminder(body).then(d => { jarvisNow(d); toast(msg, undo && "되돌리기", undo && (() => remind(undo, "되돌렸어요"))); }).catch(jxErr);

// ---------- 오늘 · 전체 화면 아래: 자비스 알림과 다른 앱 ----------
function outsideHtml() {
  if (view !== "all" && !(view === "today" && plan() === today())) return "";
  const shown = x => view === "all" || (x.date && x.date <= today());
  const due = x => x.date ? `<span class="due">${dateLabel(x.date)}${x.time ? " " + esc(x.time) : ""}</span>` : "";
  const late = x => x.date && x.date < today() ? " late" : "";
  const mine = J.reminders.filter(shown).map(r => `<li class="task outside${late(r)}">
    <span class="label">자비스 알림</span><div class="body"><span class="t">${esc(r.title)}</span><span class="meta">${due(r)}</span></div>
    <button data-x="when" data-rid="${r.id}" title="날짜 바꾸기" aria-label="날짜 바꾸기">${icon("date")}</button>
    <input type="checkbox" data-x="done" data-rid="${r.id}" aria-label="완료: ${esc(r.title)}"></li>`);
  const key = x => `${x.title}|${x.date}`.replace(/\s/g, ""), have = new Set(open().map(key));
  const rest = others.items.filter(x => shown(x) && !have.has(key(x)) && have.add(key(x))).map(x => `<li class="task outside${late(x)}">
    <span class="label">${esc(x.source)}</span><div class="body" title="그 앱에서만 고칠 수 있어요"><span class="t">${esc(x.title)}</span><span class="meta">${due(x)}</span></div></li>`);
  const notes = view === "all" && others.problems.length ? `<div class="group">${esc(others.problems.join(", "))}</div>` : "";
  return (mine.length || rest.length ? `<h3>자비스 알림과 다른 앱</h3><ul>${mine.join("")}${rest.join("")}</ul>` : "") + notes;
}

// ---------- D-day ----------
const ddayLeft = () => J.ddays.map(d => ({ ...d, ...Lib.dday(d.date, today()) })).filter(d => d.days >= -2).sort((a, b) => a.days - b.days);
function ddayHtml() {
  if (!jx) return ddayLeft().length ? `<ul>${ddayLeft().map(d => `<li class="task dd"><b>${d.label}</b><div class="body"><div class="t">${esc(d.title)}</div><div class="meta">${d.date}</div></div></li>`).join("")}</ul>` : `<div class="empty">노트북에서 추가한 D-day가 여기에 보여요</div>`;
  if (!J.installed) return `<div class="empty">자비스 폴더를 찾지 못해 D-day를 볼 수 없어요</div>`;
  const rows = ddayLeft().map(d => `<li class="task dd"><b>${d.label}</b><div class="body"><div class="t">${esc(d.title)}</div><div class="meta">${d.date}</div></div>
    <button data-x="ddayDel" data-did="${esc(d.id)}" title="삭제" aria-label="${esc(d.title)} 삭제">${icon("x")}</button></li>`);
  return `<form id="ddayForm" class="inline"><input name="title" maxlength="30" required placeholder="시험, 약속 이름" aria-label="D-day 이름" autocomplete="off"><input type="date" name="date" required aria-label="날짜"><button>추가</button></form>
    ${rows.length ? `<ul>${rows.join("")}</ul>` : `<div class="empty">다가오는 날을 추가해 보세요</div>`}`;
}

// ---------- 날짜 바꾸기와 시간 추천 ----------
let whenItem = null, whenLen = 60;
function openWhen(item) { // item: { title, date, move(date), task: 시간도 추천할 할 일 }
  whenItem = item;
  document.querySelector("#whenTitle").textContent = item.title;
  document.querySelector("#whenQuick").innerHTML = Lib.quickDates(today()).map(([name, d]) => `<button type="button" data-d="${d}">${name}</button>`).join("");
  const t = item.task, date = item.date || today();
  document.querySelector("#whenForm").date.value = t && date < today() ? today() : date; // 밀린 일은 오늘부터 찾는다
  whenLen = t && Lib.endPos(t) ? Lib.endPos(t) - Lib.pos(t.time) : 60;
  document.querySelector("#whenPlan").hidden = !t;
  document.querySelector("#whenGo").textContent = t ? "날짜만 옮기기" : "옮기기";
  renderWhen();
  document.querySelector("#whenDlg").showModal();
}
const lenLabel = n => [n >= 60 && `${Math.floor(n / 60)}시간`, n % 60 && `${n % 60}분`].filter(Boolean).join(" ");
const WHY = { was: "원래 하던 시간", habit: "평소 집중하던 시간", free: "비어 있는 시간" };
function renderWhen() { // 고른 날의 일정과 고정 시간을 피해 자리를 찾는다
  const t = whenItem.task, day = document.querySelector("#whenForm").date.value;
  if (!t) return;
  for (const b of document.querySelectorAll("#whenQuick button")) b.setAttribute("aria-pressed", b.dataset.d === day);
  document.querySelector("#whenLen").innerHTML = [...new Set([30, 60, 90, 120, whenLen])].sort((a, b) => a - b).map(n => `<button type="button" data-len="${n}" aria-pressed="${n === whenLen}">${lenLabel(n)}</button>`).join("");
  const busy = day ? planned(day).filter(x => x.t !== t && !x.t?.done) : [], due = t.src && Lib.dueOf(t).date;
  const slots = !day ? [] : Lib.suggest({ busy, len: whenLen, habit: Lib.habit(S.focus, Date.now()), from: focusPos(day, Date.now()), was: Lib.endPos(t) ? Lib.pos(t.time) : null });
  document.querySelector("#whenSlots").innerHTML = (due && day > due ? `<p class="warn">과제 마감(${dateLabel(due)})보다 늦은 날이에요</p>` : "")
    + (slots.map(x => `<button type="button" class="ghost" data-s="${x.s}" data-e="${x.e}"><b>${Lib.clock(x.s)}~${Lib.clock(x.e)}</b><span>${WHY[x.why]}</span></button>`).join("")
      || `<p>${day && day < today() ? "지난 날에는 시간을 추천하지 않아요" : `${lenLabel(whenLen)} 비어 있는 곳이 없어요. 시간을 줄이거나 다른 날을 골라 보세요`}</p>`);
}
document.querySelector("#whenLen").onclick = e => { const b = e.target.closest("[data-len]"); if (b) { whenLen = +b.dataset.len; renderWhen(); } };
document.querySelector("#whenForm").date.oninput = () => renderWhen();
document.querySelector("#whenSlots").onclick = e => {
  const b = e.target.closest("[data-s]");
  if (!b) return;
  document.querySelector("#whenDlg").close();
  setSlot(whenItem.task, +b.dataset.s, +b.dataset.e, document.querySelector("#whenForm").date.value);
};
function whenMove(date) {
  document.querySelector("#whenDlg").close();
  const { move, date: old } = whenItem;
  move(date);
  if (!whenItem.quiet) toast(date ? `${dateLabel(date)}(으)로 옮겼어요` : "날짜를 지웠어요", "되돌리기", () => move(old));
}
document.querySelector("#whenQuick").onclick = e => { const b = e.target.closest("[data-d]"); if (!b) return; if (!whenItem.task || !b.dataset.d) return whenMove(b.dataset.d); document.querySelector("#whenForm").date.value = b.dataset.d; renderWhen(); };
document.querySelector("#whenForm").onsubmit = e => { e.preventDefault(); whenMove(e.target.date.value); };
document.querySelector("#whenCancel").onclick = () => document.querySelector("#whenDlg").close();

// ---------- 워룸: 꼭 할 일 3개와 집중 시간만 남긴다 ----------
let warLen = 50;
const warPicks = new Set();
const minutes = s => `${Math.round(s / 60)}분`;
const warDone = x => x.done || !!find(x.id)?.done;
function warHtml() {
  const w = S.war;
  if (!w) {
    const last = S.warLast, rows = open().sort(byDue).slice(0, 30);
    return `<div class="war">
      ${last ? `<div><h3>지난 워룸 결과</h3><p>집중 ${minutes(last.focus)}, 끝낸 일 ${last.items.filter(x => x.done).length}/${last.items.length}</p>${notesHtml(last)}</div>` : ""}
      <h3>꼭 할 일을 3개까지 고르세요</h3>
      <div>${rows.map(t => `<label class="pick"><input type="checkbox" data-x="warPick" data-tid="${esc(t.id)}" ${warPicks.has(t.id) ? "checked" : ""}><span class="t">${esc(t.title)}</span><span class="meta">${t.date ? dateLabel(t.date) : ""}</span></label>`).join("") || "<p>남은 할 일이 없어요. 할 일 없이도 시작할 수 있어요.</p>"}</div>
      <div class="chips" role="group" aria-label="집중 시간">${[25, 50, 90].map(n => `<button data-x="warLen" data-n="${n}" aria-pressed="${n === warLen}">${n}분</button>`).join("")}</div>
      <button data-x="warOn">워룸 시작</button></div>`;
  }
  return `<div class="war"><div><div id="warTime"></div><div id="warMode"></div></div>
    <div class="row"><button data-x="warGo" id="warGo"></button><button class="ghost" data-x="warMore">+10분</button><button class="ghost" data-x="warOff">끝내기</button></div>
    <ul>${w.items.map((x, i) => `<li class="task${warDone(x) ? " done" : ""}${P.task === x.id ? " now" : ""}"><div class="body"><span class="t">${esc(x.title)}</span></div>${warDone(x) ? "" : `<button data-x="warNow" data-i="${i}" title="지금 하는 일로 표시">${P.task === x.id ? "하는 중" : "지금 하기"}</button>`}
      <input type="checkbox" data-x="warCheck" data-i="${i}" aria-label="완료: ${esc(x.title)}" ${warDone(x) ? "checked disabled" : ""}></li>`).join("")}</ul>
    <form id="warMemo" class="inline"><input name="memo" maxlength="200" placeholder="딴생각이 나면 적어 두고 계속하세요" aria-label="딴생각 메모" autocomplete="off"><button>적기</button></form>
    ${notesHtml(w)}</div>`;
}
const notesHtml = w => w.notes.length ? `<ul class="notes">${w.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
function renderWarClock() {
  const el = document.querySelector("#warTime");
  if (!el || !S.war) return;
  el.textContent = mmss(P.left);
  document.querySelector("#warMode").textContent = `${P.mode === "work" ? "집중" : "휴식"} 중, 지금까지 집중 ${minutes(warFocus())}`;
  document.querySelector("#warGo").textContent = P.running ? "일시정지" : "계속";
}
const warFocus = () => S.war.focus + (P.mode === "work" ? P.work - P.left : 0);
const pomoClear = () => document.querySelector("#pomoReset").onclick();

const X = {
  week: d => { const w = addDays(studyWeek || thisWeek(), +d.n); studyWeek = w >= thisWeek() ? "" : w; render(); },
  planIt: d => { const t = find(d.tid); if (t) whenTask(t); },
  done: d => remind({ op: "done", id: +d.rid }, "완료했어요", { op: "undo", id: +d.rid }),
  when: d => {
    const r = J.reminders.find(x => x.id === +d.rid);
    if (r) openWhen({ title: r.title, date: r.date, quiet: true, move: date => remind({ op: "date", id: r.id, date }, date ? `${dateLabel(date)}(으)로 옮겼어요` : "날짜를 지웠어요", { op: "date", id: r.id, date: r.date }) });
  },
  ddayDel: (d, el) => {
    const row = el.closest("li"), rect = row.getBoundingClientRect(), old = J.ddays.find(x => x.id === d.did);
    jx.dday({ op: "delete", id: d.did }).then(s => { jarvisNow(s); if (!calm()) crumple(row, rect); toast("삭제했어요", "되돌리기", () => jx.dday({ op: "add", title: old.title, date: old.date }).then(jarvisNow).catch(jxErr)); }).catch(jxErr);
  },
  warPick: (d, el) => {
    if (!el.checked) warPicks.delete(d.tid);
    else if (warPicks.size < 3) warPicks.add(d.tid);
    else { el.checked = false; toast("3개까지만 고를 수 있어요"); }
  },
  warLen: d => { warLen = +d.n; render(); },
  warOn: () => {
    const items = [...warPicks].map(find).filter(t => t && !t.done).map(t => ({ id: t.id, title: t.title, done: false }));
    S.war = { items, len: warLen, focus: 0, notes: [] };
    warPicks.clear(); pomoClear();
    P.task = items[0]?.id || null;
    save(); pomoStart(); render();
  },
  warGo: () => document.querySelector("#pomoGo").onclick(),
  warMore: () => { P.left += 600; if (P.running) P.end += 600000; if (P.mode === "work") P.work += 600; renderPomo(); },
  warOff: () => {
    S.warLast = { ...S.war, focus: warFocus(), items: S.war.items.map(x => ({ ...x, done: warDone(x) })) };
    S.war = null;
    save(); pomoClear(); P.task = null; render();
  },
  warCheck: d => {
    const x = S.war.items[+d.i], t = find(x.id);
    x.done = true;
    if (P.task === x.id) focusOn(S.war.items.find(y => !warDone(y))?.id || null);
    if (t && !t.done) toggle(t); else { save(); render(); }
    if (!calm()) drawCheck(document.querySelector(`#content [data-x="warCheck"][data-i="${d.i}"]`));
  },
  warNow: d => { focusOn(S.war.items[+d.i].id); render(); },
};
const outsideClick = el => X[el.dataset.x](el.dataset, el);

document.querySelector("#content").addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "warMemo") {
    const text = f.memo.value.trim();
    if (!text) return;
    if (S.war.notes.length >= 30) return toast("메모가 가득 찼어요");
    S.war.notes.push(text); save(); f.memo.blur(); render();
    document.querySelector("#warMemo").memo.focus();
  } else if (f.id === "ddayForm") {
    jx.dday({ op: "add", title: f.title.value, date: f.date.value }).then(d => { document.activeElement.blur(); J = d; render(); toast("추가했어요"); }).catch(jxErr);
  }
});
