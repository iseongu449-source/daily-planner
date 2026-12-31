// 휴대폰·패드의 브라우저에서만 하는 일. 노트북 앱에서는 아무것도 하지 않는다. sync.js 보다 먼저 읽힌다.
if (!window.desk) {
  const LINK = "planner-link"; // 노트북에서 QR 로 받은 로그인 정보. 드라이브의 앱 전용 공간만 열 수 있다
  const load = () => { try { return JSON.parse(localStorage.getItem(LINK)); } catch { return null; } };
  const off = () => localStorage.removeItem(LINK);
  window.drive = { status: async () => ({ connected: !!load() }), disconnect: async () => off(), ...makeDrive(load, off) };

  const code = /^#link=([\w-]{20,3000})$/.exec(location.hash)?.[1];
  if (code) {
    history.replaceState(null, "", location.pathname); // 주소와 방문 기록에 남기지 않는다
    let c;
    try { c = JSON.parse(atob(code.replace(/-/g, "+").replace(/_/g, "/"))); } catch { }
    if (!Array.isArray(c) || c.length !== 3 || !c.every(x => typeof x === "string" && x)) alert("QR 코드를 읽지 못했어요. 노트북에서 다시 띄워 찍어 주세요");
    // 남이 보낸 주소를 누르면 내 할 일이 그 사람 드라이브로 갈 수 있어서 꼭 묻는다
    else if (confirm("이 기기를 노트북의 데일리 플래너와 연동할까요?\n\n내 노트북 화면의 QR을 직접 찍은 것이 아니면 취소하세요.")) localStorage.setItem(LINK, JSON.stringify({ id: c[0], secret: c[1], refresh: c[2] }));
  }
  document.querySelector("#quickInput").placeholder = "할 일 적기";
  document.querySelector("#search").placeholder = "검색";
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
