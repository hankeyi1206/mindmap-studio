// 全局配置。AI 接口按顺序尝试：先走 Vercel（mindmap.j3.ink，国内较稳），连不上再走 Cloudflare。
const onVercel = location.hostname === 'mindmap.j3.ink' || location.hostname.endsWith('.vercel.app');
export const AI_ENDPOINTS = onVercel
  ? ['/api/ai', 'https://ai.mindmap.us.ci/']
  : ['https://mindmap.j3.ink/api/ai', 'https://ai.mindmap.us.ci/'];
export const AI_ENDPOINT = AI_ENDPOINTS[0];

/** AI 请求超时（毫秒） */
export const AI_TIMEOUT_MS = 25000;
