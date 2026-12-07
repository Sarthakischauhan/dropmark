"use client";

import { Matrix, loader } from "../elevenlabs-ui/matrix";
import { ShimmeringText } from "../elevenlabs-ui/shimmering-text";
import { Player } from "./player";
import { useOwnDraft, useSession } from "./session";

export function Transport() {
  const draft = useOwnDraft();
  const { take, takes, task, generate } = useSession();
  if (!draft) return null;
  const rendering = task === "render";
  const stale = take ? JSON.stringify(take.plan) !== JSON.stringify(draft.plan) : false;

  return (
    <div className="transport">
      {rendering ? (
        <div className="rendering" role="status">
          <Matrix rows={7} cols={7} frames={loader} fps={14} size={5} gap={2} ariaLabel="Rendering"
            palette={{ on: "var(--fg)", off: "var(--fg-2)" }} />
          <ShimmeringText text={`Rendering take ${takes.length + 1}…`} duration={1.6} startOnView={false} />
        </div>
      ) : take ? <Player take={take} /> : <span className="muted">No take yet</span>}

      <div className="actions">
        {take && !rendering && (
          <a className="button" href={take.url} download={`dropmark-take-${take.number}.${take.preview ? "wav" : "mp3"}`}>Download</a>
        )}
        <button type="button" className={`button${!take || stale ? " primary" : ""}`} disabled={rendering}
          onClick={() => void generate().catch(() => undefined)}>
          {rendering ? "Rendering…" : take ? (stale ? "Render new take" : "Render again") : "Render take"}
        </button>
      </div>
    </div>
  );
}
