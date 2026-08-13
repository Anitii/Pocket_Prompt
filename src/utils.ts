/** 複製文字到剪貼簿；Clipboard API 不可用時退回 execCommand。 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 落到下方備援
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function excerpt(content: string, max = 220): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

/**
 * 把 Markdown 轉成單行純文字摘要，供列表卡片使用。
 * 移除 Markdown 標記並把所有換行壓成空白，確保卡片高度固定為一行；
 * 實際的截斷交給 CSS 的 text-overflow: ellipsis 處理。
 * LaTeX 保留原始公式字串（只去掉 $$ 分隔符），不會撐高卡片。
 */
export function plainSummary(markdown: string, max = 300): string {
  let text = markdown.slice(0, 4000);

  // 程式碼區塊：保留內容、去掉圍籬
  text = text.replace(/```[^\n]*\n?/g, ' ').replace(/```/g, ' ');
  text = text.replace(/`([^`]+)`/g, '$1');

  // 區塊 LaTeX：只去掉分隔符，保留公式字串
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ');

  // 圖片與連結：保留文字
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // 表格的分隔列（| --- | --- |）整行移除
  text = text.replace(/^\s*\|?[\s:|-]*\|[\s:|-]*$/gm, ' ');

  // 行首標記：標題、引用、清單、水平線
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s{0,3}>\s?/gm, '');
  text = text.replace(/^\s{0,3}[-*+]\s+/gm, '');
  text = text.replace(/^\s{0,3}\d+[.)]\s+/gm, '');
  text = text.replace(/^\s{0,3}([-*_]\s*){3,}$/gm, ' ');

  // 行內強調
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1');
  text = text.replace(/__([^_]+)__/g, '$1');
  text = text.replace(/\*([^*]+)\*/g, '$1');
  text = text.replace(/~~([^~]+)~~/g, '$1');

  // 表格分隔線
  text = text.replace(/\|/g, ' ');

  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}
