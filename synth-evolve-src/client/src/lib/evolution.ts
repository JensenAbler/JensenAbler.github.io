// Momentum-based evolution system for grammar parameters

import {
  GrammarState,
  ResolvedParameters,
  generateRandomGrammarState,
  resolveGrammarToParameters,
  interpolateParameters,
  layerSpeeds,
  parameterLayers,
  shapeArchetypes,
  baseFrequencyRanges,
  modulationStyles,
  brightnessSettings,
  textureSettings,
  midiIncorporation,
  midiVoiceStyles,
  arpeggiatorStyles
} from './grammar';

interface LayerState {
  current: ResolvedParameters;
  target: ResolvedParameters;
  progress: number;
  duration: number;
  momentum: number;
}

interface NoteEvent {
  time: number;
  noteNumber: number;
}

interface EvolutionState {
  glacial: LayerState;
  slow: LayerState;
  medium: LayerState;
  fast: LayerState;
  grammarState: GrammarState;
  speedMultiplier: number;
  lastTouchTime: number;
  touchFrequency: number;
  touchHistory: number[];
  noteHistory: NoteEvent[];
  heldNotes: Set<number>;
  isNoteHeld: boolean;
  attractorPull: ResolvedParameters | null;
  activityThrottle: number; // 0 = static, 1 = maximum activity
  customShapeLibrary: ResolvedParameters[]; // Saved attractors for shape evolution
  lastCustomShapeIndex: number; // Track last used shape to avoid repeats
}

function randInRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function createLayerState(layer: keyof typeof layerSpeeds, grammar: GrammarState, isInitial: boolean = false): LayerState {
  const config = layerSpeeds[layer];
  const duration = config.base + (Math.random() - 0.5) * config.variance * 2;
  const params = resolveGrammarToParameters(grammar);
  
  // Force arpGate to 0 on initial creation (user preference: always start at zero)
  if (isInitial) {
    params.arpGate = 0;
  }
  
  return {
    current: params,
    target: params,
    progress: 0,
    duration,
    momentum: 0
  };
}

export function createEvolutionState(): EvolutionState {
  const grammar = generateRandomGrammarState();
  
  return {
    glacial: createLayerState('glacial', grammar, true),
    slow: createLayerState('slow', grammar, true),
    medium: createLayerState('medium', grammar, true),
    fast: createLayerState('fast', grammar, true),
    grammarState: grammar,
    speedMultiplier: 1,
    lastTouchTime: 0,
    touchFrequency: 0,
    touchHistory: [],
    noteHistory: [],
    heldNotes: new Set(),
    isNoteHeld: false,
    attractorPull: null,
    activityThrottle: 0, // Start with no activity
    customShapeLibrary: [], // Will be populated from saved attractors
    lastCustomShapeIndex: -1
  };
}

function evolveGrammarDimension(
  dimension: keyof GrammarState,
  current: string
): string {
  const options: Record<keyof GrammarState, readonly string[]> = {
    shape_archetype: Object.keys(shapeArchetypes),
    base_frequency: Object.keys(baseFrequencyRanges),
    modulation_style: Object.keys(modulationStyles),
    brightness: Object.keys(brightnessSettings),
    texture: Object.keys(textureSettings),
    midi_incorporation: Object.keys(midiIncorporation),
    midi_voice_style: midiVoiceStyles,
    arpeggiator_style: Object.keys(arpeggiatorStyles)
  };
  
  const available = options[dimension];
  // Sometimes stay the same, sometimes change
  if (Math.random() < 0.3) {
    return current;
  }
  return pick(available);
}

