import { useState, useCallback } from 'react';
import { ChevronDown, ChevronUp, ChevronRight, Lock, Unlock } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ResolvedParameters } from '@/lib/grammar';
import { midiVoiceStyles, arpPatterns } from '@/lib/grammar';

interface ParameterConfig {
  key: keyof ResolvedParameters;
  label: string;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
}

// Master volume is handled separately - it's a global preference not affected by evolution/attractors
const MASTER_VOLUME_CONFIG: ParameterConfig = { 
  key: 'masterVolume', label: 'Master Volume', min: 0, max: 2.5, step: 0.01, format: v => `${Math.round(v * 50)}%` 
};

const PARAMETERS: ParameterConfig[] = [
  { key: 'baseFreq', label: 'Base Freq', min: 20, max: 500, step: 0.5, format: v => `${v.toFixed(1)}Hz` },
  { key: 'modDepth', label: 'Mod Depth', min: 0, max: 1, step: 0.005, format: v => `${(v * 100).toFixed(0)}%` },
  { key: 'modRate', label: 'Mod Rate', min: 0, max: 20, step: 0.05, format: v => `${v.toFixed(2)}Hz` },
  { key: 'filterFreq', label: 'Filter', min: 100, max: 8000, step: 1, format: v => `${v.toFixed(0)}Hz` },
  { key: 'harmonicDecay', label: 'Harmonic Decay', min: 0, max: 1, step: 0.005, format: v => `${(v * 100).toFixed(0)}%` },
  { key: 'noiseLevel', label: 'Noise', min: 0, max: 0.5, step: 0.005, format: v => `${(v * 100).toFixed(0)}%` },
  { key: 'detuneSpread', label: 'Detune', min: 0, max: 50, step: 0.1, format: v => `${v.toFixed(1)}¢` },
  { key: 'midiVolume', label: 'MIDI Volume', min: 0, max: 5, step: 0.025, format: v => `${(v * 100).toFixed(0)}%` },
  { key: 'arpOctaves', label: 'Arp Octaves', min: 1, max: 5, step: 0.1, format: v => `${v.toFixed(1)}` },
  { key: 'arpDivision', label: 'Arp Division', min: 1, max: 100, step: 1, format: v => `${Math.round(v)}/bar` },
  { key: 'arpGate', label: 'Arp Gate', min: 0.1, max: 1, step: 0.05, format: v => `${(v * 100).toFixed(0)}%` },
];

export interface ParameterOverride {
  locked: boolean;
  value: number | number[] | string;
}

export interface ParameterOverrides {
  [key: string]: ParameterOverride;
}

interface Props {
  currentParams: ResolvedParameters | null;
  overrides: ParameterOverrides;
  onOverrideChange: (key: string, value: number | number[] | string, locked: boolean) => void;
  onSaveAttractor: () => void;
}

