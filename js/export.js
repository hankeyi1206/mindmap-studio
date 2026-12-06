// 导出：SVG（矢量）与 PNG（2 倍，白底）
// SVG 由渲染器根据布局重新生成（浅色配色、不含 ＋ 按钮等编辑控件），PNG 把该 SVG 画到 canvas 上。

const MAX_CANVAS_SIDE = 16000; // 多数浏览器的 canvas 边长上限附近
const MAX_CANVAS_AREA = 40e6; // 安卓 / iOS 上过大的画布会失败

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function safeFilename(title) {
  const base = String(title || '思维导图').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
  return (base || '思维导图').slice(0, 50);
}

/** @param {{xml:string}} svgData exportSVGString() 的结果 */
export function exportSVG(svgData, title) {
  download(new Blob([svgData.xml], { type: 'image/svg+xml;charset=utf-8' }), `${safeFilename(title)}.svg`);
}

/** @param {{xml:string,width:number,height:number}} svgData */
export function exportPNG(svgData, title, scale = 2) {
  const { xml, width, height } = svgData;
  const k = Math.min(scale, MAX_CANVAS_SIDE / width, MAX_CANVAS_SIDE / height, Math.sqrt(MAX_CANVAS_AREA / (width * height)));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * k));
        canvas.height = Math.max(1, Math.round(height * k));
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
        reject(new Error('当前浏览器不支持导出 PNG，请改用 SVG 导出。'));
      }
    };
    img.onerror = () => reject(new Error('导图图片生成失败，请改用 SVG 导出。'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  });
}
