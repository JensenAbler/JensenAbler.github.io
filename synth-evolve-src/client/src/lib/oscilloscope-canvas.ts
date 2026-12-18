// Canvas 2D-based oscilloscope visualization with phosphor glow effect
// This is a more reliable alternative to WebGL for browser compatibility

export class CanvasOscilloscope {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private offscreenCanvas: HTMLCanvasElement | null = null;
  private offscreenCtx: CanvasRenderingContext2D | null = null;
  private persistenceCanvas: HTMLCanvasElement | null = null;
  private persistenceCtx: CanvasRenderingContext2D | null = null;
  private waveformDataX: Float32Array = new Float32Array(2048);
  private waveformDataY: Float32Array = new Float32Array(2048);
  private time: number = 0;
  private lastFrameTime: number = 0;
  private isDormant: boolean = true;
  private smoothedAmplitude: number = 0;
  private readonly dormantThreshold: number = 0.01;

  initialize(canvas: HTMLCanvasElement): boolean {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    
    if (!this.ctx) {
      console.error('Canvas 2D not supported');
      return false;
    }

    // Create offscreen canvas for glow effects
    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCtx = this.offscreenCanvas.getContext('2d');

    // Create persistence canvas for phosphor decay
    this.persistenceCanvas = document.createElement('canvas');
    this.persistenceCtx = this.persistenceCanvas.getContext('2d');

    return true;
  }

  updateWaveform(data: { x: Float32Array; y: Float32Array }): void {
    this.waveformDataX = data.x;
    this.waveformDataY = data.y;
  }

  setDormant(dormant: boolean): void {
    this.isDormant = dormant;
  }

  private calculateAmplitude(): number {
    let maxAmp = 0;
    const len = Math.min(this.waveformDataX.length, this.waveformDataY.length, 1024);
    for (let i = 0; i < len; i++) {
      const x = Math.abs(this.waveformDataX[i] || 0);
      const y = Math.abs(this.waveformDataY[i] || 0);
      maxAmp = Math.max(maxAmp, x, y);
    }
    return maxAmp;
  }

  render(deltaTime: number): void {
    if (!this.canvas || !this.ctx) return;

    this.time += deltaTime;

    // Calculate current amplitude for smooth dormancy transitions
    const currentAmplitude = this.calculateAmplitude();
    // Smooth the amplitude for stable transitions
    this.smoothedAmplitude = this.smoothedAmplitude * 0.9 + currentAmplitude * 0.1;
    
    // Auto-detect dormancy based on signal level
    const effectivelyDormant = this.isDormant || this.smoothedAmplitude < this.dormantThreshold;

    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;

    // Resize canvases if needed
    if (this.canvas.width !== width * dpr || this.canvas.height !== height * dpr) {
      this.canvas.width = width * dpr;
      this.canvas.height = height * dpr;
      this.ctx.scale(dpr, dpr);

      if (this.offscreenCanvas && this.offscreenCtx) {
        this.offscreenCanvas.width = width * dpr;
        this.offscreenCanvas.height = height * dpr;
        this.offscreenCtx.scale(dpr, dpr);
      }

      if (this.persistenceCanvas && this.persistenceCtx) {
        this.persistenceCanvas.width = width * dpr;
        this.persistenceCanvas.height = height * dpr;
        this.persistenceCtx.scale(dpr, dpr);
      }
    }

    const ctx = this.ctx;
    const centerX = width / 2;
    const centerY = height / 2;
    const scale = Math.min(width, height) * 0.45; // Moderate size increase from 0.25

    // Persistence/afterimage effect disabled for cleaner display

    // Clear main canvas with dark background
    ctx.fillStyle = '#000502';
    ctx.fillRect(0, 0, width, height);

    // Draw grid
    this.drawGrid(ctx, width, height, centerX, centerY);

    // If effectively dormant (manually set or signal too low), draw only a centered dot
    if (effectivelyDormant) {
      this.drawDormantDot(ctx, centerX, centerY);
      this.drawVignette(ctx, width, height, centerX, centerY);
      this.drawScanlines(ctx, width, height);
      return;
    }

    // Draw waveform on offscreen canvas for glow effect
    if (this.offscreenCanvas && this.offscreenCtx) {
      const offCtx = this.offscreenCtx;
      offCtx.clearRect(0, 0, width, height);

      // Draw waveform as Lissajous figure
      this.drawWaveform(offCtx, width, height, centerX, centerY, scale);
    }

    // Draw current frame waveform with multiple passes for glow
    this.drawWaveformGlow(ctx, width, height, centerX, centerY, scale);

    // Add vignette
    this.drawVignette(ctx, width, height, centerX, centerY);

    // Add subtle scanlines
    this.drawScanlines(ctx, width, height);
  }

