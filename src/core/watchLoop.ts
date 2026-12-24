import { WATCH_INTERVAL_MS } from "./constants.js";

export class WatchLoop {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  start(onTick: () => Promise<void> | void): void {
    if (this.running) {
      return;
    }
    this.running = true;
    const tick = async () => {
      if (!this.running) {
        return;
      }
      const startedAt = Date.now();
      await onTick();
      // Start-to-start cadence: a slow tick (playlist fetch + chunk HEADs)
      // eats into the interval instead of pushing the next tick out.
      const elapsed = Date.now() - startedAt;
      this.timer = setTimeout(tick, Math.max(0, WATCH_INTERVAL_MS - elapsed));
    };
    void tick();
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

