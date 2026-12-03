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

type Template = { match: RegExp; sections: [name: string, weight: number, styles: string[]][] };

/** Sample-mode arrangements, picked by genre words in the prompt so the demo works without an API key. */
const templates: Template[] = [
  { match: /lo-?fi|hip ?hop|boom ?bap|chill/i, sections: [
    ["Intro", 2, ["mellow keys", "vinyl crackle"]],
    ["Verse", 3, ["dusty drums", "upright bass"]],
    ["Hook", 3, ["warm rhodes chords", "dusty drums"]],
    ["Outro", 2, ["tape stop", "fading keys"]],
  ] },
  { match: /cinematic|orchestra|strings|trailer|score|epic/i, sections: [
    ["Opening", 3, ["soft strings", "low drone"]],
    ["Rise", 3, ["swelling strings", "taiko pulses"]],
    ["Climax", 3, ["big brass hit", "full orchestra"]],
    ["Resolve", 2, ["solo piano", "string pad"]],
  ] },
  { match: /pop|song|vocal|chorus|verse/i, sections: [
    ["Intro", 2, ["bright synth plucks"]],
    ["Verse", 3, ["vocal chops", "tight drums"]],
    ["Chorus", 3, ["big drums", "stacked synths"]],
    ["Verse", 3, ["vocal chops", "tight drums"]],
    ["Chorus", 3, ["big drums", "stacked synths"]],
  ] },
  { match: /.*/, sections: [
    ["Intro", 3, ["warm synth pads", "instrumental"]],
    ["Build", 3, ["rising synth arpeggio"]],
    ["Drop", 4, ["punchy drums", "synth bass"]],
  ] },
];

/** "20-second", "30 sec", "1 minute", "90s" → seconds. Falls back to 20, the API's default length here. */
export function requestedSeconds(prompt: string) {
  const minutes = /(\d+(?:\.\d+)?)\s*-?\s*(?:minutes?|mins?)\b/i.exec(prompt);
  const seconds = /(\d+)\s*-?\s*(?:seconds?|secs?|s)\b/i.exec(prompt);
  const value = minutes ? Number(minutes[1]) * 60 : seconds ? Number(seconds[1]) : 20;
  return Math.min(120, Math.max(10, Math.round(value)));
}

export function samplePlanFor(prompt: string): Plan {
  const template = templates.find(({ match }) => match.test(prompt))!;
  const total = requestedSeconds(prompt);
  const weight = template.sections.reduce((sum, [, w]) => sum + w, 0);
  const lengths = template.sections.map(([, w]) => Math.max(3, Math.round((w / weight) * total)));
  // Rounding drifts by a second or two: settle the difference on the longest section so the total is exact.
  const drift = total - lengths.reduce((a, b) => a + b, 0);
  const longest = lengths.indexOf(Math.max(...lengths));
  lengths[longest] = Math.max(3, lengths[longest] + drift);
  while (lengths.reduce((a, b) => a + b, 0) > 120) lengths[lengths.indexOf(Math.max(...lengths))] -= 1;
  return {
    chunks: template.sections.map(([name, , styles], i) => ({
      text: `[${name}]`, duration_ms: lengths[i] * 1000, positive_styles: styles, negative_styles: [],
    })),
  };
}

/** A blank section for "add a bridge after the verse". */
export function newSection(name: string, seconds: number): Plan["chunks"][number] {
  const clean = name.trim().replace(/^\w/, (c) => c.toUpperCase());
  return { text: `[${clean}]`, duration_ms: seconds * 1000, positive_styles: [clean.toLowerCase()], negative_styles: [] };
}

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
