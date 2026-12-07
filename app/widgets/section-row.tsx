"use client";

import { X } from "lucide-react";
import { type CSSProperties } from "react";
import { totalSeconds } from "../../lib/music";
import { DurationTarget, MAX_SECONDS, MIN_SECONDS, StylesTarget } from "./primitives";
import { useSession, type Draft } from "./session";
import { StyleTags } from "./style-tags";

export function SectionRow({ draft, index, name, locked }: { draft: Draft; index: number; name: string; locked: boolean }) {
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
          onClick={() => { try { removeSection(index); } catch {  } }}>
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
          onChange={(event) => { try { setDuration(index, Math.round(Number(event.target.value))); } catch {  } }} />
        <output htmlFor={inputId} className="numeric">{seconds}s</output>
      </DurationTarget>
    </div>
  );
}
