import type { MidiAccessState } from '@/lib/midi-input';

interface ConnectionStatusProps {
  midiConnected: boolean;
  touchMeDetected: boolean;
  deviceNames: string[];
  audioActive: boolean;
  midiAccessState?: MidiAccessState;
  onRetryMidi?: () => void;
}

// When SynthEvolve runs inside another page (the github.io panel on
// jensenabler.com), offer the page on its own as a fallback.
function isEmbedded(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function ConnectionStatus({
  midiConnected,
  touchMeDetected,
  deviceNames,
  audioActive,
  midiAccessState = 'pending',
  onRetryMidi
}: ConnectionStatusProps) {
  const embedded = isEmbedded();
  let midiLabel: string;
  if (midiConnected) {
    midiLabel = `MIDI: ${deviceNames[0] || 'Connected'}`;
  } else if (midiAccessState === 'unsupported') {
    midiLabel = 'NO WEB MIDI IN THIS BROWSER - USE CHROME OR EDGE';
  } else if (midiAccessState === 'blocked') {
    midiLabel = 'MIDI ACCESS BLOCKED';
  } else if (midiAccessState === 'pending') {
    midiLabel = 'WAITING FOR MIDI PERMISSION';
  } else {
    midiLabel = 'NO MIDI DEVICE - PLUG ONE IN';
  }

  return (
    <div 
      className="fixed top-16 left-4 z-20 font-mono text-[10px] tracking-wide max-w-[calc(100vw-2rem)]"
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
                : midiAccessState === 'blocked' || midiAccessState === 'unsupported'
                  ? 'bg-[#ffaa00] shadow-[0_0_6px_#ffaa00]'
                  : 'bg-[#666] shadow-none'
            }`}
            data-testid="indicator-midi"
          />
          <span className="text-[rgba(0,255,65,0.6)]" data-testid="text-midi-status">
            {midiLabel}
          </span>
        </div>

        {!midiConnected && midiAccessState === 'blocked' && onRetryMidi && (
          <button
            type="button"
            onClick={onRetryMidi}
            className="self-start px-2 py-1 border border-[rgba(255,170,0,0.5)] text-[rgba(255,170,0,0.9)] bg-black/70 hover:bg-[rgba(255,170,0,0.15)] rounded-sm"
            data-testid="button-retry-midi"
          >
            ALLOW MIDI
          </button>
        )}

        {!midiConnected && midiAccessState === 'blocked' && (
          <span className="text-[rgba(255,170,0,0.6)] max-w-[260px] leading-relaxed" data-testid="text-midi-hint">
            IF NOTHING HAPPENS, ALLOW MIDI IN THE BROWSER'S SITE SETTINGS (LOCK ICON BY THE ADDRESS), THEN RELOAD
          </span>
        )}

        {!midiConnected && embedded && (midiAccessState === 'blocked' || midiAccessState === 'unsupported') && (
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener"
            className="self-start text-[rgba(0,255,170,0.7)] underline"
            data-testid="link-open-full-page"
          >
            OPEN SYNTHEVOLVE ON ITS OWN PAGE
          </a>
        )}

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
