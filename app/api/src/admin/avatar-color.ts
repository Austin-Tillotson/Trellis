// The initials-avatar background for people Admin adds: one of the seed's colours, picked by the
// new ID, so everyone added looks like they belong and the same ID always gets the same colour.
import { createHash } from 'node:crypto';

/** The seed's avatar colours (2.1), without the CEO's grey. */
export const AVATAR_PALETTE = [
  '#7c83ff',
  '#60a5fa',
  '#2dd4bf',
  '#34d399',
  '#4ade80',
  '#fbbf24',
  '#fb923c',
  '#f87171',
  '#f0abfc',
  '#a78bfa',
] as const;

/** The palette colour for an employee ID, by a hash of the ID. */
export function avatarColorFor(employeeId: string): string {
  const byte = createHash('sha1').update(employeeId).digest()[0]!;
  return AVATAR_PALETTE[byte % AVATAR_PALETTE.length]!;
}
