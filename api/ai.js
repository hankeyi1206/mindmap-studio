// Vercel 中转：国内用户访问 mindmap.j3.ink/api/ai，这里再转给 Cloudflare Worker（服务器之间不受墙影响）
const UPSTREAM = 'https://mindmap-ai.hankeyi2012.workers.dev/';
const ALLOWED = ['https://mindmap.j3.ink', 'https://hankeyi1206.github.io', 'https://mindmap.us.ci', 'http://localhost:8080'];

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  res.setHeader('Access-Control-Allow-Origin', ALLOWED.includes(origin) ? origin : ALLOWED[0]);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: '只支持 POST' });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
  try {
    const r = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://mindmap.j3.ink', 'X-Proxy-Key': process.env.PROXY_KEY || '', 'X-Client-IP': ip },
      body,
    });
    const text = await r.text();
    res.status(r.status).setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(text);
  } catch (e) {
    return res.status(502).json({ error: 'AI 暂时连不上，请稍后再试' });
  }
}
