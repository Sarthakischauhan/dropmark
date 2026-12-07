"use client";

import { clock, totalSeconds } from "../../lib/music";
import { region } from "./names";
import { type Retired } from "./session";
import { Strip } from "./strip";

export function RetiredView({ retired, current }: { retired: Retired; current?: number }) {
  return (
    <div className="retired" aria-label={`${region(retired.number)}, replaced`}>
      <Strip plan={retired.plan} />
      <p className="muted">
        {region(retired.number)} · {clock(totalSeconds(retired.plan))} · replaced{current ? ` by arrangement ${current}` : ""}
      </p>
    </div>
  );
}
