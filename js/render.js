// 导图渲染：markmap-lib（Markdown → 树）+ markmap-view（树 → SVG）
// 依赖在 index.html 中以固定版本的 UMD 脚本加载，挂在 window.markmap / window.d3 上。

const PALETTE = ['#2f6b63', '#b5653d', '#4b6a9b', '#8a5a8c', '#6f7d3a', '#a3474f', '#3f7f8f', '#8c6d2f'];

export function libsReady() {
  return Boolean(window.d3 && window.markmap && window.markmap.Markmap && window.markmap.Transformer);
}

function walk(node, fn, depth = 0) {
  fn(node, depth);
  (node.children || []).forEach((c) => walk(c, fn, depth + 1));
}

/**
 * @param {SVGSVGElement} svg
 */
export function createRenderer(svg) {
  if (!libsReady()) {
    throw new Error('导图组件加载失败，请检查网络后刷新页面。');
  }
  const { Markmap, Transformer } = window.markmap;
  const transformer = new Transformer();

  // 按一级分支着色：同一分支（含其所有子孙）颜色一致，分支按出现顺序取色
  // node.state.path 形如 "1.7.9"，第二段是该节点所属一级分支的节点 id
  let branchIndex = new Map();
  const color = (node) => {
    const parts = String(node.state?.path || '').split('.');
    if (parts.length < 2) return PALETTE[0];
    const key = parts[1];
    if (!branchIndex.has(key)) branchIndex.set(key, branchIndex.size);
    return PALETTE[(branchIndex.get(key) + 1) % PALETTE.length];
  };

  const mm = Markmap.create(svg, {
    autoFit: false,
    duration: 300,
    maxWidth: 280,
    paddingX: 10,
    spacingVertical: 8,
    spacingHorizontal: 90,
    initialExpandLevel: -1,
    zoom: true,
    pan: true,
    color,
  });

  let lastMarkdown = null;

  async function render(markdown, { fit = false } = {}) {
    if (markdown === lastMarkdown && !fit) return;
    lastMarkdown = markdown;
    const { root } = transformer.transform(markdown || '');
    branchIndex = new Map();
    await mm.setData(root);
    if (fit) await mm.fit();
  }

  async function setFold(fold) {
    const data = mm.state.data;
    if (!data) return;
    walk(data, (node, depth) => {
      const hasChildren = node.children && node.children.length > 0;
      // 折叠：保留中心主题与一级分支可见，其下全部收起
      const value = fold && hasChildren && depth >= 1 ? 1 : 0;
      node.payload = { ...node.payload, fold: value };
    });
    await mm.renderData();
    await mm.fit();
  }

  function zoomBy(k) {
    mm.svg.transition().duration(200).call(mm.zoom.scaleBy, k);
  }

  return {
    mm,
    render,
    fit: () => mm.fit(),
    expandAll: () => setFold(false),
    collapseAll: () => setFold(true),
    zoomIn: () => zoomBy(1.25),
    zoomOut: () => zoomBy(0.8),
    /** 内容包围盒（导图坐标系，未含缩放平移） */
    getContentRect: () => ({ ...mm.state.rect }),
  };
}
