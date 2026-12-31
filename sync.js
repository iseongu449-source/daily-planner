// 여러 기기 맞추기. 항목마다 고친 시각을 known 에 남기고(Lib.track), 드라이브에 있는 것과 합친다(Lib.mergeItems). app.js 다음에 읽힌다.
const SKEY = "planner-sync", dv = window.drive;
let known = null, seenRev = "", dirty = true, syncing = false, syncTimer;
try { known = JSON.parse(localStorage.getItem(SKEY)); } catch { }
const keepKnown = () => { try { localStorage.setItem(SKEY, JSON.stringify(known)); } catch { toast("저장 공간이 부족해요"); } };
const syncSoon = (ms = 2500) => { clearTimeout(syncTimer); syncTimer = setTimeout(() => driveSync(false), ms); };
afterSave = now => {
  if (!known || !Lib.track(known, S, now)) return;
  dirty = true; keepKnown(); syncSoon();
};
// 창을 열어 고치는 중이거나 끄는 중이면 받은 것을 끼워 넣지 않고 기다린다
const editingNow = () => document.querySelector("dialog[open]") || slotDrag || dragId || (document.activeElement?.matches("input:not([type=checkbox])") && $("#content").contains(document.activeElement));

function takeIn(items) {
  const { changed, ahead } = Lib.mergeItems(known, items);
  if (ahead) dirty = true;
  if (!changed.length) return;
  Lib.applyItems(S, known, changed);
  S = Object.assign(S, clean(S));
  base = Lib.snapshot(S.todos); // 받아 온 것을 내가 고친 것으로 치지 않는다
  if (!jx) J.ddays = S.ddays;
  keepKnown(); save(); render();
  if ($("#focusDlg").open) renderFocus();
}
async function driveSync(manual) {
  if (!dv || syncing) return syncing && syncSoon();
  if (editingNow()) return syncSoon(5000);
  syncing = true;
  const say = t => { $("#syncStatus").textContent = t; };
  try {
    if (!(await dv.status()).connected) return;
    if (!known) { known = Lib.startItems(clean(null), S); keepKnown(); }
    const got = await dv.read(manual ? "" : seenRev);
    if (editingNow()) return syncSoon(5000);
    if (got.items) takeIn(got.items);
    seenRev = got.rev;
    if (dirty || !got.rev) {
      dirty = false;
      try { seenRev = await dv.write(known); } catch (e) { dirty = true; throw e; }
    }
    say(`마지막으로 맞춘 시각 ${nowKey().slice(11)}`);
    if (manual) toast("모든 기기와 맞췄어요");
  } catch (e) {
    say(clsErr(e));
    if (manual) toast(clsErr(e));
  } finally { syncing = false; syncRefresh().catch(() => {}); }
}

async function syncRefresh() {
  const { connected } = await dv.status();
  $("#sync").hidden = false;
  $("#syncNow").hidden = $("#syncOff").hidden = !connected;
  $("#syncPair").hidden = !connected || !dv.pair;
  $("#syncOn").hidden = connected || !dv.connect;
  if (!connected) $("#syncHelp").textContent = dv.connect ? "구글 드라이브로 할 일과 집중 기록을 맞춰요" : "노트북 앱의 \"폰 연결 QR\"을 이 기기의 카메라로 찍으세요";
  $("#syncHelp").hidden = connected;
  return connected;
}

if (dv) {
  $("#syncNow").onclick = () => driveSync(true);
  let tries = 0;
  $("#syncOn").onclick = async () => {
    const n = ++tries;
    $("#syncStatus").textContent = "브라우저에서 구글 로그인을 마쳐 주세요...";
    try { await dv.connect(); $("#syncStatus").textContent = ""; await syncRefresh(); driveSync(true); }
    catch (e) { if (n === tries) $("#syncStatus").textContent = clsErr(e); }
  };
  $("#syncOff").onclick = async () => {
    if (!confirm("이 기기의 연동을 끌까요? 이 기기에 있는 기록은 남아요.")) return;
    await dv.disconnect(); $("#syncStatus").textContent = ""; await syncRefresh();
  };
  let pairTimer;
  $("#syncPair").onclick = async () => {
    let m;
    try { m = await dv.pair(); } catch (e) { return toast(clsErr(e)); }
    const c = $("#pairQr"), g = c.getContext("2d"), k = 5, q = 4; // 칸 하나 5픽셀, 둘레 빈 칸 4
    c.width = c.height = (m.length + q * 2) * k;
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
    m.forEach((row, y) => row.forEach((on, x) => on && g.fillRect((x + q) * k, (y + q) * k, k, k)));
    $("#pairDlg").showModal();
    clearTimeout(pairTimer); pairTimer = setTimeout(() => $("#pairDlg").close(), 120000); // 로그인 정보라 오래 띄워 두지 않는다
  };
  $("#pairClose").onclick = () => $("#pairDlg").close();
  $("#pairDlg").onclose = () => { $("#pairQr").width = 0; };
  afterSave(Date.now()); // 지난번에 미처 적지 못한 변경
  if (!jx) { J.ddays = S.ddays; render(); }
  syncRefresh().then(on => on && driveSync(false));
  setInterval(() => { if (!document.hidden || window.desk) driveSync(false); }, 60000);
  window.addEventListener("focus", () => syncSoon(300));
  window.addEventListener("online", () => syncSoon(300));
  document.addEventListener("visibilitychange", () => { if (document.hidden ? dirty : true) { clearTimeout(syncTimer); driveSync(false); } }); // 폰에서 앱을 내리기 직전에 올린다
}
