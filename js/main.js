// 导图工坊 MindMap Studio — 入口
import { createEditor } from './editor.js';
import { createRenderer, libsReady } from './render.js';
import * as store from './storage.js';
import { exportSVG, exportPNG } from './export.js';
import { buildShareUrl, readHash, clearHash, copyText } from './share.js';
import { templates, welcomeContent, blankContent } from './templates.js';
import { generateOutline } from './ai.js';

const $ = (sel) => document.querySelector(sel);

const els = {
  editor: $('#editor'),
  gutter: $('#gutter'),
  svg: $('#mindmap'),
  canvasMsg: $('#canvas-msg'),
  docTitle: $('#doc-title'),
  saveState: $('#save-state'),
  toast: $('#toast'),
  dlgDocs: $('#dlg-docs'),
  dlgAbout: $('#dlg-about'),
  docList: $('#doc-list'),
  menuTemplates: $('#menu-templates'),
  menuExport: $('#menu-export'),
};

let currentId = null;
let renderer = null;
const RENDER_DELAY = 300;

/* ---------------- 工具 ---------------- */
let toastTimer = 0;
function toast(msg, ms = 2400) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, ms);
}

function debounce(fn, wait) {
  let t = 0;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

function formatTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function showCanvasMessage(msg) {
  els.canvasMsg.textContent = msg;
  els.canvasMsg.hidden = !msg;
}

/* ---------------- 主题 ---------------- */
function applyTheme(theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('markmap-dark', theme === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1f2023' : '#f7f6f3');
}

function initTheme() {
  const saved = store.getTheme();
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  $('#btn-theme').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    store.setTheme(next);
  });
}

/* ---------------- 渲染 ---------------- */
async function renderNow(markdown, opts) {
  if (!renderer) return;
  try {
    const empty = !markdown.trim();
    showCanvasMessage(empty ? '在左侧输入大纲，导图会出现在这里' : '');
    await renderer.render(markdown, opts);
  } catch (err) {
    console.error(err);
    showCanvasMessage('导图渲染出错，请检查大纲格式');
  }
}

/* ---------------- 文档 ---------------- */
function updateTitle() {
  const doc = store.getDoc(currentId);
  const title = doc ? store.displayTitle(doc) : store.deriveTitle(editor.getValue());
  els.docTitle.textContent = title;
  document.title = `${title} · 导图工坊`;
}

const autosave = debounce((value) => {
  if (!currentId) return;
  const ok = store.saveDoc(currentId, value);
  els.saveState.textContent = ok ? '已自动保存' : '保存失败（浏览器存储不可用）';
  updateTitle();
}, RENDER_DELAY);

const debouncedRender = debounce((value) => renderNow(value), RENDER_DELAY);

const editor = createEditor(els.editor, els.gutter, (value) => {
  els.saveState.textContent = '编辑中…';
  debouncedRender(value);
  autosave(value);
});

function openDoc(doc, { fit = true } = {}) {
  currentId = doc.id;
  store.setCurrentId(doc.id);
  editor.setValue(doc.content);
  els.saveState.textContent = '';
  updateTitle();
  renderNow(doc.content, { fit });
}

/** 先保存当前文档，再新建并打开 */
function newDoc(content, message) {
  if (currentId) store.saveDoc(currentId, editor.getValue());
  const { doc, evicted, persisted } = store.createDoc(content, currentId);
  openDoc(doc);
  if (!persisted) toast('浏览器存储不可用，本次内容不会被保存');
  else if (evicted) toast(`已达 ${store.MAX_DOCS} 篇上限，已移除最早的「${store.displayTitle(evicted)}」`, 4000);
  else if (message) toast(message);
  return doc;
}

function initDocs() {
  const shared = readHash();
  if (location.hash) clearHash();

  const docs = store.listDocs();
  const current = store.getDoc(store.getCurrentId()) || docs[0] || null;

  if (shared) {
    if (current) currentId = current.id;
    newDoc(shared, '已打开分享的导图，并保存到「我的导图」');
    return;
  }
  if (location.hash === '' && readHash(window.__initialHash) === null && window.__initialHash) {
    toast('分享链接无法解析，已打开上次的导图');
  }
  if (current) openDoc(current);
  else newDoc(welcomeContent);
}

