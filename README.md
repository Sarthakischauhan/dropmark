# Dropmark

Dropmark is a music sketchpad and a demo of UI SDK primitives plus json-render running inside the Chat SDK. Describe a track, and the arrangement appears inline in the chat as generated UI. Shape it by dragging or by typing commands, which move the same controls. Then render a take and jump to the drop. See [DESIGN.md](DESIGN.md).

## Run locally

Requires Node 22 or newer and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Without a key, the app runs in sample mode: it picks an arrangement from the genre words in your prompt (synthwave, lo-fi, pop, cinematic), scales it to the length you ask for, and synthesizes a local WAV that follows the section durations. To use live music generation, copy `.env.example` to `.env.local`, set `ELEVENLABS_API_KEY` to a key with Music access, and restart. The key is server-side. For a protected deployment, set the same variable in the hosting dashboard and redeploy. Keep the key out of Git and public preview deployments.

## Record the demo

Follow [DEMO.md](DEMO.md): a scene-by-scene script with the exact commands and what to point at. Type `help` in the app for the full command list.

## How it works

The Chat SDK adapter calls ElevenLabs Music for the structured arrangement and audio. Each reply carries a json-render spec built from a small widget catalog (timeline, sections, transport, takes), rendered inside the assistant turn. Every editable control in those widgets is a Vercel UI SDK primitive, and the adapter applies chat commands through the UI SDK bridge (`ui_act`), so a typed command and a click run through the same control. [WIDGETS.md](WIDGETS.md) explains the pieces and shows how to add a widget.

The player, level meter and render status use [ElevenLabs UI](https://github.com/elevenlabs/ui) components (Audio Player, Matrix, ShimmeringText) copied in at commit `1909af6` and adapted to Dropmark’s stylesheet. The demo recognizes a fixed vocabulary of chat commands and needs no second model provider or Symphony runtime.

The packed Chat SDK preview in `vendor/` comes from [Chat SDK PR #48](https://github.com/Sarthakischauhan/chat-sdk/pull/48). It lets the app install before the new SDK exports are published to npm.
