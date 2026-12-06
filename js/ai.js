/**
 * AI 生成：调用 Cloudflare Worker 中转（智谱 GLM），前端不持有任何密钥。
 * 接口：POST {input} → {markdown, model}
 */
import { AI_ENDPOINT, AI_TIMEOUT_MS } from './config.js';

export { AI_ENDPOINT };

const NETWORK_MSG = 'AI 服务连接超时，可能是网络原因，请稍后重试';

/** @returns {Promise<string>} Markdown 大纲 */
export async function generateOutline(input) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS);
  let r;
  let d;
  try {
    r = await fetch(AI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input }),
      signal: ctrl.signal,
    });
    d = await r.json().catch((e) => {
      if (e && e.name === 'AbortError') throw e;
      return {};
    });
  } catch (e) {
    // 超时（AbortError）或网络失败（TypeError: Failed to fetch）
    throw new Error(NETWORK_MSG);
  } finally {
    clearTimeout(timer);
  }
  if (!r.ok || !d.markdown) throw new Error(d.error || 'AI 生成失败，请稍后再试');
  return d.markdown;
}