function updateLayerTarget(
  state: EvolutionState,
  layerName: keyof typeof layerSpeeds
): void {
  const layer = state[layerName];
  
  // Find dimensions that belong to this layer
  const dimensions = Object.entries(parameterLayers)
    .filter(([_, l]) => l === layerName)
    .map(([dim]) => dim as keyof GrammarState);
  
  // Evolve each dimension
  for (const dim of dimensions) {
    state.grammarState[dim] = evolveGrammarDimension(dim, state.grammarState[dim]);
  }
  
  // Generate new target parameters from grammar
  layer.target = resolveGrammarToParameters(state.grammarState);
  
  // For glacial layer: override shape with custom attractor if available
  if (layerName === 'glacial' && state.customShapeLibrary.length > 0) {
    // Pick a random attractor, avoiding the last one if possible
    let newIndex: number;
    if (state.customShapeLibrary.length === 1) {
      newIndex = 0;
    } else {
      // Pick a different index than last time
      do {
        newIndex = Math.floor(Math.random() * state.customShapeLibrary.length);
      } while (newIndex === state.lastCustomShapeIndex);
    }
    
    const customShape = state.customShapeLibrary[newIndex];
    state.lastCustomShapeIndex = newIndex;
    
    // Copy harmonic data from custom shape to target
    layer.target.harmonicsXAmplitude = [...customShape.harmonicsXAmplitude];
    layer.target.harmonicsXPhase = [...customShape.harmonicsXPhase];
    layer.target.harmonicsYAmplitude = [...customShape.harmonicsYAmplitude];
    layer.target.harmonicsYPhase = [...customShape.harmonicsYPhase];
  }
  
  layer.progress = 0;
  
  const config = layerSpeeds[layerName];
  layer.duration = config.base + (Math.random() - 0.5) * config.variance * 2;
}

function calculateTonalRange(noteHistory: NoteEvent[]): number {
  if (noteHistory.length < 2) return 0;
  const notes = noteHistory.map(e => e.noteNumber);
  const minNote = Math.min(...notes);
  const maxNote = Math.max(...notes);
  // Normalize: 12 semitones (one octave) = 0.5, 24+ semitones = 1.0
  return Math.min(1, (maxNote - minNote) / 24);
}

function calculateInputVariety(noteHistory: NoteEvent[]): number {
  if (noteHistory.length < 2) return 0;
  const uniqueNotes = new Set(noteHistory.map(e => e.noteNumber));
  // More unique notes = more variety
  return Math.min(1, uniqueNotes.size / 8);
}

