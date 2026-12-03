import { z } from "zod";
import { planSchema, requestedSeconds, samplePlanFor } from "../../../lib/music";
import { previewAudio } from "../../../lib/preview-audio";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("plan"), prompt: z.string().trim().min(1).max(2000) }),
  z.object({ action: z.literal("compose"), plan: planSchema }),
]);

export function GET() {
  return Response.json({ live: Boolean(process.env.ELEVENLABS_API_KEY) });
}

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid music request." }, { status: 400 });

  const input = parsed.data;
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const isPlan = input.action === "plan";
  if (!apiKey) {
    if (input.action === "plan") return Response.json({ plan: samplePlanFor(input.prompt), preview: true });
    return new Response(previewAudio(input.plan), { headers: { "Content-Type": "audio/wav" } });
  }

  const url = new URL(isPlan ? "/v1/music/plan" : "/v1/music", "https://api.elevenlabs.io");
  if (!isPlan) url.searchParams.set("output_format", "mp3_44100_128");
  const model_id = "music_v2_5";
  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(input.action === "plan"
        ? { model_id, prompt: input.prompt, music_length_ms: requestedSeconds(input.prompt) * 1000 }
        : { model_id, composition_plan: input.plan }),
      signal: AbortSignal.timeout(120000),
    });
    if (!upstream.ok) {
      return Response.json({ error: `ElevenLabs returned ${upstream.status}. Check Music access and try again.` }, { status: 502 });
    }
    if (isPlan) {
      const plan = planSchema.safeParse(await upstream.json());
      if (!plan.success) return Response.json({ error: "ElevenLabs returned an unsupported arrangement." }, { status: 502 });
      return Response.json({ plan: plan.data, preview: false });
    }
    return new Response(upstream.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not reach ElevenLabs Music. Try again." }, { status: 502 });
  }
}
