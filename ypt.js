// 열품타 공부 기록을 집중 기록으로. app.js 다음에 읽힌다.
const yp = window.desk && window.ypt; // 웹에서는 window.ypt 가 id="ypt" 인 칸을 가리킨다
let yptBusy = false, yptAgain = false;
const yptDays = n => { const d = fmt(new Date(Date.now() - 5 * 3600000)); return Array.from({ length: n }, (_, i) => addDays(d, -i)); }; // 열품타의 하루는 새벽 5시부터

async function yptRefresh() {
  const st = await yp.status();
  $("#ypt").hidden = false;
  $("#yptSync").hidden = !st.connected;
  $("#yptWho").textContent = st.email;
  $("#yptSetup").textContent = st.connected ? "로그아웃" : "로그인";
  if (!st.connected || !$("#yptStatus").textContent) $("#yptStatus").textContent = st.connected ? "연결됨" : "로그인하면 공부 기록을 가져와요";
  return st;
}
async function yptSync(manual) {
  if (yptBusy) { yptAgain ||= manual; return; } // 가져오는 중에 다시 로그인했을 때 빠뜨리지 않게
  yptBusy = true; $("#yptSync").disabled = true;
  try {
    const got = await yp.sync(yptDays(manual ? 7 : 2));
    const n = Lib.mergeYpt(S, got);
    if (n) { save(); render(); if ($("#focusDlg").open) renderFocus(); }
    if (manual) toast(Object.keys(got).length ? `열품타 기록 ${n}개를 새로 맞췄어요` : "열품타에서 읽을 수 있는 기록이 없어요");
    if (!(await yptRefresh()).connected) return; // 가져오는 사이 로그아웃했을 때
    $("#yptStatus").textContent = `마지막으로 가져온 시각 ${nowKey().slice(11)}`;
  } catch (e) {
    $("#yptStatus").textContent = "가져오지 못했어요";
    const st = await yptRefresh().catch(() => ({}));
    if (manual || !st.connected) toast(clsErr(e));
  } finally { yptBusy = false; $("#yptSync").disabled = false; }
  if (yptAgain) { yptAgain = false; yptSync(true); }
}

if (yp) {
  const msg = m => { $("#yptMsg").textContent = m; };
  $("#yptSync").onclick = () => yptSync(true);
  $("#yptSetup").onclick = async () => {
    if ((await yp.status()).connected) { await yp.disconnect(); await yptRefresh(); return toast("열품타에서 로그아웃했어요. 가져온 기록은 남아 있어요"); }
    msg(""); $("#yptForm").reset(); $("#yptDlg").showModal();
  };
  $("#yptClose").onclick = () => leave();
  $("#yptDlg").onclose = () => $("#yptForm").reset(); // 적은 비밀번호를 화면에 남기지 않는다
  const leave = () => { $("#yptForm").reset(); $("#yptDlg").close(); }; // 창이 숨어 있으면 close 신호가 늦어서 비밀번호를 바로 지운다
  const entered = async () => { leave(); $("#yptStatus").textContent = ""; await yptRefresh(); yptSync(true); };
  let tries = 0;
  $("#yptGoogle").onclick = async () => {
    const f = $("#yptForm").elements, n = ++tries;
    if (!f.email.reportValidity()) return;
    msg("브라우저에서 구글 로그인을 마쳐 주세요...");
    try { await yp.connectGoogle(f.email.value); await entered(); }
    catch (err) { if (n === tries) { msg(clsErr(err)); if (!$("#yptDlg").open) toast(clsErr(err)); } }
  };
  $("#yptForm").onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    f.go.disabled = true; msg("로그인하는 중...");
    try {
      await yp.connect(f.email.value, f.password.value);
      await entered();
    } catch (err) { msg(clsErr(err)); f.password.value = ""; }
    f.go.disabled = false;
  };
  yptRefresh().then(st => st.connected && yptSync(false));
  setInterval(async () => { if ((await yp.status()).connected) yptSync(false); }, 10 * 60 * 1000);
}
