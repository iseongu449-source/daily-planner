// 노트에 어울리는 짧은 효과: 연필 · 지우개와 가루 · 빨간 체크 · 찢기 · 구기기 · 책장 넘기기. app.js 보다 먼저 읽힌다.
// render() 앞뒤의 할 일을 견주어 무엇이 바뀌었는지 알아내므로 동작마다 따로 부르지 않는다. Windows 에서 애니메이션을 끄면 나오지 않는다.
const FX = { on: true, rate: 1, was: null, log: 0, page: null, stop: null }; // rate: 시험에서 천천히 돌려 볼 때만 바꾼다
const calm = () => !FX.on || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;
const $fx = sel => document.querySelector(sel), rowOf = id => $fx(`#content li[data-id="${CSS.escape(id)}"]`);
const px = n => `${n.toFixed(1)}px`, mix = (a, b, t) => a + (b - a) * t, rnd = (a, b) => mix(a, b, Math.random());
const part = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a))); // 전체 가운데 a~b 구간만 0~1로
const soft = t => .5 - Math.cos(Math.PI * t) / 2, out = t => 1 - (1 - t) ** 3, into = t => t * t;
const shape = pts => `polygon(${pts.map(([x, y]) => `${px(x)} ${px(y)}`).join(",")})`;

function play(ms, draw, end, warm = 0) { // 0에서 1까지 화면이 그려질 때마다 부른다. warm: 큰 그림이 준비될 때까지 멈춰 있는 장면 수
  let t0, id, over = false;
  const finish = () => { if (over) return; over = true; cancelAnimationFrame(id); clearTimeout(late); end?.(); };
  const step = now => { if (warm-- > 0) { id = requestAnimationFrame(step); return; } t0 ??= now; const p = Math.min(1, (now - t0) * FX.rate / ms); draw(p); if (p < 1) id = requestAnimationFrame(step); else finish(); };
  const late = setTimeout(finish, ms / FX.rate + 400); // 도중에 창을 숨기면 그리기가 멈추므로 시간으로도 치운다
  draw(0); id = requestAnimationFrame(step);
  return finish;
}
function layer(rect, cls = "") { // 화면 위에 잠깐 얹는 것. 누르는 것은 아래로 통과한다
  const el = document.createElement("div");
  el.className = `fx ${cls}`; el.inert = true; el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, { left: px(rect.left), top: px(rect.top), width: px(rect.width), height: px(rect.height) });
  document.body.append(el);
  return el;
}
function art(name, x = 0, y = 0) {
  const el = layer({ left: x, top: y, width: 0, height: 0 }, name);
  el.append($fx("#fxArt").content.querySelector("." + name).cloneNode(true));
  return el;
}

