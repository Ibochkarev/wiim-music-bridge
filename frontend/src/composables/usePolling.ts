import { onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * Repeating async task with a centralized interval, visibility pause,
 * overlap protection and error/staleness tracking.
 */
export function usePolling(task: () => Promise<void>, intervalMs = 5000) {
  const busy = ref(false);
  const error = ref<string | null>(null);
  const lastUpdated = ref<Date | null>(null);
  let timer: number | null = null;

  /** Runs the task once, guarding against overlap and hidden tabs. */
  async function tick(): Promise<void> {
    if (busy.value || document.hidden) return;
    busy.value = true;
    try {
      await task();
      error.value = null;
      lastUpdated.value = new Date();
    } catch (e: any) {
      error.value = e?.message ?? 'error';
    } finally {
      busy.value = false;
    }
  }

  /** Starts polling (runs immediately). */
  function start(): void {
    if (timer !== null) return;
    void tick();
    timer = window.setInterval(() => void tick(), intervalMs);
  }

  /** Stops polling. */
  function stop(): void {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  onMounted(start);
  onBeforeUnmount(stop);

  return { busy, error, lastUpdated, refresh: tick, start, stop };
}
