import { useState } from 'react';
import { copyText } from '../utils';

interface Props {
  text: string;
  label?: string;
  className?: string;
  title?: string;
  /** 只顯示圖示，節省卡片空間；成功時圖示變成勾號 */
  iconOnly?: boolean;
}

/** 一鍵複製；成功後顯示「已複製」（圖示模式顯示 ✓）。 */
export function CopyButton({
  text,
  label = '複製',
  className = 'btn btn-small',
  title,
  iconOnly,
}: Props) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyText(text);
    if (!ok) {
      window.alert('複製失敗，請手動選取內容複製。');
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const resolvedTitle = copied ? '已複製' : title ?? label;

  return (
    <button
      className={`${className}${copied ? ' btn-ok' : ''}`}
      onClick={handleCopy}
      title={resolvedTitle}
      aria-label={resolvedTitle}
    >
      {iconOnly ? (
        <span aria-hidden="true">{copied ? '✓' : '⧉'}</span>
      ) : copied ? (
        '已複製'
      ) : (
        label
      )}
    </button>
  );
}
