import { createUIMessageStream, createUIMessageStreamResponse } from "ai";
import { z } from "zod";
import { commandSchema } from "../../../lib/command-schema";
import { POST as assistant } from "../assistant/route";

const maxBytes = 8192;
const inputSchema = z.object({
  id: z.string().min(1).max(256),
  message: z.object({
    role: z.literal("user"),
    parts: z.array(z.object({ type: z.literal("text"), text: z.string() })).min(1).max(32),
  }),
  provider: z.unknown().optional(),
  model: z.unknown().optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    if (Number(request.headers.get("content-length")) > maxBytes) {
      return Response.json({ error: "Request is too large." }, { status: 413 });
    }
    const reader = request.body?.getReader();
    if (!reader) return Response.json({ error: "A JSON request body is required." }, { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return Response.json({ error: "Request is too large." }, { status: 413 });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return Response.json({ error: "Could not read JSON request." }, { status: 400 });
  }
  const input = inputSchema.safeParse(body);
  if (!input.success) return Response.json({ error: "Invalid chat request." }, { status: 400 });
  const text = input.data.message.parts.map((part) => part.text).join("");
  if (!text.trim() || text.trim().length > 2000) {
    return Response.json({ error: "Enter a command between 1 and 2000 characters." }, { status: 400 });
  }
  const response = await assistant(new Request(request.url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    signal: request.signal,
  }));
  if (!response.ok) return response;
  const result = z.object({ command: commandSchema }).safeParse(await response.json());
  if (!result.success) return Response.json({ error: "AI assistant returned an invalid command." }, { status: 502 });
  const command = result.data.command;
  const stream = createUIMessageStream({
    execute({ writer }) {
      writer.write({ type: "start" });
      writer.write({ type: "data-command", data: command });
      writer.write({ type: "finish" });
    },
  });
  return createUIMessageStreamResponse({ stream });
}
