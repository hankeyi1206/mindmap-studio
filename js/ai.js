/**
 * AI 生成：调用 Cloudflare Worker 中转（智谱 GLM），前端不持有任何密钥。
 * 接口：POST {input} → {markdown, model}
 */
import { AI_ENDPOINT, AI_ENDPOINTS, AI_TIMEOUT_MS } from './config.js';

export { AI_ENDPOINT };

const NETWORK_MSG = 'AI 服务连接超时，可能是网络原因，请稍后重试';

/** @returns {Promise<string>} Markdown 大纲 */
export async function generateOutline(input) {
  let lastErr = new Error(NETWORK_MSG);
  for (const url of AI_ENDPOINTS) {
    try { return await tryEndpoint(url, input); }
    catch (e) { lastErr = e; if (!e.network) throw e; } // 只有网络失败才换下一个
  }
  throw lastErr;
}

async function tryEndpoint(url, input) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS);
  let r;
  let d;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input }),
      signal: ctrl.signal,
    });
    d = await r.json().catch(() => ({}));
  } catch (e) {
    const err = new Error(NETWORK_MSG); err.network = true; throw err;
  } finally {
    clearTimeout(timer);
  }
  if (r.status === 404 || r.status >= 520) { const err = new Error(NETWORK_MSG); err.network = true; throw err; }
  if (!r.ok || !d.markdown) throw new Error(d.error || 'AI 生成失败，请稍后再试');
  return d.markdown;
}
