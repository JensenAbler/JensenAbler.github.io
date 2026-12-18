import { useRef, useState, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Pencil, Eraser, Play, Save, X } from 'lucide-react';
import type { Point } from '@/lib/path-utils';
import { smoothPath } from '@/lib/path-utils';

interface DrawingCanvasProps {
  isVisible: boolean;
  onClose: () => void;
  onPlayPath: (points: Point[]) => void;
  onSavePath: (points: Point[]) => void;
}

export function DrawingCanvas({
  isVisible,
  onClose,
  onPlayPath,
  onSavePath,
}: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentStroke, setCurrentStroke] = useState<Point[]>([]);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const lastPointRef = useRef<Point | null>(null);

  // Get all points from all strokes combined
  const getAllPoints = useCallback(() => {
    const allPoints = [...strokes.flat()];
    if (currentStroke.length > 0) {
      allPoints.push(...currentStroke);
    }
    return allPoints;
  }, [strokes, currentStroke]);

  // Draw the canvas
  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Semi-transparent overlay
    ctx.fillStyle = 'rgba(0, 5, 2, 0.7)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw grid
    ctx.strokeStyle = 'rgba(0, 255, 65, 0.1)';
    ctx.lineWidth = 1;
    const gridSize = 40 * dpr;
    for (let x = 0; x < canvas.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Draw center crosshair
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    ctx.strokeStyle = 'rgba(0, 255, 65, 0.3)';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(centerX - 20 * dpr, centerY);
    ctx.lineTo(centerX + 20 * dpr, centerY);
    ctx.moveTo(centerX, centerY - 20 * dpr);
    ctx.lineTo(centerX, centerY + 20 * dpr);
    ctx.stroke();

    // Draw all completed strokes
    for (const stroke of strokes) {
      if (stroke.length < 2) continue;
      const smoothed = smoothPath(stroke, 2);
      
      ctx.strokeStyle = 'rgba(0, 255, 65, 0.8)';
      ctx.lineWidth = 3 * dpr;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      
      ctx.beginPath();
      ctx.moveTo(smoothed[0].x * dpr, smoothed[0].y * dpr);
      for (let i = 1; i < smoothed.length; i++) {
        ctx.lineTo(smoothed[i].x * dpr, smoothed[i].y * dpr);
      }
      ctx.stroke();

      // Glow effect
      ctx.strokeStyle = 'rgba(0, 255, 65, 0.3)';
      ctx.lineWidth = 8 * dpr;
      ctx.stroke();
    }

    // Draw current stroke
    if (currentStroke.length >= 2) {
      const smoothed = smoothPath(currentStroke, 2);
      
      ctx.strokeStyle = 'rgba(200, 255, 200, 0.9)';
      ctx.lineWidth = 3 * dpr;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      
      ctx.beginPath();
      ctx.moveTo(smoothed[0].x * dpr, smoothed[0].y * dpr);
      for (let i = 1; i < smoothed.length; i++) {
        ctx.lineTo(smoothed[i].x * dpr, smoothed[i].y * dpr);
      }
      ctx.stroke();

      // Brighter glow for active stroke
      ctx.strokeStyle = 'rgba(200, 255, 200, 0.4)';
      ctx.lineWidth = 10 * dpr;
      ctx.stroke();
    }
  }, [strokes, currentStroke]);

  // Keep a stable ref to drawCanvas for resize handler
  const drawCanvasRef = useRef(drawCanvas);
  drawCanvasRef.current = drawCanvas;
  
  // Redraw on changes
  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  // Resize canvas to fill viewport - stable ref to avoid listener stacking
  const resizeHandlerRef = useRef<(() => void) | null>(null);
  
  useEffect(() => {
    if (!isVisible) {
      // Clean up resize handler when hidden
      if (resizeHandlerRef.current) {
        window.removeEventListener('resize', resizeHandlerRef.current);
        resizeHandlerRef.current = null;
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const updateCanvasSize = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      // Redraw after resize to preserve existing strokes
      drawCanvasRef.current();
    };
    
    // Store handler in ref for stable cleanup
    resizeHandlerRef.current = updateCanvasSize;
    
    // Initial sizing
    updateCanvasSize();
    
    window.addEventListener('resize', updateCanvasSize);
    return () => {
      window.removeEventListener('resize', updateCanvasSize);
      resizeHandlerRef.current = null;
    };
  }, [isVisible]);

  const getCanvasPoint = useCallback((e: React.MouseEvent | React.TouchEvent): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    let clientX: number, clientY: number;

    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  }, []);

  const handlePointerDown = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const point = getCanvasPoint(e);
    setIsDrawing(true);
    setCurrentStroke([point]);
    lastPointRef.current = point;
  }, [getCanvasPoint]);

  const handlePointerMove = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    e.preventDefault();

    const point = getCanvasPoint(e);
    
    // Only add point if moved enough (reduces noise)
    if (lastPointRef.current) {
      const dx = point.x - lastPointRef.current.x;
      const dy = point.y - lastPointRef.current.y;
      if (dx * dx + dy * dy < 4) return; // Min distance threshold
    }

    setCurrentStroke(prev => [...prev, point]);
    lastPointRef.current = point;
  }, [isDrawing, getCanvasPoint]);

  const handlePointerUp = useCallback(() => {
    if (!isDrawing) return;
    setIsDrawing(false);
    
    if (currentStroke.length > 1) {
      setStrokes(prev => [...prev, currentStroke]);
    }
    setCurrentStroke([]);
    lastPointRef.current = null;
  }, [isDrawing, currentStroke]);

  const handleClear = useCallback(() => {
    setStrokes([]);
    setCurrentStroke([]);
  }, []);

  const handlePlay = useCallback(() => {
    const allPoints = getAllPoints();
    if (allPoints.length > 1) {
      onPlayPath(allPoints);
    }
  }, [getAllPoints, onPlayPath]);

  const handleSave = useCallback(() => {
    const allPoints = getAllPoints();
    if (allPoints.length > 1) {
      onSavePath(allPoints);
    }
  }, [getAllPoints, onSavePath]);

  if (!isVisible) return null;

  const hasDrawing = strokes.length > 0 || currentStroke.length > 1;

  return (
    <div className="fixed inset-0 z-50" data-testid="drawing-canvas-overlay">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 cursor-crosshair touch-none"
        onMouseDown={handlePointerDown}
        onMouseMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onMouseLeave={handlePointerUp}
        onTouchStart={handlePointerDown}
        onTouchMove={handlePointerMove}
        onTouchEnd={handlePointerUp}
        data-testid="drawing-canvas"
      />

      {/* Drawing mode header */}
      <div className="absolute top-4 left-1/2 transform -translate-x-1/2 flex items-center gap-2 px-4 py-2 bg-black/80 border border-[#00ff41]/30 rounded-md">
        <Pencil className="w-4 h-4 text-[#00ff41]" />
        <span className="text-[#00ff41] font-mono text-sm">DRAW MODE</span>
      </div>

      {/* Controls */}
      <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2 flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={handleClear}
          disabled={!hasDrawing}
          className="border-[#00ff41]/50 text-[#00ff41] bg-black/80 hover:bg-[#00ff41]/20"
          data-testid="button-clear-drawing"
        >
          <Eraser className="w-4 h-4 mr-2" />
          Clear
        </Button>
        
        <Button
          variant="outline"
          size="sm"
          onClick={handlePlay}
          disabled={!hasDrawing}
          className="border-[#00ff41]/50 text-[#00ff41] bg-black/80 hover:bg-[#00ff41]/20"
          data-testid="button-play-drawing"
        >
          <Play className="w-4 h-4 mr-2" />
          Play
        </Button>
        
        <Button
          variant="outline"
          size="sm"
          onClick={handleSave}
          disabled={!hasDrawing}
          className="border-[#00ff41]/50 text-[#00ff41] bg-black/80 hover:bg-[#00ff41]/20"
          data-testid="button-save-attractor"
        >
          <Save className="w-4 h-4 mr-2" />
          Save as Attractor
        </Button>
        
        <Button
          variant="outline"
          size="sm"
          onClick={onClose}
          className="border-red-500/50 text-red-400 bg-black/80 hover:bg-red-500/20"
          data-testid="button-close-drawing"
        >
          <X className="w-4 h-4 mr-2" />
          Close
        </Button>
      </div>

      {/* Instructions */}
      {!hasDrawing && (
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none">
          <p className="text-[#00ff41]/60 font-mono text-lg">Draw a shape</p>
          <p className="text-[#00ff41]/40 font-mono text-sm mt-2">Your path will become sound</p>
        </div>
      )}
    </div>
  );
}
