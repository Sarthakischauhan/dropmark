"use client";

import { useEffect, useRef, useState } from "react";
import { useAudioPlayer } from "../elevenlabs-ui/audio-player";
import { Matrix } from "../elevenlabs-ui/matrix";

const COLUMNS = 12;
const graphs = new WeakMap<HTMLAudioElement, { context: AudioContext; analyser: AnalyserNode }>();

function graphFor(audio: HTMLAudioElement) {
  let graph = graphs.get(audio);
  if (!graph) {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.75;
    context.createMediaElementSource(audio).connect(analyser);
    analyser.connect(context.destination);
    graph = { context, analyser };
    graphs.set(audio, graph);
  }
  return graph;
}

export function Meter() {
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
