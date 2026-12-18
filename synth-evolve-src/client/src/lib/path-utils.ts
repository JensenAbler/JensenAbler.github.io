// Path processing utilities for drawing-to-sound feature
// Handles smoothing, resampling, and normalization of drawn strokes

export interface Point {
  x: number;
  y: number;
}

export interface PathData {
  points: Point[];
  normalized: boolean;
}

// Catmull-Rom spline interpolation for smooth curves
function catmullRomPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const t2 = t * t;
  const t3 = t2 * t;
  
  return {
    x: 0.5 * (
      (2 * p1.x) +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
    ),
    y: 0.5 * (
      (2 * p1.y) +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
    )
  };
}

// Smooth a path using Catmull-Rom spline interpolation
export function smoothPath(points: Point[], subdivisions: number = 4): Point[] {
  if (points.length < 4) return points;
  
  const result: Point[] = [];
  
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[Math.min(points.length - 1, i + 1)];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    
    for (let j = 0; j < subdivisions; j++) {
      const t = j / subdivisions;
      result.push(catmullRomPoint(p0, p1, p2, p3, t));
    }
  }
  
  // Add final point
  result.push(points[points.length - 1]);
  
  return result;
}

// Calculate total path length
function getPathLength(points: Point[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    length += Math.sqrt(dx * dx + dy * dy);
  }
  return length;
}

// Resample path to fixed number of points with uniform spacing
export function resamplePath(points: Point[], targetLength: number): Point[] {
  if (points.length < 2) {
    // If only one point, duplicate it to fill array
    const p = points[0] || { x: 0, y: 0 };
    return Array(targetLength).fill(null).map(() => ({ ...p }));
  }
  
  const totalLength = getPathLength(points);
  if (totalLength === 0) {
    const p = points[0];
    return Array(targetLength).fill(null).map(() => ({ ...p }));
  }
  
  const segmentLength = totalLength / (targetLength - 1);
  const result: Point[] = [{ ...points[0] }];
  
  let currentDist = 0;
  let pointIndex = 0;
  let accumulated = 0;
  
  for (let i = 1; i < targetLength - 1; i++) {
    const targetDist = i * segmentLength;
    
    while (pointIndex < points.length - 1) {
      const dx = points[pointIndex + 1].x - points[pointIndex].x;
      const dy = points[pointIndex + 1].y - points[pointIndex].y;
      const segLen = Math.sqrt(dx * dx + dy * dy);
      
      if (accumulated + segLen >= targetDist) {
        const t = (targetDist - accumulated) / segLen;
        result.push({
          x: points[pointIndex].x + dx * t,
          y: points[pointIndex].y + dy * t
        });
        break;
      }
      
      accumulated += segLen;
      pointIndex++;
    }
    
    if (result.length <= i) {
      // Fallback: just use last point
      result.push({ ...points[points.length - 1] });
    }
  }
  
  result.push({ ...points[points.length - 1] });
  
  return result;
}

// Normalize points to [-1, 1] range centered around origin
// Y is negated to convert canvas coordinates (Y-down) to math coordinates (Y-up)
// This matches the convention used by grammar-generated harmonics
// The oscilloscope then applies its own flip (centerY - y * scale) for screen display
export function normalizePath(points: Point[]): Point[] {
  if (points.length === 0) return [];
  
  // Find bounding box
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const rangeX = maxX - minX || 1;
  const rangeY = maxY - minY || 1;
  const scale = Math.max(rangeX, rangeY) / 2;
  
  return points.map(p => ({
    x: (p.x - centerX) / scale,
    y: -(p.y - centerY) / scale  // Negate Y: canvas (Y-down) → math (Y-up)
  }));
}

// Convert path points to Float32Arrays for audio playback
export function pathToAudioArrays(points: Point[]): { x: Float32Array; y: Float32Array } {
  const x = new Float32Array(points.length);
  const y = new Float32Array(points.length);
  
  for (let i = 0; i < points.length; i++) {
    x[i] = points[i].x;
    y[i] = points[i].y;
  }
  
  return { x, y };
}