export function ParameterPanel({ currentParams, overrides, onOverrideChange, onSaveAttractor }: Props) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isFourierExpanded, setIsFourierExpanded] = useState(false);

  const handleSliderChange = useCallback((key: string, values: number[]) => {
    onOverrideChange(key, values[0], true);
  }, [onOverrideChange]);

  const toggleLock = useCallback((key: string, config: ParameterConfig) => {
    const current = overrides[key];
    if (current?.locked) {
      // Unlock - pass null to signal deletion
      onOverrideChange(key, 0, false);
    } else {
      const currentValue = currentParams ? 
        (typeof currentParams[config.key] === 'number' ? currentParams[config.key] as number : config.min) :
        config.min;
      onOverrideChange(key, currentValue, true);
    }
  }, [overrides, onOverrideChange, currentParams]);

  const toggleHarmonicsXAmplitudeLock = useCallback(() => {
    const current = overrides['harmonicsXAmplitude'];
    if (current?.locked) {
      onOverrideChange('harmonicsXAmplitude', [], false);
    } else {
      const currentValue = currentParams?.harmonicsXAmplitude ? [...currentParams.harmonicsXAmplitude] : [1];
      onOverrideChange('harmonicsXAmplitude', currentValue, true);
    }
  }, [overrides, onOverrideChange, currentParams]);

  const toggleHarmonicsXPhaseLock = useCallback(() => {
    const current = overrides['harmonicsXPhase'];
    if (current?.locked) {
      onOverrideChange('harmonicsXPhase', [], false);
    } else {
      const currentValue = currentParams?.harmonicsXPhase ? [...currentParams.harmonicsXPhase] : [0];
      onOverrideChange('harmonicsXPhase', currentValue, true);
    }
  }, [overrides, onOverrideChange, currentParams]);

  const toggleHarmonicsYAmplitudeLock = useCallback(() => {
    const current = overrides['harmonicsYAmplitude'];
    if (current?.locked) {
      onOverrideChange('harmonicsYAmplitude', [], false);
    } else {
      const currentValue = currentParams?.harmonicsYAmplitude ? [...currentParams.harmonicsYAmplitude] : [1];
      onOverrideChange('harmonicsYAmplitude', currentValue, true);
    }
  }, [overrides, onOverrideChange, currentParams]);

  const toggleHarmonicsYPhaseLock = useCallback(() => {
    const current = overrides['harmonicsYPhase'];
    if (current?.locked) {
      onOverrideChange('harmonicsYPhase', [], false);
    } else {
      const currentValue = currentParams?.harmonicsYPhase ? [...currentParams.harmonicsYPhase] : [0.25];
      onOverrideChange('harmonicsYPhase', currentValue, true);
    }
  }, [overrides, onOverrideChange, currentParams]);

  const toggleMidiVoiceStyleLock = useCallback(() => {
    const current = overrides['midiVoiceStyle'];
    if (current?.locked) {
      // Unlock - pass empty string to signal deletion
      onOverrideChange('midiVoiceStyle', '', false);
    } else {
      const currentValue = currentParams?.midiVoiceStyle || 'unison';
      onOverrideChange('midiVoiceStyle', currentValue, true);
    }
  }, [overrides, onOverrideChange, currentParams]);

  const handleHarmonicXAmplitudeChange = useCallback((index: number, value: number) => {
    const current = overrides['harmonicsXAmplitude'];
    const harmonics = current?.locked 
      ? [...(current.value as number[])]
      : [...(currentParams?.harmonicsXAmplitude || [1])];
    
    while (harmonics.length <= index) {
      harmonics.push(0);
    }
    harmonics[index] = value;
    onOverrideChange('harmonicsXAmplitude', harmonics, true);
  }, [overrides, onOverrideChange, currentParams]);

  const handleHarmonicXPhaseChange = useCallback((index: number, value: number) => {
    const current = overrides['harmonicsXPhase'];
    const phases = current?.locked 
      ? [...(current.value as number[])]
      : [...(currentParams?.harmonicsXPhase || [0])];
    
    while (phases.length <= index) {
      phases.push(0);
    }
    phases[index] = value;
    onOverrideChange('harmonicsXPhase', phases, true);
  }, [overrides, onOverrideChange, currentParams]);

  const handleHarmonicYAmplitudeChange = useCallback((index: number, value: number) => {
    const current = overrides['harmonicsYAmplitude'];
    const harmonics = current?.locked 
      ? [...(current.value as number[])]
      : [...(currentParams?.harmonicsYAmplitude || [1])];
    
    while (harmonics.length <= index) {
      harmonics.push(0);
    }
    harmonics[index] = value;
    onOverrideChange('harmonicsYAmplitude', harmonics, true);
  }, [overrides, onOverrideChange, currentParams]);

  const handleHarmonicYPhaseChange = useCallback((index: number, value: number) => {
    const current = overrides['harmonicsYPhase'];
    const phases = current?.locked 
      ? [...(current.value as number[])]
      : [...(currentParams?.harmonicsYPhase || [0.25])];
    
    while (phases.length <= index) {
      phases.push(0);
    }
    phases[index] = value;
    onOverrideChange('harmonicsYPhase', phases, true);
  }, [overrides, onOverrideChange, currentParams]);

  const handleMidiVoiceStyleChange = useCallback((value: string) => {
    onOverrideChange('midiVoiceStyle', value, true);
  }, [onOverrideChange]);

  const handleUnlockAll = useCallback(() => {
    // Unlock all numeric parameters (but NOT masterVolume - it's a global preference)
    PARAMETERS.forEach(config => {
      if (overrides[config.key]?.locked) {
        onOverrideChange(config.key, 0, false);
      }
    });
    // Note: masterVolume is intentionally NOT unlocked - it's always user-controlled
    // Unlock all harmonic arrays
    if (overrides['harmonicsXAmplitude']?.locked) {
      onOverrideChange('harmonicsXAmplitude', [], false);
    }
    if (overrides['harmonicsXPhase']?.locked) {
      onOverrideChange('harmonicsXPhase', [], false);
    }
    if (overrides['harmonicsYAmplitude']?.locked) {
      onOverrideChange('harmonicsYAmplitude', [], false);
    }
    if (overrides['harmonicsYPhase']?.locked) {
      onOverrideChange('harmonicsYPhase', [], false);
    }
    // Unlock midiVoiceStyle
    if (overrides['midiVoiceStyle']?.locked) {
      onOverrideChange('midiVoiceStyle', '', false);
    }
    // Unlock arpPattern
    if (overrides['arpPattern']?.locked) {
      onOverrideChange('arpPattern', '', false);
    }
  }, [overrides, onOverrideChange]);

  const getValue = (config: ParameterConfig): number => {
    const override = overrides[config.key];
    if (override?.locked) {
      return override.value as number;
    }
    if (currentParams) {
      const val = currentParams[config.key];
      return typeof val === 'number' ? val : config.min;
    }
    return config.min;
  };

  const getHarmonicsXAmplitude = (): number[] => {
    const override = overrides['harmonicsXAmplitude'];
    if (override?.locked) {
      return override.value as number[];
    }
    return currentParams?.harmonicsXAmplitude || [1];
  };

  const getHarmonicsXPhase = (): number[] => {
    const override = overrides['harmonicsXPhase'];
    if (override?.locked) {
      return override.value as number[];
    }
    return currentParams?.harmonicsXPhase || [0];
  };

  const getHarmonicsYAmplitude = (): number[] => {
    const override = overrides['harmonicsYAmplitude'];
    if (override?.locked) {
      return override.value as number[];
    }
    return currentParams?.harmonicsYAmplitude || [1];
  };

  const getHarmonicsYPhase = (): number[] => {
    const override = overrides['harmonicsYPhase'];
    if (override?.locked) {
      return override.value as number[];
    }
    return currentParams?.harmonicsYPhase || [0.25];
  };

  const getMidiVoiceStyle = (): string => {
    const override = overrides['midiVoiceStyle'];
    if (override?.locked) {
      return override.value as string;
    }
    return currentParams?.midiVoiceStyle || 'unison';
  };

  const getArpPattern = (): string => {
    const override = overrides['arpPattern'];
    if (override?.locked) {
      return override.value as string;
    }
    return currentParams?.arpPattern || 'up';
  };

  const handleArpPatternChange = useCallback((value: string) => {
    onOverrideChange('arpPattern', value, true);
  }, [onOverrideChange]);

  const toggleArpPatternLock = useCallback(() => {
    if (overrides['arpPattern']?.locked) {
      onOverrideChange('arpPattern', '', false);
    }
  }, [overrides, onOverrideChange]);

  const isLocked = (key: string): boolean => {
    return overrides[key]?.locked ?? false;
  };

  return (
    <div 
      className="fixed bottom-4 right-4 z-50 font-mono text-xs"
      data-testid="panel-parameters"
    >
      <div className="bg-black/80 border border-green-900/50 rounded-md overflow-hidden backdrop-blur-sm">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="w-full flex items-center justify-between px-3 py-2 text-green-500 hover:bg-green-900/20 transition-colors"
          data-testid="button-toggle-parameters"
        >
          <span className="uppercase tracking-wider">Parameters</span>
          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>

        {isExpanded && (
          <div className="px-3 pb-3 space-y-3">
            {/* Master Volume - Blue styling, always visible at top */}
            <div className="pb-2 border-b border-blue-900/30">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-blue-400">
                  <span className="uppercase text-[10px] font-semibold">{MASTER_VOLUME_CONFIG.label}</span>
                  <span className="text-blue-300 text-[10px] w-[52px] text-right font-mono">
                    {MASTER_VOLUME_CONFIG.format!(getValue(MASTER_VOLUME_CONFIG))}
                  </span>
                </div>
                <Slider
                  value={[getValue(MASTER_VOLUME_CONFIG)]}
                  min={MASTER_VOLUME_CONFIG.min}
                  max={MASTER_VOLUME_CONFIG.max}
                  step={MASTER_VOLUME_CONFIG.step}
                  onValueChange={(values) => handleSliderChange(MASTER_VOLUME_CONFIG.key, values)}
                  className="w-full [&_[data-slot=track]]:bg-blue-900/30 [&_[data-slot=range]]:bg-blue-500 [&_[data-slot=thumb]]:border-blue-500 [&_[data-slot=thumb]]:bg-blue-500"
                  data-testid="slider-masterVolume"
                />
                <div className="text-blue-600 text-[9px] text-center">Not affected by evolution or attractors</div>
              </div>
            </div>

            {/* Two-column grid for sliders */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {PARAMETERS.map((config) => {
              const value = getValue(config);
              const locked = isLocked(config.key);
              
              return (
                <div key={config.key} className="space-y-1">
                  <div className="flex items-center justify-between text-green-500">
                    <span className="uppercase text-[10px]">{config.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-green-400 text-[10px] w-[52px] text-right font-mono">
                        {config.format ? config.format(value) : value.toFixed(2)}
                      </span>
                      <button
                        onClick={() => toggleLock(config.key, config)}
                        className={`p-0.5 rounded transition-colors ${
                          locked 
                            ? 'text-yellow-500 hover:text-yellow-400' 
                            : 'text-green-700 hover:text-green-500'
                        }`}
                        data-testid={`button-lock-${config.key}`}
                        title={locked ? 'Click to unlock (follow evolution)' : 'Click to lock at current value'}
                      >
                        {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                  <Slider
                    value={[value]}
                    min={config.min}
                    max={config.max}
                    step={config.step}
                    onValueChange={(values) => handleSliderChange(config.key, values)}
                    className="w-48"
                    data-testid={`slider-${config.key}`}
                  />
                </div>
              );
            })}
            </div>

            {/* Collapsible Fourier Controls */}
            <div className="pt-2 border-t border-green-900/30">
              <button
                onClick={() => setIsFourierExpanded(!isFourierExpanded)}
                className="w-full flex items-center gap-1 text-green-500 hover:text-green-400 transition-colors mb-2"
                data-testid="button-toggle-fourier"
              >
                {isFourierExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                <span className="uppercase text-[10px]">Fourier Harmonics</span>
              </button>

              {isFourierExpanded && (
                <div className="flex gap-4" data-testid="section-fourier">
                  {/* X Axis Controls */}
                  <div className="flex-1" data-testid="section-harmonicsX">
                    <div className="flex items-center justify-between text-green-500 mb-1">
                      <span className="uppercase text-[10px]">X Amp</span>
                      <button
                        onClick={toggleHarmonicsXAmplitudeLock}
                        className={`p-0.5 rounded transition-colors ${
                          isLocked('harmonicsXAmplitude') 
                            ? 'text-yellow-500 hover:text-yellow-400' 
                            : 'text-green-700 hover:text-green-500'
                        }`}
                        data-testid="button-lock-harmonicsXAmplitude"
                      >
                        {isLocked('harmonicsXAmplitude') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                    <div className="flex gap-0.5 mb-2">
                      {getHarmonicsXAmplitude().slice(0, 8).map((val, index) => {
                        const clampedValue = Math.min(1, Math.max(0, val));
                        return (
                          <div key={index} className="flex flex-col items-center" data-testid={`harmonic-xamp-${index}`}>
                            <div className="h-10 w-2 bg-green-900/30 rounded relative">
                              <div 
                                className="absolute bottom-0 w-full bg-green-500/70 rounded transition-all"
                                style={{ height: `${clampedValue * 100}%` }}
                              />
                              <input
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                value={clampedValue}
                                onChange={(e) => handleHarmonicXAmplitudeChange(index, parseFloat(e.target.value))}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between text-green-500 mb-1">
                      <span className="uppercase text-[10px]">X Phase</span>
                      <button
                        onClick={toggleHarmonicsXPhaseLock}
                        className={`p-0.5 rounded transition-colors ${
                          isLocked('harmonicsXPhase') 
                            ? 'text-yellow-500 hover:text-yellow-400' 
                            : 'text-green-700 hover:text-green-500'
                        }`}
                        data-testid="button-lock-harmonicsXPhase"
                      >
                        {isLocked('harmonicsXPhase') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                    <div className="flex gap-0.5">
                      {getHarmonicsXPhase().slice(0, 8).map((val, index) => {
                        const clampedValue = Math.min(1, Math.max(0, val));
                        return (
                          <div key={index} className="flex flex-col items-center" data-testid={`harmonic-xphase-${index}`}>
                            <div className="h-10 w-2 bg-blue-900/30 rounded relative">
                              <div 
                                className="absolute bottom-0 w-full bg-blue-500/70 rounded transition-all"
                                style={{ height: `${clampedValue * 100}%` }}
                              />
                              <input
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                value={clampedValue}
                                onChange={(e) => handleHarmonicXPhaseChange(index, parseFloat(e.target.value))}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Y Axis Controls */}
                  <div className="flex-1" data-testid="section-harmonicsY">
                    <div className="flex items-center justify-between text-green-500 mb-1">
                      <span className="uppercase text-[10px]">Y Amp</span>
                      <button
                        onClick={toggleHarmonicsYAmplitudeLock}
                        className={`p-0.5 rounded transition-colors ${
                          isLocked('harmonicsYAmplitude') 
                            ? 'text-yellow-500 hover:text-yellow-400' 
                            : 'text-green-700 hover:text-green-500'
                        }`}
                        data-testid="button-lock-harmonicsYAmplitude"
                      >
                        {isLocked('harmonicsYAmplitude') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                    <div className="flex gap-0.5 mb-2">
                      {getHarmonicsYAmplitude().slice(0, 8).map((val, index) => {
                        const clampedValue = Math.min(1, Math.max(0, val));
                        return (
                          <div key={index} className="flex flex-col items-center" data-testid={`harmonic-yamp-${index}`}>
                            <div className="h-10 w-2 bg-green-900/30 rounded relative">
                              <div 
                                className="absolute bottom-0 w-full bg-green-500/70 rounded transition-all"
                                style={{ height: `${clampedValue * 100}%` }}
                              />
                              <input
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                value={clampedValue}
                                onChange={(e) => handleHarmonicYAmplitudeChange(index, parseFloat(e.target.value))}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between text-green-500 mb-1">
                      <span className="uppercase text-[10px]">Y Phase</span>
                      <button
                        onClick={toggleHarmonicsYPhaseLock}
                        className={`p-0.5 rounded transition-colors ${
                          isLocked('harmonicsYPhase') 
                            ? 'text-yellow-500 hover:text-yellow-400' 
                            : 'text-green-700 hover:text-green-500'
                        }`}
                        data-testid="button-lock-harmonicsYPhase"
                      >
                        {isLocked('harmonicsYPhase') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                    <div className="flex gap-0.5">
                      {getHarmonicsYPhase().slice(0, 8).map((val, index) => {
                        const clampedValue = Math.min(1, Math.max(0, val));
                        return (
                          <div key={index} className="flex flex-col items-center" data-testid={`harmonic-yphase-${index}`}>
                            <div className="h-10 w-2 bg-blue-900/30 rounded relative">
                              <div 
                                className="absolute bottom-0 w-full bg-blue-500/70 rounded transition-all"
                                style={{ height: `${clampedValue * 100}%` }}
                              />
                              <input
                                type="range"
                                min="0"
                                max="1"
                                step="0.05"
                                value={clampedValue}
                                onChange={(e) => handleHarmonicYPhaseChange(index, parseFloat(e.target.value))}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-green-900/30" data-testid="section-midiVoiceStyle">
              <div className="flex items-center justify-between text-green-500 mb-2">
                <span className="uppercase text-[10px]">MIDI Voice Style</span>
                <button
                  onClick={toggleMidiVoiceStyleLock}
                  className={`p-0.5 rounded transition-colors ${
                    isLocked('midiVoiceStyle') 
                      ? 'text-yellow-500 hover:text-yellow-400' 
                      : 'text-green-700 hover:text-green-500'
                  }`}
                  data-testid="button-lock-midiVoiceStyle"
                  title={isLocked('midiVoiceStyle') ? 'Click to unlock' : 'Click to lock'}
                >
                  {isLocked('midiVoiceStyle') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                </button>
              </div>
              <Select value={getMidiVoiceStyle()} onValueChange={handleMidiVoiceStyleChange}>
                <SelectTrigger 
                  className="w-48 h-7 text-[10px] bg-black/50 border-green-900/50 text-green-400"
                  data-testid="select-trigger-midiVoiceStyle"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-black border-green-900/50">
                  {midiVoiceStyles.map((style) => (
                    <SelectItem 
                      key={style} 
                      value={style}
                      className="text-green-400 text-[10px] focus:bg-green-900/30 focus:text-green-300"
                      data-testid={`select-option-midiVoiceStyle-${style}`}
                    >
                      {style}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="pt-2 border-t border-green-900/30" data-testid="section-arpPattern">
              <div className="flex items-center justify-between text-green-500 mb-2">
                <span className="uppercase text-[10px]">Arp Pattern</span>
                <button
                  onClick={toggleArpPatternLock}
                  className={`p-0.5 rounded transition-colors ${
                    isLocked('arpPattern') 
                      ? 'text-yellow-500 hover:text-yellow-400' 
                      : 'text-green-700 hover:text-green-500'
                  }`}
                  data-testid="button-lock-arpPattern"
                  title={isLocked('arpPattern') ? 'Click to unlock' : 'Click to lock'}
                >
                  {isLocked('arpPattern') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                </button>
              </div>
              <Select value={getArpPattern()} onValueChange={handleArpPatternChange}>
                <SelectTrigger 
                  className="w-48 h-7 text-[10px] bg-black/50 border-green-900/50 text-green-400"
                  data-testid="select-trigger-arpPattern"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-black border-green-900/50">
                  {arpPatterns.map((pattern) => (
                    <SelectItem 
                      key={pattern} 
                      value={pattern}
                      className="text-green-400 text-[10px] focus:bg-green-900/30 focus:text-green-300"
                      data-testid={`select-option-arpPattern-${pattern}`}
                    >
                      {pattern === 'updown' ? 'up & down' : pattern}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="pt-2 border-t border-green-900/30 flex gap-2">
              <Button
                onClick={handleUnlockAll}
                variant="outline"
                size="sm"
                className="flex-1 text-green-500 border-green-700 hover:bg-green-900/30 hover:text-green-400"
                data-testid="button-unlock-all"
              >
                Unlock All
              </Button>
              <Button
                onClick={onSaveAttractor}
                variant="outline"
                size="sm"
                className="flex-1 text-green-500 border-green-700 hover:bg-green-900/30 hover:text-green-400"
                data-testid="button-save-attractor"
              >
                Save Attractor
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
