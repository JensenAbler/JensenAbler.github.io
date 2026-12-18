// Web Audio API-based synthesizer engine

import { ResolvedParameters } from './grammar';

// Volume constants for binary on/off gate control
const DEFAULT_MAX_VOLUME = 0.5;  // Default volume level when gate is open (touching)
const GATE_RAMP_TIME = 0.01; // 10ms ramp to prevent clicks

interface FourierOscillator {
  oscillatorX: OscillatorNode;
  oscillatorY: OscillatorNode;
  gainX: GainNode;
  gainY: GainNode;
  filterX: BiquadFilterNode;
  filterY: BiquadFilterNode;
}

interface MidiVoice {
  oscillators: OscillatorNode[];
  gains: GainNode[];
  masterGain: GainNode;
  noteNumber: number;
  arpeggioInterval?: number;
  arpeggioIndex: number;
}

interface ArpNote {
  oscillatorX: OscillatorNode;
  oscillatorY: OscillatorNode;
  gainX: GainNode;
  gainY: GainNode;
  filterX: BiquadFilterNode;
  filterY: BiquadFilterNode;
}

export class AudioEngine {
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private baseSynthGain: GainNode | null = null;
  private midiVoiceGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private analyserX: AnalyserNode | null = null;
  private analyserY: AnalyserNode | null = null;
  private channelSplitter: ChannelSplitterNode | null = null;
  private channelMerger: ChannelMergerNode | null = null;
  private leftGain: GainNode | null = null;  // X oscillators
  private rightGain: GainNode | null = null; // Y oscillators
  private fourierOsc: FourierOscillator | null = null;
  private lastXCoeffsHash: string = '';
  private lastYCoeffsHash: string = '';
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;
  private lfoOscillator: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;
  private midiVoices: Map<number, MidiVoice> = new Map();
  private activeNotes: Set<number> = new Set(); // Track held notes regardless of grammar state
  private midiVoiceFadeGain: GainNode | null = null;
  private currentMidiVolume: number = 0;
  private targetMidiVolume: number = 0;
  private midiVolumeFadeStart: number = 0;
  private midiVolumeMode: 'evolution' | 'override' = 'evolution';
  private static readonly MIDI_FADE_SLOW: number = 30; // 30 seconds for evolution-driven changes
  private static readonly MIDI_FADE_FAST: number = 0.3; // 300ms for user override
  private lastMidiVolumeWasZero: boolean = true; // Track midiVolume state transitions
  private isPlaying: boolean = false;
  private waveformDataX: Float32Array = new Float32Array(2048);
  private waveformDataY: Float32Array = new Float32Array(2048);
  private currentParams: ResolvedParameters | null = null;
  private isGateOpen: boolean = false; // Binary gate state - true when touched
  private currentMaxVolume: number = DEFAULT_MAX_VOLUME; // User-controllable max volume
  private debugGateForced: boolean = false; // When true, gate stays open for debug playback
  
  // Path playback state
  private pathMode: boolean = false;
  private pathDataX: Float32Array | null = null;
  private pathDataY: Float32Array | null = null;
  private pathPlaybackIndex: number = 0;
  private pathPlaybackSpeed: number = 1; // Samples per frame
  private pathGain: GainNode | null = null;
  
  // Arpeggiator state
  private arpCurrentNote: ArpNote | null = null;
  private arpStepIndex: number = 0;
  private arpDirection: 1 | -1 = 1; // For updown pattern
  private arpLastStepTime: number = 0;
  private arpNoteSequence: number[] = []; // Frequency multipliers for current pattern
  private arpIsNoteOn: boolean = false;

