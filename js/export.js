// 导出：SVG（矢量）与 PNG（2 倍，白底）
// 做法：克隆当前 SVG → 把计算后的样式内联到每个元素 → 去掉缩放平移、按内容包围盒设置 viewBox
// → SVG 直接下载；PNG 通过 data URL 画到 canvas 上再导出。
// 导出时临时切到浅色主题读取样式，保证白底上文字清晰。

const SVG_NS = 'http://www.w3.org/2000/svg';
const PADDING = 24;
const MAX_CANVAS_SIDE = 16000; // 多数浏览器的 canvas 边长上限附近

const SVG_PROPS = [
  'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray', 'opacity', 'visibility', 'display',
  'font-family', 'font-size', 'font-weight', 'font-style', 'color',
];
const HTML_PROPS = [
  'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height',
  'display', 'white-space', 'word-break', 'overflow-wrap', 'text-align', 'text-decoration-line',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'background-color', 'border-top-left-radius', 'border-top-right-radius',
  'border-bottom-left-radius', 'border-bottom-right-radius', 'box-sizing', 'visibility', 'opacity',
];

function inlineStyles(source, target) {
  const props = source instanceof SVGElement ? SVG_PROPS : HTML_PROPS;
  const cs = getComputedStyle(source);
  const decl = props
    .map((p) => {
      const v = cs.getPropertyValue(p);
      return v ? `${p}:${v}` : '';
    })
    .filter(Boolean)
    .join(';');
  const existing = target.getAttribute('style');
  target.setAttribute('style', existing ? `${existing};${decl}` : decl);
}

/** 在浅色主题下执行 fn（同步完成，不会产生可见闪烁） */
function withLightTheme(fn) {
  const root = document.documentElement;
  const prevTheme = root.dataset.theme;
  const hadDark = root.classList.contains('markmap-dark');
  root.dataset.theme = 'light';
  root.classList.remove('markmap-dark');
  try {
    return fn();
  } finally {
    root.dataset.theme = prevTheme;
    if (hadDark) root.classList.add('markmap-dark');
  }
}

/**
 * 生成独立的 SVG 字符串
 * @param {SVGSVGElement} svg 页面中的导图 SVG
 * @param {{x1:number,y1:number,x2:number,y2:number}} rect 内容包围盒
 * @param {{background?: string}} opts
 */
export function buildStandaloneSVG(svg, rect, { background = '#ffffff' } = {}) {
  return withLightTheme(() => {
    const clone = svg.cloneNode(true);
    const srcEls = [svg, ...svg.querySelectorAll('*')];
    const dstEls = [clone, ...clone.querySelectorAll('*')];
    srcEls.forEach((el, i) => {
      const dst = dstEls[i];
      if (!dst || el.tagName.toLowerCase() === 'style') return;
      inlineStyles(el, dst);
    });

    const x = Math.floor(rect.x1 - PADDING);
    const y = Math.floor(rect.y1 - PADDING);
    const width = Math.ceil(rect.x2 - rect.x1 + PADDING * 2);
    const height = Math.ceil(rect.y2 - rect.y1 + PADDING * 2);

    // 去掉缩放 / 平移
    const g = clone.querySelector(':scope > g');
    if (g) g.removeAttribute('transform');

    clone.setAttribute('xmlns', SVG_NS);
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    clone.removeAttribute('role');
    clone.removeAttribute('aria-label');
    clone.removeAttribute('id');
    // 根元素保留 markmap 的 CSS 变量，去掉占满容器的宽高
    clone.style.width = `${width}px`;
    clone.style.height = `${height}px`;

    if (background) {
      const bg = document.createElementNS(SVG_NS, 'rect');
      bg.setAttribute('x', String(x));
      bg.setAttribute('y', String(y));
      bg.setAttribute('width', String(width));
      bg.setAttribute('height', String(height));
      bg.setAttribute('fill', background);
      const firstNonStyle = [...clone.childNodes].find((n) => n.nodeName.toLowerCase() !== 'style');
      clone.insertBefore(bg, firstNonStyle || null);
    }

    const xml = new XMLSerializer().serializeToString(clone);
    return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`, width, height };
  });
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFilename(title) {
  const base = String(title || '思维导图').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
  return (base || '思维导图').slice(0, 50);
}

export function exportSVG(svg, rect, title) {
  const { xml } = buildStandaloneSVG(svg, rect, { background: '#ffffff' });
  download(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }), `${safeFilename(title)}.svg`);
}

export function exportPNG(svg, rect, title, scale = 2) {
  const { xml, width, height } = buildStandaloneSVG(svg, rect, { background: '#ffffff' });
  const k = Math.min(scale, MAX_CANVAS_SIDE / width, MAX_CANVAS_SIDE / height);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * k);
        canvas.height = Math.round(height * k);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) {
            reject(new Error('浏览器无法生成 PNG，请改用 SVG 导出。'));
            return;
          }
          download(blob, `${safeFilename(title)}.png`);
          resolve();
        }, 'image/png');
      } catch (err) {
        // 部分浏览器（如旧版 Safari）会因 foreignObject 污染画布
        reject(new Error('当前浏览器不支持导出 PNG，请改用 SVG 导出。'));
      }
    };
    img.onerror = () => reject(new Error('导图图片生成失败，请改用 SVG 导出。'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  });
}