// ---------- 무엇이 바뀌었나 ----------
const lineKey = e => e.dataset.id || e.tagName + e.textContent;
const linesNow = () => new Map([...document.querySelectorAll("#content li, #content h3")].map(e => [lineKey(e), e.getBoundingClientRect().top]));
function fxBefore() { // render() 맨 앞: 바뀌기 전 모습을 챙긴다
  const place = view === "today" ? plan() : view === "calendar" ? calMonth : view === "study" ? studyWeek || thisWeek() : "";
  const now = new Map(S.todos.map(t => [t.id, { done: t.done, text: JSON.stringify([t.title, t.date, t.time, t.end, t.prio, t.list, t.tags, t.repeat, t.done]), date: t.date }]));
  const { was, log, page } = FX, next = { view, place, search: !!search };
  Object.assign(FX, { was: now, log: S.log.length, page: next });
  if (!was || calm() || search || page.search) return null;
  if (page.view !== view || page.place !== place) {
    const order = v => NAV.findIndex(n => n[0] === v), back = page.view === view ? place < page.place : order(view) < order(page.view);
    return { turn: true, back, old: sheetNow() };
  }
  const list = [];
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const a = was.get(id), b = now.get(id);
    if (a && b && a.text === b.text) continue;
    const finished = a && b && ((!a.done && b.done) || (a.date !== b.date && S.log.length > log)); // 뒤쪽은 반복 일정을 끝낸 것
    const li = rowOf(id);
    list.push({ id, kind: !a ? "write" : !b ? "trash" : finished ? "check" : a.done && !b.done ? "uncheck" : "edit", li, rect: li?.getBoundingClientRect(), later: a && b && b.date >= a.date });
  }
  return list.length && list.length <= 3 ? { list, tops: linesNow(), box: $fx("#content").getBoundingClientRect() } : null; // 한꺼번에 많이 바뀌면(가져오기, 동기화) 조용히
}
function fxAfter(fx) { // render() 맨 끝: 새 모습과 견주어 효과를 고른다
  if (!fx) return;
  if (fx.turn) { book.host.style.opacity = ""; return turnPage(fx); }
  const seen = r => r && r.bottom > fx.box.top && r.top < fx.box.bottom;
  let wait = 0;
  const jobs = fx.list.map(({ id, kind, li: old, rect, later }) => {
    const li = rowOf(id), mark = $fx(`#top [data-top="${CSS.escape(id)}"]`), shown = li && seen(li.getBoundingClientRect());
    if (li && old) fx.tops.delete(id); // 고친 줄은 제자리에서 바뀐다
    if (kind === "check") {
      if (mark) drawCheck(mark);
      if (li) return drawCheck(li.querySelector('[data-a="toggle"]'));
      if (seen(rect)) { wait = Math.max(wait, 220 + TEAR * RIP); const paper = lift(old, rect); drawCheck(old.querySelector('[data-a="toggle"]'), true); return tear(paper, old, rect, 1, 220); }
    } else if (kind === "uncheck") { for (const box of [mark, li?.querySelector('[data-a="toggle"]')]) if (box) rubCheck(box); }
    else if (kind === "trash") { if (seen(rect)) { wait = Math.max(wait, 130); crumple(old, rect); } }
    else if (shown) kind === "edit" && old ? rewrite(old, li) : write(li, undefined, 100);
    else if (kind === "edit" && seen(rect)) { wait = Math.max(wait, TEAR * RIP); tear(lift(old, rect), old, rect, later ? 1 : -1); }
  });
  settle(fx.tops, wait);
  return jobs;
}
function settle(tops, wait) { // 줄이 빠지거나 끼어들면 나머지 줄이 미끄러져 자리를 잡는다
  const moved = [...document.querySelectorAll("#content li, #content h3")].map(e => [e, tops.get(lineKey(e)) - e.getBoundingClientRect().top]).filter(([, d]) => Math.abs(d) > 1 && Math.abs(d) < 400);
  if (moved.length) play(wait + 180, p => { const t = soft(part(p, wait / (wait + 180), 1)); for (const [e, d] of moved) e.style.transform = t < 1 ? `translateY(${px(d * (1 - t))})` : ""; }, () => moved.forEach(([e]) => { e.style.transform = ""; }));
}