  async initialize(): Promise<void> {
    this.audioContext = new AudioContext();
    
    // Master chain with stereo support for oscilloscope
    // Start silent - will fade in on first touch
    this.masterGain = this.audioContext.createGain();
    this.masterGain.gain.value = 0;
    
    // Create stereo routing for Lissajous visualization
    // X oscillators -> left channel, Y oscillators -> right channel
    this.leftGain = this.audioContext.createGain();
    this.leftGain.gain.value = 1.0;
    this.rightGain = this.audioContext.createGain();
    this.rightGain.gain.value = 1.0;
    
    // Merge left/right into stereo - phase is now handled via PeriodicWave
    this.channelMerger = this.audioContext.createChannelMerger(2);
    this.leftGain.connect(this.channelMerger, 0, 0);  // Left to channel 0
    this.rightGain.connect(this.channelMerger, 0, 1); // Right to channel 1
    
    // Connect merged stereo to master gain first
    this.channelMerger.connect(this.masterGain);
    
    // Split stereo AFTER masterGain for true oscilloscope representation
    // This ensures the analysers capture the actual audible signal including fades
    this.channelSplitter = this.audioContext.createChannelSplitter(2);
    this.masterGain.connect(this.channelSplitter);
    
    // Separate analysers for X and Y - now post-masterGain
    this.analyserX = this.audioContext.createAnalyser();
    this.analyserX.fftSize = 4096;
    this.analyserX.smoothingTimeConstant = 0;
    
    this.analyserY = this.audioContext.createAnalyser();
    this.analyserY.fftSize = 4096;
    this.analyserY.smoothingTimeConstant = 0;
    
    this.channelSplitter.connect(this.analyserX, 0);
    this.channelSplitter.connect(this.analyserY, 1);
    
    // Connect master output to destination
    this.masterGain.connect(this.audioContext.destination);
    
    // Base synth chain - filter applies to both channels before stereo split
    this.filter = this.audioContext.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 1000;
    this.filter.Q.value = 1;
    
    this.baseSynthGain = this.audioContext.createGain();
    // Moderate gain for naturally bounded signal output
    this.baseSynthGain.gain.value = 0.6;
    
    // Note: oscillators now connect directly to leftGain/rightGain for stereo
    // Filter is applied per-oscillator in the routing
    
    // LFO for modulation
    this.lfoOscillator = this.audioContext.createOscillator();
    this.lfoOscillator.type = 'sine';
    this.lfoOscillator.frequency.value = 2;
    
    this.lfoGain = this.audioContext.createGain();
    this.lfoGain.gain.value = 0;
    
    this.lfoOscillator.connect(this.lfoGain);
    this.lfoOscillator.start();
    
    // Noise source
    this.createNoiseSource();
    
    // MIDI voice chain
    // midiVoiceGain controls individual voice volumes
    // midiVoiceFadeGain controls the quick fade based on midiVolume parameter
    this.midiVoiceGain = this.audioContext.createGain();
    this.midiVoiceGain.gain.value = 1.0; // Full volume, controlled by fade gain
    
    this.midiVoiceFadeGain = this.audioContext.createGain();
    this.midiVoiceFadeGain.gain.value = 0; // Starts at 0, fades in based on midi_incorporation
    
    this.midiVoiceGain.connect(this.midiVoiceFadeGain);
    this.midiVoiceFadeGain.connect(this.masterGain);
    
    // Create initial oscillators for base synth drone
    this.createInitialDrone();
  }

  private createNoiseSource(): void {
    if (!this.audioContext) return;
    
    const bufferSize = this.audioContext.sampleRate * 2;
    const noiseBuffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
    
    this.noiseSource = this.audioContext.createBufferSource();
    this.noiseSource.buffer = noiseBuffer;
    this.noiseSource.loop = true;
    
    this.noiseGain = this.audioContext.createGain();
    this.noiseGain.gain.value = 0;
    
    this.noiseSource.connect(this.noiseGain);
    // Route noise through shared filter then to both channels
    this.noiseGain.connect(this.filter!);
    if (this.leftGain && this.rightGain) {
      this.filter!.connect(this.leftGain);
      this.filter!.connect(this.rightGain);
    }
    this.noiseSource.start();
  }

  // Build PeriodicWave from Fourier coefficients (amplitude + phase arrays)
  // Uses gentle exponential roll-off that preserves shape details while allowing brightness control
  private buildPeriodicWave(
    amplitudes: number[], 
    phases: number[], 
    decay: number
  ): PeriodicWave {
    if (!this.audioContext) throw new Error('Audio context not initialized');
    
    // PeriodicWave expects [DC, h1, h2, h3, ...] - so size is (numHarmonics + 1)
    const size = amplitudes.length + 1;
    const real = new Float32Array(size);
    const imag = new Float32Array(size);
    
    // DC term is 0
    real[0] = 0;
    imag[0] = 0;
    
    // Use exp(-alpha * k) roll-off instead of decay^k
    // Map decay (0.3-0.9) to alpha (0.03-0.001) for better dynamic range
    // decay=0.3 (dark) → alpha=0.03 → h32 gets 0.38, h128 gets 0.02
    // decay=0.9 (bright) → alpha=0.001 → h32 gets 0.97, h128 gets 0.88
    // This preserves shape-defining harmonics while still allowing timbral control
    const alpha = 0.04 * Math.pow(1 - decay, 1.5);
    
    // Convert amplitude/phase to real/imag for each harmonic
    for (let i = 0; i < amplitudes.length; i++) {
      // Gentle exponential roll-off: exp(-alpha * k) where k = i+1 (harmonic number)
      const rolloff = Math.exp(-alpha * (i + 1));
      const amp = amplitudes[i] * rolloff;
      const phi = phases[i] * 2 * Math.PI; // phases are in range 0-1, convert to radians
      
      // PeriodicWave uses cosine form: wave = sum(real[k]*cos(k*t) + imag[k]*sin(k*t))
      real[i + 1] = amp * Math.cos(phi);
      imag[i + 1] = amp * Math.sin(phi);
    }
    
    return this.audioContext.createPeriodicWave(real, imag, { disableNormalization: false });
  }
  
