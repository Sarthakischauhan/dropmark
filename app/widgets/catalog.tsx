"use client";

/**
 * The json-render side of the kit. The adapter never sends JSX: it sends a spec naming widgets from
 * this catalog, and the chat SDK renders it inside the assistant turn. Add a widget here and it can
 * appear in any reply.
 */
import { defineCatalog } from "@json-render/core";
import { defineRegistry } from "@json-render/react";
import { schema } from "@json-render/react/schema";
import { JSON_RENDER_WIDGET, createWidgetRegistry } from "@sarchauhan/chat";
import { createGeneratedView } from "@sarchauhan/chat/generative-ui";
import { z } from "zod";
import { Arrangement } from "./arrangement";
import { Sections } from "./sections";
import { Takes } from "./takes";
import { Timeline } from "./timeline";
import { Transport } from "./transport";

const owned = z.object({ id: z.string().min(1) });
const container = z.object({ id: z.string().min(1), view: z.string().min(1) });
const parts = ["Timeline", "Sections", "Transport", "Takes"] as const;
type Part = (typeof parts)[number];

const catalog = defineCatalog(schema, {
  components: {
    Arrangement: { props: container, description: "One rendered copy of an arrangement (view). Its children are the widgets below." },
    Timeline: { props: owned, description: "Lanes sized by duration, waveform, playhead and loop region." },
    Sections: { props: owned, description: "Editable rows: name, style tags, length. Agent: add and remove sections." },
    Transport: { props: owned, description: "Player with level meter, render and download." },
    Takes: { props: owned, description: "Rendered takes for this arrangement. Agent: switch take." },
  },
  actions: {},
});

const { registry } = defineRegistry(catalog, {
  components: {
    Arrangement: ({ props, children }) => <Arrangement id={props.id} view={props.view}>{children}</Arrangement>,
    Timeline: () => <Timeline />,
    Sections: () => <Sections />,
    Transport: () => <Transport />,
    Takes: () => <Takes />,
  },
});

const specSchema = z.object({
  root: z.string(),
  elements: z.record(z.string(), z.union([
    z.object({ type: z.literal("Arrangement"), props: container, children: z.array(z.string()).max(8) }),
    z.object({ type: z.enum(parts), props: owned, children: z.tuple([]) }),
  ])),
}).superRefine(({ root, elements }, context) => {
  const container = Object.hasOwn(elements, root) ? elements[root] : undefined;
  if (container?.type !== "Arrangement" || container.children.some((key) => !Object.hasOwn(elements, key) || elements[key].type === "Arrangement")) {
    context.addIssue({ code: "custom", message: "Invalid arrangement view." });
  }
});

/**
 * The spec for one arrangement reply. `id` is the arrangement; `view` is this rendered copy of it.
 * Each command's reply renders a new view of the same arrangement, so the live widget follows the
 * conversation down while earlier views fold away. Reorder or drop parts to change what a reply shows.
 */
export function arrangementSpec(id: string, view: string, show: readonly Part[] = parts): z.infer<typeof specSchema> {
  return {
    root: view,
    elements: {
      [view]: { type: "Arrangement", props: { id, view }, children: show.map((part) => `${view}:${part}`) },
      ...Object.fromEntries(show.map((part) => [`${view}:${part}`, { type: part, props: { id }, children: [] }])),
    },
  };
}

export const widgets = {
  ...createWidgetRegistry(undefined),
  [JSON_RENDER_WIDGET]: createGeneratedView({
    registry,
    parseSpec(input) {
      const result = specSchema.safeParse(input);
      return result.success ? result.data : undefined;
    },
  }),
};
