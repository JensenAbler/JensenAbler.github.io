import { useEffect, useState } from 'react';

export function KeyboardHint() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setVisible(false);
    }, 5000);

    return () => clearTimeout(timeout);
  }, []);

  if (!visible) return null;

  return (
    <div 
      className="fixed bottom-4 right-4 z-20 font-mono text-[10px] text-[rgba(0,255,65,0.25)] tracking-wide transition-opacity duration-1000"
      style={{ opacity: visible ? 1 : 0 }}
      data-testid="hint-keyboard"
    >
      Press / for controls
    </div>
  );
}
