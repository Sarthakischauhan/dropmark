"use client";

import { Plus, X } from "lucide-react";
import { useState, type CSSProperties, type FormEvent } from "react";
import { totalSeconds } from "../../lib/music";
import { displayNames } from "./names";
import { DurationTarget, MAX_SECONDS, MIN_SECONDS, SectionsTarget, StylesTarget } from "./primitives";
import { useOwnDraft, useSession, type Draft } from "./session";

/** Every section as an editable row: name, style tags, length. The list itself is a UI SDK control too. */
export function Sections() {
  const draft = useOwnDraft();
  const { addSection, removeSection, task } = useSession();
  const [adding, setAdding] = useState(false);
  if (!draft) return null;
  const labels = displayNames(draft.plan);
  const locked = task === "render";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (!name || !draft) return;
    try { addSection(name, 6, draft.plan.chunks.length); setAdding(false); } catch { /* shown in the note */ }
  }

  return (
    <SectionsTarget className="sections" aria-label="Sections" sections={labels}
      onAdd={(name: string, seconds: number, at: number) => addSection(name, seconds, at, "agent")}
      onRemove={(index: number) => removeSection(index, "agent")}>
      {draft.plan.chunks.map((_, index) => (
        <SectionRow key={draft.keys[index]} draft={draft} index={index} name={labels[index]} locked={locked} />
      ))}
      <div className="sections-foot">
        {adding ? (
          <form className="add-form" onSubmit={submit}>
            <input name="name" aria-label="New section name" placeholder="Section name, like Bridge" autoFocus
              onKeyDown={(event) => { if (event.key === "Escape") setAdding(false); }} />
            <button type="submit" className="button">Add</button>
          </form>
        ) : (
          <button type="button" className="text-button" disabled={locked || draft.plan.chunks.length >= 30}
            onClick={() => setAdding(true)}>
            <Plus size={14} aria-hidden="true" /> Add section
          </button>
        )}
      </div>
    </SectionsTarget>
  );
}

function SectionRow({ draft, index, name, locked }: { draft: Draft; index: number; name: string; locked: boolean }) {
  const { setDuration, addStyle, removeStyle, removeSection, flash } = useSession();
  const chunk = draft.plan.chunks[index];
  const seconds = chunk.duration_ms / 1000;
  const headroom = MAX_SECONDS - totalSeconds(draft.plan);
  const max = Math.min(MAX_SECONDS, seconds + headroom, Math.max(30, seconds + 10));
  const inputId = `${draft.keys[index]}-length`;
  const key = draft.keys[index];
  const fresh = flash?.key === `row:${key}`;
  const pulse = flash && [`row:${key}`, `duration:${key}`, `styles:${key}`].includes(flash.key) ? flash.stamp : null;

  return (
    <div className="section" data-fresh={fresh || undefined} style={{ "--i": index } as CSSProperties}>
      {pulse && <span className="flash" key={pulse} aria-hidden="true" />}
      <div className="section-head">
        <label htmlFor={inputId}>{name}</label>
        <button type="button" className="icon-button" aria-label={`Remove ${name}`} title={`Remove ${name}`}
          disabled={locked || draft.plan.chunks.length <= 1}
          onClick={() => { try { removeSection(index); } catch { /* shown in the note */ } }}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <StylesTarget className="styles" aria-label={`${name} styles`} styles={chunk.positive_styles}
        onAdd={(style: string) => addStyle(index, style, "agent")}
        onRemove={(style: string) => removeStyle(index, style, "agent")}>
        <StyleTags name={name} styles={chunk.positive_styles} locked={locked}
          onAdd={(style) => addStyle(index, style)} onRemove={(style) => removeStyle(index, style)} />
      </StylesTarget>

      <DurationTarget className="length" aria-label={`${name} duration`} value={seconds}
        onDuration={(value: number) => setDuration(index, value, "agent")}>
        <input id={inputId} type="range" min={MIN_SECONDS} max={max} step={1} value={seconds}
          disabled={locked} aria-valuetext={`${seconds} seconds`}
          onChange={(event) => { try { setDuration(index, Math.round(Number(event.target.value))); } catch { /* shown in the note */ } }} />
        <output htmlFor={inputId} className="numeric">{seconds}s</output>
      </DurationTarget>
    </div>
  );
}

function StyleTags({ name, styles, locked, onAdd, onRemove }: {
  name: string; styles: string[]; locked: boolean; onAdd: (style: string) => void; onRemove: (style: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <ul className="tags" aria-label={`${name} style tags`}>
      {styles.map((style) => (
        <li key={style} className="tag">
          {style}
          <button type="button" aria-label={`Remove ${style} from ${name}`} disabled={locked}
            onClick={() => { try { onRemove(style); } catch { /* shown in the note */ } }}>
            <X size={10} aria-hidden="true" />
          </button>
        </li>
      ))}
      <li>
        {adding ? (
          <form onSubmit={(event) => {
            event.preventDefault();
            const value = String(new FormData(event.currentTarget).get("style") ?? "").trim();
            if (value) { try { onAdd(value); } catch { /* shown in the note */ } }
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
