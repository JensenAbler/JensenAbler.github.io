// Static (GitHub Pages) version of the SynthEvolve schema.
// The Replit app kept attractors in PostgreSQL via Drizzle; this build keeps them
// in the browser (localStorage), so only the plain types are needed here.

export interface Attractor {
  id: string;
  name: string;
  baseFreq: number;
  modDepth: number;
  modRate: number;
  filterFreq: number;
  harmonicDecay: number;
  noiseLevel: number;
  detuneSpread: number;
  midiVolume: number;
  midiVoiceStyle: string;
  masterVolume: number;
  harmonicsXAmplitude: number[] | null;
  harmonicsXPhase: number[] | null;
  harmonicsYAmplitude: number[] | null;
  harmonicsYPhase: number[] | null;
  freqRatioX: number | null;
  freqRatioY: number | null;
  phaseOffsetX: number | null;
  phaseOffsetY: number | null;
  harmonics: number[] | null;
  pathData: number[] | null;
  isPathBased: number | null;
  createdAt: string;
}

export type InsertAttractor = Partial<Omit<Attractor, "id" | "createdAt">> &
  Pick<Attractor, "name" | "baseFreq" | "modDepth" | "modRate" | "filterFreq" |
    "harmonicDecay" | "noiseLevel" | "detuneSpread" | "midiVolume" | "midiVoiceStyle">;
