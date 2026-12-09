// 網站登入密碼保護（Netlify Edge Function，在伺服器端驗證，所有檔案都需密碼）
// 只存密碼的 SHA-256 雜湊值，不存明碼。帳號為 USERNAME（不分大小寫）。更換密碼：把新密碼的 SHA-256 填入 PASSWORD_SHA256。
const USERNAME = "cshs";
const PASSWORD_SHA256 = "1a9e15fdaf44a695e2639ed1c26053de1e9f1710c45ab3d483dd1225000672f0";

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default async (request, context) => {
  const auth = request.headers.get("authorization") || "";
  if (auth.startsWith("Basic ")) {
    try {
      const bin = atob(auth.slice(6));
      const decoded = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      const i = decoded.indexOf(":");
      const user = decoded.slice(0, i).trim();
      const password = decoded.slice(i + 1);
      if (i > 0 && user.toLowerCase() === USERNAME && (await sha256Hex(password)) === PASSWORD_SHA256) return context.next();
    } catch (_) { /* 格式錯誤視同未登入 */ }
  }
  return new Response("臺中市立清水高中大事紀整理平台：需要密碼才能使用。", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="CSHS Dashiji", charset="UTF-8"',
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
};

export const config = { path: "/*" };
