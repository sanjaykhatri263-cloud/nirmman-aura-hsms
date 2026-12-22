import { getMeta, setMeta } from './db.js';
import { jobs } from './ops.js';

/**
 * Runs the daily jobs inside the server process. Times are Indian Standard Time, which has no
 * daylight saving, so a fixed offset is exact.
 *
 * Each job runs once per day. A job that was due while the server was down runs when the server
 * starts again, as long as its window is still open. The day's marker is saved before the job
 * starts, so a crash cannot make the same job run in a loop. A failed backup is recorded on the
 * overview and retried the next day; an administrator can also run it by hand.
 */

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const TICK_MS = 60 * 1000;

/** Minutes after midnight IST. A job runs from `from` until `to`. */
export const SCHEDULE = [
  { name: 'cleanup', from: 30, to: 24 * 60 },
  { name: 'backup', from: 120, to: 24 * 60 },
  { name: 'compliance', from: 360, to: 24 * 60 },
  // Payment reminders only go out in office hours, 10:00 to 19:00.
  { name: 'reminders', from: 600, to: 19 * 60 },
];

/** @returns {{ date: string, minutes: number }} the IST calendar date and minutes past midnight */
export function istParts(now) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    date: ist.toISOString().slice(0, 10),
    minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
}

/**
 * @param {object} c the application context (db, config, rules, keys, notifier, vault)
 * @param {{ clock?: () => Date, log?: Console, tickMs?: number }} [options]
 * @returns {{ stop: () => void }}
 */
export function startScheduler(c, { clock = () => new Date(), log = console, tickMs = TICK_MS } = {}) {
  const running = new Set();
  let stopped = false;

  const run = (name) => {
    if (running.has(name)) return;
    running.add(name);
    Promise.resolve()
      .then(() => jobs[name](c))
      .catch((err) => log.error(`Scheduled job ${name} failed: ${err.message}`))
      .finally(() => running.delete(name));
  };

  const tick = () => {
    if (stopped) return;
    const { date, minutes } = istParts(clock());
    for (const job of SCHEDULE) {
      if (minutes < job.from || minutes >= job.to) continue;
      const marker = `schedule:${job.name}`;
      if (getMeta(c.db, marker) === date) continue;
      setMeta(c.db, marker, date);
      run(job.name);
    }
  };

  // The compliance calendar is cheap to refresh and safe to repeat, so it is also synced on every start.
  run('compliance');
  tick();
  const timer = setInterval(tick, tickMs);

  return {
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}
