/**
 * Joins class names, skipping falsy ones, so modifiers can be added conditionally:
 * `classNames(styles['card'], isActive && styles['card--active'])`.
 */
export function classNames(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
