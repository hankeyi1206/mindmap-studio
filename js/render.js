// 可视化导图编辑器：自绘 SVG（从左到右水平树），节点为圆角胶囊，平滑贝塞尔连线。
// - 每个节点右侧有圆形「＋」：点一下新增子分支并进入输入
// - 点节点选中（出现小工具栏），再点一次/双击编辑文字
// - 单指拖动平移、双指/滚轮缩放、适应屏幕；增删节点有过渡动画；撤销/重做
// 导出用 exportSVGString() 从布局重新生成独立 SVG（浅色、无编辑控件）。

import { makeNode, cloneTree, findNode, displayText } from './tree.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
export const FONT_STACK = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro", "PingFang SC", "Helvetica Neue", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

// 苹果系统色（浅色 / 深色）
const PALETTE = {
  light: ['#007AFF', '#FF9500', '#34C759', '#AF52DE', '#FF2D55', '#30B0C7', '#5856D6', '#A2845E'],
  dark: ['#0A84FF', '#FF9F0A', '#30D158', '#BF5AF2', '#FF375F', '#40C8E0', '#5E5CE6', '#AC8E68'],
};
const THEME = {
  light: { accent: '#007AFF', label: '#1C1C1E', placeholder: '#AEAEB2', card: '#FFFFFF', rootText: '#FFFFFF', addFill: '#FFFFFF' },
  dark: { accent: '#0A84FF', label: '#F2F2F7', placeholder: '#636366', card: '#1C1C1E', rootText: '#FFFFFF', addFill: '#2C2C2E' },
};

const STYLE = [
  { fs: 18, fw: 600, padX: 22, padY: 12, maxW: 260 },
  { fs: 15, fw: 600, padX: 16, padY: 9, maxW: 220 },
  { fs: 14, fw: 400, padX: 13, padY: 7, maxW: 220 },
];
const H_GAP = 60;
const V_GAP = [0, 22, 12];
const ADD_OFFSET = 17; // ＋ 按钮中心距节点右边缘
const MIN_K = 0.15;
const MAX_K = 3;
const ANIM_MS = 240;

const styleFor = (depth) => STYLE[Math.min(depth, 2)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => 1 - (1 - t) ** 3;

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function el(tag, attrs = {}, parent = null) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

const escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

/* ---------------- 文字测量与换行 ---------------- */
const measureCtx = document.createElement('canvas').getContext('2d');
const widthCache = new Map();
function textWidth(text, fs, fw) {
  const key = `${fw}|${fs}|${text}`;
  let w = widthCache.get(key);
  if (w === undefined) {
    measureCtx.font = `${fw} ${fs}px ${FONT_STACK}`;
    w = measureCtx.measureText(text).width;
    if (widthCache.size > 5000) widthCache.clear();
    widthCache.set(key, w);
  }
  return w;
}

function wrapText(text, fs, fw, maxW) {
  const lines = [];
  let line = '';
  for (const ch of Array.from(text)) {
    const next = line + ch;
    if (line && textWidth(next, fs, fw) > maxW) {
      // 英文尽量在空格处断行
      const sp = line.lastIndexOf(' ');
      if (/\S/.test(ch) && /[A-Za-z0-9]$/.test(line) && sp > 0) {
        lines.push(line.slice(0, sp));
        line = line.slice(sp + 1) + ch;
      } else {
        lines.push(line.trimEnd());
        line = ch === ' ' ? '' : ch;
      }
    } else {
      line = next;
    }
  }
  lines.push(line);
  return lines;
}

/* ---------------- 布局 ---------------- */
/**
 * @returns {{nodes: Map<string, object>, order: object[], bounds: {x1,y1,x2,y2}}}
 */
export function computeLayout(root) {
  const nodes = new Map();
  const order = [];
  if (!root) return { nodes, order, bounds: { x1: 0, y1: 0, x2: 0, y2: 0 } };

  const measure = (node, depth, parent, branch) => {
    const st = styleFor(depth);
    const shown = displayText(node.text);
    const empty = !shown;
    const lines = wrapText(empty ? '输入文字' : shown, st.fs, st.fw, st.maxW);
    const lineH = Math.round(st.fs * 1.38);
    const tw = Math.max(...lines.map((l) => textWidth(l, st.fs, st.fw)));
    const w = Math.ceil(Math.max(tw + st.padX * 2, depth === 0 ? 96 : 56));
    const h = Math.ceil(lines.length * lineH + st.padY * 2);
    const info = {
      id: node.id, node, depth, parent: parent ? parent.id : null, branch, lines, lineH, empty,
      w, h, x: 0, y: 0, st, sub: 0, kids: [],
    };
    nodes.set(node.id, info);
    order.push(info);
    node.children.forEach((c, i) => {
      const ci = measure(c, depth + 1, node, depth === 0 ? i : branch);
      info.kids.push(ci);
    });
    const gap = V_GAP[Math.min(depth + 1, 2)];
    const block = info.kids.reduce((s, k) => s + k.sub, 0) + gap * Math.max(0, info.kids.length - 1);
    info.sub = Math.max(h, block);
    info.block = block;
    info.gap = gap;
    return info;
  };

  const place = (info, x, top) => {
    info.x = x;
    info.y = top + info.sub / 2 - info.h / 2;
    let t = top + (info.sub - info.block) / 2;
    for (const k of info.kids) {
      place(k, x + info.w + H_GAP, t);
      t += k.sub + info.gap;
    }
  };

  const r = measure(root, 0, null, -1);
  place(r, 0, -r.sub / 2);

  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const n of order) {
    x1 = Math.min(x1, n.x); y1 = Math.min(y1, n.y);
    x2 = Math.max(x2, n.x + n.w); y2 = Math.max(y2, n.y + n.h);
  }
  return { nodes, order, bounds: { x1, y1, x2, y2 } };
}

