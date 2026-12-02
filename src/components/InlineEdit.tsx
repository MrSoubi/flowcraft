import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useUi } from '../ui';

/** A text field that replaces a label on the canvas: Enter or clicking away commits, Escape cancels. */
export function InlineEdit({
  value,
  onCommit,
  className,
  style,
  allowEmpty,
}: {
  value: string;
  onCommit: (v: string) => void;
  className?: string;
  style?: CSSProperties;
  allowEmpty?: boolean;
}) {
  const [text, setText] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => ref.current?.select(), []);

  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    const v = text.trim();
    if (commit && v !== value && (v || allowEmpty)) onCommit(v);
    useUi.getState().setEditing(null);
  };

  return (
    <input
      ref={ref}
      className={`inline-edit nodrag nopan ${className ?? ''}`}
      style={{ ...style, width: `${Math.max(4, text.length + 2)}ch` }}
      value={text}
      autoFocus
      spellCheck={false}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        else if (e.key === 'Escape') finish(false);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}