/* ---------------- 我的导图 ---------------- */
function renderDocList() {
  const docs = store.listDocs();
  els.docList.replaceChildren();
  if (!docs.length) {
    const li = document.createElement('li');
    li.className = 'doc-empty';
    li.textContent = '还没有导图';
    els.docList.appendChild(li);
    return;
  }
  for (const doc of docs) {
    const li = document.createElement('li');
    li.dataset.id = doc.id;
    if (doc.id === currentId) li.classList.add('current');

    const main = document.createElement('div');
    main.className = 'doc-main';
    main.title = '打开';
    const name = document.createElement('div');
    name.className = 'doc-name';
    name.textContent = store.displayTitle(doc);
    const meta = document.createElement('div');
    meta.className = 'doc-meta';
    meta.textContent = `${doc.id === currentId ? '当前 · ' : ''}${formatTime(doc.updatedAt)}`;
    main.append(name, meta);

    const btnRename = document.createElement('button');
    btnRename.type = 'button';
    btnRename.className = 'btn btn-sm';
    btnRename.textContent = '重命名';
    btnRename.dataset.action = 'rename';

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'btn btn-sm btn-danger';
    btnDelete.textContent = '删除';
    btnDelete.dataset.action = 'delete';

    li.append(main, btnRename, btnDelete);
    els.docList.appendChild(li);
  }
}

function startRename(li) {
  const id = li.dataset.id;
  const doc = store.getDoc(id);
  if (!doc) return;
  const main = li.querySelector('.doc-main');
  const input = document.createElement('input');
  input.value = store.displayTitle(doc);
  input.setAttribute('aria-label', '新名称（留空则使用第一个标题）');
  input.placeholder = '留空则使用第一个标题';
  main.replaceChildren(input);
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
    if (ev.key === 'Enter') { ev.preventDefault(); commit(true); }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); commit(false); }
  });
  input.addEventListener('blur', () => commit(true));
}

function initDocsDialog() {
  $('#btn-docs').addEventListener('click', () => {
    if (currentId) store.saveDoc(currentId, editor.getValue());
    renderDocList();
    els.dlgDocs.showModal();
  });
  els.docList.addEventListener('click', (ev) => {
    const li = ev.target.closest('li[data-id]');
    if (!li) return;
    const action = ev.target.closest('button')?.dataset.action;
    if (action === 'rename') { startRename(li); return; }
    if (action === 'delete') {
      const doc = store.getDoc(li.dataset.id);
      if (!doc || !confirm(`确定删除「${store.displayTitle(doc)}」？删除后无法恢复。`)) return;
      store.deleteDoc(doc.id);
      if (doc.id === currentId) {
        const next = store.listDocs()[0];
        if (next) openDoc(next);
        else { currentId = null; newDoc(blankContent); }
      }
      renderDocList();
      toast('已删除');
      return;
    }
    if (ev.target.closest('.doc-main') && !ev.target.closest('input')) {
      const doc = store.getDoc(li.dataset.id);
      if (doc) {
        if (currentId) store.saveDoc(currentId, editor.getValue());
        openDoc(doc);
        els.dlgDocs.close();
        setView('preview');
      }
    }
  });
}

