"use client";

import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { displayNames } from "./names";
import { SectionsTarget } from "./primitives";
import { SectionRow } from "./section-row";
import { useOwnDraft, useSession } from "./session";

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
    try { addSection(name, 6, draft.plan.chunks.length); setAdding(false); } catch {  }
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
