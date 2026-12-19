import { useEffect, useRef, useState, useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ConnectionStatus } from '@/components/ConnectionStatus';
import { GrammarDisplay } from '@/components/GrammarDisplay';
import { MidiFlash } from '@/components/MidiFlash';
import { StartOverlay } from '@/components/StartOverlay';
import { KeyboardHint } from '@/components/KeyboardHint';
import { ParameterPanel, ParameterOverrides } from '@/components/ParameterPanel';
import { AttractorEditor } from '@/components/AttractorEditor';
import { DrawingCanvas } from '@/components/DrawingCanvas';
import { AudioEngine } from '@/lib/audio-engine';
import { MidiInput, MidiEvent, type MidiAccessState } from '@/lib/midi-input';
import { CanvasOscilloscope } from '@/lib/oscilloscope-canvas';
import { processStrokeForAudio, extractFourierFromPath, type Point } from '@/lib/path-utils';
import { 
  createEvolutionState, 
  updateEvolution, 
  onTouchEvent,
  getGrammarDisplayState,
  getActivityThrottle,
  applyOverrideToEvolution,
  setCustomShapeLibrary
} from '@/lib/evolution';
import type { ResolvedParameters } from '@/lib/grammar';
import type { Attractor } from '@shared/schema';
import { queryClient, apiRequest } from '@/lib/queryClient';
import { Button } from '@/components/ui/button';
import { Pencil } from 'lucide-react';

