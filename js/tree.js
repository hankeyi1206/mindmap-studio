// 树结构 ⇄ Markdown 互转
// 树节点：{ id, text, children: [] }（id 只在运行时使用，不写入 Markdown）
// Markdown 约定：# 中心主题；## 一级分支；- 列表（缩进 2 空格）为更深层级。
// 兼容旧文档与 AI 输出：任意级别标题、* + 1. 列表、普通段落行、```代码围栏、YAML front matter。

let seq = 0;
export const newId = () => `n${(seq += 1).toString(36)}`;

export function makeNode(text = '', children = []) {
  return { id: newId(), text, children };
}

const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const LIST = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/;

function indentWidth(ws) {
  let w = 0;
  for (const ch of ws) w += ch === '\t' ? 4 : 1;
  return w;
}

/**
 * Markdown → 树。空内容返回 null。
 * @param {string} markdown
 * @returns {{id:string,text:string,children:Array}|null}
 */
export function parseMarkdown(markdown) {
  let lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');

  // front matter
  if (lines[0] && lines[0].trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end > 0) lines = lines.slice(end + 1);
  }

  const virtual = { id: newId(), text: '', children: [], rank: -1 };
  const stack = [virtual];
  let inFence = false;

  for (const raw of lines) {
    if (/^\s*(```|~~~)/.test(raw)) {
      // AI 有时把整个大纲包在 ```markdown 里：围栏行本身跳过，内容照常解析
      inFence = !inFence;
      continue;
    }
    if (!raw.trim()) continue;
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(raw)) continue; // 分隔线

    let rank;
    let text;
    const h = raw.match(HEADING);
    const l = h ? null : raw.match(LIST);
    if (h) {
      rank = h[1].length;
      text = h[2];
    } else if (l) {
      rank = 100 + indentWidth(l[1]);
      text = l[2];
    } else {
      const m = raw.match(/^(\s*)(.*)$/);
      rank = 100 + indentWidth(m[1]);
      text = m[2].replace(/^>\s?/, '');
    }
    text = text.trim();
    if (!text) continue;

    while (stack.length > 1 && stack[stack.length - 1].rank >= rank) stack.pop();
    const node = { id: newId(), text, children: [], rank };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }
  void inFence;

  const strip = (n) => ({ id: n.id, text: n.text, children: n.children.map(strip) });
  if (!virtual.children.length) return null;
  if (virtual.children.length === 1) return strip(virtual.children[0]);
  return strip({ ...virtual, text: '中心主题' });
}

const clean = (t) => String(t || '').replace(/\s*\n\s*/g, ' ').trim();

/** 树 → Markdown（空文字的节点连同子树一起略过） */
export function toMarkdown(root) {
  if (!root || !clean(root.text)) return '';
  const out = [`# ${clean(root.text)}`];
  for (const branch of root.children || []) {
    const t = clean(branch.text);
    if (!t) continue;
    out.push('', `## ${t}`);
    const walk = (node, depth) => {
      for (const c of node.children || []) {
        const ct = clean(c.text);
        if (!ct) continue;
        out.push(`${'  '.repeat(depth)}- ${ct}`);
        walk(c, depth + 1);
      }
    };
    walk(branch, 0);
  }
  return `${out.join('\n')}\n`;
}

export function cloneTree(node) {
  if (!node) return null;
  return { id: node.id, text: node.text, children: node.children.map(cloneTree) };
}

/** 找节点及其父节点 */
export function findNode(root, id, parent = null) {
  if (!root) return null;
  if (root.id === id) return { node: root, parent };
  for (const c of root.children) {
    const r = findNode(c, id, root);
    if (r) return r;
  }
  return null;
}

export function countNodes(root) {
  if (!root) return 0;
  return 1 + root.children.reduce((s, c) => s + countNodes(c), 0);
}

/** 显示用：去掉常见的行内 Markdown 标记 */
export function displayText(text) {
  return String(text || '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^*])\*(?!\s)([^*]+?)\*/g, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}