  // Generate hash of coefficients to detect when we need to rebuild waves
  private coeffsHash(amplitudes: number[], phases: number[]): string {
    return amplitudes.map((a, i) => `${a.toFixed(4)}:${phases[i]?.toFixed(4) ?? 0}`).join(',');
  }
  
  private createInitialDrone(): void {
    if (!this.audioContext || !this.leftGain || !this.rightGain) return;
    
    // Create initial Fourier oscillators with default circle shape
    // Circle: X = sin(t), Y = sin(t + 90°) = cos(t)
    const baseFreq = 110;
    const defaultXAmplitudes = [1];
    const defaultXPhases = [0];
    const defaultYAmplitudes = [1];
    const defaultYPhases = [0.25]; // 90° phase = circle
    const decay = 0.5;
    
    this.createFourierOscillators(
      baseFreq,
      defaultXAmplitudes, defaultXPhases,
      defaultYAmplitudes, defaultYPhases,
      decay, 2000
    );
  }
  
  private createFourierOscillators(
    baseFreq: number,
    xAmplitudes: number[], xPhases: number[],
    yAmplitudes: number[], yPhases: number[],
    decay: number, filterFreq: number
  ): void {
    if (!this.audioContext || !this.leftGain || !this.rightGain) return;
    
    // Stop existing oscillators
    this.stopFourierOscillators();
    
    const now = this.audioContext.currentTime;
    
    // Build PeriodicWaves for X and Y
    const waveX = this.buildPeriodicWave(xAmplitudes, xPhases, decay);
    const waveY = this.buildPeriodicWave(yAmplitudes, yPhases, decay);
    
    // Create X oscillator (left channel)
    const oscillatorX = this.audioContext.createOscillator();
    oscillatorX.setPeriodicWave(waveX);
    oscillatorX.frequency.value = baseFreq;
    
    const filterX = this.audioContext.createBiquadFilter();
    filterX.type = 'lowpass';
    filterX.frequency.value = filterFreq;
    filterX.Q.value = 1;
    
    const gainX = this.audioContext.createGain();
    gainX.gain.value = 0.5;
    
    oscillatorX.connect(filterX);
    filterX.connect(gainX);
    gainX.connect(this.leftGain);
    
    // Connect LFO for amplitude modulation
    if (this.lfoGain) {
      this.lfoGain.connect(gainX.gain);
    }
    
    // Create Y oscillator (right channel)
    const oscillatorY = this.audioContext.createOscillator();
    oscillatorY.setPeriodicWave(waveY);
    oscillatorY.frequency.value = baseFreq;
    
    const filterY = this.audioContext.createBiquadFilter();
    filterY.type = 'lowpass';
    filterY.frequency.value = filterFreq;
    filterY.Q.value = 1;
    
    const gainY = this.audioContext.createGain();
    gainY.gain.value = 0.5;
    
    oscillatorY.connect(filterY);
    filterY.connect(gainY);
    gainY.connect(this.rightGain);
    
    if (this.lfoGain) {
      this.lfoGain.connect(gainY.gain);
    }
    
    this.fourierOsc = {
      oscillatorX, oscillatorY,
      gainX, gainY,
      filterX, filterY
    };
    
    // Store hashes for change detection
    this.lastXCoeffsHash = this.coeffsHash(xAmplitudes, xPhases);
    this.lastYCoeffsHash = this.coeffsHash(yAmplitudes, yPhases);
    
    // Start oscillators if already playing
    if (this.isPlaying) {
      try {
        oscillatorX.start(now);
        oscillatorY.start(now);
      } catch (e) {
        // Already started
      }
    }
  }
  
  private stopFourierOscillators(): void {
    if (this.fourierOsc) {
      try {
        this.fourierOsc.oscillatorX.stop();
        this.fourierOsc.oscillatorX.disconnect();
        this.fourierOsc.oscillatorY.stop();
        this.fourierOsc.oscillatorY.disconnect();
        if (this.lfoGain) {
          this.lfoGain.disconnect(this.fourierOsc.gainX.gain);
          this.lfoGain.disconnect(this.fourierOsc.gainY.gain);
        }
      } catch (e) {
        // Oscillator already stopped
      }
      this.fourierOsc = null;
    }
  }

