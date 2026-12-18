interface GrammarDisplayProps {
  shape: string;
  frequency: string;
  modulation: string;
  brightness: string;
  texture: string;
  midiMode: string;
  midiVoice: string;
  midiVolume: number;
  targetMidiVolume: number;
}

export function GrammarDisplay({
  shape,
  frequency,
  modulation,
  brightness,
  texture,
  midiMode,
  midiVoice,
  midiVolume,
  targetMidiVolume
}: GrammarDisplayProps) {
  const isAwakening = midiMode !== 'dormant' && midiVolume < targetMidiVolume;
  const isFadingOut = midiMode === 'dormant' && midiVolume > 0.01;

  return (
    <div 
      className="fixed bottom-6 left-6 z-20 font-mono text-[10px] tracking-[0.5px] leading-relaxed max-w-xs"
      data-testid="display-grammar"
    >
      <div className="bg-[rgba(0,0,0,0.7)] backdrop-blur-sm border border-[rgba(0,255,65,0.15)] rounded-md p-4">
        <div className="text-[11px] uppercase tracking-[1.2px] text-[rgba(0,255,65,0.5)] mb-3">
          GRAMMAR STATE
        </div>

        <div className="space-y-1.5">
          <GrammarLine label="SHAPE" value={shape} />
          <GrammarLine label="FREQ" value={frequency} />
          <GrammarLine label="MOD" value={modulation} />
          <GrammarLine label="BRIGHT" value={brightness} />
          <GrammarLine label="TEXTURE" value={texture} />
          
          <div className="h-px bg-[rgba(0,255,65,0.1)] my-2" />
          
          <GrammarLine 
            label="MIDI" 
            value={midiMode} 
            highlight={midiMode !== 'dormant'}
          />
          
          {midiMode !== 'dormant' && (
            <GrammarLine 
              label="VOICE" 
              value={midiVoice}
              highlight
            />
          )}

          {isAwakening && (
            <div className="mt-2 text-[rgba(0,255,170,0.8)] animate-pulse">
              awakening...
            </div>
          )}

          {isFadingOut && (
            <div className="mt-2 text-[rgba(0,255,170,0.5)]">
              fading...
            </div>
          )}

          {midiMode === 'active' && midiVolume > 0.25 && (
            <div className="mt-2 flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-[#00ffaa] animate-pulse" />
              <span className="text-[rgba(0,255,170,0.9)]">
                MIDI VOICE ACTIVE
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function GrammarLine({ 
  label, 
  value, 
  highlight = false 
}: { 
  label: string; 
  value: string; 
  highlight?: boolean;
}) {
  return (
    <div className="flex justify-between items-center gap-4">
      <span className="text-[rgba(0,255,65,0.4)]">{label}</span>
      <span 
        className={
          highlight 
            ? 'text-[rgba(0,255,170,0.9)] font-medium' 
            : 'text-[rgba(0,255,65,0.85)]'
        }
        data-testid={`value-grammar-${label.toLowerCase()}`}
      >
        {value}
      </span>
    </div>
  );
}