// ---------- 글씨 ----------
function inkLines(body, sel) { // 글자가 놓인 줄마다 왼쪽·오른쪽·위·아래 (body 기준)
  const box = body.getBoundingClientRect(), lines = [];
  for (const el of body.querySelectorAll(sel)) {
    const range = document.createRange(); range.selectNodeContents(el);
    for (const r of range.getClientRects()) {
      if (r.width < 1) continue;
      const a = { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: r.bottom - box.top }, same = lines.find(q => Math.min(q.b, a.b) - Math.max(q.t, a.t) > 4);
      if (same) Object.assign(same, { l: Math.min(same.l, a.l), r: Math.max(same.r, a.r), t: Math.min(same.t, a.t), b: Math.max(same.b, a.b) }); else lines.push(a);
    }
  }
  return { box, lines: lines.sort((a, b) => a.t - b.t), len: lines.reduce((n, q) => n + q.r - q.l, 0) };
}
function along({ box, lines, len }, p) { // 글씨를 따라 p 만큼 간 곳과, 지나온 쪽 / 남은 쪽 모양
  let go = len * p, i = 0;
  while (i < lines.length - 1 && go > lines[i].r - lines[i].l) go -= lines[i].r - lines[i++].l;
  const q = lines[i], x = q.l + go, far = box.width + 60, top = i ? (lines[i - 1].b + q.t) / 2 : -20, low = i < lines.length - 1 ? (q.b + lines[i + 1].t) / 2 : box.height + 20;
  return { x, y: (q.t + q.b) / 2, h: q.b - q.t,
    past: shape([[-20, -20], [far, -20], [far, top], [x + 2, top], [x - 2, low], [-20, low]]),
    left: shape([[x + 3, top], [far, top], [far, box.height + 20], [-20, box.height + 20], [-20, low], [x - 3, low]]) };
}
function write(li, sel = ".t, .meta", gap = 0) { // gap: 아래 줄이 비켜나는 동안 기다린다
  const body = li.querySelector(".body"), ink = inkLines(body, sel);
  if (!ink.len) return;
  const hold = gap + 60, ms = Math.max(220, Math.min(460, ink.len * 1.1)), all = hold + ms + 110, pen = art("pencil"), seed = rnd(0, 6), svg = pen.firstChild;
  play(all, p => {
    const land = out(part(p, gap / all, hold / all)), t = part(p, hold / all, (hold + ms) / all), gone = into(part(p, (hold + ms) / all, 1));
    const at = along(ink, t + Math.sin(t * Math.PI * 2) * -.03), f = at.x / 5.5 + seed; // 처음과 끝은 조금 천천히
    const stroke = t > 0 && t < 1 ? Math.sin(f) * .6 + Math.sin(f * 2.3 + 1) * .4 : 0; // 획을 긋는 손놀림
    const up = (1 - land) * 14 + gone * 10;
    if (gap) li.style.opacity = part(p, gap * .7 / all, hold / all);
    body.style.clipPath = t < 1 ? at.past : "";
    svg.style.transform = `translate(${px(ink.box.left + at.x + up * .7)}, ${px(ink.box.top + at.y + at.h * .2 + stroke * at.h * .24 - up)}) rotate(${(-54 + stroke * 4 + gone * 8).toFixed(1)}deg)`;
    svg.style.opacity = Math.min(land * 1.6, 1 - gone);
  }, () => { body.style.clipPath = li.style.opacity = ""; pen.remove(); });
}
function rewrite(old, li) { // 달라진 글씨만 지우개로 문질러 지우고 다시 쓴다
  const same = old.querySelector(".t")?.textContent === li.querySelector(".t")?.textContent, sel = same ? ".meta" : ".t, .meta";
  if (same && old.querySelector(".meta")?.textContent === li.querySelector(".meta")?.textContent) return;
  const rect = li.getBoundingClientRect(), body = li.querySelector(".body"), paper = lift(old, rect, "ink"), gone = old.querySelector(".body"), ink = inkLines(gone, sel);
  if (!ink.len) { paper.remove(); return write(li, sel); }
  const ghost = gone.cloneNode(true), start = inkLines(body, sel), ms = Math.max(230, Math.min(430, ink.len * 1.2)), turns = Math.max(2, Math.min(5, Math.round(ink.len / 50)));
  const hide = start.len ? along(start, 0).past : "";
  ghost.style.cssText = `position:absolute;left:${px(gone.offsetLeft)};top:${px(gone.offsetTop)};width:${px(gone.offsetWidth)};height:${px(gone.offsetHeight)}`;
  gone.after(ghost);
  body.style.clipPath = hide;
  rub(ms, turns, p => { const at = along(ink, p); return { x: ink.box.left + at.x, y: ink.box.top + at.y, at }; }, (at, p) => {
    gone.style.clipPath = at.left; ghost.style.clipPath = at.past; ghost.style.opacity = .22 * (1 - part(p, .75, 1)); // 한 번에 다 안 지워지고 흐리게 남았다가 사라진다
  }, () => { paper.remove(); body.style.clipPath = ""; if (li.isConnected && !calm()) write(li, sel); });
}
function rub(ms, turns, where, draw, end) { // 지우개를 앞뒤로 문지르며 나아간다. 가루는 문지른 만큼 나온다
  const tool = art("eraser"), svg = tool.firstChild, reach = 13;
  let last = null, over = false;
  play(ms + 120, p => {
    const land = out(part(p, 0, 50 / (ms + 120))), t = part(p, 30 / (ms + 120), ms / (ms + 120)), lift = into(part(p, ms / (ms + 120), 1));
    const { x, y, at } = where(soft(t) * .5 + t * .5), swing = Math.sin(t * turns * Math.PI * 2);
    const gx = x + swing * reach, gy = y - swing * 3.5;
    draw(at, t);
    svg.style.transform = `translate(${px(gx - 7 + lift * 4)}, ${px(gy - (1 - land) * 10 - lift * 8)}) rotate(${(-24 + swing * 5).toFixed(1)}deg)`;
    svg.style.opacity = Math.min(land * 1.5, 1 - lift);
    if (last && t > 0 && t < 1) dust(gx, gy + 7, gx - last.x, Math.abs(gx - last.x) / 7);
    last = { x: gx };
    if (t === 1 && !over) { over = true; end(); }
  }, () => { tool.remove(); if (!over) end(); });
}

