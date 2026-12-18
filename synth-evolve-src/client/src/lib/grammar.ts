// Grammar-based evolution system for synthesizer parameters
// Uses Fourier-based harmonic representation for arbitrary shape generation

export interface ShapeArchetype {
  // Fourier coefficients for X and Y axes
  // Each harmonic has an amplitude and phase
  harmonicsXAmplitude: number[];
  harmonicsXPhase: number[];
  harmonicsYAmplitude: number[];
  harmonicsYPhase: number[];
}

export interface GrammarState {
  shape_archetype: string;
  base_frequency: string;
  modulation_style: string;
  brightness: string;
  texture: string;
  midi_incorporation: string;
  midi_voice_style: string;
  arpeggiator_style: string;
}

export interface ResolvedParameters {
  // Fourier-based shape parameters
  // Each axis has amplitude and phase arrays for N harmonics
  harmonicsXAmplitude: number[];
  harmonicsXPhase: number[];
  harmonicsYAmplitude: number[];
  harmonicsYPhase: number[];
  
  // Base frequency
  baseFreq: number;
  
  // Modulation
  modDepth: number;
  modRate: number;
  
  // Brightness
  filterFreq: number;
  harmonicDecay: number;
  
  // Texture
  noiseLevel: number;
  detuneSpread: number;
  
  // MIDI incorporation
  midiVolume: number;
  midiVoiceStyle: string;
  
  // Arpeggiator
  arpPattern: string;
  arpOctaves: number;
  arpDivision: number;
  arpGate: number;
  
  // Master output
  masterVolume: number;
}

// Helper to convert legacy freqRatio/phaseOffset to Fourier format
// For simple Lissajous: X = sin(fx*t + phiX), Y = sin(fy*t + phiY)
// We express as first N harmonics where amplitude[i] applies to harmonic (i+1)
export function legacyToFourier(
  freqRatioX: number, 
  freqRatioY: number, 
  phaseOffsetX: number, 
  phaseOffsetY: number
): ShapeArchetype {
  // For Lissajous curves, we only need the fundamental harmonic
  // The freq ratio becomes which harmonic slot has amplitude
  // e.g., freqRatio=2 means the 2nd harmonic has amplitude 1
  const maxHarmonic = Math.max(Math.round(freqRatioX), Math.round(freqRatioY), 1);
  const harmonicsXAmplitude = new Array(maxHarmonic).fill(0);
  const harmonicsXPhase = new Array(maxHarmonic).fill(0);
  const harmonicsYAmplitude = new Array(maxHarmonic).fill(0);
  const harmonicsYPhase = new Array(maxHarmonic).fill(0);
  
  // Place amplitude at the appropriate harmonic slot (0-indexed)
  const xIdx = Math.round(freqRatioX) - 1;
  const yIdx = Math.round(freqRatioY) - 1;
  
  if (xIdx >= 0 && xIdx < maxHarmonic) {
    harmonicsXAmplitude[xIdx] = 1;
    harmonicsXPhase[xIdx] = phaseOffsetX;
  }
  if (yIdx >= 0 && yIdx < maxHarmonic) {
    harmonicsYAmplitude[yIdx] = 1;
    harmonicsYPhase[yIdx] = phaseOffsetY;
  }
  
  return { harmonicsXAmplitude, harmonicsXPhase, harmonicsYAmplitude, harmonicsYPhase };
}

// Shape archetypes converted to Fourier-based representation
// Each shape is defined by harmonic amplitudes and phases for X and Y axes
export const shapeArchetypes: Record<string, ShapeArchetype> = {
  // Circle: 1:1 ratio with 90° phase difference (x=sin(t), y=cos(t))
  'circle': legacyToFourier(1, 1, 0, 0.25),
  // Figure-8 (horizontal): 1:2 ratio with NO phase offset
  'wave': legacyToFourier(1, 2, 0, 0),
  // Figure-8 (vertical): 2:1 ratio with NO phase offset
  'heart': legacyToFourier(2, 1, 0, 0),
  // 3:2 Lissajous - pretzel/knot shape, small phase offset for aesthetics
  'triangle': legacyToFourier(3, 2, 0, 0.125),
  // 3:4 Lissajous - complex interweave
  'spiral': legacyToFourier(3, 4, 0, 0.125),
  // 5:4 Lissajous - flower-like petals
  'flower': legacyToFourier(5, 4, 0, 0.125),
  // 5:3 Lissajous - star-like points
  'star': legacyToFourier(5, 3, 0, 0.125),
  // Diagonal line: same frequency, no phase offset
  'cross': legacyToFourier(1, 1, 0, 0)
};

