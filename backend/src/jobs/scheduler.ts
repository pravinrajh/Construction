import { logger } from '../config/logger/index.js';
import { runReminders } from '../modules/notifications/services/reminder.service.js';
import type { DataStore } from '../shared/types/data-store.js';

const EVERY_MS = 5 * 60 * 1000;

/** Follow-up reminders, SLA alerts and waiting emails. Returns a function that stops it. */
export function startScheduler(store: DataStore): () => void {
  let running = false;
  const run = async () => {
    if (running) {
      return;
    }
    running = true;
    try {
      await runReminders(store);
    } catch (error) {
      logger.error('Scheduled reminders failed', { error });
    } finally {
      running = false;
    }
  };
  const first = setTimeout(run, 10_000);
  const timer = setInterval(run, EVERY_MS);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
