// WebGL-based oscilloscope visualization with phosphor glow effect

const vertexShaderSource = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const fragmentShaderSource = `
  precision highp float;
  
  uniform vec2 u_resolution;
  uniform float u_time;
  uniform sampler2D u_waveform;
  uniform float u_waveformLength;
  uniform float u_persistence;
  uniform sampler2D u_previousFrame;
  
  // Phosphor green color
  const vec3 phosphorGreen = vec3(0.0, 1.0, 0.255);
  const vec3 phosphorCyan = vec3(0.0, 1.0, 0.667);
  
  float sdLine(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
  }
  
  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 centered = (uv - 0.5) * 2.0;
    
    // Sample waveform data
    float intensity = 0.0;
    float lineWidth = 0.008;
    
    // Draw waveform as Lissajous-like figure
    for (int i = 0; i < 512; i++) {
      if (float(i) >= u_waveformLength - 1.0) break;
      
      float t0 = float(i) / u_waveformLength;
      float t1 = float(i + 1) / u_waveformLength;
      
      // Get two consecutive samples for X and Y
      float sample0a = texture2D(u_waveform, vec2(t0, 0.25)).r;
      float sample0b = texture2D(u_waveform, vec2(t0, 0.75)).r;
      float sample1a = texture2D(u_waveform, vec2(t1, 0.25)).r;
      float sample1b = texture2D(u_waveform, vec2(t1, 0.75)).r;
      
      vec2 p0 = vec2(sample0a, sample0b) * 0.8;
      vec2 p1 = vec2(sample1a, sample1b) * 0.8;
      
      float d = sdLine(centered, p0, p1);
      
      // Soft glow with multiple layers
      intensity += exp(-d * d / (lineWidth * lineWidth * 4.0)) * 0.15;
      intensity += exp(-d * d / (lineWidth * lineWidth * 0.5)) * 0.4;
    }
    
    // Clamp intensity
    intensity = min(intensity, 1.5);
    
    // Mix phosphor colors based on intensity
    vec3 color = mix(phosphorGreen, phosphorCyan, intensity * 0.3);
    color *= intensity;
    
    // Add subtle bloom
    color += color * color * 0.3;
    
    // Get previous frame for persistence
    vec3 prevColor = texture2D(u_previousFrame, uv).rgb;
    
    // Blend with previous frame (phosphor decay)
    color = max(color, prevColor * u_persistence);
    
    // Add subtle scanlines
    float scanline = sin(gl_FragCoord.y * 3.0) * 0.02 + 0.98;
    color *= scanline;
    
    // Vignette
    float vignette = 1.0 - length(centered) * 0.3;
    color *= vignette;
    
    gl_FragColor = vec4(color, 1.0);
  }
`;

// Simplified fragment shader for single-pass rendering (without framebuffer)
const simpleFragmentShaderSource = `
  precision highp float;
  
  uniform vec2 u_resolution;
  uniform float u_time;
  uniform float u_waveform[512];
  uniform int u_waveformLength;
  
  const vec3 phosphorGreen = vec3(0.0, 1.0, 0.255);
  const vec3 phosphorCyan = vec3(0.0, 1.0, 0.667);
  
  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 centered = (uv - 0.5) * 2.0;
    
    float intensity = 0.0;
    float lineWidth = 0.015;
    
    // Draw waveform as oscilloscope trace
    for (int i = 0; i < 510; i++) {
      if (i >= u_waveformLength - 1) break;
      
      float t0 = float(i) / float(u_waveformLength);
      float t1 = float(i + 1) / float(u_waveformLength);
      
      // Use alternating samples for X and Y to create Lissajous pattern
      float x0 = u_waveform[i * 2];
      float y0 = u_waveform[i * 2 + 1];
      float x1 = u_waveform[(i + 1) * 2];
      float y1 = u_waveform[(i + 1) * 2 + 1];
      
      vec2 p0 = vec2(x0, y0) * 0.8;
      vec2 p1 = vec2(x1, y1) * 0.8;
      
      // Line segment distance
      vec2 pa = centered - p0;
      vec2 ba = p1 - p0;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
      float d = length(pa - ba * h);
      
      // Soft glow
      intensity += exp(-d * d / (lineWidth * lineWidth * 2.0)) * 0.12;
      intensity += exp(-d * d / (lineWidth * lineWidth * 0.3)) * 0.35;
    }
    
    intensity = min(intensity, 1.8);
    
    vec3 color = mix(phosphorGreen, phosphorCyan, intensity * 0.25);
    color *= intensity;
    
    // Bloom
    color += color * color * 0.25;
    
    // Grid overlay
    float gridX = abs(fract(centered.x * 4.0) - 0.5);
    float gridY = abs(fract(centered.y * 4.0) - 0.5);
    float grid = min(gridX, gridY);
    float gridLine = smoothstep(0.02, 0.03, grid);
    vec3 gridColor = vec3(0.0, 0.15, 0.0);
    color = mix(color + gridColor * 0.3, color, gridLine);
    
    // Center crosshair
    float crossX = smoothstep(0.005, 0.01, abs(centered.x));
    float crossY = smoothstep(0.005, 0.01, abs(centered.y));
    float cross = min(crossX, crossY);
    color = mix(color + vec3(0.0, 0.25, 0.0), color, cross);
    
    // Scanlines
    float scanline = sin(gl_FragCoord.y * 2.5) * 0.015 + 0.985;
    color *= scanline;
    
    // Vignette
    float vignette = 1.0 - length(centered) * 0.25;
    color *= max(vignette, 0.0);
    
    gl_FragColor = vec4(color, 1.0);
  }
`;

