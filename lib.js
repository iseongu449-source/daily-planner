// 화면과 무관한 순수 로직(날짜 계산, 빠른 추가 문장 해석). test.js로 검증한다.
(function (root) {
  const pad = n => String(n).padStart(2, "0");
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };

  // 반복 일정의 다음 날짜. 매월은 말일을 넘지 않게 맞춘다(1/31 -> 2/28).
  function nextDate(s, repeat) {
    const d = parse(s);
    if (repeat === "daily") d.setDate(d.getDate() + 1);
    else if (repeat === "weekly") d.setDate(d.getDate() + 7);
    else if (repeat === "monthly") {
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    }
    return fmt(d);
  }

  const DOW = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
  const PRIO = { 높음: 3, 중간: 2, 낮음: 1, 1: 3, 2: 2, 3: 1 };

  // "내일 오후 3시 회의 #업무 !높음 매주" -> { title, date, time, prio, tags, repeat }
  function parseQuick(text, now = new Date()) {
    let t = " " + text + " ";
    const r = { title: "", date: "", time: "", prio: 0, tags: [], repeat: "none" };
    const today = fmt(now);
    // 패턴을 찾으면 문장에서 지우고 콜백을 실행한다
    const take = (re, fn) => { t = t.replace(re, (...m) => { fn(m); return " "; }); };

    take(/\s#(\S+)/g, m => r.tags.push(m[1]));
    take(/\s!(높음|중간|낮음|[123])(?=\s)/, m => { r.prio = PRIO[m[1]]; });
    take(/\s매(일|주|월)(?=\s)/, m => { r.repeat = { 일: "daily", 주: "weekly", 월: "monthly" }[m[1]]; });

    take(/\s(\d{4}-\d{2}-\d{2})(?=\s)/, m => { r.date = fmt(parse(m[1])) === m[1] ? m[1] : ""; }); // 2026-02-31 같은 없는 날짜는 무시
    take(/\s(\d{1,2})월\s*(\d{1,2})일/, m => {
      let d = new Date(now.getFullYear(), m[1] - 1, +m[2]);
      if (fmt(d) < today) d = new Date(now.getFullYear() + 1, m[1] - 1, +m[2]);
      r.date = fmt(d);
    });
    take(/\s(\d+)일\s*후/, m => { r.date = addDays(today, +m[1]); });
    take(/\s(오늘|내일|모레)(?=\s)/, m => { r.date = addDays(today, { 오늘: 0, 내일: 1, 모레: 2 }[m[1]]); });
    take(/\s(다음\s*주\s*)?([일월화수목금토])(?:요일|욜)/, m => {
      const cur = now.getDay(), dow = DOW[m[2]];
      if (m[1]) { // 다음 주(월요일 시작)의 해당 요일
        r.date = addDays(today, ((8 - cur) % 7 || 7) + (dow + 6) % 7);
      } else {
        r.date = addDays(today, (dow - cur + 7) % 7 || 7);
      }
    });

    take(/\s(\d{1,2}):(\d{2})(?=\s)/, m => { r.time = `${pad(m[1])}:${m[2]}`; });
    take(/\s(오전|오후)?\s*(\d{1,2})시(?:\s*(\d{1,2})분|\s*(반))?/, m => {
      let h = +m[2];
      if (m[1] === "오후" && h < 12) h += 12;
      else if (m[1] === "오전" && h === 12) h = 0;
      else if (!m[1] && h >= 1 && h <= 6) h += 12; // "3시"는 보통 오후 3시
      r.time = `${pad(h)}:${pad(m[4] ? 30 : m[3] || 0)}`;
    });

    if (r.time && !r.date) r.date = today;
    r.title = t.replace(/\s+/g, " ").trim();
    return r;
  }

  // ---------- Google Classroom ----------
  // Classroom의 마감 시각은 UTC라서 로컬 날짜/시간으로 바꾼다. 시간이 없으면 날짜만 쓴다.
  function dueLocal(dueDate, dueTime) {
    if (!dueDate) return { date: "", time: "" };
    const { year, month, day } = dueDate;
    if (!dueTime) return { date: `${year}-${pad(month)}-${pad(day)}`, time: "" };
    const d = new Date(Date.UTC(year, month - 1, day, dueTime.hours || 0, dueTime.minutes || 0));
    return { date: fmt(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }

  const TAGS = [
    ["수행평가", /수행\s*평가/], ["보고서", /보고서|레포트|리포트/], ["발표", /발표|PPT|피피티/i],
    ["글쓰기", /독후감|에세이|논술|서술형|감상문|소감문/], ["시험", /시험|퀴즈|(?<!수행)평가/],
  ];
  const tagsFor = text => TAGS.filter(([, re]) => re.test(text)).map(([tag]) => tag);

  // 가져온 과제를 할 일 목록에 합친다. 새 과제는 추가, 마감 변경은 갱신, 제출한 건 완료 처리.
  // 사용자가 지운 과제(S.ignored)와 30일 넘게 지난 과제는 다시 가져오지 않는다.
  function mergeClassroom(S, items, make, today) {
    const r = { added: 0, updated: 0, done: 0 };
    const ignored = new Set(S.ignored || []);
    const limit = addDays(today, -30);
    for (const it of items) {
      const due = `${it.date}T${it.time}`;
      const t = S.todos.find(x => x.src === it.key);
      if (t) {
        if (it.turnedIn && !t.done) { t.done = true; t.autoDone = true; r.done++; }
        else if (!it.turnedIn && t.done && t.autoDone) { t.done = false; t.autoDone = false; r.updated++; } // Classroom에서 제출 취소
        else if (!it.turnedIn && t.srcDue !== due) { Object.assign(t, { date: it.date, time: it.time, srcDue: due }); r.updated++; }
        continue;
      }
      if (it.turnedIn || ignored.has(it.key) || (it.date && it.date < limit)) continue;
      const tags = tagsFor(`${it.title} ${it.desc}`);
      if (!S.lists.includes("클래스룸")) S.lists.push("클래스룸");
      S.todos.push(make({
        title: `[${it.course}] ${it.title}`, date: it.date, time: it.time, list: "클래스룸",
        tags: [...tags, it.course.replace(/\s+/g, "")], prio: tags.includes("수행평가") || tags.includes("보고서") ? 3 : 0,
        note: [it.link, it.desc.slice(0, 300)].filter(Boolean).join("\n"), src: it.key, srcDue: due,
      }));
      r.added++;
    }
    return r;
  }

  // 마감까지 남은 날: "D-3", "D-day", 지나면 "D+2"
  function dday(date, today) {
    if (!date) return null;
    const days = Math.round((parse(date) - parse(today)) / 864e5);
    return { days, label: days === 0 ? "D-day" : days > 0 ? `D-${days}` : `D+${-days}` };
  }

  // ---------- 동기화 준비 ----------
  // 지난번 저장(base: id -> 내용) 뒤에 바뀐 할 일에 수정 시각(mod)을, 없어진 할 일은 삭제 기록(gone)을 남긴다.
  const sig = t => JSON.stringify({ ...t, mod: 0 });
  const snapshot = todos => new Map(todos.map(t => [t.id, sig(t)]));
  function stamp(S, base, now) {
    const next = snapshot(S.todos);
    for (const t of S.todos) {
      if (base.get(t.id) !== next.get(t.id)) t.mod = now;
      delete S.gone[t.id];
    }
    for (const id of base.keys()) if (!next.has(id)) S.gone[id] = now;
    return next;
  }

  // ---------- 마감 알림 (자비스 jarvis_brief.deadlines 와 같은 규칙) ----------
  // 오늘 마감: 시각이 있으면 1시간 전부터 한 번, 없으면 저녁 6시 이후 묶어서 한 번. told 는 이미 알린 열쇠.
  function deadlines(now, todos, told) {
    const today = fmt(now), out = [];
    const due = todos.filter(t => !t.done && t.date === today);
    for (const t of due) {
      if (!t.time) continue;
      const [h, m] = t.time.split(":").map(Number);
      const left = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m) - now) / 60000);
      const key = `${today}|${t.time}|${t.id}`;
      if (left > 0 && left <= 60 && !told.includes(key)) out.push({ key, title: `마감까지 ${left}분 남았어요`, body: `${t.title} (${t.time})` });
    }
    const rest = due.filter(t => !t.time), key = `${today}|evening`;
    if (rest.length && now.getHours() >= 18 && !told.includes(key))
      out.push({ key, title: `오늘 마감인데 안 끝난 일 ${rest.length}개`, body: rest.slice(0, 4).map(t => t.title).join(", ") });
    return out;
  }

  // 빠른 날짜 바꾸기 단추
  function quickDates(today) {
    const dow = parse(today).getDay();
    return [["오늘", today], ["내일", addDays(today, 1)], ["모레", addDays(today, 2)],
      ["토요일", addDays(today, (6 - dow + 7) % 7 || 7)], ["다음 주 월요일", addDays(today, (8 - dow) % 7 || 7)], ["날짜 없음", ""]];
  }

  // ---------- 시간표 (하루는 새벽 6시부터) ----------
  const DAY_START = 6;
  const pos = time => { const [h, m] = time.split(":").map(Number); return ((h - DAY_START + 24) % 24) * 60 + m; }; // "15:00" -> 6시부터 지난 분
  const clock = p => `${pad(Math.floor(p / 60 + DAY_START) % 24)}:${pad(p % 60)}`;
  const IN_TITLE = /\(~\s*(\d{1,2}):(\d{2})\)/; // 제목에 "(~17:00)"처럼 적은 끝 시간
  function endPos(t) { // 끝 시간의 자리. 없거나 시작보다 늦지 않으면 0
    if (!t.time) return 0;
    const m = IN_TITLE.exec(t.title), end = t.end || (m && +m[1] < 24 && +m[2] < 60 ? `${pad(m[1])}:${m[2]}` : "");
    const e = end && (pos(end) || 1440);
    return e > pos(t.time) ? e : 0;
  }
  const retitle = (title, end) => title.replace(IN_TITLE, end ? `(~${end})` : "").trim() || title; // 시간을 바꾸면 제목 속 끝 시간도 맞춘다
  // 겹치는 일정은 나란히: 시작 순서로 놓고 빈 줄(lane)을 준다. n 은 함께 겹친 묶음의 줄 수
  function lanes(list) {
    let group = [], ends = [];
    const close = () => { group.forEach(x => (x.n = ends.length)); group = []; ends = []; };
    for (const x of list.sort((a, b) => a.s - b.s || b.e - a.e)) {
      if (ends.every(e => e <= x.s)) close();
      const i = ends.findIndex(e => e <= x.s);
      x.lane = i < 0 ? ends.length : i;
      ends[x.lane] = x.e; group.push(x);
    }
    close();
    return list;
  }

  // ---------- 열품타 ----------
  // 하루 기록(/logs/day) 응답에서 공부 구간만. dl.ls = [{ sb: 과목, st: 시작, sm: 공부한 ms }]. 형식이 다르면 null
  function yptSessions(j) {
    const list = j?.dl?.ls;
    if (!Array.isArray(list)) return null;
    const names = new Map((Array.isArray(j.ss) ? j.ss : []).filter(x => x && x.id && typeof x.tt === "string").map(x => [Number(x.id), x.tt]));
    const out = new Map();
    for (const x of list) {
      if (!x || typeof x !== "object") continue;
      const s = typeof x.st === "number" ? x.st : Date.parse(x.st), ms = Number(x.sm);
      if (!(s > 1577836800000) || !(ms >= 1000 && ms <= 864e5)) continue; // 2020년 이전이거나 하루를 넘는 값은 잘못된 것
      const label = names.get(Number(x.subject_id ?? x.si ?? x.sid)) ?? (typeof x.sb === "string" ? x.sb : "");
      out.set(s, { y: s, s, e: s + ms, label: label.trim().slice(0, 40) });
    }
    if (!out.size && (list.length || Number(j.dl.sm) > 0)) return null; // 공부는 했다는데 하나도 못 읽었으면 형식이 바뀐 것
    return [...out.values()];
  }
  // 읽어 온 날(d)의 열품타 기록을 그대로 맞춘다. 앱에서 고치거나 지운 것(yptSkip)은 되살리지 않는다. 바뀐 개수를 돌려준다
  function mergeYpt(S, got) {
    const mine = new Map(S.focus.filter(f => f.y).map(f => [f.y, f])), seen = new Set();
    let n = 0;
    const dayOf = s => fmt(new Date(s - 5 * 3600000)); // 열품타의 하루는 새벽 5시부터
    got = Object.fromEntries(Object.entries(got).filter(([d, list]) => !list.length || list.some(x => dayOf(x.s) === d))); // 엉뚱한 날을 받았으면 그날은 건드리지 않는다
    for (const [d, list] of Object.entries(got)) for (const x of list) {
      if (S.yptSkip.includes(x.y)) continue;
      seen.add(x.y);
      const old = mine.get(x.y);
      if (!old) { const f = { ...x, d }; S.focus.push(f); mine.set(x.y, f); n++; }
      else if (old.e !== x.e || old.label !== x.label) { Object.assign(old, x); n++; }
    }
    const kept = S.focus.filter(f => !f.y || !(f.d in got) || seen.has(f.y));
    n += S.focus.length - kept.length;
    S.focus = kept.sort((a, b) => a.s - b.s);
    return n;
  }
  // 겹친 구간은 한 번만 센 전체 길이(ms)
  const covered = list => [...list].sort((a, b) => a.s - b.s).reduce((r, f) => ({ ms: r.ms + Math.max(0, f.e - Math.max(f.s, r.to)), to: Math.max(r.to, f.e) }), { ms: 0, to: 0 }).ms;

  // ---------- 여러 기기 맞추기 ----------
  // 맞출 내용을 { 열쇠: 값 } 으로 편다. 테마·타이머·워룸처럼 기기마다 다른 것은 넣지 않는다
  function flat(S) {
    const o = {};
    for (const l of S.lists) o["l:" + l] = 1;
    for (const t of S.todos) o["t:" + t.id] = t;
    for (const f of S.focus) o[f.y ? "y:" + f.y : `f:${f.s}:${f.e}:${f.label}`] = f;
    for (const y of S.yptSkip) o["k:" + y] = y;
    for (const x of S.ignored) o["i:" + x] = 1;
    for (const [d, v] of Object.entries(S.days)) { if (v?.goal) o["g:" + d] = v.goal; if (v?.memo) o["m:" + d] = v.memo; }
    for (const d of S.log) o["c:" + d] = (o["c:" + d] || 0) + 1; // shortcut: 하루 완료 수는 나중 것이 이긴다, 두 기기에서 동시에 완료한 수가 중요해지면 기기별로 센다
    if (S.ddays.length) o.dday = S.ddays;
    return o;
  }
  const same = v => JSON.stringify(v, (_, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);
  // items = { 열쇠: [고친 시각, 값] }. 지운 것은 값이 null 로 남아야 다른 기기에서도 지워진다
  function track(items, S, now) {
    const cur = flat(S);
    let n = 0;
    const put = (k, v) => { items[k] = [Math.max(now, (items[k]?.[0] ?? -1) + 1), v]; n++; };
    for (const [k, v] of Object.entries(cur)) if (!items[k] || same(items[k][1]) !== same(v)) put(k, JSON.parse(JSON.stringify(v)));
    for (const k of Object.keys(items)) if (!(k in cur)) {
      if (items[k][1] !== null) put(k, null);
      else if (items[k][0] > 1 && items[k][0] < now - 365 * 864e5) delete items[k]; // 1 은 처음 연동할 때 이미 지워져 있던 기본 목록이라 남긴다. shortcut: 1년 넘게 꺼 둔 기기는 지운 것을 되살릴 수 있다
    }
    return n;
  }
  // 처음 연동할 때. 새로 깐 기기의 기본 목록은 0 이라 다른 기기에 진다
  function startItems(fresh, S) {
    const items = {};
    track(items, fresh, 0); track(items, S, 1);
    for (const v of Object.values(items)) if (v[0] && v[1]?.mod) v[0] = v[1].mod;
    return items;
  }
  // 더 나중에 고친 쪽을 남긴다. changed: a 에서 바뀐 열쇠, ahead: a 에 b 보다 새로운 것이 있는지
  function mergeItems(a, b) {
    const changed = [];
    let ahead = Object.keys(a).some(k => !Object.hasOwn(b, k));
    for (const [k, v] of Object.entries(b)) {
      if (!Array.isArray(v) || !Number.isFinite(v[0])) continue;
      const old = Object.hasOwn(a, k) ? a[k] : null;
      if (!old || v[0] > old[0] || (v[0] === old[0] && same(v[1]) > same(old[1]))) {
        if (!old || same(old[1]) !== same(v[1])) changed.push(k);
        a[k] = v;
      } else if (v[0] !== old[0] || same(v[1]) !== same(old[1])) ahead = true;
    }
    return { changed, ahead };
  }
  function applyItems(S, items, keys) {
    for (const key of keys) {
      const v = items[key][1] === null ? null : JSON.parse(JSON.stringify(items[key][1])), kind = key.slice(0, 2), id = key.slice(2);
      const list = (name, x) => { S[name] = S[name].filter(y => y !== x); if (v !== null) S[name].push(x); };
      if (key === "dday") S.ddays = v || [];
      else if (kind === "l:") { if (v === null) list("lists", id); else if (!S.lists.includes(id)) S.lists.push(id); }
      else if (kind === "t:") {
        const t = S.todos.find(x => x.id === id);
        if (v === null) S.todos = S.todos.filter(x => x.id !== id);
        else if (t) { for (const k of Object.keys(t)) if (!(k in v)) delete t[k]; Object.assign(t, v); }
        else S.todos.push(v);
      } else if (kind === "y:" || kind === "f:") {
        S.focus = S.focus.filter(f => (f.y ? "y:" + f.y : `f:${f.s}:${f.e}:${f.label}`) !== key);
        if (v) S.focus.push(v);
      } else if (kind === "k:") list("yptSkip", Number(id));
      else if (kind === "i:") list("ignored", id);
      else if (kind === "c:") S.log = [...S.log.filter(d => d !== id), ...Array(Math.min(500, v || 0)).fill(id)];
      else if (kind === "g:" || kind === "m:") {
        const d = { ...S.days[id] }, name = kind === "g:" ? "goal" : "memo";
        if (v) d[name] = v; else delete d[name];
        if (d.goal || d.memo) S.days[id] = d; else delete S.days[id];
      }
    }
    S.log.sort(); S.focus.sort((a, b) => a.s - b.s);
  }

  const Lib = { track, startItems, mergeItems, applyItems, yptSessions, mergeYpt, covered, DAY_START, pos, clock, endPos, retitle, lanes, fmt, parse, addDays, nextDate, parseQuick, dueLocal, tagsFor, mergeClassroom, dday, snapshot, stamp, deadlines, quickDates };
  if (typeof module !== "undefined") module.exports = Lib;
  else root.Lib = Lib;
})(this);
