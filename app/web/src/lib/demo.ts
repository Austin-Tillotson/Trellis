// The shared demo's reset time, as the UI states it. The nightly reset itself is an EventBridge
// Scheduler schedule in app/infra (`demoReset` in lib/config.ts); infra's config.test.ts imports
// this file and fails if the two disagree.

const HOUR = 3;

/**
 * An hour of the day (0–23) as the notices say it, in Mountain Time: `3` → "3:00 am Mountain
 * Time". "Mountain Time" is right all year for America/Denver, through MST and MDT.
 */
export function resetLabel(hour: number): string {
  const twelveHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelveHour}:00 ${hour < 12 ? 'am' : 'pm'} Mountain Time`;
}

/**
 * When the demo data resets every night: 03:00 in Denver. The label is built from the hour, so
 * moving the reset changes what the login page says too.
 */
export const DEMO_RESET = {
  hour: HOUR,
  timeZone: 'America/Denver',
  label: resetLabel(HOUR),
} as const;
