import { useEffect, useState } from 'react';

interface MidiFlashProps {
  lastEventTime: number;
}

export function MidiFlash({ lastEventTime }: MidiFlashProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (lastEventTime > 0) {
      setVisible(true);
      const timeout = setTimeout(() => {
        setVisible(false);
      }, 200);
      return () => clearTimeout(timeout);
    }
  }, [lastEventTime]);

  if (!visible) return null;

  return (
    <div 
      className="fixed inset-0 pointer-events-none z-10"
      data-testid="effect-midi-flash"
    >
      <div 
        className="absolute inset-0 bg-[rgba(0,255,65,0.05)]"
        style={{
          animation: 'midiFlash 200ms ease-out forwards'
        }}
      />
      <style>{`
        @keyframes midiFlash {
          0% { opacity: 1; }
          100% { opacity: 0; }
        }
      `}</style>
    </div>
  );
}