export const baseFrequencyRanges: Record<string, { freq: [number, number] }> = {
  'deep': { freq: [40, 80] },
  'low': { freq: [80, 150] },
  'mid': { freq: [150, 300] },
  'high': { freq: [300, 500] }
};

export const modulationStyles: Record<string, { modDepth: [number, number]; modRate: [number, number] }> = {
  'still': { modDepth: [0, 0.05], modRate: [0.1, 0.3] },
  'breathing': { modDepth: [0.1, 0.25], modRate: [0.2, 0.8] },
  'tremolo': { modDepth: [0.15, 0.35], modRate: [2, 6] },
  'vibrato': { modDepth: [0.02, 0.08], modRate: [4, 8] }
};

export const brightnessSettings: Record<string, { filterFreq: [number, number]; harmonicDecay: [number, number] }> = {
  'dark': { filterFreq: [200, 600], harmonicDecay: [0.3, 0.5] },
  'warm': { filterFreq: [600, 1500], harmonicDecay: [0.5, 0.7] },
  'bright': { filterFreq: [1500, 4000], harmonicDecay: [0.7, 0.9] }
};

export const textureSettings: Record<string, { noiseLevel: [number, number]; detuneSpread: [number, number] }> = {
  'pure': { noiseLevel: [0, 0.02], detuneSpread: [0, 2] },
  'airy': { noiseLevel: [0.03, 0.08], detuneSpread: [2, 8] },
  'gritty': { noiseLevel: [0.08, 0.15], detuneSpread: [8, 20] }
};

export const midiIncorporation: Record<string, { midiVolume: number | [number, number]; probability: number }> = {
  'dormant': { midiVolume: 0, probability: 0.7 },
  'awakening': { midiVolume: [0.05, 0.2], probability: 0.2 },
  'active': { midiVolume: [0.3, 0.6], probability: 0.1 }
};

export const midiVoiceStyles = ['unison', 'octaves', 'arpeggio_up', 'arpeggio_down', 'shimmer', 'bell'] as const;

export const arpPatterns = ['up', 'down', 'updown', 'random'] as const;

export const arpeggiatorStyles: Record<string, { 
  pattern: typeof arpPatterns[number];
  octaves: [number, number]; 
  division: [number, number]; 
  gate: [number, number];
}> = {
  'slow_climb': { pattern: 'up', octaves: [1, 2], division: [2, 4], gate: [0, 0.9] },
  'descent': { pattern: 'down', octaves: [2, 3], division: [3, 6], gate: [0, 0.8] },
  'wave': { pattern: 'updown', octaves: [1, 3], division: [4, 8], gate: [0, 0.7] },
  'scatter': { pattern: 'random', octaves: [2, 4], division: [8, 24], gate: [0, 0.6] },
  'rapid': { pattern: 'up', octaves: [1, 2], division: [16, 48], gate: [0, 0.5] },
  'frenzy': { pattern: 'random', octaves: [1, 3], division: [48, 100], gate: [0, 0.4] },
  'spacious': { pattern: 'updown', octaves: [3, 5], division: [2, 4], gate: [0, 0.95] }
};

// Layer evolution speeds (in seconds)
export const layerSpeeds = {
  glacial: { base: 75, variance: 15 }, // 60-90s: shape_archetype, base_frequency
  slow: { base: 40, variance: 10 },    // 30-50s: brightness, texture
  medium: { base: 20, variance: 5 },   // 15-25s: modulation_style
  fast: { base: 11.5, variance: 3.5 }  // 8-15s: modulation fine-tuning
};

// Parameter layer assignments
export const parameterLayers: Record<string, keyof typeof layerSpeeds> = {
  shape_archetype: 'glacial',
  base_frequency: 'glacial',
  brightness: 'slow',
  texture: 'slow',
  arpeggiator_style: 'slow',
  modulation_style: 'medium',
  midi_incorporation: 'medium',
  midi_voice_style: 'fast'
};

function randInRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function generateRandomGrammarState(): GrammarState {
  return {
    shape_archetype: pick(Object.keys(shapeArchetypes)),
    base_frequency: pick(Object.keys(baseFrequencyRanges)),
    modulation_style: pick(Object.keys(modulationStyles)),
    brightness: pick(Object.keys(brightnessSettings)),
    texture: pick(Object.keys(textureSettings)),
    midi_incorporation: 'dormant',
    midi_voice_style: pick(midiVoiceStyles),
    arpeggiator_style: pick(Object.keys(arpeggiatorStyles))
  };
}