  start(): void {
    if (!this.audioContext || this.isPlaying) return;
    
    if (this.audioContext.state === 'suspended') {
      this.audioContext.resume();
    }
    
    // Start Fourier oscillators
    const now = this.audioContext.currentTime;
    if (this.fourierOsc) {
      try {
        this.fourierOsc.oscillatorX.start(now);
        this.fourierOsc.oscillatorY.start(now);
      } catch (e) {
        // Already started
      }
    }
    
    this.isPlaying = true;
  }

  stop(): void {
    this.isPlaying = false;
    this.stopFourierOscillators();
  }

  updateParameters(params: ResolvedParameters, options?: { midiVolumeMode?: 'evolution' | 'override' }): void {
    if (!this.audioContext || !this.isPlaying) return;
    
    const now = this.audioContext.currentTime;
    this.currentParams = params;
    
    // Update Fourier oscillator filters
    if (this.fourierOsc) {
      this.fourierOsc.filterX.frequency.setTargetAtTime(params.filterFreq, now, 0.1);
      this.fourierOsc.filterY.frequency.setTargetAtTime(params.filterFreq, now, 0.1);
    }
    // Update the noise filter too
    if (this.filter) {
      this.filter.frequency.setTargetAtTime(params.filterFreq, now, 0.1);
    }
    
    // Update LFO
    if (this.lfoOscillator && this.lfoGain) {
      this.lfoOscillator.frequency.setTargetAtTime(params.modRate, now, 0.1);
      this.lfoGain.gain.setTargetAtTime(params.modDepth * 15, now, 0.1);
    }
    
    // Update noise
    if (this.noiseGain) {
      this.noiseGain.gain.setTargetAtTime(params.noiseLevel, now, 0.1);
    }
    
    // Handle MIDI volume fade with mode-aware duration
    const newMode = options?.midiVolumeMode ?? 'evolution';
    const modeChanged = newMode !== this.midiVolumeMode;
    
    if (params.midiVolume !== this.targetMidiVolume || modeChanged) {
      // When mode changes, use current actual gain as starting point for smooth transition
      if (modeChanged && this.midiVoiceFadeGain) {
        this.currentMidiVolume = this.midiVoiceFadeGain.gain.value;
      }
      this.midiVolumeMode = newMode;
      this.targetMidiVolume = params.midiVolume;
      this.midiVolumeFadeStart = now;
    }
    
    // Update master volume and apply if gate is open
    if (params.masterVolume !== this.currentMaxVolume) {
      this.currentMaxVolume = params.masterVolume;
      if (this.isGateOpen && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(this.currentMaxVolume, now, 0.1);
      }
    }
    
    // Sync MIDI voices based on midiVolume transitions
    this.syncMidiVoices();
    
    // Recreate oscillators if needed
    this.updateBaseSynth(params);
  }

  private updateBaseSynth(params: ResolvedParameters): void {
    if (!this.audioContext || !this.leftGain || !this.rightGain) return;
    
    const now = this.audioContext.currentTime;
    
    // Get Fourier coefficients from params
    const xAmps = params.harmonicsXAmplitude;
    const xPhases = params.harmonicsXPhase;
    const yAmps = params.harmonicsYAmplitude;
    const yPhases = params.harmonicsYPhase;
    
    // Check if coefficients have changed significantly
    const newXHash = this.coeffsHash(xAmps, xPhases);
    const newYHash = this.coeffsHash(yAmps, yPhases);
    const coeffsChanged = newXHash !== this.lastXCoeffsHash || newYHash !== this.lastYCoeffsHash;
    
    // Create oscillators if they don't exist
    if (!this.fourierOsc) {
      this.createFourierOscillators(
        params.baseFreq,
        xAmps, xPhases,
        yAmps, yPhases,
        params.harmonicDecay,
        params.filterFreq
      );
      return;
    }
    
    // Update frequency and filters smoothly
    this.fourierOsc.oscillatorX.frequency.setTargetAtTime(params.baseFreq, now, 0.1);
    this.fourierOsc.oscillatorY.frequency.setTargetAtTime(params.baseFreq, now, 0.1);
    this.fourierOsc.filterX.frequency.setTargetAtTime(params.filterFreq, now, 0.1);
    this.fourierOsc.filterY.frequency.setTargetAtTime(params.filterFreq, now, 0.1);
    
    // Update PeriodicWave on existing oscillators (no stop/start, no phase reset)
    if (coeffsChanged) {
      const waveX = this.buildPeriodicWave(xAmps, xPhases, params.harmonicDecay);
      const waveY = this.buildPeriodicWave(yAmps, yPhases, params.harmonicDecay);
      
      this.fourierOsc.oscillatorX.setPeriodicWave(waveX);
      this.fourierOsc.oscillatorY.setPeriodicWave(waveY);
      
      // Update hashes
      this.lastXCoeffsHash = newXHash;
      this.lastYCoeffsHash = newYHash;
    }
  }