/* ---------------- 菜单 ---------------- */
function initMenus() {
  // 模板菜单
  for (const tpl of templates) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.dataset.template = tpl.id;
    b.innerHTML = '<span class="item-name"></span><span class="item-desc"></span>';
    b.querySelector('.item-name').textContent = tpl.name;
    b.querySelector('.item-desc').textContent = tpl.desc;
    els.menuTemplates.appendChild(b);
  }

  const menus = [
    { button: $('#btn-templates'), list: els.menuTemplates },
    { button: $('#btn-export'), list: els.menuExport },
  ];

  const closeAll = () => menus.forEach(({ button, list }) => {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  });

  menus.forEach(({ button, list }) => {
    button.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const willOpen = list.hidden;
      closeAll();
      if (!willOpen) return;
      const r = button.getBoundingClientRect();
      list.hidden = false;
      const w = list.offsetWidth;
      list.style.top = `${r.bottom + 4}px`;
      list.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - w - 8))}px`;
      button.setAttribute('aria-expanded', 'true');
      list.querySelector('button')?.focus();
    });
  });
  document.addEventListener('click', closeAll);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeAll(); });
  window.addEventListener('resize', closeAll);
  $('.actions').addEventListener('scroll', closeAll);

  els.menuTemplates.addEventListener('click', (ev) => {
    const id = ev.target.closest('[data-template]')?.dataset.template;
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    newDoc(tpl.content, `已用「${tpl.name}」模板新建导图`);
    closeAll();
  });

  els.menuExport.addEventListener('click', async (ev) => {
    const kind = ev.target.closest('[data-export]')?.dataset.export;
    if (!kind) return;
    closeAll();
    if (!renderer) { toast('导图组件未加载，无法导出'); return; }
    const title = els.docTitle.textContent;
    // 手机端若当前在大纲页，SVG 尺寸为 0，先切到导图页
    if (els.svg.getBoundingClientRect().width === 0) setView('preview');
    try {
      await renderNow(editor.getValue());
      const rect = renderer.getContentRect();
      if (kind === 'svg') exportSVG(els.svg, rect, title);
      else await exportPNG(els.svg, rect, title, 2);
      toast(kind === 'svg' ? '已导出 SVG' : '已导出 PNG');
    } catch (err) {
      console.error(err);
      toast(err.message || '导出失败');
    }
  });
}

/* ---------------- 分享 ---------------- */
function initShare() {
  $('#btn-share').addEventListener('click', async () => {
    const md = editor.getValue();
    if (!md.trim()) { toast('大纲为空，先写点内容再分享'); return; }
    const url = buildShareUrl(md);
    const ok = await copyText(url);
    if (ok) {
      toast(url.length > 8000 ? '链接已复制（内容较长，部分聊天软件可能截断）' : '分享链接已复制');
    } else {
      window.prompt('复制下面的链接分享给他人：', url);
    }
  });
}

/* ---------------- AI 生成 ---------------- */
function initAI() {
  const dlg = $('#dlg-ai'), form = $('#ai-form'), input = $('#ai-input');
  const status = $('#ai-status'), submit = $('#ai-submit');
  $('#btn-ai').addEventListener('click', () => {
    status.textContent = '生成结果会存为一篇新导图';
    dlg.showModal();
    input.focus();
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const text = input.value.trim();
    if (!text) { status.textContent = '请先输入主题或文字'; return; }
    submit.disabled = true; input.disabled = true;
    status.textContent = 'AI 正在思考，通常 5~15 秒…';
    try {
      const md = await generateOutline(text);
      dlg.close();
      input.value = '';
      newDoc(md, 'AI 导图已生成');
      setView('preview');
    } catch (err) {
      status.textContent = err.message || 'AI 生成失败，请稍后再试';
    } finally {
      submit.disabled = false; input.disabled = false;
    }
  });
}

/* ---------------- 视图（手机端标签） ---------------- */
function setView(view) {
  document.body.dataset.view = view;
  document.querySelectorAll('.tabs [role="tab"]').forEach((t) => {
    t.setAttribute('aria-selected', String(t.dataset.view === view));
  });
  if (view === 'preview' && renderer) {
    requestAnimationFrame(() => renderNow(editor.getValue(), { fit: true }));
  }
}

function initTabs() {
  document.querySelectorAll('.tabs [role="tab"]').forEach((t) => {
    t.addEventListener('click', () => setView(t.dataset.view));
  });
}

/* ---------------- 预览控制 ---------------- */
function initPreviewTools() {
  const guard = (fn) => () => { if (renderer) fn(); else toast('导图组件未加载'); };
  $('#btn-fit').addEventListener('click', guard(() => renderer.fit()));
  $('#btn-expand').addEventListener('click', guard(() => renderer.expandAll()));
  $('#btn-collapse').addEventListener('click', guard(() => renderer.collapseAll()));
  $('#btn-zoom-in').addEventListener('click', guard(() => renderer.zoomIn()));
  $('#btn-zoom-out').addEventListener('click', guard(() => renderer.zoomOut()));
}

/* ---------------- 其他按钮 ---------------- */
function initMisc() {
  $('#btn-new').addEventListener('click', () => {
    newDoc(blankContent, '已新建导图');
    setView('editor');
    editor.focus();
  });
  $('#btn-about').addEventListener('click', () => els.dlgAbout.showModal());
  // 点击对话框背景关闭
  [els.dlgDocs, els.dlgAbout].forEach((dlg) => {
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
  });
  // 离开页面前立即保存
  window.addEventListener('pagehide', () => { if (currentId) store.saveDoc(currentId, editor.getValue()); });
  window.addEventListener('hashchange', () => {
    const shared = readHash();
    if (shared) { clearHash(); newDoc(shared, '已打开分享的导图'); }
  });
}

/* ---------------- 启动 ---------------- */
function boot() {
  window.__initialHash = location.hash;
  initTheme();
  try {
    renderer = libsReady() ? createRenderer(els.svg) : null;
    if (!renderer) showCanvasMessage('导图组件加载失败，请检查网络后刷新页面（大纲编辑与保存仍可使用）。');
  } catch (err) {
    console.error(err);
    showCanvasMessage(err.message);
  }
  initMenus();
  initShare();
  initTabs();
  initPreviewTools();
  initDocsDialog();
  initAI();
  initMisc();
  initDocs();
  // 调试 / 自动化测试用
  window.__mms = { get renderer() { return renderer; }, store, editor };
}

boot();
