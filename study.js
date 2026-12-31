// 공부 기록 보기: 주간 과목 표 · 공부 달력 · 다가오는 마감 줄. app.js 보다 먼저 읽힌다.
const level = ms => ms <= 0 ? 0 : ms < 36e5 ? 1 : ms < 72e5 ? 2 : ms < 144e5 ? 3 : 4; // 1시간 · 2시간 · 4시간에서 진해진다
const short = ms => { const min = Math.floor(ms / 60000); return `${Math.floor(min / 60)}:${pad(min % 60)}`; };
const heatKey = `<div class="heat-key">진할수록 오래 공부한 날 <i class="l1"></i>1시간 미만 <i class="l2"></i>1~2시간 <i class="l3"></i>2~4시간 <i class="l4"></i>4시간 이상</div>`;

// ---------- 기록: 과목 × 요일 ----------
let studyWeek = ""; // 보고 있는 주의 일요일. 비어 있으면 이번 주
const thisWeek = () => { const d = parse(focusDay()); return addDays(fmt(d), -d.getDay()); };
const focusDay = () => Date.now() < parse(today()).setHours(DAY_START) ? addDays(today(), -1) : today(); // 새벽 6시 전이면 아직 어제
function studyHtml() {
  const start = studyWeek || thisWeek(), now = start === thisWeek(), week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const rows = Lib.weekTable([...S.focus, ...(P.seg ? [{ ...P.seg, e: Date.now() }] : [])], start, Date.now());
  const cell = ms => `<td class="l${level(ms)}">${ms >= 60000 ? short(ms) : ""}</td>`;
  const diff = (a, b) => { const d = Math.trunc((a - b) / 60000); return d ? `${d > 0 ? "+" : "-"}${short(Math.abs(d) * 60000)}` : "같음"; };
  const add = pick => rows.reduce((n, r) => n + pick(r), 0);
  const agoText = n => n <= 0 ? "오늘" : n === 1 ? "어제" : `${n}일 전`;
  return `<div class="cal-head"><button class="ghost" data-x="week" data-n="-7">이전 주</button><b>${dateShort(start)} ~ ${dateShort(week[6])}</b><button class="ghost" data-x="week" data-n="7" ${now ? "disabled" : ""}>다음 주</button></div>
    ${rows.length ? `<div class="scroll"><table class="study"><thead><tr><th scope="col">과목</th>${week.map((d, i) => `<th scope="col"${d === focusDay() ? ' class="now"' : ""}>${DOWS[i]}<small>${+d.slice(8)}</small></th>`).join("")}<th scope="col">합계</th><th scope="col">${now ? "지난주 이맘때보다" : "지난주보다"}</th>${now ? '<th scope="col">마지막 공부</th>' : ""}</tr></thead>
    <tbody>${rows.map(r => `<tr><th scope="row"><i class="hl c${colorOf(r.name)}"></i>${esc(r.name) || "과목 없음"}</th>${r.days.map(cell).join("")}<td><b>${short(r.sum)}</b></td><td>${diff(r.sum, r.prev)}</td>${now ? `<td${r.ago >= 3 ? ' class="far"' : ""}>${agoText(r.ago)}</td>` : ""}</tr>`).join("")}</tbody>
    <tfoot><tr><th scope="row">하루 합계</th>${week.map((_, i) => `<td>${add(r => r.days[i]) >= 60000 ? short(add(r => r.days[i])) : ""}</td>`).join("")}<td><b>${short(add(r => r.sum))}</b></td><td>${diff(add(r => r.sum), add(r => r.prev))}</td>${now ? "<td></td>" : ""}</tr></tfoot></table></div>
    ${heatKey.replace("날", "칸")}` : `<div class="empty">이 주에는 공부 기록이 없어요. 타이머를 돌리거나 열품타에서 가져오면 여기에 모여요</div>`}`;
}
const dateShort = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`;

// ---------- 다가오는 마감: D-day 와 2주 안의 과제. 공부 시간을 안 잡은 과제는 눌러서 잡는다 ----------
const hasPlan = t => t.date >= today() && t.date <= Lib.dueOf(t).date && Lib.endPos(t) > 0;
function dueStrip() {
  const works = open().filter(t => t.src && Lib.dueOf(t).date).map(t => ({ t, title: shortTitle(t), ...dday(Lib.dueOf(t).date, today()) })).filter(x => x.days >= 0 && x.days <= 14);
  const all = [...ddayLeft().filter(x => x.days >= 0).slice(0, 3), ...works].sort((a, b) => a.days - b.days);
  return all.length ? `<div class="strip" role="group" aria-label="다가오는 마감">${all.map(({ t, label, title }) => `<span${t && !hasPlan(t) ? ' class="need"' : ""}><b>${label}</b> <span class="t" title="${esc(title)}">${esc(title)}</span>${!t ? "" : hasPlan(t) ? ` <small>${dateLabel(t.date)} ${t.time} 공부</small>` : ` <button data-x="planIt" data-tid="${esc(t.id)}">공부 시간 잡기</button>`}</span>`).join("")}</div>` : "";
}
