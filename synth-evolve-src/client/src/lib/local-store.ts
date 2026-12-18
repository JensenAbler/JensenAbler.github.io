// In-browser stand-in for the Replit server's /api/attractors routes.
// The Replit version saved attractors in PostgreSQL; on GitHub Pages there is no
// server, so attractors live in this browser's localStorage instead.
import type { Attractor, InsertAttractor } from '@shared/schema';
import { generateDefaultAttractors } from '@/lib/default-attractors';

const STORAGE_KEY = 'synth-evolve:attractors:v1';

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'a-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function toAttractor(data: InsertAttractor, createdAt: string): Attractor {
  return {
    masterVolume: 1.0,
    harmonicsXAmplitude: [1],
    harmonicsXPhase: [0],
    harmonicsYAmplitude: [1],
    harmonicsYPhase: [0.25],
    freqRatioX: 1,
    freqRatioY: 1,
    phaseOffsetX: 0,
    phaseOffsetY: 0,
    harmonics: [1],
    pathData: null,
    isPathBased: 0,
    ...data,
    id: newId(),
    createdAt,
  } as Attractor;
}

function seedDefaults(): Attractor[] {
  // Mirror the server's first-run seeding: give each default a distinct
  // createdAt so the newest-first order is stable.
  const base = Date.now();
  const defaults = generateDefaultAttractors();
  return defaults.map((d, i) => toAttractor(d, new Date(base - i * 1000).toISOString()));
}

function readAll(): Attractor[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as Attractor[];
    }
  } catch {
    // fall through to seeding
  }
  const seeded = seedDefaults();
  writeAll(seeded);
  return seeded;
}

function writeAll(list: Attractor[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage can be unavailable (private mode, blocked third-party storage in
    // an iframe). Keep working for this visit without saving.
    memoryFallback = list;
  }
}

let memoryFallback: Attractor[] | null = null;

function all(): Attractor[] {
  if (memoryFallback) return memoryFallback;
  return readAll();
}

function sortNewestFirst(list: Attractor[]): Attractor[] {
  return [...list].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Handles the same requests the Replit server handled. Returns null for other URLs. */
export function handleLocalApi(method: string, url: string, data?: unknown): Response | null {
  const path = url.split('?')[0];
  if (!path.startsWith('/api/attractors')) return null;
  const rest = path.slice('/api/attractors'.length).replace(/^\//, '');
  const m = method.toUpperCase();

  if (rest === '') {
    if (m === 'GET') return json(200, sortNewestFirst(all()));
    if (m === 'POST') {
      const body = data as InsertAttractor | undefined;
      if (!body || typeof body.name !== 'string') {
        return json(400, { error: 'Invalid attractor data' });
      }
      const created = toAttractor(body, new Date().toISOString());
      writeAll([...all(), created]);
      return json(201, created);
    }
  } else {
    const id = decodeURIComponent(rest);
    const list = all();
    const found = list.find((a) => a.id === id);
    if (m === 'GET') return found ? json(200, found) : json(404, { error: 'Attractor not found' });
    if (m === 'DELETE') {
      if (!found) return json(404, { error: 'Attractor not found' });
      writeAll(list.filter((a) => a.id !== id));
      return json(204);
    }
  }
  return json(405, { error: 'Method not allowed' });
}
