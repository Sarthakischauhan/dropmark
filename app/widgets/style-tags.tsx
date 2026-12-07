"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";

export function StyleTags({ name, styles, locked, onAdd, onRemove }: {
  name: string; styles: string[]; locked: boolean; onAdd: (style: string) => void; onRemove: (style: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <ul className="tags" aria-label={`${name} style tags`}>
      {styles.map((style) => (
        <li key={style} className="tag">
          {style}
          <button type="button" aria-label={`Remove ${style} from ${name}`} disabled={locked}
            onClick={() => { try { onRemove(style); } catch {  } }}>
            <X size={10} aria-hidden="true" />
          </button>
        </li>
      ))}
      <li>
        {adding ? (
          <form onSubmit={(event) => {
            event.preventDefault();
            const value = String(new FormData(event.currentTarget).get("style") ?? "").trim();
            if (value) { try { onAdd(value); } catch {  } }
            setAdding(false);
          }}>
            <input name="style" className="tag-input" aria-label={`New style for ${name}`} placeholder="style" autoFocus
              onBlur={() => setAdding(false)} onKeyDown={(event) => { if (event.key === "Escape") setAdding(false); }} />
          </form>
        ) : (
          <button type="button" className="tag tag-add" disabled={locked} aria-label={`Add a style to ${name}`}
            onClick={() => setAdding(true)}>
            <Plus size={10} aria-hidden="true" /> style
          </button>
        )}
      </li>
    </ul>
  );
}
