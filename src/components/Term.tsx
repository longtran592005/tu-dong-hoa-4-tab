import { useId, useState } from 'react';
import { GLOSSARY } from '../data/glossary';

interface TermProps {
  name: keyof typeof GLOSSARY;
  children?: React.ReactNode;
}

/**
 * Thuật ngữ có chú thích: rê chuột, chạm hoặc dùng bàn phím đều xem được.
 */
export function Term({ name, children }: TermProps) {
  const entry = GLOSSARY[name];
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!entry) return <>{children ?? name}</>;

  return (
    <span className="term-wrap">
      <button
        type="button"
        className="term"
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={entry.definition}
      >
        {children ?? entry.term}
        <span className="term-mark" aria-hidden="true">
          ?
        </span>
      </button>
      <span
        role="tooltip"
        id={id}
        className={open ? 'term-tip term-tip-open' : 'term-tip'}
      >
        <strong>{entry.short}</strong> — {entry.definition}
      </span>
    </span>
  );
}
