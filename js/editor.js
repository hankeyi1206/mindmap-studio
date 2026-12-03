// 大纲编辑器：textarea + 行号 + Tab 缩进

/**
 * @param {HTMLTextAreaElement} textarea
 * @param {HTMLElement} gutter 行号容器
 * @param {(value: string) => void} onChange
 */
export function createEditor(textarea, gutter, onChange) {
  let lineCount = 0;

  function updateGutter() {
    const n = textarea.value.split('\n').length;
    if (n !== lineCount) {
      lineCount = n;
      const frag = document.createDocumentFragment();
      for (let i = 1; i <= n; i += 1) {
        const div = document.createElement('div');
        div.textContent = i;
        frag.appendChild(div);
      }
      gutter.replaceChildren(frag);
    }
    gutter.scrollTop = textarea.scrollTop;
  }

  function emit() {
    updateGutter();
    onChange(textarea.value);
  }

  // 用 execCommand 插入文本以保留浏览器撤销栈；不支持时回退到 setRangeText
  function insertText(text) {
    textarea.focus();
    const ok = typeof document.execCommand === 'function' && document.execCommand('insertText', false, text);
    if (!ok) {
      textarea.setRangeText(text, textarea.selectionStart, textarea.selectionEnd, 'end');
      emit();
    }
  }

  function indentSelection(outdent) {
    const { value, selectionStart: s, selectionEnd: e } = textarea;
    const lineStart = value.lastIndexOf('\n', s - 1) + 1;
    const lineEnd = value.indexOf('\n', e - (e > s && value[e - 1] === '\n' ? 1 : 0));
    const end = lineEnd === -1 ? value.length : lineEnd;
    const block = value.slice(lineStart, end);
    const lines = block.split('\n');
    const changed = lines.map((l) => (outdent ? l.replace(/^ {1,2}|^\t/, '') : `  ${l}`)).join('\n');
    textarea.setSelectionRange(lineStart, end);
    insertText(changed);
    textarea.setSelectionRange(lineStart, lineStart + changed.length);
  }

  textarea.addEventListener('input', emit);
  textarea.addEventListener('scroll', () => { gutter.scrollTop = textarea.scrollTop; });
  textarea.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Tab' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();
    const multi = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd).includes('\n');
    if (ev.shiftKey || multi) indentSelection(ev.shiftKey);
    else insertText('  ');
  });

  return {
    getValue: () => textarea.value,
    /** 程序化设置内容（不触发 onChange） */
    setValue(value) {
      textarea.value = value;
      textarea.scrollTop = 0;
      textarea.setSelectionRange(0, 0);
      updateGutter();
    },
    focus: () => textarea.focus(),
  };
}