export function updateEvolution(
  state: EvolutionState,
  deltaTime: number,
  currentTime: number
): ResolvedParameters {
  // Defensive initialization for state fields (handles HMR)
  if (!state.noteHistory) state.noteHistory = [];
  if (!state.heldNotes) state.heldNotes = new Set();
  if (state.activityThrottle === undefined) state.activityThrottle = 0;
  
  const timeSinceTouch = currentTime - state.lastTouchTime;
  
  // Clean old events from note history (keep last 5 seconds)
  state.noteHistory = state.noteHistory.filter(e => currentTime - e.time < 5);
  
  // Calculate activity metrics
  const tonalRange = calculateTonalRange(state.noteHistory);
  const inputVariety = calculateInputVariety(state.noteHistory);
  const recentEvents = state.noteHistory.filter(e => currentTime - e.time < 2).length;
  const eventFrequency = Math.min(1, recentEvents / 10); // 10 events in 2s = max
  
  // Static sustained notes = low activity
  // Check if we have held notes but no new events
  const hasHeldNotes = state.heldNotes.size > 0;
  const hasRecentActivity = recentEvents > 0;
  const isStatic = hasHeldNotes && !hasRecentActivity && timeSinceTouch > 1;
  
  // Target throttle based on activity
  let targetThrottle = 0;
  if (isStatic) {
    // Sustained static notes - evolution nearly stops
    targetThrottle = 0.05;
  } else if (hasRecentActivity) {
    // Active input - throttle based on frequency and variety
    targetThrottle = 0.3 + (eventFrequency * 0.3) + (tonalRange * 0.2) + (inputVariety * 0.2);
  } else if (timeSinceTouch < 3) {
    // Recent activity, decaying
    targetThrottle = Math.max(0.1, 1 - (timeSinceTouch / 3));
  }
  
  // Smooth throttle changes
  const throttleSpeed = isStatic ? 2 : 1; // Faster decay to static
  state.activityThrottle += (targetThrottle - state.activityThrottle) * deltaTime * throttleSpeed;
  state.activityThrottle = Math.max(0, Math.min(1, state.activityThrottle));
  
  // Speed multiplier directly from throttle
  // 0 throttle = 0.02 speed (near static), 1 throttle = 2.0 speed (fast)
  state.speedMultiplier = 0.02 + state.activityThrottle * 1.98;
  
  // Update each layer
  const layers: (keyof typeof layerSpeeds)[] = ['glacial', 'slow', 'medium', 'fast'];
  
  for (const layerName of layers) {
    const layer = state[layerName];
    
    // Apply momentum
    layer.momentum *= 0.98; // Friction
    
    // Progress with momentum and speed multiplier
    // For glacial layer: apply extra activity-based boost so shapes evolve visibly
    // At max activity, glacial evolves 8x faster (making 75s become ~9s)
    const activityBoost = layerName === 'glacial' 
      ? 1 + state.activityThrottle * 7  // 1x to 8x based on activity
      : 1;
    const effectiveSpeed = (1 / layer.duration) * state.speedMultiplier * activityBoost + layer.momentum;
    layer.progress += deltaTime * effectiveSpeed;
    
    // Check if layer needs new target
    if (layer.progress >= 1) {
      layer.current = layer.target;
      updateLayerTarget(state, layerName);
    }
  }
  
  // Blend all layer contributions using easing
  const ease = (t: number) => t * t * (3 - 2 * t); // Smoothstep
  
  let result = interpolateParameters(
    state.glacial.current,
    state.glacial.target,
    ease(Math.min(1, state.glacial.progress))
  );
  
  // Blend in other layers
  const slowParams = interpolateParameters(
    state.slow.current,
    state.slow.target,
    ease(Math.min(1, state.slow.progress))
  );
  
  const mediumParams = interpolateParameters(
    state.medium.current,
    state.medium.target,
    ease(Math.min(1, state.medium.progress))
  );
  
  const fastParams = interpolateParameters(
    state.fast.current,
    state.fast.target,
    ease(Math.min(1, state.fast.progress))
  );
  
  // Combine parameters from different layers
  result = {
    ...result,
    filterFreq: slowParams.filterFreq,
    harmonicDecay: slowParams.harmonicDecay,
    noiseLevel: slowParams.noiseLevel,
    detuneSpread: slowParams.detuneSpread,
    modDepth: mediumParams.modDepth,
    modRate: mediumParams.modRate,
    midiVolume: mediumParams.midiVolume,
    midiVoiceStyle: fastParams.midiVoiceStyle
  };
  
  // Apply evolution speed scaling to modRate:
  // Below 20% speed (activityThrottle < 0.2) → modRate = 0
  // Above 20% → linear scale from 0 to full modRate
  const speedThreshold = 0.2;
  if (state.activityThrottle < speedThreshold) {
    result.modRate = 0;
  } else {
    // Scale linearly: at 0.2 throttle = 0, at 1.0 throttle = full modRate
    const scaleFactor = (state.activityThrottle - speedThreshold) / (1 - speedThreshold);
    result.modRate = result.modRate * scaleFactor;
  }
  
  // Apply attractor pull if note is held
  // Stronger pull when actively touching, weaker for sustained holds
  if (state.isNoteHeld && state.attractorPull) {
    // Base pull of 0.5/sec, boosted up to 2.0/sec based on activity
    // At 60fps, this means ~3-4% per frame at max activity
    const basePull = 0.5;
    const activityPull = state.activityThrottle * 1.5;
    const pullStrength = (basePull + activityPull) * deltaTime;
    result = interpolateParameters(result, state.attractorPull, Math.min(pullStrength, 0.15));
  }
  
  return result;
}

