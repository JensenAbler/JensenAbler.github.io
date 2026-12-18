# Design Guidelines: Grammar-Based Evolving Synthesizer

## Design Approach
**Retro Scientific Instrument Aesthetic** - This application embraces the classic oscilloscope laboratory aesthetic as explicitly requested, with modern refinements for usability. The visualization is the hero element; all UI serves it without competing for attention.

## Core Design Principles
1. **Visualization-First**: Oscilloscope takes full viewport; UI overlays fade into background
2. **High Contrast Legibility**: All text/controls must be readable against black background
3. **Minimal Interaction Surface**: Controls appear only when needed; status is always visible but subtle
4. **Technical Precision**: Monospace fonts, exact measurements, scientific instrument feel

## Typography System
- **Primary Font**: JetBrains Mono or Roboto Mono (monospace, via Google Fonts CDN)
- **Hierarchy**:
  - Status text: 10px, letter-spacing 0.5px, opacity 0.6
  - Labels: 11px, letter-spacing 0.8px, opacity 0.8
  - Values: 12px, bold, opacity 1.0
  - Section headers: 13px, uppercase, letter-spacing 1.2px

## Layout System
**Spacing**: Use Tailwind units of 2, 4, 6, and 8 (p-2, m-4, space-y-6, gap-8)

**Layout Zones**:
- Full viewport canvas (100vw/100vh) for oscilloscope
- Top-left corner: Connection status (fixed, p-4)
- Bottom-left corner: Grammar state display (fixed, p-6, max-w-xs)
- Top-right corner: Collapsed/expandable control panel (optional, trigger on '/' key)

## Color System
**Base Palette** (Classic Oscilloscope):
- Background: #000000 (pure black)
- Primary glow: #00ff41 (phosphor green)
- Secondary glow: #00ffaa (cyan-green)
- Dim text: rgba(0, 255, 65, 0.25)
- Active text: rgba(0, 255, 65, 0.85)
- Accent: rgba(0, 255, 170, 0.6)

**UI Backgrounds**: Semi-transparent dark panels
- Panel bg: rgba(0, 0, 0, 0.7)
- Panel border: rgba(0, 255, 65, 0.15)
- Blur effect: backdrop-filter: blur(8px)

## Component Library

### Status Indicators
- **Connection Badge**: Small pill shape, 1px glowing border, dot indicator (green=connected, red=disconnected), 10px text
- **MIDI Activity Flash**: Brief 200ms opacity pulse overlay when touch detected
- **Evolution State Text**: Compact multi-line display showing current grammar values (shape/frequency/midi mode), semi-transparent background

### Control Panel (Expandable)
- **Container**: Top-right fixed position, slides in from edge
- **Width**: 280px on desktop, full-width on mobile
- **Sliders**: Custom styled with phosphor-green fill, circular thumb with glow effect
- **Buttons**: Minimal outline style with hover glow
- **Toggle Switches**: Simple on/off with green indicator dot

### Oscilloscope Canvas
- **Grid Overlay**: Subtle dark green lines (rgba(0, 60, 0, 0.2)), 8x8 division
- **Center Crosshair**: Slightly brighter (rgba(0, 100, 0, 0.4))
- **Trace Rendering**: Multiple passes (blur 18px @ 20% opacity, blur 8px @ 50%, sharp @ 100%) for phosphor persistence effect
- **WebGL Shader**: Phosphor decay simulation with exponential falloff

### Interactive Elements
- **Click-to-Start Overlay**: Full-screen semi-transparent prompt, large text "Click to Start Audio", fades out on activation
- **Keyboard Hint**: Small bottom-right corner text "Press / for controls" (only shows first 5 seconds)

## Spacing & Rhythm
- Panel padding: p-6 (24px)
- Control spacing: space-y-4 (16px between controls)
- Section gaps: gap-6 (24px)
- Status line-height: 1.6
- Minimal margins everywhere - tight, compact, technical

## Animations
**Extremely Minimal**:
- MIDI flash: 200ms opacity 0→1→0
- Panel slide: 300ms ease-in-out
- "Awakening..." text fade: 1s fade in, persist during 30s MIDI volume ramp
- NO oscilloscope trace animations (handled by WebGL shader)

## Accessibility
- Ensure 4.5:1 contrast ratio for all text against black background (phosphor green easily achieves this)
- Keyboard navigation for control panel
- Screen reader labels for status indicators
- Focus rings with green glow (2px, rgba(0, 255, 65, 0.8))

## Images
**None required** - This is a purely generative visual application. The oscilloscope trace IS the visual content.

## Responsive Behavior
- Desktop (1024px+): Status corners, optional control panel
- Tablet (768px-1023px): Control panel full-width when expanded
- Mobile (<768px): Stack UI vertically, oscilloscope fills remaining space, simplified controls

**Critical**: Maintain full-viewport oscilloscope at all breakpoints. UI overlays adjust position but never shrink the canvas.