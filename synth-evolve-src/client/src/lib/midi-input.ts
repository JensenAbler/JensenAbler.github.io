// Web MIDI API handler for TouchMe and other MIDI devices

export interface MidiEvent {
  type: 'noteon' | 'noteoff';
  noteNumber: number;
  velocity: number;
  channel: number;
  timestamp: number;
}

export type MidiEventCallback = (event: MidiEvent) => void;

/**
 * Where MIDI access stands, so the UI can say why no device shows up.
 * - unsupported: this browser has no Web MIDI (Safari on Mac, iPhone and iPad).
 * - blocked: the browser or the page embedding this one refused access
 *   (permission prompt dismissed or denied, or the iframe lacks allow="midi").
 */
export type MidiAccessState = 'pending' | 'ready' | 'unsupported' | 'blocked';

export class MidiInput {
  private midiAccess: MIDIAccess | null = null;
  private inputs: Map<string, MIDIInput> = new Map();
  private callbacks: Set<MidiEventCallback> = new Set();
  private isConnected: boolean = false;
  private touchMeDetected: boolean = false;
  private lastEventTime: number = 0;
  private eventCount: number = 0;
  private accessState: MidiAccessState = 'pending';
  private accessError: string = '';
  private requesting: Promise<boolean> | null = null;

  /**
   * Asks the browser for MIDI access. Safe to call again (for example from a
   * click) after a refusal: the earlier failure does not stick.
   */
  initialize(): Promise<boolean> {
    if (this.midiAccess) return Promise.resolve(true);
    if (this.requesting) return this.requesting;
    this.requesting = this.requestAccess().finally(() => {
      this.requesting = null;
    });
    return this.requesting;
  }

  private async requestAccess(): Promise<boolean> {
    try {
      if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
        console.log('Web MIDI API not supported');
        this.accessState = 'unsupported';
        return false;
      }

      this.midiAccess = await navigator.requestMIDIAccess();
      this.accessState = 'ready';
      this.accessError = '';
      
      // Set up connection state change handler
      this.midiAccess.onstatechange = (event) => {
        this.handleStateChange(event as MIDIConnectionEvent);
      };

      // Connect to existing inputs
      this.connectInputs();

      return true;
    } catch (error) {
      console.warn('Failed to initialize MIDI:', error);
      this.accessState = 'blocked';
      this.accessError = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      return false;
    }
  }

  getAccessState(): MidiAccessState {
    return this.accessState;
  }

  getAccessError(): string {
    return this.accessError;
  }

  /**
   * Re-reads the browser's input list. Adds devices plugged in after load and
   * drops ones that went away, in case a statechange event was missed.
   */
  refreshInputs(): void {
    if (!this.midiAccess) return;
    const present = new Set<string>();
    this.midiAccess.inputs.forEach((input, id) => {
      if (input.state === 'disconnected') return;
      present.add(id);
      this.connectInput(input, id);
    });
    for (const id of Array.from(this.inputs.keys())) {
      if (!present.has(id)) this.inputs.delete(id);
    }
    this.touchMeDetected = Array.from(this.inputs.values()).some((input) => {
      const name = input.name?.toLowerCase() || '';
      return name.includes('touchme') || name.includes('playtronica');
    });
    this.isConnected = this.inputs.size > 0;
  }

  private connectInputs(): void {
    this.refreshInputs();
  }

  private connectInput(input: MIDIInput, id: string): void {
    if (this.inputs.has(id)) return;

    // Check if this looks like a TouchMe device
    const name = input.name?.toLowerCase() || '';
    if (name.includes('touchme') || name.includes('playtronica')) {
      this.touchMeDetected = true;
    }

    input.onmidimessage = (event) => {
      this.handleMidiMessage(event);
    };

    this.inputs.set(id, input);
    console.log(`Connected MIDI input: ${input.name}`);
  }

  private handleStateChange(event: MIDIConnectionEvent): void {
    const port = event.port;
    if (!port) return;
    
    if (port.type === 'input') {
      if (port.state === 'connected') {
        this.connectInput(port as MIDIInput, port.id);
      } else if (port.state === 'disconnected') {
        this.inputs.delete(port.id);
        
        // Check if TouchMe is still connected
        const name = port.name?.toLowerCase() || '';
        if (name.includes('touchme') || name.includes('playtronica')) {
          this.touchMeDetected = false;
          // Re-check all inputs
          this.midiAccess?.inputs.forEach((input) => {
            const inputName = input.name?.toLowerCase() || '';
            if (inputName.includes('touchme') || inputName.includes('playtronica')) {
              this.touchMeDetected = true;
            }
          });
        }
      }
    }

    this.isConnected = this.inputs.size > 0;
  }

  private handleMidiMessage(event: MIDIMessageEvent): void {
    const data = event.data;
    if (!data || data.length < 3) return;

    const statusByte = data[0];
    const noteNumber = data[1];
    const velocity = data[2];

    // Extract channel (lower nibble) and message type (upper nibble)
    const channel = (statusByte & 0x0f) + 1; // MIDI channels are 1-16
    const messageType = statusByte & 0xf0;

    let midiEvent: MidiEvent | null = null;

    switch (messageType) {
      case 0x90: // Note On
        if (velocity > 0) {
          midiEvent = {
            type: 'noteon',
            noteNumber,
            velocity,
            channel,
            timestamp: event.timeStamp
          };
        } else {
          // Note On with velocity 0 is equivalent to Note Off
          midiEvent = {
            type: 'noteoff',
            noteNumber,
            velocity: 0,
            channel,
            timestamp: event.timeStamp
          };
        }
        break;

      case 0x80: // Note Off
        midiEvent = {
          type: 'noteoff',
          noteNumber,
          velocity,
          channel,
          timestamp: event.timeStamp
        };
        break;
    }

    if (midiEvent) {
      this.lastEventTime = performance.now();
      this.eventCount++;

      // Notify all callbacks
      for (const callback of this.callbacks) {
        callback(midiEvent);
      }
    }
  }

  addListener(callback: MidiEventCallback): void {
    this.callbacks.add(callback);
  }

  removeListener(callback: MidiEventCallback): void {
    this.callbacks.delete(callback);
  }

  getConnectionStatus(): {
    isConnected: boolean;
    touchMeDetected: boolean;
    deviceCount: number;
    deviceNames: string[];
    accessState: MidiAccessState;
  } {
    this.refreshInputs();
    const deviceNames: string[] = [];
    this.inputs.forEach((input) => {
      if (input.name) {
        deviceNames.push(input.name);
      }
    });

    return {
      isConnected: this.isConnected,
      touchMeDetected: this.touchMeDetected,
      deviceCount: this.inputs.size,
      deviceNames,
      accessState: this.accessState
    };
  }

  getTimeSinceLastEvent(): number {
    return (performance.now() - this.lastEventTime) / 1000;
  }

  getEventCount(): number {
    return this.eventCount;
  }
}
