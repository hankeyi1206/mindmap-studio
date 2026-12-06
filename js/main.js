// 导图工坊 MindMap Studio — 入口
import { createEditor } from './editor.js';
import { createMindMap } from './render.js';
import { parseMarkdown, toMarkdown } from './tree.js';
import * as store from './storage.js';
import { exportSVG, exportPNG } from './export.js';
import { buildShareUrl, readHash, clearHash, copyText } from './share.js';
import { templates, welcomeContent, blankContent } from './templates.js';
import { generateOutline } from './ai.js';

const $ = (sel) => document.querySelector(sel);

const els = {
  canvas: $('#canvas'),
  editor: $('#editor'),
  gutter: $('#gutter'),
  docTitle: $('#doc-title'),
  saveState: $('#save-state'),
  toast: $('#toast'),
  docList: $('#doc-list'),
  tplList: $('#tpl-list'),
  sheets: {
    templates: $('#sheet-templates'),
    docs: $('#sheet-docs'),
    export: $('#sheet-export'),
    more: $('#sheet-more'),
    ai: $('#sheet-ai'),
    about: $('#sheet-about'),
    help: $('#sheet-help'),
    tip: $('#sheet-tip'),
    confirm: $('#sheet-confirm'),
  },
};

let currentId = null;
let currentMd = '';
const SAVE_DELAY = 300;

/* ---------------- 工具 ---------------- */
let toastTimer = 0;
function toast(msg, ms = 2400) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  els.toast.style.animation = 'none';
  void els.toast.offsetWidth;
  els.toast.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms);
}

function debounce(fn, wait) {
  let t = 0;
  const d = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
  d.flush = (...args) => { clearTimeout(t); fn(...args); };
  return d;
}

function formatTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `昨天 ${hm}`;
  return d.getFullYear() === now.getFullYear()
    ? `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

/* ---------------- 弹层 ---------------- */
function openSheet(dlg) {
  for (const d of Object.values(els.sheets)) if (d.open && d !== dlg) d.close();
  dlg.classList.remove('closing');
  if (!dlg.open) dlg.showModal();
}

function closeSheet(dlg) {
  if (!dlg.open || dlg.classList.contains('closing')) return;
  dlg.classList.add('closing');
  setTimeout(() => { dlg.classList.remove('closing'); dlg.close(); }, 200);
}

function initSheets() {
  for (const dlg of Object.values(els.sheets)) {
    // 点背景关闭
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) closeSheet(dlg); });
    dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheet(dlg)));
    dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); closeSheet(dlg); });
    // 手机上向下拖动抓手区域关闭
    const grab = dlg.querySelector('.grabber');
    if (grab) {
      let y0 = null;
      const head = dlg.querySelector('.sheet-head');
      [grab, head].forEach((h) => h && h.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true }));
      dlg.addEventListener('touchmove', (e) => {
        if (y0 === null) return;
        const dy = e.touches[0].clientY - y0;
        if (dy > 0) dlg.style.transform = `translateY(${dy}px)`;
      }, { passive: true });
      dlg.addEventListener('touchend', (e) => {
        if (y0 === null) return;
        const dy = e.changedTouches[0].clientY - y0;
        y0 = null;
        dlg.style.transform = '';
        if (dy > 90) closeSheet(dlg);
      });
    }
  }
}

/** iOS 风格确认框，返回 Promise<boolean> */
function confirmSheet(title, message, okLabel = '删除') {
  const dlg = els.sheets.confirm;
  $('#t-confirm').textContent = title;
  $('#confirm-msg').textContent = message;
  $('#confirm-ok').textContent = okLabel;
  return new Promise((resolve) => {
    const done = (v) => {
      $('#confirm-ok').onclick = null;
      $('#confirm-cancel').onclick = null;
      dlg.onclose = null;
      closeSheet(dlg);
      resolve(v);
    };
    $('#confirm-ok').onclick = () => done(true);
    $('#confirm-cancel').onclick = () => done(false);
    dlg.onclose = () => resolve(false);
    openSheet(dlg);
  });
}

/* ---------------- 主题 ---------------- */
let mindmap = null;

function applyTheme(theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#F2F2F7');
  $('#more-theme')?.setAttribute('aria-checked', String(theme === 'dark'));
  mindmap?.refreshTheme();
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  store.setTheme(next);
}

function initTheme() {
  const saved = store.getTheme();
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  $('#btn-theme').addEventListener('click', toggleTheme);
}

/* ---------------- 文档与保存 ---------------- */
function updateTitle() {
  const doc = store.getDoc(currentId);
  const title = doc ? store.displayTitle(doc) : store.deriveTitle(currentMd);
  els.docTitle.textContent = title;
  document.title = `${title} · 导图工坊`;
}

const autosave = debounce(() => {
  if (!currentId) return;
  const ok = store.saveDoc(currentId, currentMd);
  els.saveState.textContent = ok ? '已保存' : '保存失败（浏览器存储不可用）';
  updateTitle();
}, SAVE_DELAY);

function saveNow() {
  if (currentId) store.saveDoc(currentId, currentMd);
}

const outlineOpen = () => document.body.dataset.outline === 'on';

/** 导图里改了内容 → 生成 Markdown、自动保存、同步大纲文本 */
function onMapChange(root) {
  currentMd = toMarkdown(root);
  els.saveState.textContent = '编辑中…';
  autosave();
  if (outlineOpen() && document.activeElement !== els.editor) outline.setValue(currentMd);
}

/** 大纲文本里改了内容 → 更新导图 */
let outlineDirty = false;
const applyOutline = debounce((value) => {
  if (!outlineDirty) return;
  outlineDirty = false;
  mindmap.setTree(parseMarkdown(value), { record: true });
}, SAVE_DELAY);

const outline = createEditor(els.editor, els.gutter, (value) => {
  currentMd = value;
  outlineDirty = true;
  els.saveState.textContent = '编辑中…';
  autosave();
  applyOutline(value);
});

function openDoc(doc) {
  autosave.flush();
  currentId = doc.id;
  store.setCurrentId(doc.id);
  currentMd = doc.content || '';
  outlineDirty = false;
  outline.setValue(currentMd);
  els.saveState.textContent = '';
  updateTitle();
  mindmap.setTree(parseMarkdown(currentMd), { fit: true, resetHistory: true });
}

/** 先保存当前文档，再新建并打开 */
function newDoc(content, message) {
  mindmap.commit();
  saveNow();
  const { doc, evicted, persisted } = store.createDoc(content, currentId);
  openDoc(doc);
  if (!persisted) toast('浏览器存储不可用，本次内容不会被保存');
  else if (evicted) toast(`已达 ${store.MAX_DOCS} 篇上限，已移除最早的「${store.displayTitle(evicted)}」`, 4000);
  else if (message) toast(message);
  return doc;
}

function newBlank() {
  newDoc(blankContent);
  setOutline(false);
}

function initDocs() {
  const initialHash = location.hash;
  const shared = readHash();
  if (location.hash) clearHash();

  const docs = store.listDocs();
  const current = store.getDoc(store.getCurrentId()) || docs[0] || null;

  if (shared) {
    if (current) currentId = current.id;
    newDoc(shared, '已打开分享的导图，并保存到「我的导图」');
    return;
  }
  // 默认打开空白导图（只有一个 ＋）；旧版自动生成的欢迎导图不再默认展示
  if (current && current.content.trim() && current.content.trim() !== welcomeContent.trim()) openDoc(current);
  else if (current) { current.content = blankContent; openDoc(current); }
  else newDoc(blankContent);
  maybeShowGuide();
  if (initialHash && /^#(md|b64)=/.test(initialHash)) toast('分享链接无法解析，已打开上次的导图');
}

/* ---------------- 我的导图 ---------------- */
const DOC_COLORS = ['c-blue', 'c-orange', 'c-green', 'c-purple', 'c-pink', 'c-teal', 'c-indigo'];

function iconSvg(id) {
  return `<svg class="icon"><use href="#${id}"/></svg>`;
}

function renderDocList() {
  const docs = store.listDocs();
  els.docList.replaceChildren();

  const liNew = document.createElement('li');
  liNew.innerHTML = `<button type="button" class="row" data-action="new"><span class="row-icon c-blue">${iconSvg('i-plus')}</span><span class="row-main"><span class="row-title" style="color:var(--accent)">新建空白导图</span></span></button>`;
  els.docList.appendChild(liNew);

  if (!docs.length) {
    const li = document.createElement('li');
    li.className = 'doc-empty';
    li.textContent = '还没有导图';
    els.docList.appendChild(li);
    return;
  }
  docs.forEach((doc, i) => {
    const li = document.createElement('li');
    li.dataset.id = doc.id;
    li.className = `doc-row${doc.id === currentId ? ' current' : ''}`;
    li.innerHTML = `
      <button type="button" class="doc-main" data-action="open">
        <span class="row-icon ${DOC_COLORS[i % DOC_COLORS.length]}">${iconSvg('i-map')}</span>
        <span class="row-main"><span class="row-title"></span><span class="row-sub"></span></span>
      </button>
      <button type="button" class="icon-btn" data-action="rename" aria-label="重命名">${iconSvg('i-pencil')}</button>
      <button type="button" class="icon-btn danger" data-action="delete" aria-label="删除">${iconSvg('i-trash')}</button>`;
    li.querySelector('.row-title').textContent = store.displayTitle(doc);
    li.querySelector('.row-sub').textContent = `${doc.id === currentId ? '正在编辑 · ' : ''}${formatTime(doc.updatedAt)}`;
    els.docList.appendChild(li);
  });
}

function startRename(li) {
  const id = li.dataset.id;
  const doc = store.getDoc(id);
  if (!doc) return;
  const main = li.querySelector('.doc-main');
  const input = document.createElement('input');
  input.value = store.displayTitle(doc);
  input.setAttribute('aria-label', '新名称（留空则使用中心主题）');
  input.placeholder = '留空则使用中心主题';
  input.setAttribute('enterkeyhint', 'done');
  const holder = document.createElement('div');
  holder.className = 'doc-main';
  holder.appendChild(input);
  main.replaceWith(holder);
  input.focus();
  input.select();
  let done = false;
  const commit = (save) => {
    if (done) return;
    done = true;
    if (save) {
      const value = input.value.trim();
      store.renameDoc(id, value === store.deriveTitle(doc.content) ? '' : value);
      if (id === currentId) updateTitle();
    }
    renderDocList();
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === 'Enter') { ev.preventDefault(); commit(true); }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); commit(false); }
  });
  input.addEventListener('blur', () => commit(true));
}

function openDocs() {
  mindmap.commit();
  autosave.flush();
  renderDocList();
  openSheet(els.sheets.docs);
}

function initDocsSheet() {
  $('#btn-docs').addEventListener('click', openDocs);
  $('#m-docs').addEventListener('click', openDocs);
  els.docTitle.addEventListener('click', openDocs);
  els.docList.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'new') { closeSheet(els.sheets.docs); newBlank(); return; }
    const li = btn.closest('li[data-id]');
    if (!li) return;
    if (action === 'rename') { startRename(li); return; }
    if (action === 'delete') {
      const doc = store.getDoc(li.dataset.id);
      if (!doc) return;
      const ok = await confirmSheet(`删除「${store.displayTitle(doc)}」？`, '删除后无法恢复。');
      if (!ok) { openSheet(els.sheets.docs); return; }
      store.deleteDoc(doc.id);
      if (doc.id === currentId) {
        const next = store.listDocs()[0];
        if (next) openDoc(next);
        else { currentId = null; newDoc(blankContent); }
      }
      renderDocList();
      setTimeout(() => openSheet(els.sheets.docs), 220);
      toast('已删除');
      return;
    }
    if (action === 'open') {
      const doc = store.getDoc(li.dataset.id);
      if (doc) {
        saveNow();
        openDoc(doc);
        closeSheet(els.sheets.docs);
      }
    }
  });
}

/* ---------------- 模板 ---------------- */
const TPL_STYLE = {
  reading: ['c-orange', 'i-folder'],
  kaoyan: ['c-purple', 'i-outline'],
  project: ['c-green', 'i-grid'],
  meeting: ['c-teal', 'i-new'],
};

function initTemplates() {
  const items = [{ id: '__blank', name: '空白导图', desc: '从一个 ＋ 开始' }, ...templates];
  for (const tpl of items) {
    const [color, icon] = tpl.id === '__blank' ? ['c-blue', 'i-plus'] : (TPL_STYLE[tpl.id] || ['c-indigo', 'i-map']);
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" class="row" data-template="${tpl.id}"><span class="row-icon ${color}">${iconSvg(icon)}</span><span class="row-main"><span class="row-title"></span><span class="row-sub"></span></span><svg class="icon chevron"><use href="#i-chevron"/></svg></button>`;
    li.querySelector('.row-title').textContent = tpl.name;
    li.querySelector('.row-sub').textContent = tpl.desc;
    els.tplList.appendChild(li);
  }
  const open = () => openSheet(els.sheets.templates);
  $('#btn-templates').addEventListener('click', open);
  $('#m-templates').addEventListener('click', open);
  els.tplList.addEventListener('click', (ev) => {
    const id = ev.target.closest('[data-template]')?.dataset.template;
    if (!id) return;
    closeSheet(els.sheets.templates);
    if (id === '__blank') { newBlank(); return; }
    const tpl = templates.find((t) => t.id === id);
    if (tpl) newDoc(tpl.content, `已用「${tpl.name}」模板新建导图`);
  });
}

