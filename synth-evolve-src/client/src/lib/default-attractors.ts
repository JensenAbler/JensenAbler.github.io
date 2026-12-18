import type { InsertAttractor } from '@shared/schema';
import { shapeArchetypes } from '@/lib/grammar';

// Default shape definitions with legacy fields for compatibility
const defaultShapeDefinitions: Record<string, { 
  name: string; 
  freqRatioX: number; 
  freqRatioY: number; 
  phaseOffsetX: number; 
  phaseOffsetY: number;
}> = {
  'circle': { name: 'Circle', freqRatioX: 1, freqRatioY: 1, phaseOffsetX: 0, phaseOffsetY: 0.25 },
  'wave': { name: 'Figure-8 Horizontal', freqRatioX: 1, freqRatioY: 2, phaseOffsetX: 0, phaseOffsetY: 0 },
  'heart': { name: 'Figure-8 Vertical', freqRatioX: 2, freqRatioY: 1, phaseOffsetX: 0, phaseOffsetY: 0 },
  'triangle': { name: 'Pretzel (3:2)', freqRatioX: 3, freqRatioY: 2, phaseOffsetX: 0, phaseOffsetY: 0.125 },
  'spiral': { name: 'Spiral (3:4)', freqRatioX: 3, freqRatioY: 4, phaseOffsetX: 0, phaseOffsetY: 0.125 },
  'flower': { name: 'Flower (5:4)', freqRatioX: 5, freqRatioY: 4, phaseOffsetX: 0, phaseOffsetY: 0.125 },
  'star': { name: 'Star (5:3)', freqRatioX: 5, freqRatioY: 3, phaseOffsetX: 0, phaseOffsetY: 0.125 },
  'cross': { name: 'Diagonal Line', freqRatioX: 1, freqRatioY: 1, phaseOffsetX: 0, phaseOffsetY: 0 }
};

// Generate default attractors from the built-in shape archetypes
export function generateDefaultAttractors(): InsertAttractor[] {
  return Object.entries(shapeArchetypes).map(([key, shape]) => {
    const def = defaultShapeDefinitions[key] || { 
      name: key, freqRatioX: 1, freqRatioY: 1, phaseOffsetX: 0, phaseOffsetY: 0.25 
    };
    return {
      name: def.name,
      baseFreq: 110,
      modDepth: 0,
      modRate: 1,
      filterFreq: 4000,
      harmonicDecay: 0.5,
      noiseLevel: 0,
      detuneSpread: 0,
      midiVolume: 0,
      midiVoiceStyle: 'unison',
      masterVolume: 1.25,
      harmonicsXAmplitude: shape.harmonicsXAmplitude,
      harmonicsXPhase: shape.harmonicsXPhase,
      harmonicsYAmplitude: shape.harmonicsYAmplitude,
      harmonicsYPhase: shape.harmonicsYPhase,
      freqRatioX: def.freqRatioX,
      freqRatioY: def.freqRatioY,
      phaseOffsetX: def.phaseOffsetX,
      phaseOffsetY: def.phaseOffsetY,
      harmonics: [1],
      pathData: null,
      isPathBased: 0
    };
  });
}