function linkPath(px, py, cx, cy) {
  const mx = (px + cx) / 2;
  return `M${px.toFixed(1)},${py.toFixed(1)} C${mx.toFixed(1)},${py.toFixed(1)} ${mx.toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${cy.toFixed(1)}`;
}

function nodeColors(info, themeName) {
  const pal = PALETTE[themeName];
  const th = THEME[themeName];
  if (info.depth === 0) return { fill: th.accent, stroke: 'none', sw: 0, text: th.rootText, color: th.accent };
  const color = pal[info.branch % pal.length];
  if (info.depth === 1) {
    return { fill: themeName === 'dark' ? hexA(color, 0.24) : hexA(color, 0.13), stroke: color, sw: 1.5, text: th.label, color };
  }
  return { fill: th.card, stroke: hexA(color, themeName === 'dark' ? 0.6 : 0.45), sw: 1.2, text: th.label, color };
}

const radiusOf = (info) => (info.lines.length === 1 ? info.h / 2 : 14);

/* ---------------- 独立 SVG（导出用） ---------------- */
export function exportSVGString(root, { themeName = 'light', background = '#FFFFFF', padding = 32 } = {}) {
  const layout = computeLayout(root);
  if (!layout.order.length) throw new Error('导图是空的，先添加一些内容再导出');
  const { x1, y1, x2, y2 } = layout.bounds;
  const x = Math.floor(x1 - padding);
  const y = Math.floor(y1 - padding);
  const width = Math.ceil(x2 - x1 + padding * 2);
  const height = Math.ceil(y2 - y1 + padding * 2);
  const out = [];
  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(`<svg xmlns="${SVG_NS}" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" font-family="${escXml(FONT_STACK)}">`);
  if (background) out.push(`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${background}"/>`);
  out.push('<g fill="none" stroke-linecap="round">');
  for (const n of layout.order) {
    if (!n.parent) continue;
    const p = layout.nodes.get(n.parent);
    const c = nodeColors(n, themeName);
    out.push(`<path d="${linkPath(p.x + p.w, p.y + p.h / 2, n.x, n.y + n.h / 2)}" stroke="${c.color}" stroke-width="${n.depth === 1 ? 2.6 : 2}" stroke-opacity="0.75"/>`);
  }
  out.push('</g>');
  for (const n of layout.order) {
    const c = nodeColors(n, themeName);
    out.push(`<g transform="translate(${n.x.toFixed(1)},${n.y.toFixed(1)})">`);
    out.push(`<rect width="${n.w}" height="${n.h}" rx="${radiusOf(n)}" fill="${c.fill}"${c.sw ? ` stroke="${c.stroke}" stroke-width="${c.sw}"` : ''}/>`);
    out.push(`<text text-anchor="middle" dominant-baseline="central" font-size="${n.st.fs}" font-weight="${n.st.fw}" fill="${c.text}">`);
    n.lines.forEach((line, i) => {
      out.push(`<tspan x="${n.w / 2}" y="${(n.st.padY + n.lineH * (i + 0.5)).toFixed(1)}">${escXml(line)}</tspan>`);
    });
    out.push('</text></g>');
  }
  out.push('</svg>');
  return { xml: out.join('\n'), width, height };
}

/* ---------------- 编辑器视图 ---------------- */
/**
 * @param {HTMLElement} canvas 容器（相对定位）
 * @param {{onChange?:(root:object|null)=>void, onNotice?:(msg:string)=>void, onHistory?:(s:{undo:boolean,redo:boolean})=>void}} opts
 */