/* ---------------- 导出 ---------------- */
async function doExport(kind) {
  mindmap.commit();
  if (!mindmap.getTree()) { toast('导图是空的，先点 ＋ 添加内容'); return; }
  const title = els.docTitle.textContent;
  try {
    const data = mindmap.exportSVG();
    if (kind === 'svg') exportSVG(data, title);
    else await exportPNG(data, title, 2);
    toast(kind === 'svg' ? '已导出 SVG' : '已导出 PNG 图片');
  } catch (err) {
    console.error(err);
    toast(err.message || '导出失败');
  }
}

function initExport() {
  $('#btn-export').addEventListener('click', () => openSheet(els.sheets.export));
  els.sheets.export.addEventListener('click', (ev) => {
    const kind = ev.target.closest('[data-export]')?.dataset.export;
    if (!kind) return;
    closeSheet(els.sheets.export);
    doExport(kind);
  });
}

/* ---------------- 分享 ---------------- */
async function share() {
  mindmap.commit();
  const md = currentMd;
  if (!md.trim()) { toast('导图是空的，先添加内容再分享'); return; }
  const url = buildShareUrl(md);
  const ok = await copyText(url);
  if (ok) toast(url.length > 8000 ? '链接已复制（内容较长，部分聊天软件可能截断）' : '分享链接已复制，发给朋友即可打开');
  else window.prompt('复制下面的链接分享给他人：', url);
}