export default function Synthesizer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioEngineRef = useRef<AudioEngine | null>(null);
  const midiInputRef = useRef<MidiInput | null>(null);
  const oscilloscopeRef = useRef<CanvasOscilloscope | null>(null);
  const evolutionRef = useRef(createEvolutionState());
  const animationRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const currentParamsRef = useRef<ResolvedParameters | null>(null);
  const transitionRef = useRef<number | null>(null);

  const [audioStarted, setAudioStarted] = useState(false);
  const [showStartOverlay, setShowStartOverlay] = useState(true);
  const [midiStatus, setMidiStatus] = useState({
    isConnected: false,
    touchMeDetected: false,
    deviceNames: [] as string[],
    accessState: 'pending' as MidiAccessState
  });
  const [grammarState, setGrammarState] = useState({
    shape: 'circle',
    frequency: 'mid',
    modulation: 'still',
    brightness: 'warm',
    texture: 'pure',
    midiMode: 'dormant',
    midiVoice: 'unison'
  });
  const [midiVolume, setMidiVolume] = useState(0);
  const [targetMidiVolume, setTargetMidiVolume] = useState(0);
  const [lastMidiEventTime, setLastMidiEventTime] = useState(0);
  const [activityLevel, setActivityLevel] = useState(0);
  // masterVolume starts at 100% and is always user-controlled (not affected by evolution/attractors)
  const [paramOverrides, setParamOverrides] = useState<ParameterOverrides>({
    masterVolume: { locked: true, value: 1.0 }
  });
  const [drawingMode, setDrawingMode] = useState(false);
  const paramOverridesRef = useRef<ParameterOverrides>({
    masterVolume: { locked: true, value: 1.0 }
  });
  const [displayParams, setDisplayParams] = useState<ResolvedParameters | null>(null);
  
  // Keep ref in sync with state for animation loop access
  // BUT skip during transitions - the smooth transition handler manages the ref directly
  if (transitionRef.current === null) {
    paramOverridesRef.current = paramOverrides;
  }

  const saveAttractorMutation = useMutation({
    mutationFn: async (params: ResolvedParameters) => {
      const name = `Attractor ${new Date().toLocaleTimeString()}`;
      const data = {
        name,
        baseFreq: params.baseFreq,
        modDepth: params.modDepth,
        modRate: params.modRate,
        filterFreq: params.filterFreq,
        harmonicDecay: params.harmonicDecay,
        noiseLevel: params.noiseLevel,
        detuneSpread: params.detuneSpread,
        midiVolume: params.midiVolume,
        harmonicsXAmplitude: params.harmonicsXAmplitude,
        harmonicsXPhase: params.harmonicsXPhase,
        harmonicsYAmplitude: params.harmonicsYAmplitude,
        harmonicsYPhase: params.harmonicsYPhase,
        midiVoiceStyle: params.midiVoiceStyle,
        masterVolume: params.masterVolume,
      };
      return apiRequest('POST', '/api/attractors', data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/attractors'] });
    },
  });

  const handleSaveAttractor = useCallback(() => {
    if (currentParamsRef.current) {
      saveAttractorMutation.mutate(currentParamsRef.current);
    }
  }, [saveAttractorMutation]);

  // Save path-based attractor - extracts Fourier coefficients from drawn path
  const savePathAttractorMutation = useMutation({
    mutationFn: async (pathPoints: Point[]) => {
      const params = currentParamsRef.current;
      const name = `Path ${new Date().toLocaleTimeString()}`;
      
      // Extract Fourier coefficients from the drawn path
      const audioData = processStrokeForAudio(pathPoints, 2048);
      const fourierCoeffs = extractFourierFromPath(audioData.x, audioData.y);
      
      const data = {
        name,
        baseFreq: params?.baseFreq ?? 110,
        modDepth: params?.modDepth ?? 0,
        modRate: params?.modRate ?? 0,
        filterFreq: params?.filterFreq ?? 2000,
        harmonicDecay: params?.harmonicDecay ?? 0.5,
        noiseLevel: params?.noiseLevel ?? 0,
        detuneSpread: params?.detuneSpread ?? 0,
        midiVolume: params?.midiVolume ?? 0,
        harmonicsXAmplitude: fourierCoeffs.harmonicsXAmplitude,
        harmonicsXPhase: fourierCoeffs.harmonicsXPhase,
        harmonicsYAmplitude: fourierCoeffs.harmonicsYAmplitude,
        harmonicsYPhase: fourierCoeffs.harmonicsYPhase,
        midiVoiceStyle: params?.midiVoiceStyle ?? 'unison',
        masterVolume: params?.masterVolume ?? 1.0,
      };
      return apiRequest('POST', '/api/attractors', data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/attractors'] });
      setDrawingMode(false);
    },
  });

  // Drawing mode handlers
  const handlePlayPath = useCallback((points: Point[]) => {
    if (!audioEngineRef.current) return;
    
    const audioData = processStrokeForAudio(points, 2048);
    audioEngineRef.current.setPathData(audioData.x, audioData.y);
    audioEngineRef.current.startPathPlayback();
    
    // Wake up oscilloscope
    if (oscilloscopeRef.current) {
      oscilloscopeRef.current.setDormant(false);
    }
  }, []);

  const handleSavePath = useCallback((points: Point[]) => {
    savePathAttractorMutation.mutate(points);
  }, [savePathAttractorMutation]);

  // Sync loaded attractors to evolution system for shape evolution
  const handleAttractorsLoaded = useCallback((attractors: Attractor[]) => {
    // Convert Attractors to ResolvedParameters for the evolution system
    const shapes: ResolvedParameters[] = attractors.map(attractor => ({
      harmonicsXAmplitude: attractor.harmonicsXAmplitude ?? [1],
      harmonicsXPhase: attractor.harmonicsXPhase ?? [0],
      harmonicsYAmplitude: attractor.harmonicsYAmplitude ?? [1],
      harmonicsYPhase: attractor.harmonicsYPhase ?? [0.25],
      baseFreq: attractor.baseFreq,
      modDepth: attractor.modDepth,
      modRate: attractor.modRate,
      filterFreq: attractor.filterFreq,
      harmonicDecay: attractor.harmonicDecay,
      noiseLevel: attractor.noiseLevel,
      detuneSpread: attractor.detuneSpread,
      midiVolume: attractor.midiVolume,
      midiVoiceStyle: attractor.midiVoiceStyle,
      masterVolume: attractor.masterVolume ?? 1.0,
      arpPattern: 'up',
      arpOctaves: 2,
      arpDivision: 8,
      arpGate: 0
    }));
    
    setCustomShapeLibrary(evolutionRef.current, shapes);
  }, []);

  const handleCloseDrawing = useCallback(() => {
    setDrawingMode(false);
    // Stop path playback if active
    if (audioEngineRef.current?.isPathPlaying()) {
      audioEngineRef.current.stopPathPlayback();
    }
  }, []);

  const handleOverrideChange = useCallback((key: string, value: number | number[] | string, locked: boolean) => {
    if (!locked) {
      // Unlocking - delete the override entry so evolution takes over
      // Evolution already has the override value applied, so it continues from there
      setParamOverrides(prev => {
        const { [key]: _, ...rest } = prev;
        return rest;
      });
    } else {
      // Locking - store the override and apply to evolution state
      // This ensures unlocking will resume evolution from this value
      applyOverrideToEvolution(evolutionRef.current, key, value);
      setParamOverrides(prev => ({
        ...prev,
        [key]: { locked, value }
      }));
    }
  }, []);

  const handleLoadAttractor = useCallback((attractor: Attractor) => {
    // All attractors now use the unified Fourier-based system
    // Path-drawn attractors have their Fourier coefficients pre-computed on save
    const newOverrides: ParameterOverrides = {
      baseFreq: { locked: true, value: attractor.baseFreq },
      modDepth: { locked: true, value: attractor.modDepth },
      modRate: { locked: true, value: attractor.modRate },
      filterFreq: { locked: true, value: attractor.filterFreq },
      harmonicDecay: { locked: true, value: attractor.harmonicDecay },
      noiseLevel: { locked: true, value: attractor.noiseLevel },
      detuneSpread: { locked: true, value: attractor.detuneSpread },
      harmonicsXAmplitude: { locked: true, value: attractor.harmonicsXAmplitude ?? [1] },
      harmonicsXPhase: { locked: true, value: attractor.harmonicsXPhase ?? [0] },
      harmonicsYAmplitude: { locked: true, value: attractor.harmonicsYAmplitude ?? [1] },
      harmonicsYPhase: { locked: true, value: attractor.harmonicsYPhase ?? [0.25] },
      midiVolume: { locked: true, value: attractor.midiVolume },
      midiVoiceStyle: { locked: true, value: attractor.midiVoiceStyle },
      // PRESERVE masterVolume - it's a global user preference, not affected by attractors
      masterVolume: paramOverridesRef.current.masterVolume ?? { locked: true, value: 1.0 },
    };
    
    // Apply all override values to evolution state so unlocking continues from these values
    const evolution = evolutionRef.current;
    applyOverrideToEvolution(evolution, 'baseFreq', attractor.baseFreq);
    applyOverrideToEvolution(evolution, 'modDepth', attractor.modDepth);
    applyOverrideToEvolution(evolution, 'modRate', attractor.modRate);
    applyOverrideToEvolution(evolution, 'filterFreq', attractor.filterFreq);
    applyOverrideToEvolution(evolution, 'harmonicDecay', attractor.harmonicDecay);
    applyOverrideToEvolution(evolution, 'noiseLevel', attractor.noiseLevel);
    applyOverrideToEvolution(evolution, 'detuneSpread', attractor.detuneSpread);
    applyOverrideToEvolution(evolution, 'harmonicsXAmplitude', attractor.harmonicsXAmplitude ?? [1]);
    applyOverrideToEvolution(evolution, 'harmonicsXPhase', attractor.harmonicsXPhase ?? [0]);
    applyOverrideToEvolution(evolution, 'harmonicsYAmplitude', attractor.harmonicsYAmplitude ?? [1]);
    applyOverrideToEvolution(evolution, 'harmonicsYPhase', attractor.harmonicsYPhase ?? [0.25]);
    applyOverrideToEvolution(evolution, 'midiVolume', attractor.midiVolume);
    applyOverrideToEvolution(evolution, 'midiVoiceStyle', attractor.midiVoiceStyle);
    // masterVolume is intentionally NOT applied from attractors
    
    setParamOverrides(newOverrides);
  }, []);

  // Smooth transition to attractor over specified duration (for debug playback)
  const handleLoadAttractorSmooth = useCallback((attractor: Attractor, durationMs: number = 1500) => {
    // Cancel any existing transition
    if (transitionRef.current !== null) {
      cancelAnimationFrame(transitionRef.current);
      transitionRef.current = null;
    }

    // Get current parameter values as starting point
    const startParams = currentParamsRef.current;
    if (!startParams) {
      // No current params, just load instantly
      handleLoadAttractor(attractor);
      return;
    }

    const startTime = performance.now();
    const evolution = evolutionRef.current;

    // Helper to lerp a single number
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

    // Helper to lerp amplitude arrays - fade missing harmonics from/to zero
    const lerpAmplitudeArray = (a: number[], b: number[], t: number): number[] => {
      const maxLen = Math.max(a.length, b.length);
      const result: number[] = [];
      for (let i = 0; i < maxLen; i++) {
        // Use 0 for missing harmonics so they fade in/out smoothly
        const aVal = i < a.length ? a[i] : 0;
        const bVal = i < b.length ? b[i] : 0;
        result.push(lerp(aVal, bVal, t));
      }
      return result;
    };

    // Helper to lerp phase arrays with wrap-around handling
    // Phases are in [0, 1] representing [0, 2π], so 0.95 → 0.05 should go through 1.0/0.0
    const lerpPhaseArray = (a: number[], b: number[], t: number): number[] => {
      const maxLen = Math.max(a.length, b.length);
      const result: number[] = [];
      for (let i = 0; i < maxLen; i++) {
        // Use 0 for missing harmonics
        const aVal = i < a.length ? a[i] : 0;
        const bVal = i < b.length ? b[i] : 0;
        
        // Find the shortest path around the circle
        let diff = bVal - aVal;
        
        // Normalize diff to [-0.5, 0.5] for shortest path
        if (diff > 0.5) diff -= 1;
        if (diff < -0.5) diff += 1;
        
        // Interpolate and wrap back to [0, 1]
        let interpolated = aVal + diff * t;
        if (interpolated < 0) interpolated += 1;
        if (interpolated >= 1) interpolated -= 1;
        
        result.push(interpolated);
      }
      return result;
    };

    // Ease-in-out for smoother transitions
    const easeInOutCubic = (t: number): number => {
      return t < 0.5
        ? 4 * t * t * t
        : 1 - Math.pow(-2 * t + 2, 3) / 2;
    };

    const animate = () => {
      const elapsed = performance.now() - startTime;
      const rawT = Math.min(elapsed / durationMs, 1);
      const t = easeInOutCubic(rawT);

      // Interpolate numeric parameters
      const interpBaseFreq = lerp(startParams.baseFreq, attractor.baseFreq, t);
      const interpModDepth = lerp(startParams.modDepth, attractor.modDepth, t);
      const interpModRate = lerp(startParams.modRate, attractor.modRate, t);
      const interpFilterFreq = lerp(startParams.filterFreq, attractor.filterFreq, t);
      const interpHarmonicDecay = lerp(startParams.harmonicDecay, attractor.harmonicDecay, t);
      const interpNoiseLevel = lerp(startParams.noiseLevel, attractor.noiseLevel, t);
      const interpDetuneSpread = lerp(startParams.detuneSpread, attractor.detuneSpread, t);
      const interpMidiVolume = lerp(startParams.midiVolume, attractor.midiVolume, t);
      // masterVolume is NOT interpolated - it's a global user preference

      // Interpolate harmonic arrays - use amplitude lerp for magnitudes, phase lerp for angles
      const interpXAmp = lerpAmplitudeArray(
        startParams.harmonicsXAmplitude,
        attractor.harmonicsXAmplitude ?? [1],
        t
      );
      const interpXPhase = lerpPhaseArray(
        startParams.harmonicsXPhase,
        attractor.harmonicsXPhase ?? [0],
        t
      );
      const interpYAmp = lerpAmplitudeArray(
        startParams.harmonicsYAmplitude,
        attractor.harmonicsYAmplitude ?? [1],
        t
      );
      const interpYPhase = lerpPhaseArray(
        startParams.harmonicsYPhase,
        attractor.harmonicsYPhase ?? [0.25],
        t
      );

      // Apply interpolated values to evolution
      applyOverrideToEvolution(evolution, 'baseFreq', interpBaseFreq);
      applyOverrideToEvolution(evolution, 'modDepth', interpModDepth);
      applyOverrideToEvolution(evolution, 'modRate', interpModRate);
      applyOverrideToEvolution(evolution, 'filterFreq', interpFilterFreq);
      applyOverrideToEvolution(evolution, 'harmonicDecay', interpHarmonicDecay);
      applyOverrideToEvolution(evolution, 'noiseLevel', interpNoiseLevel);
      applyOverrideToEvolution(evolution, 'detuneSpread', interpDetuneSpread);
      applyOverrideToEvolution(evolution, 'midiVolume', interpMidiVolume);
      // masterVolume is NOT applied from attractors
      applyOverrideToEvolution(evolution, 'harmonicsXAmplitude', interpXAmp);
      applyOverrideToEvolution(evolution, 'harmonicsXPhase', interpXPhase);
      applyOverrideToEvolution(evolution, 'harmonicsYAmplitude', interpYAmp);
      applyOverrideToEvolution(evolution, 'harmonicsYPhase', interpYPhase);
      // Voice style switches instantly (can't interpolate string)
      applyOverrideToEvolution(evolution, 'midiVoiceStyle', attractor.midiVoiceStyle);

      // CRITICAL: Update paramOverridesRef directly each frame so the main animation
      // loop doesn't overwrite interpolated values with stale locked overrides
      paramOverridesRef.current = {
        baseFreq: { locked: true, value: interpBaseFreq },
        modDepth: { locked: true, value: interpModDepth },
        modRate: { locked: true, value: interpModRate },
        filterFreq: { locked: true, value: interpFilterFreq },
        harmonicDecay: { locked: true, value: interpHarmonicDecay },
        noiseLevel: { locked: true, value: interpNoiseLevel },
        detuneSpread: { locked: true, value: interpDetuneSpread },
        harmonicsXAmplitude: { locked: true, value: interpXAmp },
        harmonicsXPhase: { locked: true, value: interpXPhase },
        harmonicsYAmplitude: { locked: true, value: interpYAmp },
        harmonicsYPhase: { locked: true, value: interpYPhase },
        midiVolume: { locked: true, value: interpMidiVolume },
        midiVoiceStyle: { locked: true, value: attractor.midiVoiceStyle },
        // PRESERVE masterVolume - it's a global user preference
        masterVolume: paramOverridesRef.current.masterVolume ?? { locked: true, value: 1.0 },
      };

      if (rawT < 1) {
        transitionRef.current = requestAnimationFrame(animate);
      } else {
        // Transition complete - sync React state with final values
        transitionRef.current = null;
        const newOverrides: ParameterOverrides = {
          baseFreq: { locked: true, value: attractor.baseFreq },
          modDepth: { locked: true, value: attractor.modDepth },
          modRate: { locked: true, value: attractor.modRate },
          filterFreq: { locked: true, value: attractor.filterFreq },
          harmonicDecay: { locked: true, value: attractor.harmonicDecay },
          noiseLevel: { locked: true, value: attractor.noiseLevel },
          detuneSpread: { locked: true, value: attractor.detuneSpread },
          harmonicsXAmplitude: { locked: true, value: attractor.harmonicsXAmplitude ?? [1] },
          harmonicsXPhase: { locked: true, value: attractor.harmonicsXPhase ?? [0] },
          harmonicsYAmplitude: { locked: true, value: attractor.harmonicsYAmplitude ?? [1] },
          harmonicsYPhase: { locked: true, value: attractor.harmonicsYPhase ?? [0.25] },
          midiVolume: { locked: true, value: attractor.midiVolume },
          midiVoiceStyle: { locked: true, value: attractor.midiVoiceStyle },
          // PRESERVE masterVolume - it's a global user preference
          masterVolume: paramOverridesRef.current.masterVolume ?? { locked: true, value: 1.0 },
        };
        setParamOverrides(newOverrides);
      }
    };

    // Start the animation
    transitionRef.current = requestAnimationFrame(animate);
  }, [handleLoadAttractor]);

  // Handle MIDI events
  const handleMidiEvent = useCallback((event: MidiEvent) => {
    const evolution = evolutionRef.current;
    
    if (event.type === 'noteon') {
      onTouchEvent(evolution, event.noteNumber, true);
      setLastMidiEventTime(performance.now());
      
      // Handle note on - gate will automatically open
      if (audioEngineRef.current?.isAudioPlaying()) {
        // Wake up the oscilloscope
        if (oscilloscopeRef.current) {
          oscilloscopeRef.current.setDormant(false);
        }
        
        audioEngineRef.current.noteOn(event.noteNumber);
      }
    } else if (event.type === 'noteoff') {
      onTouchEvent(evolution, event.noteNumber, false);
      
      if (audioEngineRef.current?.isAudioPlaying()) {
        audioEngineRef.current.noteOff(event.noteNumber);
      }
    }
  }, []);

  // Debug playback controls - activate synth without MIDI
  const handleDebugPlaybackStart = useCallback(() => {
    console.log('[Debug] handleDebugPlaybackStart called, isAudioPlaying:', audioEngineRef.current?.isAudioPlaying());
    if (audioEngineRef.current?.isAudioPlaying()) {
      audioEngineRef.current.forceGateOpen(true);
      // Wake up the oscilloscope
      if (oscilloscopeRef.current) {
        oscilloscopeRef.current.setDormant(false);
      }
    }
  }, []);

  const handleDebugPlaybackStop = useCallback(() => {
    if (audioEngineRef.current?.isAudioPlaying()) {
      audioEngineRef.current.forceGateOpen(false);
    }
  }, []);

  // Initialize systems
  useEffect(() => {
    // Initialize Audio Engine
    const audioEngine = new AudioEngine();
    audioEngineRef.current = audioEngine;
    audioEngine.initialize();

    // Initialize MIDI Input
    const midiInput = new MidiInput();
    midiInputRef.current = midiInput;
    midiInput.initialize().then(() => {
      const status = midiInput.getConnectionStatus();
      setMidiStatus({
        isConnected: status.isConnected,
        touchMeDetected: status.touchMeDetected,
        deviceNames: status.deviceNames,
        accessState: status.accessState
      });
    });

    midiInput.addListener(handleMidiEvent);

    // Poll MIDI status
    const midiPollInterval = setInterval(() => {
      if (midiInputRef.current) {
        const status = midiInputRef.current.getConnectionStatus();
        setMidiStatus({
          isConnected: status.isConnected,
          touchMeDetected: status.touchMeDetected,
          deviceNames: status.deviceNames,
          accessState: status.accessState
        });
      }
    }, 1000);

    return () => {
      clearInterval(midiPollInterval);
      if (midiInputRef.current) {
        midiInputRef.current.removeListener(handleMidiEvent);
      }
      if (audioEngineRef.current) {
        audioEngineRef.current.stop();
      }
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
      if (transitionRef.current !== null) {
        cancelAnimationFrame(transitionRef.current);
        transitionRef.current = null;
      }
    };
  }, [handleMidiEvent]);

  // Initialize oscilloscope when canvas is ready
  useEffect(() => {
    if (canvasRef.current && !oscilloscopeRef.current) {
      const oscilloscope = new CanvasOscilloscope();
      if (oscilloscope.initialize(canvasRef.current)) {
        oscilloscopeRef.current = oscilloscope;
      }
    }

    return () => {
      if (oscilloscopeRef.current) {
        oscilloscopeRef.current.destroy();
        oscilloscopeRef.current = null;
      }
    };
  }, []);

  // Animation loop
  useEffect(() => {
    if (!audioStarted) return;

    const animate = (timestamp: number) => {
      const deltaTime = lastTimeRef.current ? (timestamp - lastTimeRef.current) / 1000 : 0.016;
      lastTimeRef.current = timestamp;

      const currentTime = timestamp / 1000;

      // Update evolution
      const evolutionParams = updateEvolution(evolutionRef.current, deltaTime, currentTime);
      
      // Apply parameter overrides
      const params = { ...evolutionParams };
      for (const [key, override] of Object.entries(paramOverridesRef.current)) {
        if (override.locked && key in params) {
          (params as any)[key] = override.value;
        }
      }
      
      currentParamsRef.current = params;
      setDisplayParams(params);

      // Update audio engine
      if (audioEngineRef.current?.isAudioPlaying()) {
        const midiVolumeMode = paramOverridesRef.current['midiVolume']?.locked ? 'override' : 'evolution';
        audioEngineRef.current.updateParameters(params, { midiVolumeMode });
        audioEngineRef.current.updateMidiVolumeFade();
        audioEngineRef.current.updateGate();
        audioEngineRef.current.updateArpeggiator(params);

        // Sync oscilloscope dormant state with gate state
        if (oscilloscopeRef.current) {
          oscilloscopeRef.current.setDormant(!audioEngineRef.current.isGateCurrentlyOpen());
        }

        // Update path playback if active
        if (audioEngineRef.current.getPathMode()) {
          audioEngineRef.current.updatePathPlayback();
        }

        // Get waveform data for visualization
        const waveformData = audioEngineRef.current.getWaveformData();
        if (oscilloscopeRef.current) {
          oscilloscopeRef.current.updateWaveform(waveformData);
        }

        // Update MIDI volume display
        setMidiVolume(audioEngineRef.current.getMidiVolume());
        setTargetMidiVolume(audioEngineRef.current.getTargetMidiVolume());
      }

      // Render oscilloscope
      if (oscilloscopeRef.current) {
        oscilloscopeRef.current.render(deltaTime);
      }

      // Update grammar state display (throttled)
      if (Math.floor(timestamp / 500) !== Math.floor((timestamp - deltaTime * 1000) / 500)) {
        const display = getGrammarDisplayState(evolutionRef.current);
        setGrammarState(display);
        setActivityLevel(getActivityThrottle(evolutionRef.current));
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [audioStarted]);

  // Ask for MIDI again from a click. Browsers that dismissed or refused the
  // first request (for example when the page went full screen while the
  // permission prompt was up) get another chance here.
  const retryMidi = useCallback(() => {
    const midiInput = midiInputRef.current;
    if (!midiInput || midiInput.getAccessState() === 'ready') return;
    midiInput.initialize().then(() => {
      const status = midiInput.getConnectionStatus();
      setMidiStatus({
        isConnected: status.isConnected,
        touchMeDetected: status.touchMeDetected,
        deviceNames: status.deviceNames,
        accessState: status.accessState
      });
    });
  }, []);

  // Handle audio start
  const handleStart = useCallback(() => {
    if (audioEngineRef.current) {
      audioEngineRef.current.start();
      setAudioStarted(true);
      setShowStartOverlay(false);
    }
    retryMidi();
  }, [retryMidi]);

  // Handle click anywhere to start audio
  const handleCanvasClick = useCallback(() => {
    if (!audioStarted) {
      handleStart();
    }
  }, [audioStarted, handleStart]);

  return (
    <div 
      className="fixed inset-0 bg-black overflow-hidden"
      data-testid="page-synthesizer"
    >
      {/* Oscilloscope Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        onClick={handleCanvasClick}
        data-testid="canvas-oscilloscope"
      />

      {/* MIDI Flash Effect */}
      <MidiFlash lastEventTime={lastMidiEventTime} />

      {/* Start Overlay */}
      <StartOverlay 
        onStart={handleStart} 
        isVisible={showStartOverlay}
      />

      {/* Connection Status */}
      <ConnectionStatus
        midiConnected={midiStatus.isConnected}
        touchMeDetected={midiStatus.touchMeDetected}
        deviceNames={midiStatus.deviceNames}
        audioActive={audioStarted}
        midiAccessState={midiStatus.accessState}
        onRetryMidi={retryMidi}
      />

      {/* Grammar State Display */}
      {audioStarted && (
        <GrammarDisplay
          shape={grammarState.shape}
          frequency={grammarState.frequency}
          modulation={grammarState.modulation}
          brightness={grammarState.brightness}
          texture={grammarState.texture}
          midiMode={grammarState.midiMode}
          midiVoice={grammarState.midiVoice}
          midiVolume={midiVolume}
          targetMidiVolume={targetMidiVolume}
        />
      )}

      {/* Keyboard Hint */}
      {audioStarted && <KeyboardHint />}

      {/* Parameter Panel */}
      {audioStarted && (
        <ParameterPanel
          currentParams={displayParams}
          overrides={paramOverrides}
          onOverrideChange={handleOverrideChange}
          onSaveAttractor={handleSaveAttractor}
        />
      )}

      {/* Attractor Editor */}
      {audioStarted && (
        <AttractorEditor 
          onLoadAttractor={handleLoadAttractor}
          onLoadAttractorSmooth={handleLoadAttractorSmooth}
          onAttractorsLoaded={handleAttractorsLoaded}
          onDebugPlaybackStart={handleDebugPlaybackStart}
          onDebugPlaybackStop={handleDebugPlaybackStop}
        />
      )}

      {/* Top-right buttons - Draw (the Replit-only Export button was removed: it needed the server) */}
      {audioStarted && !drawingMode && (
        <div className="fixed top-4 right-4 z-50 flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDrawingMode(true)}
            className="border-[#00ff41]/50 text-[#00ff41] bg-black/80 hover:bg-[#00ff41]/20"
            data-testid="button-toggle-draw-mode"
          >
            <Pencil className="w-4 h-4 mr-2" />
            Draw
          </Button>
        </div>
      )}

      {/* Drawing Canvas Overlay */}
      <DrawingCanvas
        isVisible={drawingMode}
        onClose={handleCloseDrawing}
        onPlayPath={handlePlayPath}
        onSavePath={handleSavePath}
      />
    </div>
  );
}