export function createMindMap(canvas, opts = {}) {
  const svg = el('svg', { class: 'mm-svg', role: 'img', 'aria-label': '思维导图' });
  svg.style.fontFamily = FONT_STACK;
  const viewport = el('g', { class: 'mm-viewport' }, svg);
  const linkLayer = el('g', { class: 'mm-links', fill: 'none', 'stroke-linecap': 'round' }, viewport);
  const nodeLayer = el('g', { class: 'mm-nodes' }, viewport);
  canvas.appendChild(svg);

  // 空白导图：中央的大加号
  const emptyAdd = document.createElement('button');
  emptyAdd.type = 'button';
  emptyAdd.className = 'mm-empty';
  emptyAdd.innerHTML = '<span class="mm-empty-plus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></span><span class="mm-empty-label">点击添加中心主题</span>';
  canvas.appendChild(emptyAdd);

  // 选中节点的小工具栏
  const toolbar = document.createElement('div');
  toolbar.className = 'mm-toolbar';
  toolbar.hidden = true;
  toolbar.innerHTML = `
    <button type="button" data-act="child" aria-label="添加子分支"><svg class="icon"><use href="#i-child"/></svg><span>子分支</span></button>
    <button type="button" data-act="sibling" aria-label="添加同级"><svg class="icon"><use href="#i-sibling"/></svg><span>同级</span></button>
    <button type="button" data-act="edit" aria-label="编辑文字"><svg class="icon"><use href="#i-pencil"/></svg><span>编辑</span></button>
    <button type="button" data-act="delete" class="danger" aria-label="删除"><svg class="icon"><use href="#i-trash"/></svg><span>删除</span></button>`;
  canvas.appendChild(toolbar);

  // 行内输入框
  const input = document.createElement('textarea');
  input.className = 'mm-input';
  input.rows = 1;
  input.hidden = true;
  input.setAttribute('enterkeyhint', 'done');
  input.setAttribute('aria-label', '节点文字');
  input.placeholder = '输入文字';
  canvas.appendChild(input);

  let root = null;
  let layout = computeLayout(null);
  let selectedId = null;
  let editing = null; // { id, original, isNew }
  const view = { k: 1, tx: 0, ty: 0 };
  const shown = new Map(); // id → {x, y}（当前显示位置，用于动画）
  const nodeEls = new Map(); // id → {g, bg, ring, text, add, sig}
  const linkEls = new Map(); // child id → path
  let anim = 0;
  let viewAnim = 0;
  let pendingFit = false;
  const undoStack = [];
  const redoStack = [];

  const themeName = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const size = () => ({ w: canvas.clientWidth, h: canvas.clientHeight });

  /* ---------- 历史 ---------- */
  function emitHistory() { opts.onHistory?.({ undo: undoStack.length > 0, redo: redoStack.length > 0 }); }
  function record() {
    undoStack.push(cloneTree(root));
    if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0;
    emitHistory();
  }
  function changed() { opts.onChange?.(root); }

  /* ---------- 视口 ---------- */
  function applyView() {
    viewport.setAttribute('transform', `translate(${view.tx.toFixed(2)},${view.ty.toFixed(2)}) scale(${view.k.toFixed(4)})`);
    positionOverlays();
  }

  function animateView(target, ms = 260) {
    cancelAnimationFrame(viewAnim);
    const from = { ...view };
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = ease(t);
      view.k = from.k + (target.k - from.k) * e;
      view.tx = from.tx + (target.tx - from.tx) * e;
      view.ty = from.ty + (target.ty - from.ty) * e;
      applyView();
      if (t < 1) viewAnim = requestAnimationFrame(step);
    };
    viewAnim = requestAnimationFrame(step);
  }

  function fit({ animate = true } = {}) {
    const { w, h } = size();
    if (!w || !h) { pendingFit = true; return; }
    pendingFit = false;
    if (!layout.order.length) {
      const t = { k: 1, tx: w / 2, ty: h / 2 };
      if (animate) animateView(t); else { Object.assign(view, t); applyView(); }
      return;
    }
    const { x1, y1, x2, y2 } = layout.bounds;
    const pad = w < 600 ? 24 : 56;
    const bw = x2 - x1 + ADD_OFFSET + 16;
    const bh = y2 - y1;
    const k = clamp(Math.min((w - pad * 2) / bw, (h - pad * 2) / bh, 1.15), MIN_K, MAX_K);
    const t = { k, tx: (w - bw * k) / 2 - x1 * k, ty: (h - bh * k) / 2 - y1 * k };
    if (animate) animateView(t); else { Object.assign(view, t); applyView(); }
  }

  function zoomAt(factor, cx, cy, animate = false) {
    const k = clamp(view.k * factor, MIN_K, MAX_K);
    const f = k / view.k;
    const t = { k, tx: cx - (cx - view.tx) * f, ty: cy - (cy - view.ty) * f };
    if (animate) animateView(t, 180); else { cancelAnimationFrame(viewAnim); Object.assign(view, t); applyView(); }
  }

  /** 把节点平移进可视区（不缩放）。top/bottom 为额外留白比例 */
  function ensureVisible(id, { animate = true } = {}) {
    const n = layout.nodes.get(id);
    const { w, h } = size();
    if (!n || !w || !h) return;
    const m = 24;
    const sx1 = n.x * view.k + view.tx;
    const sx2 = (n.x + n.w + ADD_OFFSET + 14) * view.k + view.tx;
    const sy1 = n.y * view.k + view.ty - 56; // 给工具栏留位置
    const sy2 = (n.y + n.h) * view.k + view.ty;
    let dx = 0, dy = 0;
    if (sx2 > w - m) dx = w - m - sx2;
    if (sx1 + dx < m) dx = m - sx1;
    if (sy2 > h - m) dy = h - m - sy2;
    if (sy1 + dy < m) dy = m - sy1;
    if (!dx && !dy) return;
    const t = { k: view.k, tx: view.tx + dx, ty: view.ty + dy };
    if (animate) animateView(t, 220); else { Object.assign(view, t); applyView(); }
  }

  /* ---------- 绘制 ---------- */
  function drawNodeContent(info, ref) {
    const th = themeName();
    const c = nodeColors(info, th);
    const sel = info.id === selectedId;
    const sig = [info.node.text, info.w, info.h, info.depth, info.branch, th, sel, info.lines.join('\n')].join('|');
    if (ref.sig === sig) return;
    ref.sig = sig;
    const r = radiusOf(info);
    ref.bg.setAttribute('width', info.w);
    ref.bg.setAttribute('height', info.h);
    ref.bg.setAttribute('rx', r);
    ref.bg.setAttribute('fill', c.fill);
    if (c.sw) { ref.bg.setAttribute('stroke', c.stroke); ref.bg.setAttribute('stroke-width', c.sw); }
    else { ref.bg.removeAttribute('stroke'); ref.bg.removeAttribute('stroke-width'); }

    ref.ring.setAttribute('x', -4); ref.ring.setAttribute('y', -4);
    ref.ring.setAttribute('width', info.w + 8); ref.ring.setAttribute('height', info.h + 8);
    ref.ring.setAttribute('rx', r + 4);
    ref.ring.setAttribute('stroke', THEME[th].accent);
    ref.ring.style.display = sel ? '' : 'none';

    ref.text.replaceChildren();
    ref.text.setAttribute('font-size', info.st.fs);
    ref.text.setAttribute('font-weight', info.st.fw);
    ref.text.setAttribute('fill', info.empty ? (info.depth === 0 ? 'rgba(255,255,255,.7)' : THEME[th].placeholder) : c.text);
    info.lines.forEach((line, i) => {
      const ts = el('tspan', { x: info.w / 2, y: (info.st.padY + info.lineH * (i + 0.5)).toFixed(1) }, ref.text);
      ts.textContent = line;
    });

    // ＋ 按钮
    ref.add.setAttribute('transform', `translate(${info.w + ADD_OFFSET},${info.h / 2})`);
    ref.addBg.setAttribute('fill', sel ? c.color : THEME[th].addFill);
    ref.addBg.setAttribute('stroke', c.color);
    ref.addPlus.setAttribute('stroke', sel ? '#FFFFFF' : c.color);
  }

  function createNodeEl(id) {
    const g = el('g', { class: 'mm-node', 'data-id': id });
    const ring = el('rect', { class: 'mm-ring', fill: 'none', 'stroke-width': 2.5 }, g);
    const bg = el('rect', { class: 'mm-bg' }, g);
    const text = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'mm-text' }, g);
    const add = el('g', { class: 'mm-add', 'data-id': id, role: 'button', 'aria-label': '添加子分支' }, g);
    el('circle', { r: 21, fill: 'transparent', class: 'mm-add-hit' }, add);
    const addBg = el('circle', { r: 11, 'stroke-width': 1.5 }, add);
    const addPlus = el('path', { d: 'M-5,0H5M0,-5V5', 'stroke-width': 2, 'stroke-linecap': 'round', fill: 'none' }, add);
    nodeLayer.appendChild(g);
    return { g, bg, ring, text, add, addBg, addPlus, sig: '' };
  }

  function frame(t, from, born) {
    const e = ease(t);
    const pos = new Map();
    for (const n of layout.order) {
      const f = from.get(n.id) || { x: n.x, y: n.y };
      const p = { x: f.x + (n.x - f.x) * e, y: f.y + (n.y - f.y) * e };
      pos.set(n.id, p);
      const ref = nodeEls.get(n.id);
      ref.g.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)})`);
      if (born.has(n.id)) ref.g.style.opacity = String(e);
    }
    for (const n of layout.order) {
      if (!n.parent) continue;
      const pi = layout.nodes.get(n.parent);
      const pp = pos.get(n.parent);
      const cp = pos.get(n.id);
      linkEls.get(n.id).setAttribute('d', linkPath(pp.x + pi.w, pp.y + pi.h / 2, cp.x, cp.y + n.h / 2));
    }
    for (const [id, p] of pos) shown.set(id, p);
    positionOverlays();
  }

  function render({ animate = true } = {}) {
    cancelAnimationFrame(anim);
    // 上一次动画被打断时，新节点可能停在半透明状态
    for (const ref of nodeEls.values()) ref.g.style.opacity = '';
    layout = computeLayout(root);
    const th = themeName();
    emptyAdd.hidden = Boolean(root);
    canvas.classList.toggle('is-empty', !root);

    // 删除已不存在的
    for (const [id, ref] of nodeEls) {
      if (!layout.nodes.has(id)) { ref.g.remove(); nodeEls.delete(id); shown.delete(id); }
    }
    for (const [id, p] of linkEls) {
      if (!layout.nodes.has(id) || !layout.nodes.get(id).parent) { p.remove(); linkEls.delete(id); }
    }

    const from = new Map();
    const born = new Set();
    for (const n of layout.order) {
      let ref = nodeEls.get(n.id);
      if (!ref) {
        ref = createNodeEl(n.id);
        nodeEls.set(n.id, ref);
        born.add(n.id);
        // 新节点从父节点右侧长出来
        const ps = n.parent && (shown.get(n.parent) || layout.nodes.get(n.parent));
        const pi = n.parent && layout.nodes.get(n.parent);
        from.set(n.id, ps ? { x: ps.x + pi.w - n.w / 2, y: ps.y + pi.h / 2 - n.h / 2 } : { x: n.x, y: n.y });
      } else {
        from.set(n.id, shown.get(n.id) || { x: n.x, y: n.y });
      }
      drawNodeContent(n, ref);
      if (n.parent && !linkEls.has(n.id)) {
        const p = el('path', { class: 'mm-link' });
        linkLayer.appendChild(p);
        linkEls.set(n.id, p);
      }
      if (n.parent) {
        const c = nodeColors(n, th);
        const p = linkEls.get(n.id);
        p.setAttribute('stroke', c.color);
        p.setAttribute('stroke-width', n.depth === 1 ? 2.6 : 2);
        p.setAttribute('stroke-opacity', 0.75);
      }
    }
    // 保持 DOM 顺序与树一致（便于无障碍阅读）
    for (const n of layout.order) nodeLayer.appendChild(nodeEls.get(n.id).g);

    const moving = animate && layout.order.some((n) => {
      const f = from.get(n.id);
      return born.has(n.id) || Math.abs(f.x - n.x) > 0.5 || Math.abs(f.y - n.y) > 0.5;
    });
    if (!moving) {
      frame(1, from, born);
      born.forEach((id) => { nodeEls.get(id).g.style.opacity = ''; });
      return;
    }
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ANIM_MS);
      frame(t, from, born);
      if (t < 1) anim = requestAnimationFrame(step);
      else born.forEach((id) => { const r = nodeEls.get(id); if (r) r.g.style.opacity = ''; });
    };
    frame(0, from, born);
    anim = requestAnimationFrame(step);
  }

  /* ---------- 浮层（工具栏、输入框） ---------- */
  function screenRect(id) {
    const n = layout.nodes.get(id);
    if (!n) return null;
    const p = shown.get(id) || n;
    return { x: p.x * view.k + view.tx, y: p.y * view.k + view.ty, w: n.w * view.k, h: n.h * view.k, info: n };
  }

  function positionOverlays() {
    // 输入框
    if (editing) {
      const r = screenRect(editing.id);
      if (r) {
        const fs = Math.max(16, r.info.st.fs * view.k);
        const minW = Math.max(r.w, 140);
        input.style.fontSize = `${fs}px`;
        input.style.fontWeight = r.info.st.fw;
        const need = textWidth(input.value || input.placeholder, fs, r.info.st.fw) + 36;
        const { w: cw } = size();
        const width = clamp(Math.max(minW, need), 120, Math.max(160, Math.min(cw - 16, 360)));
        input.style.width = `${width}px`;
        input.style.height = 'auto';
        input.style.height = `${Math.max(r.h, input.scrollHeight)}px`;
        const left = clamp(r.x + r.w / 2 - width / 2, 8, Math.max(8, cw - width - 8));
        input.style.left = `${left}px`;
        input.style.top = `${r.y + r.h / 2 - input.offsetHeight / 2}px`;
      }
    }
    // 工具栏
    if (selectedId && !editing && layout.nodes.has(selectedId)) {
      const r = screenRect(selectedId);
      toolbar.hidden = false;
      const isRoot = r.info.depth === 0;
      toolbar.querySelector('[data-act="sibling"]').disabled = isRoot;
      toolbar.querySelector('[data-act="delete"]').disabled = isRoot;
      const { w: cw, h: ch } = size();
      const tw = toolbar.offsetWidth;
      const tH = toolbar.offsetHeight;
      let top = r.y - tH - 12;
      if (top < 8) top = r.y + r.h + 12;
      top = clamp(top, 8, Math.max(8, ch - tH - 8));
      toolbar.style.left = `${clamp(r.x + r.w / 2 - tw / 2, 8, Math.max(8, cw - tw - 8))}px`;
      toolbar.style.top = `${top}px`;
    } else {
      toolbar.hidden = true;
    }
  }

  /* ---------- 选择与编辑 ---------- */
  function select(id) {
    if (selectedId === id) return;
    selectedId = id;
    render({ animate: false });
  }

  function startEdit(id, { isNew = false } = {}) {
    const found = findNode(root, id);
    if (!found) return;
    if (editing && editing.id !== id) commitEdit();
    selectedId = id;
    editing = { id, original: found.node.text, isNew };
    input.value = found.node.text;
    input.hidden = false;
    canvas.classList.add('is-editing');
    // 必须在用户手势内同步 focus，手机才会弹出键盘
    input.focus({ preventScroll: true });
    render({ animate: false });
    try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* 忽略 */ }
    if (!isNew) input.select();
    positionOverlays();
    setTimeout(() => ensureVisible(id), 60);
  }

  function commitEdit(cancel = false) {
    if (!editing) return;
    const { id, original, isNew } = editing;
    editing = null;
    input.hidden = true;
    canvas.classList.remove('is-editing');
    const found = findNode(root, id);
    if (!found) { render(); return; }
    const value = cancel ? original : input.value.replace(/\s*\n\s*/g, ' ').trim();
    if (!value) {
      if (isNew || !original) {
        // 新建后没输入内容：撤掉这个节点（不留历史）
        if (found.parent) found.parent.children = found.parent.children.filter((c) => c.id !== id);
        else root = null;
        undoStack.pop();
        emitHistory();
        selectedId = found.parent ? found.parent.id : null;
      } else {
        found.node.text = original;
      }
      render();
      changed();
      return;
    }
    found.node.text = value;
    if (value === original && !isNew) {
      // 没改动：撤回编辑前压入的历史
      undoStack.pop();
      emitHistory();
    }
    render();
    changed();
  }

  input.addEventListener('input', () => {
    if (!editing) return;
    const found = findNode(root, editing.id);
    if (!found) return;
    found.node.text = input.value.replace(/\n/g, '');
    render({ animate: false });
  });
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation(); // 不让按键冒泡到全局快捷键
    if (ev.isComposing || ev.keyCode === 229) return; // 中文输入法组字中
    if (ev.key === 'Enter') {
      ev.preventDefault();
      commitEdit();
      return;
    }
    if (ev.key === 'Escape') { ev.preventDefault(); commitEdit(true); return; }
    if (ev.key === 'Tab') {
      ev.preventDefault();
      const id = editing && editing.id;
      commitEdit();
      if (id && findNode(root, id)) addChild(id);
    }
  });
  input.addEventListener('blur', () => { setTimeout(() => { if (editing && document.activeElement !== input) commitEdit(); }, 0); });

  /* ---------- 编辑操作 ---------- */
  function createRoot() {
    if (root) return;
    record();
    root = makeNode('');
    render({ animate: false });
    const { w, h } = size();
    const n = layout.nodes.get(root.id);
    Object.assign(view, { k: 1, tx: w / 2 - n.w / 2, ty: h / 2 - n.h / 2 });
    applyView();
    startEdit(root.id, { isNew: true });
  }

  function addChild(parentId) {
    if (editing) commitEdit();
    const found = findNode(root, parentId);
    if (!found) return;
    record();
    const child = makeNode('');
    found.node.children.push(child);
    selectedId = child.id;
    render();
    startEdit(child.id, { isNew: true });
  }

  function addSibling(id) {
    if (editing) commitEdit();
    const found = findNode(root, id);
    if (!found) return;
    if (!found.parent) { addChild(id); return; }
    record();
    const sib = makeNode('');
    const idx = found.parent.children.findIndex((c) => c.id === id);
    found.parent.children.splice(idx + 1, 0, sib);
    selectedId = sib.id;
    render();
    startEdit(sib.id, { isNew: true });
  }

  function remove(id) {
    if (editing) commitEdit();
    const found = findNode(root, id);
    if (!found || !found.parent) return;
    record();
    const siblings = found.parent.children;
    const idx = siblings.findIndex((c) => c.id === id);
    siblings.splice(idx, 1);
    selectedId = (siblings[idx] || siblings[idx - 1] || found.parent).id;
    render();
    changed();
    if (found.node.children.length) opts.onNotice?.('已删除该分支，可点「撤销」恢复');
  }

  function undo() {
    if (editing) commitEdit();
    if (!undoStack.length) return;
    redoStack.push(cloneTree(root));
    root = undoStack.pop();
    if (selectedId && !findNode(root, selectedId)) selectedId = null;
    emitHistory();
    render();
    changed();
  }

  function redo() {
    if (editing) commitEdit();
    if (!redoStack.length) return;
    undoStack.push(cloneTree(root));
    root = redoStack.pop();
    if (selectedId && !findNode(root, selectedId)) selectedId = null;
    emitHistory();
    render();
    changed();
  }

  toolbar.addEventListener('pointerdown', (ev) => ev.preventDefault()); // 不抢走输入框焦点
  toolbar.addEventListener('click', (ev) => {
    const act = ev.target.closest('button')?.dataset.act;
    if (!act || !selectedId) return;
    if (act === 'child') addChild(selectedId);
    else if (act === 'sibling') addSibling(selectedId);
    else if (act === 'edit') { record(); startEdit(selectedId); }
    else if (act === 'delete') remove(selectedId);
  });
  emptyAdd.addEventListener('click', createRoot);

  /* ---------- 手势：平移、缩放、点按 ---------- */
  const pointers = new Map();
  let gesture = null; // {type:'pan'|'pinch', ...}
  let down = null; // {x, y, target, time, moved}
  let lastTap = { id: null, time: 0 };

  const local = (ev) => {
    const r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };

  svg.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    cancelAnimationFrame(viewAnim);
    const p = local(ev);
    pointers.set(ev.pointerId, p);
    try { svg.setPointerCapture(ev.pointerId); } catch { /* 忽略 */ }
    if (pointers.size === 1) {
      down = { ...p, target: ev.target, moved: false };
      gesture = { type: 'pan', sx: p.x, sy: p.y, tx: view.tx, ty: view.ty };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = {
        type: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: view.k, tx: view.tx, ty: view.ty,
        cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2,
      };
      if (down) down.moved = true;
    }
  });

  svg.addEventListener('pointermove', (ev) => {
    if (!pointers.has(ev.pointerId)) return;
    const p = local(ev);
    pointers.set(ev.pointerId, p);
    if (!gesture) return;
    if (gesture.type === 'pan' && pointers.size === 1) {
      const dx = p.x - gesture.sx, dy = p.y - gesture.sy;
      if (down && !down.moved && Math.hypot(dx, dy) > 6) { down.moved = true; canvas.classList.add('is-panning'); }
      if (down && down.moved) {
        view.tx = gesture.tx + dx; view.ty = gesture.ty + dy;
        applyView();
      }
    } else if (gesture.type === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const k = clamp(gesture.k * (d / gesture.d), MIN_K, MAX_K);
      const f = k / gesture.k;
      view.k = k;
      view.tx = cx - (gesture.cx - gesture.tx) * f;
      view.ty = cy - (gesture.cy - gesture.ty) * f;
      applyView();
    }
  });

  function endPointer(ev) {
    if (!pointers.has(ev.pointerId)) return;
    pointers.delete(ev.pointerId);
    if (pointers.size === 1 && gesture && gesture.type === 'pinch') {
      // 双指变单指：从剩下的手指继续平移
      const [p] = [...pointers.values()];
      gesture = { type: 'pan', sx: p.x, sy: p.y, tx: view.tx, ty: view.ty };
      return;
    }
    if (pointers.size > 0) return;
    canvas.classList.remove('is-panning');
    const d = down;
    down = null;
    gesture = null;
    if (!d || d.moved || ev.type === 'pointercancel') return;
    handleTap(d.target);
  }
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);

  function handleTap(target) {
    const addBtn = target.closest && target.closest('.mm-add');
    if (addBtn) { addChild(addBtn.dataset.id); return; }
    const nodeG = target.closest && target.closest('.mm-node');
    if (nodeG) {
      const id = nodeG.dataset.id;
      const now = Date.now();
      const again = selectedId === id && !editing;
      const dbl = lastTap.id === id && now - lastTap.time < 350;
      lastTap = { id, time: now };
      if (editing && editing.id === id) return;
      if (editing) commitEdit();
      if (again || dbl) { record(); startEdit(id); }
      else select(id);
      return;
    }
    // 点空白：结束编辑 / 取消选择
    if (editing) commitEdit();
    else if (selectedId) select(null);
  }

  svg.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const p = local(ev);
    if (ev.ctrlKey || ev.metaKey || ev.deltaMode !== 0 || Math.abs(ev.deltaY) >= 40 && !ev.deltaX) {
      // 鼠标滚轮 / 触控板捏合 → 缩放
      const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
      zoomAt(Math.exp(-dy * (ev.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
    } else {
      // 触控板双指滑动 → 平移
      cancelAnimationFrame(viewAnim);
      view.tx -= ev.deltaX; view.ty -= ev.deltaY;
      applyView();
    }
  }, { passive: false });

  // 键盘（桌面）
  document.addEventListener('keydown', (ev) => {
    const tag = (ev.target && ev.target.tagName) || '';
    const atag = (document.activeElement && document.activeElement.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT|BUTTON/.test(tag) || /INPUT|TEXTAREA|SELECT/.test(atag) || ev.target?.isContentEditable) return;
    if (document.querySelector('dialog[open]')) return;
    if (canvas.offsetParent === null) return;
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
    if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
    if (!selectedId || mod || ev.altKey) return;
    const found = findNode(root, selectedId);
    if (!found) return;
    switch (ev.key) {
      case 'Tab': ev.preventDefault(); addChild(selectedId); break;
      case 'Enter': ev.preventDefault(); addSibling(selectedId); break;
      case 'F2': case ' ': ev.preventDefault(); record(); startEdit(selectedId); break;
      case 'Delete': case 'Backspace': ev.preventDefault(); remove(selectedId); break;
      case 'Escape': select(null); break;
      case 'ArrowLeft': if (found.parent) { ev.preventDefault(); select(found.parent.id); ensureVisible(selectedId); } break;
      case 'ArrowRight': if (found.node.children[0]) { ev.preventDefault(); select(found.node.children[0].id); ensureVisible(selectedId); } break;
      case 'ArrowUp': case 'ArrowDown': {
        if (!found.parent) break;
        ev.preventDefault();
        const sibs = found.parent.children;
        const i = sibs.findIndex((c) => c.id === selectedId) + (ev.key === 'ArrowUp' ? -1 : 1);
        if (sibs[i]) { select(sibs[i].id); ensureVisible(selectedId); }
        break;
      }
      default: break;
    }
  });

  // 尺寸变化（旋转屏幕、键盘弹出、切换大纲面板）
  let lastSize = size();
  new ResizeObserver(() => {
    const s = size();
    if (!s.w || !s.h) return;
    if (pendingFit) { fit({ animate: false }); }
    else if (lastSize.w && lastSize.h) {
      // 保持视图中心不变
      view.tx += (s.w - lastSize.w) / 2;
      view.ty += (s.h - lastSize.h) / 2;
      applyView();
    }
    lastSize = s;
    if (editing) setTimeout(() => editing && ensureVisible(editing.id), 50);
  }).observe(canvas);

  applyView();
  render({ animate: false });

  return {
    /** 载入新树。fit：适应屏幕；resetHistory：清空撤销栈（打开文档时）；record：可撤销（大纲视图修改时） */
    setTree(tree, { fit: doFit = false, resetHistory = false, record: rec = false } = {}) {
      if (editing) { editing = null; input.hidden = true; canvas.classList.remove('is-editing'); }
      if (rec) record();
      if (resetHistory) { undoStack.length = 0; redoStack.length = 0; emitHistory(); }
      root = tree;
      if (selectedId && !findNode(root, selectedId)) selectedId = null;
      render({ animate: !doFit && !resetHistory });
      if (doFit) fit({ animate: false });
    },
    getTree: () => root,
    commit: () => commitEdit(),
    fit: () => fit(),
    zoomIn: () => { const { w, h } = size(); zoomAt(1.25, w / 2, h / 2, true); },
    zoomOut: () => { const { w, h } = size(); zoomAt(0.8, w / 2, h / 2, true); },
    undo,
    redo,
    refreshTheme: () => { nodeEls.forEach((r) => { r.sig = ''; }); render({ animate: false }); },
    startCreate: createRoot,
    /** 导出：始终用浅色、白底、不含编辑控件 */
    exportSVG: (o) => exportSVGString(root, o),
    get selectedId() { return selectedId; },
    get view() { return { ...view }; },
  };
}
