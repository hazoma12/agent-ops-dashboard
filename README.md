# Agent ops console

A working build of the Photoshop design: an operations console for AI agents
with a live 3D "agent city".

```
npm install
npm run dev            # local dev server
npm run build          # dist/
npm run build:single   # dist-single/index.html, everything inlined (used for the preview)
```

## What's in it

- **Agent city** (`src/city/scene.ts`): three.js, orthographic isometric camera, one tower per
  agent. Tower height is proportional to runs today, roofs glow while an agent is active, streets
  carry lit data lines with pulses running along them, bloom via `UnrealBloomPass`. Drag to pan,
  ctrl+wheel or pinch to zoom, two fingers on touch (one finger still scrolls the page).
  Labels are HTML, re-anchored to their towers every frame (`src/city/CityView.tsx`).
- **Panels** (`src/components`): stat strip (segments re-label the tiles), run success rate
  (stepped line, peak-hour bars, day average, hover tooltip), agent sparkline with an hour
  scrubber, budget gauge (+/- change the daily limit), live tasks with approve/decline,
  latency (p50/p95 toggle) and spend.
- **Data** (`src/data/model.ts`): one mock state object, stepped every 2 s. Everything on screen
  is derived from it, so the totals agree (spend columns add up to the total, the success
  headline is run-weighted, the city follows agent status). Pause with the "Live" chip.

To wire real data, replace `initialState()` / `step()` with your API and keep the `State` shape.

Layouts: the design layout from 1200 px up, a two-column layout below that, a single column
under 900 px. Respects `prefers-reduced-motion`.
