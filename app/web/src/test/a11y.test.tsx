import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from './a11y';

describe('expectNoA11yViolations', () => {
  it('passes accessible markup', async () => {
    const { container } = render(
      <label>
        Name <input />
      </label>,
    );
    await expectNoA11yViolations(container);
  });

  it('fails with the rule, its help and the element', async () => {
    const { container } = render(
      <div>
        <input aria-label="" id="unnamed" />
        <button type="button" />
      </div>,
    );
    const failure = expectNoA11yViolations(container);
    await expect(failure).rejects.toThrow(/- label \(critical\): Form elements must have labels/);
    await expect(failure).rejects.toThrow(/at #unnamed/);
    await expect(failure).rejects.toThrow(/- button-name \(critical\)/);
  });

  it('can turn a rule off, and never checks colour contrast', async () => {
    const { container } = render(
      <p style={{ color: '#777', background: '#888' }}>
        Low contrast <button type="button" />
      </p>,
    );
    await expectNoA11yViolations(container, { disableRules: ['button-name'] });
  });
});
