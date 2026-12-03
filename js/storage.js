// 本地存储：多篇导图（最多 20 篇）+ 当前文档 + 主题
const DOCS_KEY = 'mms.docs.v1';
const CURRENT_KEY = 'mms.current.v1';
const THEME_KEY = 'mms.theme.v1';
export const MAX_DOCS = 20;

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // 无痕模式或空间已满
    return false;
  }
}

/** 从大纲中取标题：第一个 Markdown 标题，否则第一行非空文本 */
export function deriveTitle(content) {
  const lines = String(content || '').split('\n');
  for (const line of lines) {
    const m = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (m) return m[1].trim().slice(0, 60);
  }
  for (const line of lines) {
    const t = line.replace(/^\s*([-*+]|\d+\.)\s+/, '').trim();
    if (t) return t.slice(0, 60);
  }
  return '未命名导图';
}

export function displayTitle(doc) {
  return (doc && (doc.customTitle || deriveTitle(doc.content))) || '未命名导图';
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/** 按最近修改时间倒序 */
export function listDocs() {
  const docs = readJSON(DOCS_KEY, []);
  return Array.isArray(docs) ? docs.sort((a, b) => b.updatedAt - a.updatedAt) : [];
}

export function getDoc(id) {
  return listDocs().find((d) => d.id === id) || null;
}

/**
 * 新建文档。超出 20 篇时移除最早修改的一篇（不会移除 keepId）。
 * @returns {{doc: object, evicted: object|null, persisted: boolean}}
 */
export function createDoc(content, keepId = null) {
  const docs = listDocs();
  let evicted = null;
  while (docs.length >= MAX_DOCS) {
    let idx = docs.length - 1;
    if (docs[idx].id === keepId && idx > 0) idx -= 1;
    evicted = docs.splice(idx, 1)[0];
  }
  const now = Date.now();
  const doc = { id: uid(), content, customTitle: '', createdAt: now, updatedAt: now };
  docs.unshift(doc);
  const persisted = writeJSON(DOCS_KEY, docs);
  return { doc, evicted, persisted };
}

export function saveDoc(id, content) {
  const docs = listDocs();
  const doc = docs.find((d) => d.id === id);
  if (!doc) return false;
  if (doc.content === content) return true;
  doc.content = content;
  doc.updatedAt = Date.now();
  return writeJSON(DOCS_KEY, docs);
}

export function renameDoc(id, title) {
  const docs = listDocs();
  const doc = docs.find((d) => d.id === id);
  if (!doc) return false;
  doc.customTitle = String(title || '').trim().slice(0, 60);
  return writeJSON(DOCS_KEY, docs);
}

export function deleteDoc(id) {
  return writeJSON(DOCS_KEY, listDocs().filter((d) => d.id !== id));
}

export function getCurrentId() {
  try { return localStorage.getItem(CURRENT_KEY); } catch { return null; }
}

export function setCurrentId(id) {
  try { localStorage.setItem(CURRENT_KEY, id); } catch { /* 忽略 */ }
}

export function getTheme() {
  try { return localStorage.getItem(THEME_KEY); } catch { return null; }
}

export function setTheme(theme) {
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* 忽略 */ }
}
