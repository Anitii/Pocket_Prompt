import { useState, type KeyboardEvent } from 'react';

interface Props {
  tags: string[];
  suggestions?: string[];
  onChange: (tags: string[]) => void;
}

export function TagInput({ tags, suggestions = [], onChange }: Props) {
  const [draft, setDraft] = useState('');

  const commit = (raw: string) => {
    const parts = raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...tags];
    for (const part of parts) if (!next.includes(part)) next.push(part);
    onChange(next);
    setDraft('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commit(draft);
    } else if (event.key === 'Backspace' && draft === '' && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  };

  const unused = suggestions.filter((t) => !tags.includes(t)).slice(0, 8);

  return (
    <div className="tag-input-wrap">
      <div className="tag-input">
        {tags.map((tag) => (
          <span className="chip" key={tag}>
            {tag}
            <button
              type="button"
              className="chip-x"
              onClick={() => onChange(tags.filter((t) => t !== tag))}
              aria-label={`移除標籤 ${tag}`}
            >
              ✕
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => commit(draft)}
          placeholder={tags.length === 0 ? '輸入標籤後按 Enter' : ''}
        />
      </div>
      {unused.length > 0 && (
        <div className="tag-suggestions">
          <span className="muted small">既有標籤：</span>
          {unused.map((tag) => (
            <button
              type="button"
              key={tag}
              className="chip chip-ghost"
              onClick={() => onChange([...tags, tag])}
            >
              + {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
