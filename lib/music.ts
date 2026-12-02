import { z } from "zod";

export const planSchema = z.object({
  chunks: z.array(z.object({
    text: z.string().min(1).max(2000),
    duration_ms: z.number().int().min(3000).max(120000),
    positive_styles: z.array(z.string().max(300)).max(50).default([]),
    negative_styles: z.array(z.string().max(300)).max(50).default([]),
    context_adherence: z.enum(["low", "medium", "high"]).optional(),
  })).min(1).max(30),
}).refine(({ chunks }) => chunks.reduce((total, chunk) => total + chunk.duration_ms, 0) <= 120000,
  "This studio supports up to two minutes per track.");

export type Plan = z.infer<typeof planSchema>;

export function sectionName(text: string) {
  return /^\s*\[([^\]]+)\]/.exec(text)?.[1] ?? text.split("\n")[0].slice(0, 48);
}

export const samplePlan: Plan = {
  chunks: [
    { text: "[Intro]", duration_ms: 6000, positive_styles: ["warm synth pads", "instrumental"], negative_styles: [] },
    { text: "[Build]", duration_ms: 6000, positive_styles: ["rising synth arpeggio"], negative_styles: [] },
    { text: "[Drop]", duration_ms: 8000, positive_styles: ["punchy drums", "synth bass"], negative_styles: [] },
  ],
};

export function totalSeconds(plan: Plan) {
  return plan.chunks.reduce((sum, chunk) => sum + chunk.duration_ms, 0) / 1000;
}

export function sectionStart(plan: Plan, index: number) {
  return plan.chunks.slice(0, index).reduce((sum, chunk) => sum + chunk.duration_ms, 0) / 1000;
}

export function clock(seconds: number) {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function samePlan(a: Plan, b: Plan) {
  return a.chunks.length === b.chunks.length
    && a.chunks.every((chunk, i) => chunk.text === b.chunks[i].text && chunk.duration_ms === b.chunks[i].duration_ms);
}