/* ---------------- AI 生成 ---------------- */
function initAI() {
  const dlg = els.sheets.ai, form = $('#ai-form'), input = $('#ai-input');
  const status = $('#ai-status'), submit = $('#ai-submit');
  const defaultNote = status.textContent;
  let busy = false;
  const setStatus = (text, cls = '') => {
    status.textContent = text;
    status.className = `sheet-note ${cls}`.trim();
  };
  const open = () => {
    if (!busy) setStatus(defaultNote);
    openSheet(dlg);
    if (!isMobile()) setTimeout(() => input.focus(), 50);
  };
  $('#btn-ai').addEventListener('click', open);
  $('#m-ai').addEventListener('click', open);
  $('#ai-chips').addEventListener('click', (ev) => {
    const chip = ev.target.closest('.chip');
    if (!chip || busy) return;
    input.value = chip.textContent;
    input.focus();
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const text = input.value.trim();
    if (!text) { setStatus('请先输入主题或文字', 'is-error'); input.focus(); return; }
    busy = true;
    submit.disabled = true; input.disabled = true;
    submit.querySelector('span').textContent = '生成中…';
    setStatus('AI 正在思考，通常 5~15 秒…', 'is-busy');
    try {
      const md = await generateOutline(text);
      input.value = '';
      closeSheet(dlg);
      newDoc(md, 'AI 导图已生成，可以继续点 ＋ 修改');
      setOutline(false);
    } catch (err) {
      setStatus(err.message || 'AI 生成失败，请稍后再试', 'is-error');
    } finally {
      busy = false;
      submit.disabled = false; input.disabled = false;
      submit.querySelector('span').textContent = '生成导图';
    }
  });
}