// Close a path by retracing in reverse
// This creates a closed loop: A→B→C→D becomes A→B→C→D→C→B→A
// Essential for clean Fourier representation (no discontinuity at endpoints)
function closePathByRetracing(points: Point[]): Point[] {
  if (points.length < 2) return points;
  
  // Check if path is already closed (start ≈ end)
  const start = points[0];
  const end = points[points.length - 1];
  const dist = Math.sqrt((end.x - start.x) ** 2 + (end.y - start.y) ** 2);
  
  // If already closed (within small threshold), return as-is
  if (dist < 0.01) return points;
  
  // Create reversed path: take all points except the last (which is already at end of original),
  // reverse them to get path back to start
  // [A, B, C, D].slice(0, -1) = [A, B, C], reversed = [C, B, A]
  // Result: [A, B, C, D] + [C, B, A] = [A, B, C, D, C, B, A] ✓
  const reversed = points.slice(0, -1).reverse();
  
  // Combine: original path + reversed path back to start
  return [...points, ...reversed];
}

// Process raw stroke data into audio-ready format
export function processStrokeForAudio(
  rawPoints: Point[],
  sampleLength: number = 2048
): { x: Float32Array; y: Float32Array } {
  // Smooth the path first
  const smoothed = smoothPath(rawPoints, 4);
  
  // Close the path by retracing in reverse for clean Fourier representation
  const closed = closePathByRetracing(smoothed);
  
  // Resample to fixed length
  const resampled = resamplePath(closed, sampleLength);
  
  // Normalize to [-1, 1]
  const normalized = normalizePath(resampled);
  
  return pathToAudioArrays(normalized);
}

// Serialize path data for storage
export function serializePath(points: Point[]): number[] {
  const result: number[] = [];
  for (const p of points) {
    result.push(p.x, p.y);
  }
  return result;
}

// Deserialize path data from storage
export function deserializePath(data: number[]): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < data.length; i += 2) {
    points.push({ x: data[i], y: data[i + 1] });
  }
  return points;
}

// Extract Fourier coefficients from path data using DFT
// Returns amplitude and phase arrays for X and Y axes
// Uses 512 harmonics by default for maximum shape reproduction fidelity
export function extractFourierFromPath(
  xData: Float32Array,
  yData: Float32Array,
  numHarmonics: number = 512
): {
  harmonicsXAmplitude: number[];
  harmonicsXPhase: number[];
  harmonicsYAmplitude: number[];
  harmonicsYPhase: number[];
} {
  const n = xData.length;
  
  function computeDFT(data: Float32Array, harmonic: number): { amplitude: number; phase: number } {
    let realSum = 0;
    let imagSum = 0;
    
    for (let i = 0; i < n; i++) {
      const angle = (2 * Math.PI * harmonic * i) / n;
      realSum += data[i] * Math.cos(angle);
      imagSum -= data[i] * Math.sin(angle);
    }
    
    realSum /= n;
    imagSum /= n;
    
    const amplitude = 2 * Math.sqrt(realSum * realSum + imagSum * imagSum);
    const phase = Math.atan2(imagSum, realSum) / (2 * Math.PI);
    
    return { amplitude, phase };
  }
  
  const harmonicsXAmplitude: number[] = [];
  const harmonicsXPhase: number[] = [];
  const harmonicsYAmplitude: number[] = [];
  const harmonicsYPhase: number[] = [];
  
  for (let k = 1; k <= numHarmonics; k++) {
    const xResult = computeDFT(xData, k);
    const yResult = computeDFT(yData, k);
    
    harmonicsXAmplitude.push(xResult.amplitude);
    harmonicsXPhase.push(xResult.phase);
    harmonicsYAmplitude.push(yResult.amplitude);
    harmonicsYPhase.push(yResult.phase);
  }
  
  // Normalize amplitudes so max is 1
  const maxXAmp = Math.max(...harmonicsXAmplitude, 0.001);
  const maxYAmp = Math.max(...harmonicsYAmplitude, 0.001);
  const maxAmp = Math.max(maxXAmp, maxYAmp);
  
  // Amplitude threshold below which phase is set to 0
  // This prevents random phase noise from near-zero harmonics
  const phaseNoiseThreshold = 0.001;
  
  for (let i = 0; i < numHarmonics; i++) {
    harmonicsXAmplitude[i] /= maxAmp;
    harmonicsYAmplitude[i] /= maxAmp;
    
    // Zero out phase for near-zero amplitudes (phase is meaningless and noisy)
    if (harmonicsXAmplitude[i] < phaseNoiseThreshold) {
      harmonicsXPhase[i] = 0;
    }
    if (harmonicsYAmplitude[i] < phaseNoiseThreshold) {
      harmonicsYPhase[i] = 0;
    }
  }
  
  return {
    harmonicsXAmplitude,
    harmonicsXPhase,
    harmonicsYAmplitude,
    harmonicsYPhase
  };
}
