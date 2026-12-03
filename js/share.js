// 分享：把大纲压缩进 URL hash（#md=...），打开链接时读取
// 优先使用 lz-string；若 CDN 未加载，回退为 base64(UTF-8)（#b64=...）

const LZ = () => window.LZString;

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeHash(markdown) {
  if (LZ()) return `md=${LZ().compressToEncodedURIComponent(markdown)}`;
  return `b64=${toBase64Url(markdown)}`;
}

/** 从 location.hash 读取大纲；没有或解析失败返回 null */
export function readHash(hash = location.hash) {
  const h = String(hash || '').replace(/^#/, '');
  if (!h) return null;
  try {
    if (h.startsWith('md=') && LZ()) {
      const out = LZ().decompressFromEncodedURIComponent(h.slice(3));
      return out || null;
    }
    if (h.startsWith('b64=')) return fromBase64Url(h.slice(4));
  } catch {
    /* 链接损坏 */
  }
  return null;
}

export function clearHash() {
  history.replaceState(null, '', location.pathname + location.search);
}

export function buildShareUrl(markdown) {
  return `${location.origin}${location.pathname}#${encodeHash(markdown)}`;
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 回退 */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