export class Oscilloscope {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private positionBuffer: WebGLBuffer | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private waveformData: Float32Array = new Float32Array(512);
  private time: number = 0;
  private animationId: number | null = null;

  initialize(canvas: HTMLCanvasElement): boolean {
    this.canvas = canvas;
    
    const gl = canvas.getContext('webgl', {
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    
    if (!gl) {
      console.error('WebGL not supported');
      return false;
    }
    
    this.gl = gl;
    
    // Create shaders
    const vertexShader = this.createShader(gl.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = this.createShader(gl.FRAGMENT_SHADER, simpleFragmentShaderSource);
    
    if (!vertexShader || !fragmentShader) {
      return false;
    }
    
    // Create program
    this.program = this.createProgram(vertexShader, fragmentShader);
    if (!this.program) {
      return false;
    }
    
    // Set up geometry (full screen quad)
    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1,
       1, -1,
      -1,  1,
      -1,  1,
       1, -1,
       1,  1
    ]), gl.STATIC_DRAW);
    
    // Get uniform locations
    this.uniforms = {
      resolution: gl.getUniformLocation(this.program, 'u_resolution'),
      time: gl.getUniformLocation(this.program, 'u_time'),
      waveformLength: gl.getUniformLocation(this.program, 'u_waveformLength')
    };
    
    // Get waveform uniform locations
    for (let i = 0; i < 512; i++) {
      this.uniforms[`waveform${i}`] = gl.getUniformLocation(this.program, `u_waveform[${i}]`);
    }
    
    return true;
  }

  private createShader(type: number, source: string): WebGLShader | null {
    if (!this.gl) return null;
    
    const shader = this.gl.createShader(type);
    if (!shader) return null;
    
    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);
    
    if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
      console.error('Shader compile error:', this.gl.getShaderInfoLog(shader));
      this.gl.deleteShader(shader);
      return null;
    }
    
    return shader;
  }

  private createProgram(vertexShader: WebGLShader, fragmentShader: WebGLShader): WebGLProgram | null {
    if (!this.gl) return null;
    
    const program = this.gl.createProgram();
    if (!program) return null;
    
    this.gl.attachShader(program, vertexShader);
    this.gl.attachShader(program, fragmentShader);
    this.gl.linkProgram(program);
    
    if (!this.gl.getProgramParameter(program, this.gl.LINK_STATUS)) {
      console.error('Program link error:', this.gl.getProgramInfoLog(program));
      this.gl.deleteProgram(program);
      return null;
    }
    
    return program;
  }

  updateWaveform(data: Float32Array): void {
    // Copy and scale waveform data
    const len = Math.min(data.length, 512);
    for (let i = 0; i < len; i++) {
      this.waveformData[i] = data[i];
    }
  }

  render(deltaTime: number): void {
    if (!this.gl || !this.program || !this.canvas) return;
    
    this.time += deltaTime;
    
    const gl = this.gl;
    
    // Resize canvas if needed
    const displayWidth = this.canvas.clientWidth;
    const displayHeight = this.canvas.clientHeight;
    
    if (this.canvas.width !== displayWidth || this.canvas.height !== displayHeight) {
      this.canvas.width = displayWidth;
      this.canvas.height = displayHeight;
      gl.viewport(0, 0, displayWidth, displayHeight);
    }
    
    // Clear with very slight persistence
    gl.clearColor(0.01, 0.02, 0.01, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    
    // Use program
    gl.useProgram(this.program);
    
    // Set uniforms
    if (this.uniforms.resolution) {
      gl.uniform2f(this.uniforms.resolution, displayWidth, displayHeight);
    }
    if (this.uniforms.time) {
      gl.uniform1f(this.uniforms.time, this.time);
    }
    if (this.uniforms.waveformLength) {
      gl.uniform1i(this.uniforms.waveformLength, 256);
    }
    
    // Set waveform data
    for (let i = 0; i < 512; i++) {
      const loc = this.uniforms[`waveform${i}`];
      if (loc) {
        gl.uniform1f(loc, this.waveformData[i]);
      }
    }
    
    // Set up position attribute
    const positionLoc = gl.getAttribLocation(this.program, 'a_position');
    gl.enableVertexAttribArray(positionLoc);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);
    
    // Draw
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  destroy(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
    }
    
    if (this.gl && this.program) {
      this.gl.deleteProgram(this.program);
    }
    
    if (this.gl && this.positionBuffer) {
      this.gl.deleteBuffer(this.positionBuffer);
    }
  }
}