  private drawDormantDot(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    centerY: number
  ): void {
    // Draw a single glowing dot at center when dormant
    const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 12);
    gradient.addColorStop(0, 'rgba(200, 255, 200, 0.9)');
    gradient.addColorStop(0.2, 'rgba(0, 255, 65, 0.7)');
    gradient.addColorStop(0.5, 'rgba(0, 255, 65, 0.3)');
    gradient.addColorStop(1, 'rgba(0, 255, 65, 0)');

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 12, 0, Math.PI * 2);
    ctx.fill();

    // Inner bright core
    const coreGradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 4);
    coreGradient.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    coreGradient.addColorStop(0.5, 'rgba(200, 255, 200, 0.6)');
    coreGradient.addColorStop(1, 'rgba(0, 255, 65, 0)');

    ctx.fillStyle = coreGradient;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawGrid(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    centerX: number,
    centerY: number
  ): void {
    const gridSize = width / 8;

    // Grid lines
    ctx.strokeStyle = 'rgba(0, 60, 0, 0.25)';
    ctx.lineWidth = 1;

    for (let i = 0; i <= 8; i++) {
      const x = gridSize * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();

      const y = (height / 8) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Center crosshair
    ctx.strokeStyle = 'rgba(0, 100, 0, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX, 0);
    ctx.lineTo(centerX, height);
    ctx.moveTo(0, centerY);
    ctx.lineTo(width, centerY);
    ctx.stroke();
  }

  private drawWaveform(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    centerX: number,
    centerY: number,
    scale: number
  ): void {
    const dataX = this.waveformDataX;
    const dataY = this.waveformDataY;
    const len = Math.min(dataX.length, dataY.length, 1024);

    ctx.strokeStyle = '#00ff41';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();

    // Compression factor spreads tanh over a wider input range
    // Lower = more gradual compression, signals won't all clamp to edges
    const compression = 0.3;
    
    for (let i = 0; i < len; i++) {
      // True X/Y Lissajous: X from left channel, Y from right channel
      // Apply tanh soft limiting with compression to keep display bounded
      const rawX = dataX[i] || 0;
      const rawY = dataY[i] || 0;
      const x = Math.tanh(rawX * compression);
      const y = Math.tanh(rawY * compression);

      const screenX = centerX + x * scale;
      const screenY = centerY - y * scale;

      if (i === 0) {
        ctx.moveTo(screenX, screenY);
      } else {
        ctx.lineTo(screenX, screenY);
      }
    }

    ctx.stroke();
  }

  private drawWaveformGlow(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    centerX: number,
    centerY: number,
    scale: number
  ): void {
    const dataX = this.waveformDataX;
    const dataY = this.waveformDataY;
    const len = Math.min(dataX.length, dataY.length, 1024);

    // Multiple passes for glow effect
    const passes = [
      { blur: 20, alpha: 0.15, width: 6, color: '#00ff41' },
      { blur: 10, alpha: 0.3, width: 4, color: '#00ff66' },
      { blur: 4, alpha: 0.5, width: 2.5, color: '#00ff41' },
      { blur: 0, alpha: 1, width: 1.5, color: '#7fff7f' }
    ];

    for (const pass of passes) {
      ctx.save();
      ctx.filter = pass.blur > 0 ? `blur(${pass.blur}px)` : 'none';
      ctx.globalAlpha = pass.alpha;
      ctx.strokeStyle = pass.color;
      ctx.lineWidth = pass.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();

      // Compression factor spreads tanh over a wider input range
      const compression = 0.3;
      
      for (let i = 0; i < len; i++) {
        // True X/Y Lissajous: X from left channel, Y from right channel
        // Apply tanh soft limiting with compression to keep display bounded
        const rawX = dataX[i] || 0;
        const rawY = dataY[i] || 0;
        const x = Math.tanh(rawX * compression);
        const y = Math.tanh(rawY * compression);

        const screenX = centerX + x * scale;
        const screenY = centerY - y * scale;

        if (i === 0) {
          ctx.moveTo(screenX, screenY);
        } else {
          ctx.lineTo(screenX, screenY);
        }
      }

      ctx.stroke();
      ctx.restore();
    }

    // Add bright point at current position (beam effect)
    const compression = 0.3;
    if (len > 0) {
      const lastX = Math.tanh((dataX[len - 1] || 0) * compression);
      const lastY = Math.tanh((dataY[len - 1] || 0) * compression);
      const screenX = centerX + lastX * scale;
      const screenY = centerY - lastY * scale;

      const gradient = ctx.createRadialGradient(screenX, screenY, 0, screenX, screenY, 8);
      gradient.addColorStop(0, 'rgba(200, 255, 200, 0.9)');
      gradient.addColorStop(0.3, 'rgba(0, 255, 65, 0.6)');
      gradient.addColorStop(1, 'rgba(0, 255, 65, 0)');

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(screenX, screenY, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawVignette(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    centerX: number,
    centerY: number
  ): void {
    const radius = Math.max(width, height) * 0.8;
    const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.6)');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  private drawScanlines(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.03)';
    for (let y = 0; y < height; y += 3) {
      ctx.fillRect(0, y, width, 1);
    }
  }

  destroy(): void {
    this.canvas = null;
    this.ctx = null;
    this.offscreenCanvas = null;
    this.offscreenCtx = null;
    this.persistenceCanvas = null;
    this.persistenceCtx = null;
  }
}
