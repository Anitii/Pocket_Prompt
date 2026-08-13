import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

interface Props {
  content: string;
  className?: string;
}

/**
 * Markdown + LaTeX 預覽。
 * 支援 GFM（表格、清單、刪除線）、行內 $...$ 與區塊 $$...$$ 數學式。
 */
export function MarkdownPreview({ content, className }: Props) {
  return (
    <div className={`markdown-body${className ? ` ${className}` : ''}`}>
      {content.trim() === '' ? (
        <p className="muted">（尚無內容，左側輸入後會即時預覽）</p>
      ) : (
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
        >
          {content}
        </ReactMarkdown>
      )}
    </div>
  );
}
