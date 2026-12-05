/**
 * AI 生成：调用 Cloudflare Worker 中转（智谱 GLM），前端不持有任何密钥。
 * Worker 先用 GLM-5.3-Flash，失败或额度用完自动切换 GLM-4.7-Flash。
 */
export const AI_ENDPOINT = 'https://mindmap-ai.hankeyi2012.workers.dev/';

/** @returns {Promise<string>} Markdown 大纲 */
export async function generateOutline(input) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(AI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input }),
      signal: ctrl.signal,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.markdown) throw new Error(d.error || 'AI 生成失败，请稍后再试');
    return d.markdown;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('生成超时，请稍后再试');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
