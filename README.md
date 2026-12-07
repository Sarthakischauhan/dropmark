# Dropmark

Dropmark is a music sketchpad and a demo of UI SDK primitives plus json-render running inside the Chat SDK. Describe a track, and the arrangement appears inline in the chat as generated UI. Shape it by dragging or by typing commands, which move the same controls. Then render a take and jump to the drop. See [DESIGN.md](DESIGN.md).

## Run locally

Requires Node 22 or newer and npm. The regression tests require Node 22.15 or newer.

```sh
npm ci
npm run dev
```

Copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` and an `ELEVENLABS_API_KEY` with Music access, then restart and open http://localhost:3000. `ANTHROPIC_MODEL` is optional and defaults to `claude-haiku-5-5`. Both keys remain server-side. Requests incur provider charges; there is no sample fallback or built-in spending limit. The endpoints have no authentication or rate limiting, so do not expose this app publicly without adding protection and provider-side spending controls.

## Record the demo

Follow [DEMO.md](DEMO.md): a scene-by-scene script with the exact commands and what to point at. Type `help` in the app for the full command list.

## How it works

The Chat SDK adapter calls ElevenLabs Music for the structured arrangement and audio. Each reply carries a json-render spec built from a small widget catalog (timeline, sections, transport, takes), rendered inside the assistant turn. Every editable control in those widgets is a Vercel UI SDK primitive, and the adapter applies chat commands through the UI SDK bridge (`ui_act`), so a typed command and a click run through the same control. [WIDGETS.md](WIDGETS.md) explains the pieces and shows how to add a widget.

The player, level meter and render status use [ElevenLabs UI](https://github.com/elevenlabs/ui) components (Audio Player, Matrix, ShimmeringText) copied in at commit `1909af6` and adapted to Dropmark’s stylesheet. The Vercel AI SDK interprets requests as validated commands; the Chat SDK adapter executes supported actions through the existing UI SDK bridge. See [ASSISTANT.md](ASSISTANT.md) for the integration and its limitations.

The packed Chat SDK preview in `vendor/` comes from [Chat SDK PR #48](https://github.com/Sarthakischauhan/chat-sdk/pull/48). It lets the app install before the new SDK exports are published to npm.
