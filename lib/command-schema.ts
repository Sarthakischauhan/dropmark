import { z } from "zod";
import type { Command } from "./commands";

const label = z.string().trim().min(1).max(200);
const seconds = z.number().finite().min(0).max(120);
const position = z.union([
  z.object({ where: z.literal("end") }),
  z.object({ where: z.enum(["before", "after"]), section: label }),
]);

export const commandSchema: z.ZodType<Command> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("compose"), prompt: z.string().trim().min(1).max(2000) }),
  z.object({ kind: z.literal("duration"), section: label, seconds }),
  z.object({ kind: z.literal("add-style"), section: label, style: label }),
  z.object({ kind: z.literal("remove-style"), section: label, style: label }),
  z.object({ kind: z.literal("add-section"), name: label, seconds, position }),
  z.object({ kind: z.literal("remove-section"), section: label }),
  z.object({ kind: z.literal("render") }),
  z.object({ kind: z.literal("play"), from: z.union([z.object({ section: label }), z.object({ seconds })]).optional() }),
  z.object({ kind: z.literal("volume"), value: z.number().finite().min(0).max(100) }),
  z.object({ kind: z.literal("speed"), value: z.number().finite().min(0.5).max(2) }),
  z.object({ kind: z.literal("pause") }),
  z.object({ kind: z.literal("loop"), section: label }),
  z.object({ kind: z.literal("unloop") }),
  z.object({ kind: z.literal("take"), number: z.number().int().min(1).max(10000) }),
  z.object({ kind: z.literal("help") }),
  z.object({ kind: z.literal("unknown") }),
]);
