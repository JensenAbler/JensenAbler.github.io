interface ConnectionStatusProps {
  midiConnected: boolean;
  touchMeDetected: boolean;
  deviceNames: string[];
  audioActive: boolean;
}

export function ConnectionStatus({
  midiConnected,
  touchMeDetected,
  deviceNames,
  audioActive
}: ConnectionStatusProps) {
  return (
    <div 
      className="fixed top-16 left-4 z-20 font-mono text-[10px] tracking-wide"
      data-testid="status-connection"
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <div 
            className={`w-2 h-2 rounded-full ${
              audioActive 
                ? 'bg-[#00ff41] shadow-[0_0_6px_#00ff41]' 
                : 'bg-[#ff4141] shadow-[0_0_6px_#ff4141]'
            }`}
            data-testid="indicator-audio"
          />
          <span className="text-[rgba(0,255,65,0.6)]">
            {audioActive ? 'AUDIO ACTIVE' : 'CLICK TO START'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div 
            className={`w-2 h-2 rounded-full ${
              midiConnected 
                ? 'bg-[#00ff41] shadow-[0_0_6px_#00ff41]' 
                : 'bg-[#666] shadow-none'
            }`}
            data-testid="indicator-midi"
          />
          <span className="text-[rgba(0,255,65,0.6)]">
            {midiConnected 
              ? `MIDI: ${deviceNames[0] || 'Connected'}` 
              : 'NO MIDI DEVICE'
            }
          </span>
        </div>

        {touchMeDetected && (
          <div className="flex items-center gap-2">
            <div 
              className="w-2 h-2 rounded-full bg-[#00ffaa] shadow-[0_0_6px_#00ffaa]"
              data-testid="indicator-touchme"
            />
            <span className="text-[rgba(0,255,170,0.8)]">
              TOUCHME DETECTED
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