// ---------- 지우개 가루 ----------
const bits = { list: [], run: false, extra: 0 };
function dust(x, y, push, amount) {
  for (bits.extra += amount; bits.extra >= 1; bits.extra--) {
    if (bits.list.length > 160) continue;
    const dark = document.documentElement.dataset.theme === "dark", tones = dark ? ["#8f9296", "#6f7478", "#7d93a3"] : ["#a3a6a9", "#b9bcbe", "#8a8d90", "#a2b6c4"];
    bits.list.push({ x: x + rnd(-13, 13), y: y + rnd(-9, 6), vx: Math.sign(push || 1) * rnd(0, 190) + rnd(-70, 70), vy: rnd(-70, 150), a: rnd(0, 7), va: rnd(-9, 9),
      len: Math.random() < .45 ? rnd(.4, 1.6) : rnd(2, 5.2), w: rnd(.8, 1.9), bend: rnd(-1.8, 1.8), color: tones[Math.floor(rnd(0, tones.length))], stay: rnd(.12, .3), age: 0 });
  }
  if (!bits.run && bits.list.length) drift();
}
function drift() {
  const box = { left: 0, top: 0, width: innerWidth, height: innerHeight }, el = layer(box, "dust"), c = document.createElement("canvas"), k = devicePixelRatio, g = c.getContext("2d");
  c.width = box.width * k; c.height = box.height * k; el.append(c); bits.run = true;
  let was;
  const stop = () => { clearTimeout(late); el.remove(); bits.run = false; bits.list = []; }, late = setTimeout(stop, 5000 / FX.rate);
  requestAnimationFrame(function step(now) {
    if (!bits.run) return;
    const dt = Math.min(.05, (now - (was ?? now)) / 1000 * FX.rate); was = now;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, box.width, box.height); g.lineCap = "round";
    bits.list = bits.list.filter(b => b.age < b.stay + .32);
    for (const b of bits.list) {
      b.age += dt;
      const left = 1 - soft(part(b.age, b.stay, b.stay + .32)), slow = Math.exp(-9 * dt); // 종이에 쓸려 금세 멈추고, 그 자리에서 작아지며 사라진다
      b.vx *= slow; b.vy *= slow; b.va *= slow; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
      const cos = Math.cos(b.a) * b.len * left / 2, sin = Math.sin(b.a) * b.len * left / 2;
      const curl = (dx, dy) => { g.beginPath(); g.moveTo(b.x - cos + dx, b.y - sin + dy); g.quadraticCurveTo(b.x - sin * b.bend / 2 + dx, b.y + cos * b.bend / 2 + dy, b.x + cos + dx, b.y + sin + dy); g.stroke(); };
      g.lineWidth = Math.max(.1, b.w * left); g.globalAlpha = left * .13; g.strokeStyle = "#000"; curl(.4, .8);
      g.globalAlpha *= 7; g.strokeStyle = b.color; curl(0, 0);
    }
    if (bits.list.length) requestAnimationFrame(step); else stop();
  });
}

// ---------- 빨간 체크 ----------
function checkArt(box) { // 앱의 체크 그림과 같은 자리에 같은 획을 얹는다
  const s = getComputedStyle(box, "::after"), r = box.getBoundingClientRect(), w = parseFloat(s.width) || r.width, h = parseFloat(s.height) || r.height;
  const el = layer({ left: r.left + box.clientLeft + (parseFloat(s.left) || 0), top: r.top + box.clientTop + (parseFloat(s.top) || 0), width: w, height: h }, "mark");
  el.append($fx("#fxArt").content.querySelector(".mark").cloneNode(true));
  return el;
}
function drawCheck(box, mark) {
  if (!box) return;
  if (mark) box.checked = true;
  const el = checkArt(box), path = el.querySelector("path"), len = path.getTotalLength();
  box.classList.add("drawing"); path.style.strokeDasharray = `${len} ${len}`;
  play(210, p => { // 짧게 눌러 내리고, 길게 치켜올린다
    const t = p < .36 ? into(p / .36) * .3 + (p / .36) * .04 : p < .44 ? .34 : .34 + .66 * out((p - .44) / .56);
    path.style.strokeDashoffset = len * (1 - t); path.style.strokeWidth = mix(3, 2.2, t);
  }, () => { el.remove(); box.classList.remove("drawing"); });
}
function rubCheck(box) {
  const el = checkArt(box), r = el.getBoundingClientRect();
  rub(210, 2, p => ({ x: r.left + r.width / 2, y: r.top + r.height / 2, at: p }), (_, t) => { el.style.opacity = 1 - t; }, () => el.remove());
}

