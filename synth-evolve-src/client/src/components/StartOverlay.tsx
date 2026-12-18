interface StartOverlayProps {
  onStart: () => void;
  isVisible: boolean;
}

export function StartOverlay({ onStart, isVisible }: StartOverlayProps) {
  if (!isVisible) return null;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center cursor-pointer bg-[rgba(0,0,0,0.85)]"
      onClick={onStart}
      data-testid="overlay-start"
    >
      <div className="text-center">
        <div className="font-mono text-[rgba(0,255,65,0.9)] text-2xl mb-4 tracking-wide">
          EVOLVING SYNTH
        </div>
        <div className="font-mono text-[rgba(0,255,65,0.5)] text-sm tracking-wider animate-pulse">
          CLICK TO START AUDIO
        </div>
        <div className="mt-8 font-mono text-[rgba(0,255,65,0.25)] text-[10px] tracking-wide max-w-md mx-auto leading-relaxed">
          Connect a Playtronica TouchMe for MIDI input.
          <br />
          Touch events influence the evolution of sound.
        </div>
      </div>
    </div>
  );
}
