import type { HapticInput, TriggerOptions, WebHapticsOptions } from 'web-haptics';
import { prepareFeedback, type FeedbackPulse } from './trigger';
import { cancelVibration, requestVibration } from './vibration';

const RESOLVED = /* @__PURE__ */ Promise.resolve();

let sharedLabel: HTMLLabelElement | undefined;
let sharedCheckbox: HTMLInputElement | undefined;
let domHolders = 0;
let visibleHolders = 0;

let sharedAudio: AudioContext | undefined;
let sharedBuffer: AudioBuffer | undefined;
let sharedGain: GainNode | undefined;
let audioHolders = 0;

let activePreview: BrowserFeedback | undefined;

function disconnectSource(this: AudioScheduledSourceNode): void {
  this.disconnect();
}

/** Browser vibration and optional audio/visual preview with an explicit lifetime. */
export class BrowserFeedback {
  private disposed = false;
  private generation = 0;
  private frame: number | undefined;
  private hasDom = false;
  private hasAudio = false;
  private readonly debug: boolean;
  private readonly showSwitch: boolean;
  constructor(options?: WebHapticsOptions) {
    this.debug = Boolean(options?.debug);
    this.showSwitch = Boolean(options?.showSwitch);
  }

  trigger(input: HapticInput, options?: TriggerOptions): Promise<void> {
    if (this.disposed) return RESOLVED;
    const preview = this.debug || this.showSwitch;
    const feedback = prepareFeedback(input, options);
    if (!feedback || !feedback.hasPulse) return RESOLVED;
    this.stopPreview();
    const generation = this.generation;
    try {
      if (typeof navigator.vibrate === 'function') requestVibration(feedback.pattern, this);
    } catch { /* Vibration failure cannot block preview or host actions. */ }
    if (!preview) return RESOLVED;
    return this.startPreview(feedback.events, generation);
  }

  private async startPreview(events: FeedbackPulse[], generation: number): Promise<void> {
    const checkbox = this.ensureDOM();
    if (!checkbox) return;
    if (this.debug && typeof AudioContext !== 'undefined') {
      try {
        sharedAudio ??= new AudioContext();
      } catch {
        if (!this.showSwitch) return;
      }
      if (sharedAudio) {
        if (!this.hasAudio) {
          this.hasAudio = true;
          audioHolders++;
        }
        if (sharedAudio.state === 'suspended') {
          try { await sharedAudio.resume(); } catch { return; }
        }
      }
    }
    // resume() can finish after cancel, replacement, disabling, or unmount.
    if (this.disposed || this.generation !== generation) return;
    activePreview?.stopPreview();
    activePreview = this;
    this.run(events, generation, checkbox);
  }

  private ensureDOM(): HTMLInputElement | null {
    if (!this.hasDom) {
      if (!sharedLabel) {
        if (!document.body) return null;
        const label = document.createElement('label');
        label.textContent = 'Haptic feedback';
        label.dataset.hapticPreview = '';
        label.style.cssText = 'position:fixed;bottom:10px;left:10px;padding:5px 10px;background:#000b;color:white;z-index:9999';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.tabIndex = -1;
        label.append(checkbox);
        document.body.append(label);
        sharedLabel = label;
        sharedCheckbox = checkbox;
      }
      this.hasDom = true;
      domHolders++;
      if (this.showSwitch) visibleHolders++;
      sharedLabel.hidden = visibleHolders === 0;
    }
    return sharedCheckbox!;
  }

  private tick(intensity: number, checkbox: HTMLInputElement): void {
    checkbox.checked = !checkbox.checked;
    if (!this.hasAudio) return;
    const audio = sharedAudio!;
    if (!sharedBuffer) {
      const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.004), audio.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / 25) * 0.5;
      const gain = audio.createGain();
      gain.connect(audio.destination);
      sharedBuffer = buffer;
      sharedGain = gain;
    }
    sharedGain!.gain.value = intensity;
    const source = audio.createBufferSource();
    source.buffer = sharedBuffer;
    source.connect(sharedGain!);
    source.onended = disconnectSource;
    source.start();
  }

  private run(events: FeedbackPulse[], generation: number, checkbox: HTMLInputElement): void {
    let elapsed = 0;
    const segments = new Array<{ start: number; end: number; intensity: number }>(events.length);
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      const start = elapsed + event.delay;
      elapsed = start + event.duration;
      segments[i] = { start, end: elapsed, intensity: event.intensity };
    }
    const start = performance.now();
    let lastTick = -Infinity;
    let cursor = 0;
    const frame = (now: number) => {
      if (this.disposed || generation !== this.generation) return;
      this.frame = undefined;
      const time = now - start;
      if (!(time < elapsed)) {
        activePreview = undefined;
        return;
      }
      while (cursor < segments.length && time >= segments[cursor].end) cursor++;
      const segment = cursor < segments.length && time >= segments[cursor].start ? segments[cursor] : undefined;
      try {
        if (segment && segment.intensity > 0 && time - lastTick >= 16 + (1 - segment.intensity) * 184) {
          this.tick(segment.intensity, checkbox);
          lastTick = time;
        }
        this.frame = requestAnimationFrame(frame);
      } catch { this.stopPreview(); }
    };
    frame(start);
  }

  private stopPreview(): void {
    this.generation++;
    if (activePreview === this) activePreview = undefined;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
  }
  cancel(): void { this.stopPreview(); cancelVibration(this); }
  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancel();
    if (this.hasDom) {
      this.hasDom = false;
      if (this.showSwitch) visibleHolders--;
      if (--domHolders === 0) {
        sharedLabel!.remove();
        sharedLabel = sharedCheckbox = undefined;
      } else {
        sharedLabel!.hidden = visibleHolders === 0;
      }
    }
    if (this.hasAudio) {
      this.hasAudio = false;
      if (--audioHolders === 0) {
        const audio = sharedAudio!;
        sharedAudio = sharedBuffer = sharedGain = undefined;
        try { void audio.close().catch(() => {}); } catch { /* Cleanup stays best-effort. */ }
      }
    }
  }
}
