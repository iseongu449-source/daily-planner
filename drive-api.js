// 내 구글 드라이브의 앱 전용 공간(appDataFolder)에 있는 planner.json 하나를 읽고 쓴다.
// 노트북(메인 프로세스)과 폰(웹)이 같이 쓴다. creds() → { id, secret, refresh }, revoked: 로그인이 풀렸을 때 부른다.
(() => {
  const FILES = "https://www.googleapis.com/drive/v3/files", UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
  function makeDrive(creds, revoked) {
    let token = null, id = "";
    const get = async (url, o) => { try { return await fetch(url, { ...o, signal: AbortSignal.timeout(20000) }); } catch { throw new Error("구글 드라이브에 연결하지 못했어요. 인터넷을 확인하세요"); } };

    async function bearer() {
      const c = creds();
      if (!c?.refresh) throw new Error("연동되어 있지 않아요");
      if (token?.from === c.refresh && token.exp > Date.now() + 60000) return token.value;
      const r = await get("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: c.refresh, grant_type: "refresh_token" }) });
      const j = await r.json().catch(() => ({}));
      if (j.error === "invalid_grant") { if (creds()?.refresh === c.refresh) revoked(); throw new Error("구글 연동이 풀렸어요. 노트북에서 다시 연동하세요"); }
      if (!r.ok || !j.access_token) throw new Error(`구글 로그인 오류 ${r.status}`);
      token = { from: c.refresh, value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
      return token.value;
    }
    async function api(url, o = {}, retry = true) {
      const r = await get(url, { ...o, headers: { ...o.headers, authorization: `Bearer ${await bearer()}` } });
      if (r.ok) return r;
      if (r.status === 401 && retry) { token = null; return api(url, o, false); }
      const why = JSON.stringify(await r.json().catch(() => ({})));
      if (/accessNotConfigured|SERVICE_DISABLED/.test(why)) throw new Error("구글 클라우드 콘솔에서 Google Drive API를 켜 주세요");
      throw Object.assign(new Error(`구글 드라이브 오류 ${r.status}`), { status: r.status });
    }

    // 지난번에 본 판(seen)과 같으면 내용은 받지 않는다. 파일이 아직 없으면 items 는 빈 것
    async function read(seen) {
      const q = new URLSearchParams({ spaces: "appDataFolder", q: "name = 'planner.json'", orderBy: "createdTime", fields: "files(id,version)" });
      const f = (await (await api(`${FILES}?${q}`)).json()).files?.[0]; // 두 기기가 동시에 처음 만들었으면 먼저 만든 것을 같이 쓴다
      id = f?.id || "";
      if (!f) return { rev: "", items: {} };
      if (seen && seen === f.version) return { rev: f.version };
      const j = await (await api(`${FILES}/${encodeURIComponent(id)}?alt=media`)).json().catch(() => null);
      if (j?.v !== 1 || !j.items || typeof j.items !== "object") throw new Error("드라이브의 플래너 파일을 읽지 못했어요");
      return { rev: f.version, items: j.items };
    }
    // read 다음에 부른다. 새 판 번호를 돌려준다
    async function write(items) {
      const data = JSON.stringify({ v: 1, items }), json = "application/json; charset=UTF-8";
      let r;
      if (id) r = await api(`${UPLOAD}/${encodeURIComponent(id)}?uploadType=media&fields=id,version`, { method: "PATCH", headers: { "content-type": json }, body: data });
      else {
        const cut = "planner" + crypto.randomUUID(), meta = JSON.stringify({ name: "planner.json", parents: ["appDataFolder"] });
        r = await api(`${UPLOAD}?uploadType=multipart&fields=id,version`, {
          method: "POST", headers: { "content-type": `multipart/related; boundary=${cut}` },
          body: `--${cut}\r\ncontent-type: ${json}\r\n\r\n${meta}\r\n--${cut}\r\ncontent-type: ${json}\r\n\r\n${data}\r\n--${cut}--`,
        });
      }
      const j = await r.json();
      id = j.id;
      return j.version;
    }
    return { read, write };
  }
  if (typeof module !== "undefined") module.exports = makeDrive; else window.makeDrive = makeDrive;
})();
