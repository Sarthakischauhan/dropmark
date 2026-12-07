"use client";

import { useEffect, useRef } from "react";

export function HomeWaveform() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let request = 0;
    let last = 0;
    let elapsed = 0;
    let width = 0;
    let height = 0;
    const glyphs = ".:+*x#%@";
    const columns = 768;
    const samplesPerColumn = 24;
    const lows = new Float32Array(columns);
    const highs = new Float32Array(columns);
    const random = (value: number) => {
      const result = Math.sin(value * 127.1 + 311.7) * 43758.5453;
      return result - Math.floor(result);
    };
    for (let x = 0; x < columns; x++) {
      let low = 0;
      let high = 0;
      for (let sample = 0; sample < samplesPerColumn; sample++) {
        const t = (x + sample / samplesPerColumn) / columns;
        const beat = t * 32;
        const beatIndex = Math.floor(beat);
        const age = beat - beatIndex;
        const phrase = 0.55 + 0.25 * Math.sin(t * Math.PI * 4 - 0.8) + 0.12 * Math.sin(t * Math.PI * 10);
        const kick = Math.exp(-age * 11) * (beatIndex % 4 === 0 ? 0.85 : 0.4);
        const snare = Math.exp(-age * 18) * (beatIndex % 4 === 2 ? 0.65 : 0.12);
        const tone = Math.sin(t * Math.PI * 2 * 192) * 0.5 + Math.sin(t * Math.PI * 2 * 311) * 0.28 + Math.sin(t * Math.PI * 2 * 487) * 0.22;
        const noise = random(x * samplesPerColumn + sample) * 2 - 1;
        const signal = phrase * tone * 0.52 + kick * Math.sin(t * Math.PI * 2 * 96) + snare * noise;
        low = Math.min(low, signal);
        high = Math.max(high, signal);
      }
      lows[x] = Math.max(-1, low);
      highs[x] = Math.min(1, high);
    }
    const palette = Array.from({ length: 24 }, (_, index) => `hsl(${255 + 25 * Math.sin(index * Math.PI / 12)} 65% ${48 + 8 * Math.sin(index * Math.PI / 12)}%)`);
    const atlas = document.createElement("canvas");
    atlas.width = glyphs.length * 14;
    atlas.height = palette.length * 16;
    const atlasContext = atlas.getContext("2d");
    if (!atlasContext) return;
    atlasContext.font = "600 10px monospace";
    for (let color = 0; color < palette.length; color++) {
      atlasContext.fillStyle = palette[color];
      for (let glyph = 0; glyph < glyphs.length; glyph++) atlasContext.fillText(glyphs[glyph], glyph * 14 + 2, color * 16 + 11);
    }

    const draw = () => {
      const ratio = window.devicePixelRatio || 1;
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      context.setTransform(pixelWidth / 672, 0, 0, pixelHeight / 150, 0, 0);
      context.clearRect(0, 0, 672, 150);
      const phase = elapsed / 1000;
      for (let x = 0; x < 96; x++) {
        const position = (x + phase * 7) % columns;
        const index = Math.floor(position);
        const next = (index + 1) % columns;
        const fraction = position - index;
        const edge = Math.min(1, (x + 2) / 10, (97 - x) / 10);
        const sway = Math.sin(x * 0.08 - phase * 0.9) * 0.09 * edge;
        const low = Math.max(-1, (lows[index] * (1 - fraction) + lows[next] * fraction) * 1.2 * edge + sway);
        const high = Math.min(1, (highs[index] * (1 - fraction) + highs[next] * fraction) * 1.2 * edge + sway);
        const color = Math.floor((x * 0.25 + phase * 1.5) % palette.length);
        for (let row = 0; row < 19; row++) {
          const level = (9 - row) / 9;
          if (level < low || level > high) continue;
          const extent = level >= 0 ? high : -low;
          const intensity = 1 - Math.abs(level) / (extent + 0.12);
          const texture = Math.floor(random(index * 23 + row * 71) * 3);
          const glyph = Math.min(glyphs.length - 1, Math.floor(intensity * 5) + texture);
          context.drawImage(atlas, glyph * 14, color * 16, 14, 16, x * 7 - 2, row * 7.5 - 3, 14, 16);
        }
      }
    };
    const tick = (time: number) => {
      if (!last) last = time;
      if (time - last >= 33) {
        elapsed += time - last;
        last = time;
        draw();
      }
      request = requestAnimationFrame(tick);
    };
    const update = () => {
      cancelAnimationFrame(request);
      last = 0;
      if (motion.matches) elapsed = 0;
      if (!document.hidden) {
        draw();
        if (!motion.matches) request = requestAnimationFrame(tick);
      }
    };
    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      if (!document.hidden) draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("resize", resize);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    resize();
    update();
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return <div className="home-waveform" aria-hidden="true"><canvas ref={canvasRef} /></div>;
}
