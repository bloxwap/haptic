import type { HapticInput, TriggerOptions, WebHapticsOptions } from 'web-haptics';
import { prepareFeedback, type FeedbackPulse } from './trigger';
import { cancelVibration, requestVibration } from './vibration';

const RESOLVED = /* @__PURE__ */ Promise.resolve();

/** Browser vibration and optional audio/visual preview with an explicit lifetime. */
export class BrowserFeedback {
  private disposed = false;
  private generation = 0;
  private frame: number | undefined;
  private audio: AudioContext | undefined;
  private decay: Float32Array | undefined;
  private label: HTMLLabelElement | undefined;
  private checkbox: HTMLInputElement | undefined;
  constructor(private readonly options: WebHapticsOptions = {}) {}

  trigger(input: HapticInput, options?: TriggerOptions): Promise<void> {
    if (this.disposed) return RESOLVED;
    const feedback = prepareFeedback(input, options);
    if (!feedback || !feedback.hasPulse) return RESOLVED;
    this.stopPreview();
    const generation = this.generation;
    if (typeof navigator.vibrate === 'function') requestVibration(feedback.pattern, this);
    if (!this.options.debug && !this.options.showSwitch) return RESOLVED;
    return this.startPreview(feedback.events, generation);
  }

  private async startPreview(events: FeedbackPulse[], generation: number): Promise<void> {
    const checkbox = this.ensureDOM();
    if (this.options.debug && typeof AudioContext !== 'undefined') {
      this.audio ??= new AudioContext();
      if (this.audio.state === 'suspended') await this.audio.resume();
    }
    // resume() can finish after cancel, replacement, disabling, or unmount.
    if (this.disposed || this.generation !== generation) return;
    this.run(events, generation, checkbox);
  }

  private ensureDOM(): HTMLInputElement {
    if (this.checkbox) return this.checkbox;
    const label = document.createElement('label');
    label.textContent = 'Haptic feedback';
    label.dataset.hapticPreview = '';
    label.style.cssText = 'position:fixed;bottom:10px;left:10px;padding:5px 10px;background:#000b;color:white;z-index:9999';
    label.hidden = !this.options.showSwitch;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.tabIndex = -1;
    label.append(checkbox);
    document.body.append(label);
    this.label = label;
    this.checkbox = checkbox;
    return checkbox;
  }

  private tick(intensity: number, checkbox: HTMLInputElement): void {
    checkbox.checked = !checkbox.checked;
    if (!this.audio) return;
    const length = Math.ceil(this.audio.sampleRate * 0.004);
    const buffer = this.audio.createBuffer(1, length, this.audio.sampleRate);
    const samples = buffer.getChannelData(0);
    let decay = this.decay;
    if (!decay || decay.length !== samples.length) {
      decay = new Float32Array(samples.length);
      for (let i = 0; i < samples.length; i++) decay[i] = Math.exp(-i / 25) * 0.5;
      this.decay = decay;
    }
    for (let index = 0; index < samples.length; index++) samples[index] = (Math.random() * 2 - 1) * decay[index] * intensity;
    const source = this.audio.createBufferSource();
    source.buffer = buffer;
    source.connect(this.audio.destination);
    source.onended = () => source.disconnect();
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
      if (time >= elapsed) return;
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
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
  }
  cancel(): void { this.stopPreview(); cancelVibration(this); }
  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancel();
    this.label?.remove();
    this.label = undefined;
    this.checkbox = undefined;
    const audio = this.audio;
    this.audio = undefined;
    this.decay = undefined;
    try { if (audio) void audio.close().catch(() => {}); } catch { /* Cleanup stays best-effort. */ }
  }
}
