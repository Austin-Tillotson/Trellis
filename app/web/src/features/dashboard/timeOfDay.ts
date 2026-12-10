// Plain helpers for the dashboard greeting, kept apart from the component so they're easy to test.

/** "Good morning" before noon (from 5am), "Good afternoon" until 6pm, "Good evening" otherwise. */
export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});

/**
 * The date as "Wednesday, December 9". Always in English (like the rest of the app), in the
 * browser's time zone.
 */
export function formatLongDate(date: Date): string {
  return DATE_FORMAT.format(date);
}
