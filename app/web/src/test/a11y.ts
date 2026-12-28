// Automated accessibility checks for tests: axe-core over the rendered DOM, WCAG 2.2 A and AA rules.
// Test-only (axe-core is a devDependency); nothing in the app imports this file.
import axe from 'axe-core';
import type { ElementContext, Result, RunOptions } from 'axe-core';

/** The WCAG levels the app meets (A and AA, up to 2.2); best-practice rules aren't asserted. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export type A11yOptions = {
  /** More rules to turn off, each with a reason in the calling test. */
  disableRules?: string[];
};

/** One line per element that broke a rule: the rule, its help text and the element. */
function describeViolations(violations: Result[]): string {
  return violations
    .flatMap((violation) =>
      violation.nodes.map(
        (node) =>
          `- ${violation.id} (${violation.impact ?? 'unknown'}): ${violation.help}\n` +
          `    at ${node.target.join(' ')}\n    ${node.html}`,
      ),
    )
    .join('\n');
}

/**
 * Runs axe over `container` (by default the whole document, so dialogs rendered into
 * `document.body` are included) and fails the test with a readable list of what it found.
 *
 * `color-contrast` is off: jsdom doesn't lay out or paint, so axe can't compute colours. Contrast
 * is checked on the tokens instead, in `styles/contrast.test.ts`.
 */
export async function expectNoA11yViolations(
  container: ElementContext = document.body,
  { disableRules = [] }: A11yOptions = {},
): Promise<void> {
  const rules: RunOptions['rules'] = { 'color-contrast': { enabled: false } };
  for (const rule of disableRules) rules[rule] = { enabled: false };
  const { violations } = await axe.run(container, {
    runOnly: { type: 'tag', values: WCAG_TAGS },
    rules,
    resultTypes: ['violations'],
  });
  if (violations.length > 0) {
    throw new Error(`Accessibility violations (axe):\n${describeViolations(violations)}`);
  }
}