/* ---------------- 大纲（文本）视图 ---------------- */
function setOutline(on) {
  if (on) {
    mindmap.commit();
    outline.setValue(currentMd);
  } else {
    applyOutline.flush(els.editor.value);
  }
  document.body.dataset.outline = on ? 'on' : 'off';
  document.querySelectorAll('.segmented [role="tab"]').forEach((t) => {
    t.setAttribute('aria-selected', String((t.dataset.mode === 'outline') === on));
  });
  if (!on && isMobile()) requestAnimationFrame(() => mindmap.fit());
}

function initOutline() {
  document.querySelectorAll('.segmented [role="tab"]').forEach((t) => {
    t.addEventListener('click', () => setOutline(t.dataset.mode === 'outline'));
  });
  $('#btn-outline-done').addEventListener('click', () => setOutline(false));
}

/* ---------------- 其他 ---------------- */
function initMisc() {
  $('#btn-new').addEventListener('click', newBlank);
  $('#m-new').addEventListener('click', newBlank);
  $('#btn-share').addEventListener('click', share);
  $('#m-share').addEventListener('click', share);
  $('#btn-about').addEventListener('click', () => openSheet(els.sheets.about));
  $('#btn-tip').addEventListener('click', () => openSheet(els.sheets.tip));
  $('#btn-help').addEventListener('click', () => openSheet(els.sheets.help));
  $('#help-start').addEventListener('click', () => closeSheet(els.sheets.help));
  $('#m-more').addEventListener('click', () => openSheet(els.sheets.more));
  els.sheets.more.addEventListener('click', (ev) => {
    const act = ev.target.closest('[data-more]')?.dataset.more;
    if (!act) return;
    if (act === 'theme') { toggleTheme(); return; }
    closeSheet(els.sheets.more);
    if (act === 'export') setTimeout(() => openSheet(els.sheets.export), 220);
    else if (act === 'share') share();
    else if (act === 'outline') setOutline(true);
    else if (act === 'help') setTimeout(() => openSheet(els.sheets.help), 220);
    else if (act === 'tip') setTimeout(() => openSheet(els.sheets.tip), 220);
    else if (act === 'about') setTimeout(() => openSheet(els.sheets.about), 220);
  });

  $('#btn-fit').addEventListener('click', () => mindmap.fit());
  $('#btn-zoom-in').addEventListener('click', () => mindmap.zoomIn());
  $('#btn-zoom-out').addEventListener('click', () => mindmap.zoomOut());
  $('#btn-undo').addEventListener('click', () => mindmap.undo());
  $('#btn-redo').addEventListener('click', () => mindmap.redo());

  // 离开页面前立即保存
  const flush = () => { mindmap.commit(); autosave.flush(); };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('hashchange', () => {
    const shared = readHash();
    if (shared) { clearHash(); newDoc(shared, '已打开分享的导图'); }
  });
}

/* ---------------- 启动 ---------------- */
function boot() {
  mindmap = createMindMap(els.canvas, {
    onChange: onMapChange,
    onNotice: (msg) => toast(msg),
    onHistory: ({ undo, redo }) => {
      $('#btn-undo').disabled = !undo;
      $('#btn-redo').disabled = !redo;
    },
  });
  initTheme();
  initSheets();
  initTemplates();
  initExport();
  initDocsSheet();
  initAI();
  initOutline();
  initMisc();
  initDocs();
  // 调试 / 自动化测试用
  window.__mms = { mindmap, store, outline, parseMarkdown, toMarkdown, get markdown() { return currentMd; } };
}

boot();


/* ---------------- 新手教程 ---------------- */
function maybeShowGuide() {
  let seen = false;
  try { seen = localStorage.getItem('mm-guide-seen') === '1'; localStorage.setItem('mm-guide-seen', '1'); } catch {}
  if (!seen) setTimeout(() => openSheet(els.sheets.help), 500);
}
