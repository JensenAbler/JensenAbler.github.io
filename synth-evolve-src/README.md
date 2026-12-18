# SynthEvolve source

Source for [synth-evolve.html](../synth-evolve.html): a grammar-based evolving synth with Web MIDI input
(made for the Playtronica TouchMe) and a Lissajous oscilloscope. It was first built on Replit in January 2026
and moved here in December 2026.

## What changed from the Replit version

- No server or database. The Replit app saved attractors in PostgreSQL through an Express API.
  Here `client/src/lib/local-store.ts` answers the same `/api/attractors` requests in the browser and keeps
  attractors in `localStorage`, seeded with the eight built-in shapes on first visit.
- The Export button is gone. It asked the Replit server to package a standalone copy of the project.
- The app renders without a router, since it is served from a file path rather than `/`.
- The build makes one self-contained HTML file, like the other pieces on this site, and loads the
  site's shared Back and fullscreen buttons (`/portfolio-controls.js`). The connection status moved down
  to make room for them.
- Unused UI components and server-only packages were dropped.

## Build

```bash
npm ci
npm run check
npm run build
cp dist/index.html ../synth-evolve.html
```
