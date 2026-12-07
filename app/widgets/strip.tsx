"use client";

import { type Plan } from "../../lib/music";
import { displayNames } from "./names";

export function Strip({ plan }: { plan: Plan }) {
  const labels = displayNames(plan);
  return (
    <div className="retired-strip" aria-hidden="true">
      {plan.chunks.map((chunk, index) => <span key={index} style={{ flexGrow: chunk.duration_ms }}>{labels[index]}</span>)}
    </div>
  );
}
