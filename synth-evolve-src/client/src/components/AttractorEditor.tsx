import { useState, useEffect, useRef, useCallback } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Trash2, Play, Square, FastForward, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { queryClient, apiRequest } from '@/lib/queryClient';
import type { Attractor, InsertAttractor } from '@shared/schema';
import { generateDefaultAttractors } from '@/lib/default-attractors';

interface Props {
  onLoadAttractor: (attractor: Attractor) => void;
  onLoadAttractorSmooth?: (attractor: Attractor, durationMs?: number) => void;
  onAttractorsLoaded?: (attractors: Attractor[]) => void;
  onDebugPlaybackStart?: () => void;
  onDebugPlaybackStop?: () => void;
}

export function AttractorEditor({ onLoadAttractor, onLoadAttractorSmooth, onAttractorsLoaded, onDebugPlaybackStart, onDebugPlaybackStop }: Props) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDebugPlaying, setIsDebugPlaying] = useState(false);
  const [currentDebugIndex, setCurrentDebugIndex] = useState(0);
  const debugIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const { data: attractors = [], isLoading } = useQuery<Attractor[]>({
    queryKey: ['/api/attractors'],
  });

  // Notify parent when attractors change (including when list becomes empty)
  useEffect(() => {
    if (onAttractorsLoaded) {
      onAttractorsLoaded(attractors);
    }
  }, [attractors, onAttractorsLoaded]);

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest('DELETE', `/api/attractors/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/attractors'] });
    },
  });

  const restoreDefaultsMutation = useMutation({
    mutationFn: async () => {
      const defaults = generateDefaultAttractors();
      for (const attractor of defaults) {
        await apiRequest('POST', '/api/attractors', attractor);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/attractors'] });
    },
  });

  // Debug playback: cycle through attractors every 5 seconds with smooth transitions
  const TRANSITION_DURATION = 1500; // 1.5 second crossfade
  const HOLD_DURATION = 5000; // 5 seconds total per attractor

  const loadAttractor = useCallback((attractor: Attractor, smooth: boolean) => {
    if (smooth && onLoadAttractorSmooth) {
      onLoadAttractorSmooth(attractor, TRANSITION_DURATION);
    } else {
      onLoadAttractor(attractor);
    }
  }, [onLoadAttractor, onLoadAttractorSmooth]);

  const startDebugPlayback = useCallback(() => {
    console.log('[Debug] startDebugPlayback called, attractors.length:', attractors.length);
    if (attractors.length === 0) return;
    
    setIsDebugPlaying(true);
    setCurrentDebugIndex(0);
    
    // Notify parent to activate synth (open gate)
    console.log('[Debug] Calling onDebugPlaybackStart');
    onDebugPlaybackStart?.();
    
    // Load the first attractor with smooth transition
    loadAttractor(attractors[0], true);
  }, [attractors, loadAttractor, onDebugPlaybackStart]);

  const stopDebugPlayback = useCallback(() => {
    setIsDebugPlaying(false);
    if (debugIntervalRef.current) {
      clearInterval(debugIntervalRef.current);
      debugIntervalRef.current = null;
    }
    
    // Notify parent to deactivate synth (close gate)
    onDebugPlaybackStop?.();
  }, [onDebugPlaybackStop]);

  // Effect to handle the interval - advances every HOLD_DURATION, stops after one complete cycle
  useEffect(() => {
    if (isDebugPlaying && attractors.length > 0) {
      debugIntervalRef.current = setInterval(() => {
        setCurrentDebugIndex(prev => {
          const nextIndex = prev + 1;
          
          // Stop after playing all attractors once
          if (nextIndex >= attractors.length) {
            stopDebugPlayback();
            return prev; // Keep the last index
          }
          
          loadAttractor(attractors[nextIndex], true);
          return nextIndex;
        });
      }, HOLD_DURATION);
    }

    return () => {
      if (debugIntervalRef.current) {
        clearInterval(debugIntervalRef.current);
        debugIntervalRef.current = null;
      }
    };
  }, [isDebugPlaying, attractors, loadAttractor, stopDebugPlayback]);

  // Stop playback if attractors list changes significantly
  useEffect(() => {
    if (isDebugPlaying && attractors.length === 0) {
      stopDebugPlayback();
    }
  }, [attractors.length, isDebugPlaying, stopDebugPlayback]);

  return (
    <div 
      className="fixed bottom-4 left-4 z-50 font-mono text-xs"
      data-testid="panel-attractors"
    >
      <div className="bg-black/80 border border-green-900/50 rounded-md overflow-hidden backdrop-blur-sm">
        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="w-full flex items-center justify-between px-3 py-2 text-green-500 hover:bg-green-900/20 transition-colors"
          data-testid="button-toggle-attractors"
        >
          <span className="uppercase tracking-wider">Saved Attractors</span>
          <div className="flex items-center gap-2">
            <span className="text-green-700">{attractors.length}</span>
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </div>
        </button>

        {/* Debug Playback Controls */}
        {attractors.length > 0 && (
          <div className="px-3 py-2 border-t border-green-900/30 flex items-center justify-between gap-2">
            {isDebugPlaying ? (
              <>
                <div className="flex-1 min-w-0">
                  <div className="text-green-400 text-[10px] uppercase tracking-wider">Debug Playing</div>
                  <div className="text-green-500 truncate">
                    {currentDebugIndex + 1}/{attractors.length}: {attractors[currentDebugIndex]?.name}
                  </div>
                </div>
                <Button
                  onClick={stopDebugPlayback}
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-red-500 hover:text-red-400 hover:bg-red-900/30"
                  data-testid="button-stop-debug"
                  title="Stop debug playback"
                >
                  <Square className="w-3 h-3 mr-1" />
                  Stop
                </Button>
              </>
            ) : (
              <>
                <span className="text-green-700 text-[10px]">Debug: 5s per attractor</span>
                <Button
                  onClick={startDebugPlayback}
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-green-500 hover:text-green-400 hover:bg-green-900/30"
                  data-testid="button-play-debug"
                  title="Play through all attractors (5s each)"
                >
                  <FastForward className="w-3 h-3 mr-1" />
                  Play Debug
                </Button>
              </>
            )}
          </div>
        )}

        {isExpanded && (
          <div className="px-3 pb-3 max-h-[50vh] overflow-y-auto">
            {/* Restore Defaults Button */}
            <div className="mb-2">
              <Button
                onClick={() => restoreDefaultsMutation.mutate()}
                variant="ghost"
                size="sm"
                className="w-full h-7 text-green-500 hover:text-green-400 hover:bg-green-900/30 border border-green-900/50"
                disabled={restoreDefaultsMutation.isPending}
                data-testid="button-restore-defaults"
                title="Add the 8 default Lissajous shape attractors"
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                {restoreDefaultsMutation.isPending ? 'Adding...' : 'Restore Default Shapes'}
              </Button>
            </div>

            {isLoading ? (
              <div className="text-green-700 py-2">Loading...</div>
            ) : attractors.length === 0 ? (
              <div className="text-green-700 py-2 text-center">
                No saved attractors yet.
                <br />
                <span className="text-[10px]">Use the button above to add defaults, or save your own.</span>
              </div>
            ) : (
              <div className="space-y-1">
                {attractors.map((attractor) => (
                  <div
                    key={attractor.id}
                    className="flex items-center justify-between gap-2 py-1.5 px-2 rounded bg-green-900/10 hover:bg-green-900/20 transition-colors group"
                    data-testid={`attractor-item-${attractor.id}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-green-400 truncate">{attractor.name}</div>
                      <div className="text-green-700 text-[10px]">
                        {Math.round(attractor.baseFreq)}Hz · {attractor.midiVoiceStyle}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        onClick={() => onLoadAttractor(attractor)}
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-green-500 hover:text-green-400 hover:bg-green-900/30"
                        data-testid={`button-load-${attractor.id}`}
                        title="Load this attractor"
                      >
                        <Play className="w-3 h-3" />
                      </Button>
                      <Button
                        onClick={() => deleteMutation.mutate(attractor.id)}
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-red-500 hover:text-red-400 hover:bg-red-900/30"
                        disabled={deleteMutation.isPending}
                        data-testid={`button-delete-${attractor.id}`}
                        title="Delete this attractor"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
