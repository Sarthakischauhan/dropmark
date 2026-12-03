"use client";

import { useEffect, useRef, useState } from "react";
import { clock, totalSeconds } from "../../lib/music";
import { AudioPlayerButton, useAudioPlayer, useAudioPlayerTime } from "../elevenlabs-ui/audio-player";
import { Matrix, loader } from "../elevenlabs-ui/matrix";
import { ShimmeringText } from "../elevenlabs-ui/shimmering-text";
import { PlaybackTarget } from "./primitives";
import { useOwnDraft, useSession, type Take } from "./session";

/** Player, level meter, render and download: everything about hearing the arrangement. */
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

function Player({ take }: { take: Take }) {
  const player = useAudioPlayer();
  const time = useAudioPlayerTime();
  const { loop, setLoop } = useSession();
  const length = player.duration && Number.isFinite(player.duration) ? player.duration : totalSeconds(take.plan);
  const looping = loop && loop.takeId === take.id ? loop : null;

  // Keep the playhead inside the loop region.
  useEffect(() => {
    if (looping && player.isPlaying && (time >= looping.end - 0.04 || time < looping.start - 0.25)) player.seek(looping.start);
  }, [looping, player, time]);

  async function playFrom(seconds: number) {
    const audio = player.ref.current;
    if (!audio || !Number.isFinite(seconds) || seconds < 0) throw new Error("That is not a valid position.");
    if (Number.isFinite(audio.duration) && seconds >= audio.duration) throw new Error("That position is past the end of the take.");
    player.seek(seconds);
    await player.play();
  }

  return (
    <PlaybackTarget className="player" aria-label={`Take ${take.number} playback`}
      onPlayFrom={playFrom}
      onPause={player.pause}
      onLoop={async (start: number, end: number, label: string) => {
        if (!(end > start) || start < 0 || end > length + 0.5) throw new Error("That loop is outside the take.");
        setLoop({ takeId: take.id, start, end, label });
        await playFrom(start);
      }}
      onClearLoop={() => setLoop(null)}>
      <AudioPlayerButton />
      <div className="player-readout">
        <span className="numeric">{clock(time)} / {clock(length)}</span>
        <span className="muted">Take {take.number}{looping ? ` · looping ${looping.label.toLowerCase()}` : ""}</span>
      </div>
      <Meter />
    </PlaybackTarget>
  );
}

/* Level meter: the playing audio through an AnalyserNode, drawn on ElevenLabs' Matrix in VU mode. */

const COLUMNS = 12;
const graphs = new WeakMap<HTMLAudioElement, { context: AudioContext; analyser: AnalyserNode }>();

function graphFor(audio: HTMLAudioElement) {
  let graph = graphs.get(audio);
  if (!graph) {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.75;
    // An element can only feed one source node, so the graph is made once and kept.
    context.createMediaElementSource(audio).connect(analyser);
    analyser.connect(context.destination);
    graph = { context, analyser };
    graphs.set(audio, graph);
  }
  return graph;
}

function Meter() {
  const player = useAudioPlayer();
  const [levels, setLevels] = useState<number[]>(() => Array(COLUMNS).fill(0));
  const frame = useRef(0);

  useEffect(() => {
    const audio = player.ref.current;
    if (!player.isPlaying || !audio) {
      setLevels(Array(COLUMNS).fill(0));
      return;
    }
    let graph: ReturnType<typeof graphFor>;
    try { graph = graphFor(audio); } catch { return; }
    void graph.context.resume();
    const bins = new Uint8Array(graph.analyser.frequencyBinCount);
    const tick = () => {
      graph.analyser.getByteFrequencyData(bins);
      // Log-spaced bands so bass and treble both get columns.
      const next = Array.from({ length: COLUMNS }, (_, col) => {
        const from = Math.floor(Math.pow(bins.length, col / COLUMNS));
        const to = Math.max(from + 1, Math.floor(Math.pow(bins.length, (col + 1) / COLUMNS)));
        let peak = 0;
        for (let i = from; i < to; i++) peak = Math.max(peak, bins[i]);
        return Math.min(1, (peak / 255) * 1.15);
      });
      setLevels(next);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [player.isPlaying, player.ref]);

  return (
    <Matrix className="meter" rows={7} cols={COLUMNS} mode="vu" levels={levels} size={4} gap={2}
      ariaLabel="Level meter" palette={{ on: "var(--fg)", off: "var(--fg-2)" }} />
  );
}