// ---------- 찢기 · 구기기 ----------
const TEAR = 400, RIP = .58; // 뜯는 데 쓰는 몫. 나머지는 옅어지는 시간
function lift(li, rect, cls = "sheet") { const el = layer(rect, cls); li.removeAttribute("data-id"); el.append(li); return el; }
function ragged(w, y, out) { // 실제로 찢은 것처럼 이어지는 불규칙한 선
  const pts = []; let v = 0;
  for (let x = 0; x <= w + 6; x += rnd(3, 9)) { v = v * .82 + rnd(-1.5, 1.5); pts.push([Math.min(x, w), y + out * Math.max(-1, 2.6 + v * 1.25)]); }
  return pts;
}
function tear(paper, li, rect, dir, delay = 0) { // 끝을 잡고 뜯는다. 다음 날로 미루면 오른쪽부터, 앞날로 당기면 왼쪽부터
  const { width: w, height: h } = rect, up = ragged(w, 8, -1), low = ragged(w, h + 8, 1), all = delay + TEAR;
  const rim = shape([...up, ...low.reverse()]), face = shape([...up.map(([x, y]) => [x, y + rnd(1.2, 3.6)]), ...low.map(([x, y]) => [x, y - rnd(1.2, 4)])]);
  const strip = () => { const a = document.createElement("div"), b = document.createElement("div"); a.className = "rim"; b.className = "face"; a.style.clipPath = rim; b.style.clipPath = face; b.append(li.cloneNode(true)); b.querySelectorAll("input").forEach(x => { x.checked = li.querySelector("input").checked; }); a.append(b); const cut = document.createElement("div"); cut.className = "cut"; cut.append(a); return cut; };
  let rest, torn;
  play(all, p => {
    const t = part(p, delay / all, 1);
    if (!t && delay) return;
    if (!torn) { rest = strip(); torn = strip(); paper.classList.add("torn"); paper.replaceChildren(rest, torn); }
    const rip = part(t, 0, RIP), r = soft(rip) * .6 + rip * .4, fly = part(t, RIP, 1), tip = dir > 0 ? w * (1 - r) : w * r;
    const span = dir > 0 ? w - tip : tip, raise = Math.min(.16, 40 * r / Math.max(span, 120)); // 뜯긴 쪽이 들린다
    const clip = (a, b) => shape([[a, -60], [b, -60], [b, h + 60], [a, h + 60]]);
    rest.style.clipPath = dir > 0 ? clip(-9, tip) : clip(tip, w + 9);
    torn.style.clipPath = dir > 0 ? clip(tip, w + 9) : clip(-9, tip);
    rest.style.visibility = rip < 1 ? "" : "hidden";
    torn.style.transformOrigin = `${px(tip)} ${px(h)}`;
    torn.style.transform = `translate(${px(dir * out(fly) * 14)}, ${px(-3 * out(fly))}) rotate(${(-dir * raise * 57 * (1 - fly * .35)).toFixed(2)}deg)`; // 멀리 날아가지 않고 뜯긴 자리에서 옅어진다
    torn.style.opacity = 1 - soft(fly);
  }, () => paper.remove(), 2);
}
function copyOf(li, w, h) { // 줄을 그림 한 장으로 옮겨 그린다 (구길 때 면마다 잘라 쓰려고)
  const k = Math.min(2, devicePixelRatio), c = document.createElement("canvas"), g = c.getContext("2d"), box = li.getBoundingClientRect();
  c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); g.scale(k, k);
  g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, w, h); g.textBaseline = "middle";
  for (const e of li.querySelectorAll("*")) {
    const css = getComputedStyle(e), r = e.getBoundingClientRect(), x = r.left - box.left, y = r.top - box.top;
    if (e.matches("input")) { g.strokeStyle = css.borderColor; g.beginPath(); g.arc(x + r.width / 2, y + r.height / 2, r.width / 2 - .5, 0, 7); g.stroke(); continue; }
    if (e.matches("svg.ic")) {
      const shape = $fx(e.querySelector("use").getAttribute("href")), v = shape.viewBox.baseVal, z = r.width / (v.width || 24);
      g.save(); g.translate(x, y); g.scale(z, z); g.globalAlpha = .5; g.strokeStyle = css.color; g.lineWidth = 1.6; g.lineCap = "round";
      for (const q of shape.querySelectorAll("path")) g.stroke(new Path2D(q.getAttribute("d")));
      for (const q of shape.querySelectorAll("circle")) { g.beginPath(); g.arc(q.cx.baseVal.value, q.cy.baseVal.value, q.r.baseVal.value, 0, 7); g.stroke(); }
      g.restore(); continue;
    }
    if (css.backgroundColor !== "rgba(0, 0, 0, 0)" && !e.matches("button")) { g.fillStyle = css.backgroundColor; g.fillRect(x, y, r.width, r.height); }
    for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !n.data.trim()) continue;
      const range = document.createRange(), rows = []; // 줄이 바뀌는 긴 제목은 줄마다 나눠 쓴다
      for (let q = 0; q < n.length; q++) {
        range.setStart(n, q); range.setEnd(n, q + 1); const a = range.getBoundingClientRect(), last = rows.at(-1);
        if (last && Math.abs(last.y - a.top) < 4) last.text += n.data[q]; else rows.push({ x: a.left, y: a.top, h: a.height, text: n.data[q] });
      }
      g.fillStyle = css.color; g.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      for (const q of rows) g.fillText(q.text, q.x - box.left, q.y - box.top + q.h / 2);
    }
  }
  return c;
}
function crumple(li, rect) { // 종이를 작은 면으로 나눠 접고 뭉친다. 면마다 기울기에 따라 빛과 그늘이 지고, 공이 되면 작아지며 사라진다
  const { width: w, height: h } = rect, paper = lift(li, rect), pic = copyOf(li, w, h), edge = 34, k = Math.min(2, devicePixelRatio), css = getComputedStyle(document.documentElement);
  const dark = document.documentElement.dataset.theme === "dark", back = dark ? "#5a5a57" : css.getPropertyValue("--rear"), wad = layer({ left: rect.left - edge, top: rect.top - edge, width: w + edge * 2, height: h + edge * 2 }, "wad");
  const c = document.createElement("canvas"), g = c.getContext("2d"), nx = Math.max(12, Math.min(44, Math.round(w / 21))), ny = 3, cx = Math.min(w * .4, 300), R = 17;
  c.width = Math.ceil((w + edge * 2) * k); c.height = Math.ceil((h + edge * 2) * k); wad.append(c); paper.remove();
  const unit = () => { const z = rnd(-1, 1), a = rnd(0, 6.283), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
  const dots = [];
  for (let i = 0; i <= nx; i++) {
    const d = unit(), q = unit(), dot = d[0] * q[0] + d[1] * q[1] + d[2] * q[2], e = q.map((n, m) => n - d[m] * dot), len = Math.hypot(...e) || 1, side = (i % 2 ? 1 : -1) * rnd(.45, 1), sway = rnd(-1, 1);
    for (let j = 0; j <= ny; j++) {
      const a = (j / ny - .5) * 1.7, r = R * rnd(.74, 1.06);
      dots.push({ u: i / nx * w, v: j / ny * h, side: side + rnd(-.35, .35), sway: sway + rnd(-.5, .5), lean: rnd(-1, 1), ball: d.map((n, m) => (n * Math.cos(a) + e[m] / len * Math.sin(a)) * r) });
    }
  }
  const faces = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j, b = a + ny + 1; faces.push(...((i + j) % 2 ? [[a, b, a + 1], [b, b + 1, a + 1]] : [[a, b, b + 1], [a, b + 1, a + 1]])); }
  const all = 540, made = 330 / all;
  play(all, p => {
    const t = part(p, 0, made), pull = soft(part(t, 0, .86)), fold = Math.sin(Math.min(1, pull * 1.5) * Math.PI / 2), wad3 = soft(part(t, .4, 1)), gone = part(p, made + .06, 1);
    const size = (1 + .1 * Math.sin(part(t, .8, 1) * Math.PI)) * (1 - .55 * into(gone)), spin = t * .35 + gone * .2, cos = Math.cos(spin * wad3), sin = Math.sin(spin * wad3);
    for (const d of dots) {
      const x = (d.u - cx) * (1 - .95 * pull) + d.lean * 5 * fold, y = (d.v - h / 2) * (1 - .2 * fold) + d.sway * 5 * fold, z = d.side * 12 * fold;
      const X = mix(x, d.ball[0], wad3), Y = mix(y, d.ball[1], wad3);
      d.x = cx + (X * cos - Y * sin) * size; d.y = h / 2 + (X * sin + Y * cos) * size; d.z = mix(z, d.ball[2], wad3);
    }
    g.setTransform(k, 0, 0, k, edge * k, edge * k); g.clearRect(-edge, -edge, w + edge * 2, h + edge * 2);
    wad.style.opacity = 1 - soft(gone);
    const sorted = faces.map(f => [f, dots[f[0]].z + dots[f[1]].z + dots[f[2]].z]).sort((a, b) => a[1] - b[1]);
    for (const [f] of sorted) {
      const [a, b, q] = f.map(n => dots[n]), ax = b.x - a.x, ay = b.y - a.y, az = b.z - a.z, bx = q.x - a.x, by = q.y - a.y, bz = q.z - a.z;
      const nX = ay * bz - az * by, nY = az * bx - ax * bz, nZ = ax * by - ay * bx, len = Math.hypot(nX, nY, nZ) || 1, front = nZ >= 0, sign = front ? 1 : -1;
      const light = (nX * -.45 + nY * -.6 + nZ * .66) * sign / len - .66, mx = (a.x + b.x + q.x) / 3, my = (a.y + b.y + q.y) / 3;
      const path = () => { g.beginPath(); for (const d of [a, b, q]) { const l = Math.hypot(d.x - mx, d.y - my) || 1; g.lineTo(d.x + (d.x - mx) / l * .5, d.y + (d.y - my) / l * .5); } g.closePath(); }; // 이음매가 안 보이게 조금 넓힌다
      path(); if (!front) { g.fillStyle = back; g.fill(); }
      const U = b.u - a.u, V = b.v - a.v, W = q.u - a.u, Z = q.v - a.v, det = U * Z - V * W;
      if (front) {
        const m11 = (ax * Z - bx * V) / det, m12 = (ay * Z - by * V) / det, m21 = (bx * U - ax * W) / det, m22 = (by * U - ay * W) / det;
        g.save(); g.clip(); g.transform(m11, m12, m21, m22, a.x - m11 * a.u - m21 * a.v, a.y - m12 * a.u - m22 * a.v); g.drawImage(pic, 0, 0, w, h); g.restore(); path();
      }
      g.fillStyle = light > 0 ? `rgba(255,255,255,${(light * (dark ? .55 : .9) + (dark ? .1 * wad3 : 0)).toFixed(3)})` : `rgba(0,0,0,${Math.min(.5, -light * (dark ? .26 : .34)).toFixed(3)})`; g.fill();
    }
  }, () => wad.remove());
}

