# Dropmark

Dropmark is a music sketchpad and a demo of UI SDK primitives plus json-render running inside the Chat SDK. Describe a track, and the arrangement appears inline in the chat as generated UI. Shape it by dragging or by typing commands, which move the same controls. Then render a take and jump to the drop. See [DESIGN.md](DESIGN.md).

## Run locally

Requires Node 22 or newer and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Without a key, the app uses a sample arrangement and synthesizes a local WAV that follows the section durations. To use live music generation, copy `.env.example` to `.env.local`, set `ELEVENLABS_API_KEY` to a key with Music access, and restart. The key is server-side. For a protected deployment, set the same variable in the hosting dashboard and redeploy. Keep the key out of Git and public preview deployments.

## Record the demo

1. Send **Make a 20-second synthwave track with a slow intro and a punchy drop.**
2. Send **Set the intro to 4 seconds.** The duration control changes on screen.
3. Click **Render take** (or send **Generate the audio**).
4. Send **Play from the drop.** If a live composition uses a different name for the drop, use the visible section name or a timestamp.

## How it works

The Chat SDK adapter calls ElevenLabs Music for the structured arrangement and audio. The app builds a json-render spec from the returned section list and renders it as a Chat SDK widget. The Vercel UI SDK bridge discovers the mounted controls, and the adapter dispatches duration and playback actions through it. The inline player uses the [ElevenLabs UI Audio Player](https://github.com/elevenlabs/ui/blob/1909af6b522dc97f2ec8f49230be2e9a1a7f6e7e/apps/www/registry/elevenlabs-ui/ui/audio-player.tsx), adapted to Dropmark’s stylesheet. The demo recognizes a small vocabulary of chat commands and needs no second model provider or Symphony runtime.

The packed Chat SDK preview in `vendor/` comes from [Chat SDK PR #48](https://github.com/Sarthakischauhan/chat-sdk/pull/48). It lets the app install before the new SDK exports are published to npm.