export function resolveGrammarToParameters(grammar: GrammarState): ResolvedParameters {
  const shape = shapeArchetypes[grammar.shape_archetype];
  const freq = baseFrequencyRanges[grammar.base_frequency];
  const mod = modulationStyles[grammar.modulation_style];
  const bright = brightnessSettings[grammar.brightness];
  const tex = textureSettings[grammar.texture];
  const midi = midiIncorporation[grammar.midi_incorporation];
  const arp = arpeggiatorStyles[grammar.arpeggiator_style] || arpeggiatorStyles['slow_climb'];
  
  const midiVol = typeof midi.midiVolume === 'number' 
    ? midi.midiVolume 
    : randInRange(midi.midiVolume[0], midi.midiVolume[1]);
  
  return {
    harmonicsXAmplitude: [...shape.harmonicsXAmplitude],
    harmonicsXPhase: [...shape.harmonicsXPhase],
    harmonicsYAmplitude: [...shape.harmonicsYAmplitude],
    harmonicsYPhase: [...shape.harmonicsYPhase],
    baseFreq: randInRange(freq.freq[0], freq.freq[1]),
    modDepth: randInRange(mod.modDepth[0], mod.modDepth[1]),
    modRate: randInRange(mod.modRate[0], mod.modRate[1]),
    filterFreq: randInRange(bright.filterFreq[0], bright.filterFreq[1]),
    harmonicDecay: randInRange(bright.harmonicDecay[0], bright.harmonicDecay[1]),
    noiseLevel: randInRange(tex.noiseLevel[0], tex.noiseLevel[1]),
    detuneSpread: randInRange(tex.detuneSpread[0], tex.detuneSpread[1]),
    midiVolume: midiVol,
    midiVoiceStyle: grammar.midi_voice_style,
    arpPattern: arp.pattern,
    arpOctaves: randInRange(arp.octaves[0], arp.octaves[1]),
    arpDivision: randInRange(arp.division[0], arp.division[1]),
    arpGate: randInRange(arp.gate[0], arp.gate[1]),
    masterVolume: 1.0
  };
}

// Helper to interpolate number arrays
function interpolateArray(from: number[], to: number[], t: number): number[] {
  const maxLen = Math.max(from.length, to.length);
  const result: number[] = [];
  for (let i = 0; i < maxLen; i++) {
    const fromVal = from[i] ?? 0;
    const toVal = to[i] ?? 0;
    result.push(fromVal + (toVal - fromVal) * t);
  }
  return result;
}

// Interpolate between two resolved parameter sets
export function interpolateParameters(
  from: ResolvedParameters, 
  to: ResolvedParameters, 
  t: number
): ResolvedParameters {
  const lerp = (a: number, b: number) => a + (b - a) * t;
  
  return {
    harmonicsXAmplitude: interpolateArray(from.harmonicsXAmplitude, to.harmonicsXAmplitude, t),
    harmonicsXPhase: interpolateArray(from.harmonicsXPhase, to.harmonicsXPhase, t),
    harmonicsYAmplitude: interpolateArray(from.harmonicsYAmplitude, to.harmonicsYAmplitude, t),
    harmonicsYPhase: interpolateArray(from.harmonicsYPhase, to.harmonicsYPhase, t),
    baseFreq: lerp(from.baseFreq, to.baseFreq),
    modDepth: lerp(from.modDepth, to.modDepth),
    modRate: lerp(from.modRate, to.modRate),
    filterFreq: lerp(from.filterFreq, to.filterFreq),
    harmonicDecay: lerp(from.harmonicDecay, to.harmonicDecay),
    noiseLevel: lerp(from.noiseLevel, to.noiseLevel),
    detuneSpread: lerp(from.detuneSpread, to.detuneSpread),
    midiVolume: lerp(from.midiVolume, to.midiVolume),
    midiVoiceStyle: t < 0.5 ? from.midiVoiceStyle : to.midiVoiceStyle,
    arpPattern: t < 0.5 ? from.arpPattern : to.arpPattern,
    arpOctaves: lerp(from.arpOctaves, to.arpOctaves),
    arpDivision: lerp(from.arpDivision, to.arpDivision),
    arpGate: lerp(from.arpGate, to.arpGate),
    masterVolume: from.masterVolume // Static - not evolved
  };
}