// ---------- 책장 넘기기 ----------
// 종이가 원통을 따라 말려 넘어가는 모습을 위에서 본 것. 접힌 선 오른쪽은 다음 장이 보이고, 왼쪽에는 거울처럼 뒤집힌 뒷면이 덮인다.
// 말린 선 가까이는 그늘과 빛이 지고, 넘어가는 종이는 아래 장에 그림자를 드리운다.
const book = (() => { // 넘어가는 장은 복사본이라 앱이 진짜 칸으로 알지 않게 따로 떼어 둔다 (Shadow DOM)
  const host = document.createElement("div"), root = host.attachShadow({ mode: "open" }), css = document.createElement("link");
  host.className = "fx book"; host.inert = true; host.setAttribute("aria-hidden", "true"); css.rel = "stylesheet"; css.href = "style.css"; root.append(css);
  return { host, root };
})();
function sheetNow() { // 지금 보이는 장을 그대로 베낀다 (오른쪽 탭은 넘어가지 않는다)
  const paper = $fx("#paper"), box = paper.getBoundingClientRect(), main = $fx("main").getBoundingClientRect(), bar = $fx("#bar").cloneNode(true), copy = paper.cloneNode(true);
  return { copy, bar, box, rect: { left: 0, top: 0, width: main.right, height: main.bottom }, scroll: ["#side", "#content", "#strip"].map(s => [s, $fx(s).scrollTop, $fx(s).scrollLeft]) };
}
function leaf({ copy, bar, box, scroll }, cls) {
  const el = document.createElement("div"), paper = copy.cloneNode(true);
  el.className = `leaf ${cls}`; el.append(bar.cloneNode(true), paper);
  Object.assign(paper.style, { width: px(box.width), height: px(box.height) });
  return { el, ready: () => { for (const [s, top, left] of scroll) { const e = paper.querySelector(s); if (e) { e.scrollTop = top; e.scrollLeft = left; } } } };
}
function turnPage({ old, back }) {
  FX.stop?.();
  const moving = back ? sheetNow() : old, { width: W, height: H } = moving.rect, div = cls => Object.assign(document.createElement("div"), { className: cls });
  const stage = div("stage"), front = div("front"), flap = div("flap"), rear = div("rear"), shade = div("shade"), cast = div("cast"), leaves = [leaf(moving, ""), leaf(moving, "through")];
  Object.assign(stage.style, { left: px(moving.rect.left), top: px(moving.rect.top), width: px(W), height: px(H) });
  if (back) { leaves.push(leaf(old, "")); stage.append(leaves[2].el); }
  front.append(leaves[0].el); rear.append(leaves[1].el, shade); flap.append(rear); stage.append(cast, front, flap);
  book.root.append(stage); leaves.forEach(l => l.ready());
  const R = Math.max(26, Math.min(74, W * .06)), far = W + H + 400;
  FX.stop = play(W > 700 ? 520 : 440, p => {
    const e = back ? 1 - (soft(p) * .62 + p * .38) : soft(p) * .62 + p * .38;
    const a = mix(.5, .05, Math.min(1, e * 1.25)) * (H > W ? .8 : 1), c = Math.cos(a), s = Math.sin(a); // 아래쪽 모서리부터 들리고, 갈수록 곧게 선다
    const r = R * Math.min(1, e * 7) * (.55 + .45 * Math.sin(Math.PI * e)), line = mix(W * c + H * s, -r - 24, e), bow = r * .32;
    const u0 = -W * s, u1 = H * c, wave = i => Math.sin(Math.PI * i / 14) * bow, edge = (at, sign) => Array.from({ length: 15 }, (_, i) => { const u = mix(u0 - 30, u1 + 30, i / 14), n = at + sign * wave(i); return [n * c - u * s, n * s + u * c]; });
    const beyond = (pts, side) => shape([...pts, ...[pts[14], pts[0]].map(([x, y]) => [x + side * far * c, y + side * far * s])]);
    const m = line + r * .571, start = 2 * m - line; // 뒷면은 접힌 선에 비춘 거울상
    front.style.clipPath = beyond(edge(line, 1), -1);
    flap.style.transform = `matrix(${1 - 2 * c * c},${-2 * c * s},${-2 * c * s},${1 - 2 * s * s},${2 * m * c},${2 * m * s})`;
    flap.style.clipPath = beyond(edge(start, -1), 1);
    const band = (el, at, k) => { el.style.transform = `translate(${px(at * c)}, ${px(at * s)}) rotate(${a}rad) scaleX(${k.toFixed(3)})`; };
    band(shade, start - bow, r / 60); band(cast, line - 4, (.35 + r / R) * R / 60);
    cast.style.opacity = Math.min(1, e * 8, (1 - e) * 5);
  }, () => { stage.remove(); FX.stop = null; }, 3);
}
document.body.append(book.host);
setTimeout(() => { // 처음 넘길 때만 멈칫하지 않게, 켠 뒤 보이지 않게 한 번 넘겨 둔다
  if (calm() || FX.stop) return;
  book.host.style.opacity = .004;
  turnPage({ old: sheetNow() });
}, 1500);