  updateMidiVolumeFade(): void {
    if (!this.audioContext || !this.midiVoiceFadeGain) return;
    
    const now = this.audioContext.currentTime;
    const fadeDuration = this.midiVolumeMode === 'override' 
      ? AudioEngine.MIDI_FADE_FAST 
      : AudioEngine.MIDI_FADE_SLOW;
    const fadeProgress = Math.min(1, (now - this.midiVolumeFadeStart) / fadeDuration);
    
    const currentFadeVolume = this.currentMidiVolume + 
      (this.targetMidiVolume - this.currentMidiVolume) * fadeProgress;
    
    this.midiVoiceFadeGain.gain.setTargetAtTime(currentFadeVolume, now, 0.1);
    
    if (fadeProgress >= 1) {
      this.currentMidiVolume = this.targetMidiVolume;
    }
  }

  // Binary gate control - opens when touched, closes when released
  // Uses quick 10ms ramp to prevent audio clicks
  updateGate(): void {
    if (!this.audioContext || !this.masterGain) return;
    
    // Don't auto-close gate if debug playback has forced it open
    if (this.debugGateForced) return;
    
    const now = this.audioContext.currentTime;
    const shouldBeOpen = this.activeNotes.size > 0;
    
    if (shouldBeOpen && !this.isGateOpen) {
      // Gate opening - turn on with quick ramp
      this.isGateOpen = true;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.currentMaxVolume, now, GATE_RAMP_TIME);
    } else if (!shouldBeOpen && this.isGateOpen) {
      // Gate closing - turn off with quick ramp
      this.isGateOpen = false;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, GATE_RAMP_TIME);
    }
  }

  isGateCurrentlyOpen(): boolean {
    return this.isGateOpen;
  }

  // Force gate open/closed for debug playback (bypasses MIDI requirement)
  forceGateOpen(open: boolean): void {
    console.log('[AudioEngine] forceGateOpen called:', open, 'currentMaxVolume:', this.currentMaxVolume, 'isGateOpen:', this.isGateOpen);
    if (!this.audioContext || !this.masterGain) {
      console.log('[AudioEngine] forceGateOpen: no audioContext or masterGain');
      return;
    }
    
    const now = this.audioContext.currentTime;
    
    if (open) {
      // Set debug flag to prevent updateGate() from closing the gate
      this.debugGateForced = true;
      if (!this.isGateOpen) {
        console.log('[AudioEngine] Opening gate, ramping to:', this.currentMaxVolume);
        this.isGateOpen = true;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(this.currentMaxVolume, now, GATE_RAMP_TIME);
      }
    } else {
      // Clear debug flag
      this.debugGateForced = false;
      if (this.isGateOpen && this.activeNotes.size === 0) {
        // Only close if no real MIDI notes are held
        console.log('[AudioEngine] Closing gate');
        this.isGateOpen = false;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0, now, GATE_RAMP_TIME);
      }
    }
  }

  // MIDI noteOn registers notes and creates voices when grammar allows
  // Notes are tracked in activeNotes regardless of grammar state
  // When midiVolume transitions from 0 to > 0, held notes will start playing
  noteOn(noteNumber: number): void {
    if (!this.audioContext || !this.midiVoiceGain) return;
    
    // Always track the note as active (held)
    this.activeNotes.add(noteNumber);
    
    // Gate will automatically open in updateGate() since activeNotes.size > 0
    
    // Only create voice if grammar currently allows (midiVolume > 0)
    // Otherwise, the note waits for midiVolume to rise (via syncMidiVoices)
    if (this.currentParams && this.currentParams.midiVolume > 0) {
      this.createVoiceForNote(noteNumber);
    }
  }

  // Create a voice for a specific note number
  private createVoiceForNote(noteNumber: number): void {
    if (!this.audioContext || !this.midiVoiceGain || !this.currentParams) return;
    
    // Don't create duplicate voices
    if (this.midiVoices.has(noteNumber)) return;
    
    const frequency = 440 * Math.pow(2, (noteNumber - 69) / 12);
    
    const voice: MidiVoice = {
      oscillators: [],
      gains: [],
      masterGain: this.audioContext.createGain(),
      noteNumber,
      arpeggioIndex: 0
    };
    
    voice.masterGain.gain.value = 0.3;
    voice.masterGain.connect(this.midiVoiceGain);
    
    const style = this.currentParams.midiVoiceStyle;
    
    switch (style) {
      case 'unison':
        this.createMidiOscillator(voice, frequency, 0);
        break;
        
      case 'octaves':
        this.createMidiOscillator(voice, frequency, 0);
        this.createMidiOscillator(voice, frequency * 2, 0);
        this.createMidiOscillator(voice, frequency / 2, 0);
        break;
        
      case 'arpeggio_up':
      case 'arpeggio_down':
        this.createMidiOscillator(voice, frequency, 0);
        const intervals = style === 'arpeggio_up' ? [0, 4, 7] : [7, 4, 0];
        voice.arpeggioInterval = window.setInterval(() => {
          this.updateArpeggio(voice, frequency, intervals);
        }, 200);
        break;
        
      case 'shimmer':
        for (let i = 0; i < 3; i++) {
          const detune = (Math.random() - 0.5) * 20;
          this.createMidiOscillator(voice, frequency, detune);
        }
        break;
        
      case 'bell':
        this.createBellVoice(voice, frequency);
        break;
        
      default:
        this.createMidiOscillator(voice, frequency, 0);
    }
    
    this.midiVoices.set(noteNumber, voice);
  }

  // Sync MIDI voices when midiVolume transitions
  // Called when grammar state changes to enable/disable literal note playback
  private syncMidiVoices(): void {
    if (!this.currentParams) return;
    
    const midiVolumeIsZero = this.currentParams.midiVolume <= 0;
    
    // Detect transition from zero to non-zero
    if (this.lastMidiVolumeWasZero && !midiVolumeIsZero) {
      // midiVolume just became > 0, create voices for all held notes
      const activeNotesArray = Array.from(this.activeNotes);
      for (let i = 0; i < activeNotesArray.length; i++) {
        const noteNumber = activeNotesArray[i];
        if (!this.midiVoices.has(noteNumber)) {
          this.createVoiceForNote(noteNumber);
        }
      }
    }
    // Note: When midiVolume drops to 0, we do NOT immediately release voices
    // The midiVoiceFadeGain will fade them out quickly (300ms)
    // Voices stay alive but inaudible, ready if midiVolume rises again
    
    this.lastMidiVolumeWasZero = midiVolumeIsZero;
  }

  // Release a voice without removing from activeNotes
  private releaseVoice(noteNumber: number): void {
    const voice = this.midiVoices.get(noteNumber);
    if (!voice) return;
    
    if (voice.arpeggioInterval) {
      clearInterval(voice.arpeggioInterval);
    }
    
    for (const osc of voice.oscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch (e) {
        // Already stopped
      }
    }
    
    for (const gain of voice.gains) {
      gain.disconnect();
    }
    
    voice.masterGain.disconnect();
    this.midiVoices.delete(noteNumber);
  }

  private createMidiOscillator(voice: MidiVoice, frequency: number, detune: number): void {
    if (!this.audioContext) return;
    
    const osc = this.audioContext.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    osc.detune.value = detune;
    
    const gain = this.audioContext.createGain();
    gain.gain.value = 0.2;
    
    osc.connect(gain);
    gain.connect(voice.masterGain);
    osc.start();
    
    voice.oscillators.push(osc);
    voice.gains.push(gain);
  }

  private createBellVoice(voice: MidiVoice, frequency: number): void {
    if (!this.audioContext) return;
    
    const carrier = this.audioContext.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.value = frequency;
    
    const modulator = this.audioContext.createOscillator();
    modulator.type = 'sine';
    modulator.frequency.value = frequency * 2.4;
    
    const modGain = this.audioContext.createGain();
    modGain.gain.value = frequency * 0.5;
    
    modulator.connect(modGain);
    modGain.connect(carrier.frequency);
    
    const carrierGain = this.audioContext.createGain();
    carrierGain.gain.value = 0.2;
    
    carrier.connect(carrierGain);
    carrierGain.connect(voice.masterGain);
    
    carrier.start();
    modulator.start();
    
    voice.oscillators.push(carrier, modulator);
    voice.gains.push(carrierGain);
  }

  private updateArpeggio(voice: MidiVoice, baseFreq: number, intervals: number[]): void {
    voice.arpeggioIndex = (voice.arpeggioIndex + 1) % intervals.length;
    const semitones = intervals[voice.arpeggioIndex];
    const frequency = baseFreq * Math.pow(2, semitones / 12);
    
    for (const osc of voice.oscillators) {
      if (this.audioContext) {
        osc.frequency.setTargetAtTime(frequency, this.audioContext.currentTime, 0.02);
      }
    }
  }

  noteOff(noteNumber: number): void {
    // Remove from active notes tracking
    this.activeNotes.delete(noteNumber);
    
    // Release the voice if it exists
    this.releaseVoice(noteNumber);
    
    // Gate will automatically close in updateGate() when activeNotes.size === 0
  }

  getWaveformData(): { x: Float32Array; y: Float32Array } {
    if (this.analyserX) {
      this.analyserX.getFloatTimeDomainData(this.waveformDataX);
    }
    if (this.analyserY) {
      this.analyserY.getFloatTimeDomainData(this.waveformDataY);
    }
    return { x: this.waveformDataX, y: this.waveformDataY };
  }

  getAudioContext(): AudioContext | null {
    return this.audioContext;
  }

  isAudioPlaying(): boolean {
    return this.isPlaying;
  }

  getMidiVolume(): number {
    return this.currentMidiVolume;
  }

  getTargetMidiVolume(): number {
    return this.targetMidiVolume;
  }

  // Arpeggiator methods
  updateArpeggiator(params: ResolvedParameters): void {
    if (!this.audioContext || !this.isPlaying || !this.isGateOpen) {
      // Turn off arpeggiator when not playing or gate is closed
      this.arpNoteOff();
      return;
    }
    
    const now = this.audioContext.currentTime;
    
    // Build note sequence based on pattern and octaves
    this.buildArpSequence(params);
    
    // Calculate step duration: assume 120 BPM, 4 beats per measure
    // division = notes per measure, so step duration = (4 beats / division) * (60s / 120BPM)
    const beatsPerMeasure = 4;
    const bpm = 120;
    const stepDuration = (beatsPerMeasure / Math.max(1, Math.round(params.arpDivision))) * (60 / bpm);
    const gateTime = stepDuration * params.arpGate;
    
    // Check if it's time for a new step
    if (now - this.arpLastStepTime >= stepDuration) {
      this.arpLastStepTime = now;
      this.advanceArpStep(params);
      this.arpNoteOn(params);
    }
    
    // Check if current note should be turned off (gate time elapsed)
    if (this.arpIsNoteOn && now - this.arpLastStepTime >= gateTime) {
      this.arpNoteOff();
    }
  }

  private buildArpSequence(params: ResolvedParameters): void {
    const octaves = Math.max(1, Math.round(params.arpOctaves));
    const sequence: number[] = [];
    
    // Build sequence of octave multipliers
    for (let oct = 0; oct < octaves; oct++) {
      sequence.push(Math.pow(2, oct));
    }
    
    // Adjust based on pattern
    if (params.arpPattern === 'down') {
      sequence.reverse();
    } else if (params.arpPattern === 'updown' && sequence.length > 1) {
      // Add descending notes (excluding endpoints to avoid repeats)
      const descending = sequence.slice(1, -1).reverse();
      sequence.push(...descending);
    }
    // 'random' pattern is handled in advanceArpStep
    
    this.arpNoteSequence = sequence;
  }

  private advanceArpStep(params: ResolvedParameters): void {
    if (this.arpNoteSequence.length === 0) return;
    
    if (params.arpPattern === 'random') {
      this.arpStepIndex = Math.floor(Math.random() * this.arpNoteSequence.length);
    } else if (params.arpPattern === 'updown') {
      this.arpStepIndex += this.arpDirection;
      if (this.arpStepIndex >= this.arpNoteSequence.length) {
        this.arpStepIndex = this.arpNoteSequence.length - 2;
        this.arpDirection = -1;
      } else if (this.arpStepIndex < 0) {
        this.arpStepIndex = 1;
        this.arpDirection = 1;
      }
      // Clamp to valid range
      this.arpStepIndex = Math.max(0, Math.min(this.arpStepIndex, this.arpNoteSequence.length - 1));
    } else {
      this.arpStepIndex = (this.arpStepIndex + 1) % this.arpNoteSequence.length;
    }
  }

  private arpNoteOn(params: ResolvedParameters): void {
    if (!this.audioContext || !this.leftGain || !this.rightGain) return;
    
    // Clean up previous note
    this.arpNoteOff();
    
    const octaveMultiplier = this.arpNoteSequence[this.arpStepIndex] || 1;
    const now = this.audioContext.currentTime;
    
    // For arp, use PeriodicWave with the same Fourier coefficients as main synth
    const decay = params.harmonicDecay;
    
    // Build PeriodicWaves for X and Y
    const waveX = this.buildPeriodicWave(params.harmonicsXAmplitude, params.harmonicsXPhase, decay);
    const waveY = this.buildPeriodicWave(params.harmonicsYAmplitude, params.harmonicsYPhase, decay);
    
    // Create X oscillator
    const oscX = this.audioContext.createOscillator();
    oscX.setPeriodicWave(waveX);
    oscX.frequency.value = params.baseFreq * octaveMultiplier;
    
    const filterX = this.audioContext.createBiquadFilter();
    filterX.type = 'lowpass';
    filterX.frequency.value = params.filterFreq;
    filterX.Q.value = 1;
    
    const gainX = this.audioContext.createGain();
    gainX.gain.value = 0;
    gainX.gain.setTargetAtTime(0.3, now, 0.01);
    
    oscX.connect(filterX);
    filterX.connect(gainX);
    gainX.connect(this.leftGain);
    
    // Create Y oscillator
    const oscY = this.audioContext.createOscillator();
    oscY.setPeriodicWave(waveY);
    oscY.frequency.value = params.baseFreq * octaveMultiplier;
    
    const filterY = this.audioContext.createBiquadFilter();
    filterY.type = 'lowpass';
    filterY.frequency.value = params.filterFreq;
    filterY.Q.value = 1;
    
    const gainY = this.audioContext.createGain();
    gainY.gain.value = 0;
    gainY.gain.setTargetAtTime(0.3, now, 0.01);
    
    oscY.connect(filterY);
    filterY.connect(gainY);
    gainY.connect(this.rightGain);
    
    oscX.start(now);
    oscY.start(now);
    
    this.arpCurrentNote = {
      oscillatorX: oscX,
      oscillatorY: oscY,
      gainX,
      gainY,
      filterX,
      filterY
    };
    
    this.arpIsNoteOn = true;
  }

  private arpNoteOff(): void {
    if (!this.arpCurrentNote || !this.audioContext) {
      this.arpIsNoteOn = false;
      return;
    }
    
    const now = this.audioContext.currentTime;
    const note = this.arpCurrentNote;
    
    // Quick fade out
    note.gainX.gain.setTargetAtTime(0, now, 0.01);
    note.gainY.gain.setTargetAtTime(0, now, 0.01);
    
    // Schedule cleanup
    const cleanupTime = now + 0.05;
    setTimeout(() => {
      try {
        note.oscillatorX.stop();
        note.oscillatorY.stop();
        note.oscillatorX.disconnect();
        note.oscillatorY.disconnect();
        note.gainX.disconnect();
        note.gainY.disconnect();
        note.filterX.disconnect();
        note.filterY.disconnect();
      } catch (e) {
        // Already cleaned up
      }
    }, 60);
    
    this.arpCurrentNote = null;
    this.arpIsNoteOn = false;
  }

  // Path playback methods
  
  setPathData(x: Float32Array, y: Float32Array): void {
    this.pathDataX = x;
    this.pathDataY = y;
    this.pathPlaybackIndex = 0;
  }

  startPathPlayback(): void {
    if (!this.pathDataX || !this.pathDataY || !this.audioContext || !this.masterGain) return;
    this.pathMode = true;
    this.pathPlaybackIndex = 0;
    
    // Open gate for path playback by ramping up master gain
    if (!this.isGateOpen) {
      this.isGateOpen = true;
      const now = this.audioContext.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.currentMaxVolume, now, GATE_RAMP_TIME);
    }
  }

  stopPathPlayback(): void {
    this.pathMode = false;
    this.pathDataX = null;
    this.pathDataY = null;
  }

  isPathPlaying(): boolean {
    return this.pathMode && this.pathDataX !== null;
  }

  // Called each animation frame to update path-based waveform
  updatePathPlayback(): void {
    if (!this.pathMode || !this.pathDataX || !this.pathDataY) return;
    
    const len = this.pathDataX.length;
    
    // Copy path data into waveform arrays with looping
    for (let i = 0; i < this.waveformDataX.length; i++) {
      const idx = Math.floor((this.pathPlaybackIndex + i * this.pathPlaybackSpeed) % len);
      this.waveformDataX[i] = this.pathDataX[idx];
      this.waveformDataY[i] = this.pathDataY[idx];
    }
    
    // Advance playback position
    this.pathPlaybackIndex = (this.pathPlaybackIndex + this.pathPlaybackSpeed * 32) % len;
  }

  setPathPlaybackSpeed(speed: number): void {
    this.pathPlaybackSpeed = Math.max(0.1, Math.min(10, speed));
  }

  getPathMode(): boolean {
    return this.pathMode;
  }
}
