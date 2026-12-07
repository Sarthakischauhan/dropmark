"use client";

import { HomeWaveform } from "./home-waveform";

export function Home({ onSelect, disabled }: { onSelect: (text: string) => void; disabled: boolean }) {
  const suggestions = [
    { title: "Lo-fi focus loop", prompt: "Make a 30-second lo-fi loop for focused work" },
    { title: "Synthwave soundtrack", prompt: "Make a 40-second synthwave track for a night drive" },
    { title: "Upbeat pop sketch", prompt: "Make a 40-second pop song with two verses and two choruses" },
    { title: "Cinematic score", prompt: "Make a 45-second cinematic score that builds to a dramatic finale" },
  ];
  return <div className="home"><div className="home-copy"><HomeWaveform /><h1>Let’s make something.</h1><p>What should we make today?</p><div className="suggestions" aria-label="Track ideas">{suggestions.map(({ title, prompt }) => <button key={title} type="button" disabled={disabled} onClick={() => onSelect(prompt)}><span>{title}</span><span>{prompt}</span></button>)}</div></div></div>;
}
