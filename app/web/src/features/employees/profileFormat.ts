const JOINED_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * "Joined Mar 2021", from an ISO date (`2021-03-15`). Read as UTC midnight and formatted in UTC,
 * so the month never shifts with the visitor's time zone.
 */
export function formatJoined(hireDate: string): string {
  return `Joined ${JOINED_FORMAT.format(new Date(`${hireDate}T00:00:00Z`))}`;
}

/** A `tel:` link for a phone number as people write it: only digits and a leading + are kept. */
export function telHref(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  return `tel:${trimmed.startsWith('+') ? '+' : ''}${digits}`;
}
