import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../test/a11y';
import { DataTableScroll } from './DataTableScroll';

/** jsdom has no layout, so the box's widths are set by hand. */
function setWidths(scrollWidth: number, clientWidth: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth);
}

function renderTable() {
  return render(
    <DataTableScroll label="Recently decided">
      <table>
        <caption>Recently decided</caption>
        <tbody>
          <tr>
            <td>Amara Nwosu</td>
          </tr>
        </tbody>
      </table>
    </DataTableScroll>,
  );
}

describe('DataTableScroll', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is a named region in the tab order while the table is wider than the box', async () => {
    setWidths(560, 470);
    renderTable();
    const region = screen.getByRole('region', { name: 'Recently decided' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(screen.getByRole('table'));
    await expectNoA11yViolations();
  });

  it('adds no tab stop and no region when the table fits', () => {
    setWidths(470, 470);
    renderTable();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.getByRole('table').parentElement).not.toHaveAttribute('tabindex');
  });
});