export function onTouchEvent(state: EvolutionState, noteNumber: number, isNoteOn: boolean): void {
  const now = performance.now() / 1000;
  
  if (isNoteOn) {
    state.lastTouchTime = now;
    state.isNoteHeld = true;
    state.heldNotes.add(noteNumber);
    
    // Track note event with pitch
    state.noteHistory.push({ time: now, noteNumber });
    // Keep last 50 events
    if (state.noteHistory.length > 50) {
      state.noteHistory.shift();
    }
    
    // Track touch history for frequency calculation
    state.touchHistory.push(now);
    // Keep last 10 touches
    if (state.touchHistory.length > 10) {
      state.touchHistory.shift();
    }
    
    // Calculate touch frequency (touches per second)
    if (state.touchHistory.length >= 2) {
      const timeSpan = now - state.touchHistory[0];
      state.touchFrequency = (state.touchHistory.length - 1) / Math.max(0.1, timeSpan);
    }
    
    // Add random impulse to momentum for each layer - scaled by activity
    const layers: (keyof typeof layerSpeeds)[] = ['glacial', 'slow', 'medium', 'fast'];
    for (const layerName of layers) {
      const impulse = (Math.random() - 0.5) * 0.02 * (1 + state.activityThrottle);
      state[layerName].momentum += impulse;
    }
    
    // Generate attractor pull - prefer custom shapes if available
    const customAttractor = getRandomCustomAttractor(state);
    if (customAttractor) {
      state.attractorPull = customAttractor;
    } else {
      state.attractorPull = resolveGrammarToParameters(generateRandomGrammarState());
    }
  } else {
    state.heldNotes.delete(noteNumber);
    state.isNoteHeld = state.heldNotes.size > 0;
    if (!state.isNoteHeld) {
      state.attractorPull = null;
    }
  }
}

export function getActivityThrottle(state: EvolutionState): number {
  return state.activityThrottle;
}

export function getGrammarDisplayState(state: EvolutionState): {
  shape: string;
  frequency: string;
  modulation: string;
  brightness: string;
  texture: string;
  midiMode: string;
  midiVoice: string;
} {
  return {
    shape: state.grammarState.shape_archetype,
    frequency: state.grammarState.base_frequency,
    modulation: state.grammarState.modulation_style,
    brightness: state.grammarState.brightness,
    texture: state.grammarState.texture,
    midiMode: state.grammarState.midi_incorporation,
    midiVoice: state.grammarState.midi_voice_style
  };
}

// Apply an override value to the evolution state so unlocking continues from that value
export function applyOverrideToEvolution(
  state: EvolutionState,
  key: string,
  value: number | number[] | string
): void {
  const layers: (keyof typeof layerSpeeds)[] = ['glacial', 'slow', 'medium', 'fast'];
  const arrayKeys = ['harmonicsXAmplitude', 'harmonicsXPhase', 'harmonicsYAmplitude', 'harmonicsYPhase'];
  
  for (const layerName of layers) {
    const layer = state[layerName];
    
    if (arrayKeys.includes(key) && Array.isArray(value)) {
      (layer.current as unknown as Record<string, number[]>)[key] = [...value];
      (layer.target as unknown as Record<string, number[]>)[key] = [...value];
    } else if (key === 'midiVoiceStyle' && typeof value === 'string') {
      layer.current.midiVoiceStyle = value;
      layer.target.midiVoiceStyle = value;
    } else if (typeof value === 'number' && key in layer.current) {
      (layer.current as unknown as Record<string, number>)[key] = value;
      (layer.target as unknown as Record<string, number>)[key] = value;
    }
  }
}

// Set the custom shape library from saved attractors
// This allows evolution to use user-saved shapes instead of simple presets
export function setCustomShapeLibrary(
  state: EvolutionState,
  shapes: ResolvedParameters[]
): void {
  state.customShapeLibrary = shapes.map(shape => ({
    ...shape,
    // Ensure harmonic arrays are copied
    harmonicsXAmplitude: [...shape.harmonicsXAmplitude],
    harmonicsXPhase: [...shape.harmonicsXPhase],
    harmonicsYAmplitude: [...shape.harmonicsYAmplitude],
    harmonicsYPhase: [...shape.harmonicsYPhase]
  }));
  
  // Reset index to trigger fresh selection
  state.lastCustomShapeIndex = -1;
}

// Get a random attractor from the custom library for pull effect
export function getRandomCustomAttractor(state: EvolutionState): ResolvedParameters | null {
  if (state.customShapeLibrary.length === 0) {
    return null;
  }
  const index = Math.floor(Math.random() * state.customShapeLibrary.length);
  return state.customShapeLibrary[index];
}
