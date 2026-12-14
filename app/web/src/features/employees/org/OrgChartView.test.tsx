import { MockedProvider } from '@apollo/client/testing/react';
import type { MockLink } from '@apollo/client/testing';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '../../../gql/graphql';
import { createCache } from '../../../lib/apollo';
import { orgChartErrorMock, orgChartMock, ORG_CHART } from '../../../test/orgChart';
import { viewerMock } from '../../../test/viewer';
import { OrgChartView } from './OrgChartView';

/** The org chart at `url`, signed in as the demo person for `role`. */
function renderAt(
  url = '/employees/org',
  {
    role = 'EMPLOYEE',
    mocks = [orgChartMock()],
  }: { role?: Role; mocks?: MockLink.MockedResponse[] } = {},
) {
  const router = createMemoryRouter(
    [{ path: '/employees/org/:employeeId?', element: <OrgChartView /> }],
    { initialEntries: [url] },
  );
  render(
    <MockedProvider mocks={[viewerMock(role), ...mocks]} cache={createCache()}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return router;
}

/** The tree items showing, by name (the viewer's has " You" at the end). */
function visibleNames(): string[] {
  return screen
    .getAllByRole('treeitem')
    .map((item) => item.getAttribute('aria-labelledby') ?? '')
    .map((ids) =>
      ids
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' '),
    );
}

const item = (name: string) => screen.getByRole('treeitem', { name });

/** Presses a key on whatever has focus. */
function press(key: string) {
  fireEvent.keyDown(document.activeElement ?? document.body, { key });
}

describe('OrgChartView', () => {
  it('shows placeholder cards, then the tree', async () => {
    renderAt();
    expect(screen.getByText('Loading the org chart…')).toBeInTheDocument();
    expect(await screen.findByRole('tree', { name: 'Org chart' })).toBeInTheDocument();
    expect(screen.queryByText('Loading the org chart…')).not.toBeInTheDocument();
  });

  it("opens with the viewer's reporting line open and their card marked You", async () => {
    renderAt();
    await screen.findByRole('tree');
    expect(visibleNames()).toEqual([
      'Helen Ward',
      'Marcus Lee',
      'Jordan Reyes',
      'Nina Alvarez',
      'Sam Chen You',
      'Elena Rossi',
      'Priya Shah',
    ]);
    const sam = item('Sam Chen You');
    expect(within(sam).getByText('You')).toBeInTheDocument();
    expect(sam).toHaveAttribute('aria-level', '4');
    expect(sam).toHaveAttribute('aria-posinset', '2');
    expect(sam).toHaveAttribute('aria-setsize', '2');
    expect(sam).not.toHaveAttribute('aria-expanded');
    expect(item('Jordan Reyes')).toHaveAttribute('aria-expanded', 'true');
    expect(item('Elena Rossi')).toHaveAttribute('aria-expanded', 'false');
  });

  it.each([
    ['MANAGER', 'Jordan Reyes You', ['Nina Alvarez', 'Sam Chen']],
    ['ADMIN', 'Priya Shah You', ['Omar Haddad']],
  ] as const)(
    'as the demo %s, opens on their card with their team showing',
    async (role, name, team) => {
      renderAt('/employees/org', { role });
      await screen.findByRole('tree');
      expect(item(name)).toHaveAttribute('aria-expanded', 'true');
      for (const member of team) expect(item(member)).toBeInTheDocument();
    },
  );

  it('labels the toggles, and shows how many people a closed card hides', async () => {
    renderAt();
    await screen.findByRole('tree');
    const collapse = screen.getByRole('button', { name: "Collapse Jordan Reyes's team" });
    expect(collapse).toHaveTextContent('−');
    expect(collapse).toHaveAttribute('tabindex', '-1');
    expect(
      screen.getByRole('button', { name: "Expand Elena Rossi's team, 1 person" }),
    ).toHaveTextContent('+1');

    fireEvent.click(screen.getByRole('button', { name: "Collapse Marcus Lee's team" }));
    expect(
      screen.getByRole('button', { name: "Expand Marcus Lee's team, 3 people" }),
    ).toHaveTextContent('+3');
    expect(screen.queryByRole('treeitem', { name: 'Jordan Reyes' })).not.toBeInTheDocument();
    // The click moved focus to Marcus, so the keyboard carries on from there.
    expect(item('Marcus Lee')).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: "Expand Elena Rossi's team, 1 person" }));
    expect(item('Ruby Hughes')).toBeInTheDocument();
  });

  it('is one Tab stop, starting on the viewer', async () => {
    renderAt();
    await screen.findByRole('tree');
    const inTabOrder = screen.getAllByRole('treeitem').filter((el) => el.tabIndex === 0);
    expect(inTabOrder).toEqual([item('Sam Chen You')]);
  });

  it('moves, opens and closes with the arrow keys, Home, End and *', async () => {
    renderAt();
    await screen.findByRole('tree');
    act(() => item('Sam Chen You').focus());

    press('ArrowUp');
    expect(item('Nina Alvarez')).toHaveFocus();
    press('ArrowLeft'); // No team: up to the manager.
    expect(item('Jordan Reyes')).toHaveFocus();
    press('ArrowLeft'); // Open: close it.
    expect(item('Jordan Reyes')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('treeitem', { name: 'Nina Alvarez' })).not.toBeInTheDocument();
    press('ArrowRight'); // Closed: open it.
    expect(item('Jordan Reyes')).toHaveAttribute('aria-expanded', 'true');
    press('ArrowRight'); // Open: into the team.
    expect(item('Nina Alvarez')).toHaveFocus();
    expect(item('Nina Alvarez').tabIndex).toBe(0);
    expect(item('Sam Chen You').tabIndex).toBe(-1);

    press('End');
    expect(item('Priya Shah')).toHaveFocus();
    press('*'); // Opens Elena's and Priya's teams.
    expect(item('Ruby Hughes')).toBeInTheDocument();
    expect(item('Omar Haddad')).toBeInTheDocument();
    press('End');
    expect(item('Omar Haddad')).toHaveFocus();
    press('Home');
    expect(item('Helen Ward')).toHaveFocus();
    press('ArrowDown');
    expect(item('Marcus Lee')).toHaveFocus();
  });

  it('keeps focus on a card whose team closes around it', async () => {
    renderAt();
    await screen.findByRole('tree');
    act(() => item('Sam Chen You').focus());
    fireEvent.click(screen.getByRole('button', { name: "Collapse Jordan Reyes's team" }));
    expect(item('Jordan Reyes')).toHaveFocus();
    expect(item('Jordan Reyes').tabIndex).toBe(0);
  });

  it('selects with Enter or a click, keeping the search, and Back returns', async () => {
    const router = renderAt('/employees/org?department=design');
    await screen.findByRole('tree');
    act(() => item('Sam Chen You').focus());

    press('ArrowUp');
    press('Enter');
    expect(router.state.location.pathname).toBe('/employees/org/nina');
    expect(router.state.location.search).toBe('?department=design');
    expect(item('Nina Alvarez')).toHaveAttribute('aria-selected', 'true');
    expect(item('Sam Chen You')).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(within(item('Elena Rossi')).getByText('Elena Rossi'));
    expect(router.state.location.pathname).toBe('/employees/org/elena');
    expect(item('Elena Rossi')).toHaveFocus();

    await act(() => router.navigate(-1));
    expect(item('Nina Alvarez')).toHaveAttribute('aria-selected', 'true');
  });

  it('opens the path to someone selected in the URL', async () => {
    renderAt('/employees/org/ruby');
    await screen.findByRole('tree');
    expect(item('Elena Rossi')).toHaveAttribute('aria-expanded', 'true');
    expect(item('Ruby Hughes')).toHaveAttribute('aria-selected', 'true');
    expect(item('Ruby Hughes').tabIndex).toBe(0);
  });

  it('shows an error with Retry when the chart fails to load', async () => {
    renderAt('/employees/org', { mocks: [orgChartErrorMock(), orgChartMock()] });
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the org chart");

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('tree')).toBeInTheDocument();
  });

  it('shows an empty state for a chart with no one in it', async () => {
    renderAt('/employees/org', { mocks: [orgChartMock([])] });
    expect(await screen.findByText('No one is in the org chart yet')).toBeInTheDocument();
  });

  it('shows the full job title on hover', async () => {
    renderAt();
    await screen.findByRole('tree');
    const helen = ORG_CHART.find((p) => p.id === 'helen');
    expect(within(item('Helen Ward')).getAllByText(helen!.jobTitle)[0]).toHaveAttribute(
      'title',
      'Chief Executive Officer',
    );
  });
});

describe('OrgChartView toolbar', () => {
  // jsdom has no scrolling: the centring tests stand in scrollTo and scrollIntoView, and a wide
  // screen. This puts all three back.
  const saved = (['scrollTo', 'scrollIntoView'] as const).map(
    (name) => [name, Object.getOwnPropertyDescriptor(Element.prototype, name)] as const,
  );
  afterEach(() => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(Element.prototype, name, descriptor);
      else Reflect.deleteProperty(Element.prototype, name);
    }
    vi.restoreAllMocks();
  });

  /** Makes `(min-width: 768px)` match, as on a tablet or desktop. */
  function wideScreen() {
    const original = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...original(query),
      matches: query === '(min-width: 768px)',
    }));
  }

  const findBox = () => screen.getByRole('combobox', { name: 'Find someone in the chart' });
  const departmentSelect = () => screen.getByRole('combobox', { name: 'Highlight a department' });
  const button = (name: string) => screen.getByRole('button', { name });
  /** The card element inside a tree item, which carries the BEM modifiers. */
  const card = (name: string) => item(name).firstElementChild as HTMLElement;

  it('names every control', async () => {
    renderAt();
    await screen.findByRole('tree');
    expect(findBox()).toBeInTheDocument();
    expect(departmentSelect()).toBeInTheDocument();
    for (const name of ['Center on me', 'Expand all', 'Collapse all', 'Zoom out', 'Zoom in']) {
      expect(button(name)).toBeInTheDocument();
    }
    expect(screen.getByRole('group', { name: 'Zoom' })).toBeInTheDocument();
  });

  it('finds someone from a fully collapsed chart: opens their path, selects and focuses them', async () => {
    const router = renderAt();
    await screen.findByRole('tree');
    fireEvent.click(button('Collapse all'));
    expect(visibleNames()).toEqual(['Helen Ward']);

    fireEvent.change(findBox(), { target: { value: ' ruby   HUGHES' } });
    fireEvent.submit(findBox().closest('form')!);
    expect(router.state.location.pathname).toBe('/employees/org/ruby');
    expect(item('Elena Rossi')).toHaveAttribute('aria-expanded', 'true');
    expect(item('Ruby Hughes')).toHaveAttribute('aria-selected', 'true');
    expect(item('Ruby Hughes')).toHaveFocus();
  });

  it('finds someone chosen from the list under the box: opens their path, selects and focuses them', async () => {
    const router = renderAt();
    await screen.findByRole('tree');
    fireEvent.click(button('Collapse all'));
    expect(document.querySelector('datalist')).toBeNull();

    fireEvent.change(findBox(), { target: { value: 'ar' } });
    const list = screen.getByRole('listbox', { name: 'Suggestions' });
    const names = within(list)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(names).toContain('Omar Haddad');
    expect(names.every((name) => name?.toLowerCase().includes('ar'))).toBe(true);

    fireEvent.click(within(list).getByRole('option', { name: 'Omar Haddad' }));
    expect(router.state.location.pathname).toBe('/employees/org/omar');
    expect(item('Priya Shah')).toHaveAttribute('aria-expanded', 'true');
    expect(item('Omar Haddad')).toHaveAttribute('aria-selected', 'true');
    expect(item('Omar Haddad')).toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('says when no one has that name, until the text changes', async () => {
    const router = renderAt();
    await screen.findByRole('tree');
    fireEvent.input(findBox(), { target: { value: 'Xyz' }, inputType: 'insertText' });
    fireEvent.submit(findBox().closest('form')!);
    expect(screen.getByRole('status')).toHaveTextContent('No one called "Xyz"');
    expect(router.state.location.pathname).toBe('/employees/org');

    fireEvent.input(findBox(), { target: { value: 'Xy' }, inputType: 'deleteContentBackward' });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('highlights a department: dims everyone else, opens its people, and Back undoes it', async () => {
    const router = renderAt();
    await screen.findByRole('tree');
    expect(screen.queryByRole('treeitem', { name: 'Ruby Hughes' })).not.toBeInTheDocument();

    fireEvent.change(departmentSelect(), { target: { value: 'design' } });
    expect(router.state.location.search).toBe('?department=design');
    expect(item('Ruby Hughes')).toBeInTheDocument();
    expect(card('Ruby Hughes').className).not.toMatch(/org-node--dimmed/);
    expect(card('Elena Rossi').className).not.toMatch(/org-node--dimmed/);
    expect(card('Sam Chen You').className).toMatch(/org-node--dimmed/);
    // Dimmed cards are still in the tree and announced as normal.
    expect(item('Sam Chen You')).toHaveAttribute('aria-level', '4');

    const legend = screen.getByRole('list', { name: 'Department colours' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Design', 'Engineering', 'Executive', 'People Ops']);
    expect(within(legend).getByText('Design').closest('li')).toHaveAttribute(
      'aria-current',
      'true',
    );

    await act(() => router.navigate(-1));
    expect(router.state.location.search).toBe('');
    expect(card('Sam Chen You').className).not.toMatch(/org-node--dimmed/);
    expect(departmentSelect()).toHaveValue('');
  });

  it('highlights the department in the URL on load', async () => {
    renderAt('/employees/org?department=people-ops');
    await screen.findByRole('tree');
    expect(departmentSelect()).toHaveValue('people-ops');
    expect(item('Omar Haddad')).toBeInTheDocument();
    expect(card('Helen Ward').className).toMatch(/org-node--dimmed/);
  });

  it('ignores a department that is not in the chart', async () => {
    renderAt('/employees/org?department=sales');
    await screen.findByRole('tree');
    expect(departmentSelect()).toHaveValue('');
    expect(card('Helen Ward').className).not.toMatch(/org-node--dimmed/);
  });

  it('centers on the viewer in the canvas, opening their path first', async () => {
    wideScreen();
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    renderAt();
    await screen.findByRole('tree');
    fireEvent.click(button('Collapse all'));
    expect(screen.queryByRole('treeitem', { name: 'Sam Chen You' })).not.toBeInTheDocument();

    fireEvent.click(button('Center on me'));
    expect(item('Sam Chen You')).toBeInTheDocument();
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
  });

  it('centers on the viewer in the page on phones, where the canvas does not scroll', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderAt();
    await screen.findByRole('tree');
    scrollIntoView.mockClear();

    fireEvent.click(button('Center on me'));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(card('Sam Chen You'));
  });

  it('expands and collapses every team', async () => {
    renderAt();
    await screen.findByRole('tree');
    fireEvent.click(button('Expand all'));
    expect(screen.getAllByRole('treeitem')).toHaveLength(ORG_CHART.length);
    fireEvent.click(button('Collapse all'));
    expect(visibleNames()).toEqual(['Helen Ward']);
  });

  it('zooms in steps from 50% to 125%, shown between the buttons', async () => {
    renderAt();
    const tree = await screen.findByRole('tree');
    const level = within(screen.getByRole('group', { name: 'Zoom' })).getByText('100%');
    expect(level).toHaveAttribute('aria-live', 'polite');

    fireEvent.click(button('Zoom in'));
    expect(level).toHaveTextContent('125%');
    expect(tree.style.zoom).toBe('1.25');
    expect(button('Zoom in')).toBeDisabled();

    fireEvent.click(button('Zoom out'));
    fireEvent.click(button('Zoom out'));
    fireEvent.click(button('Zoom out'));
    expect(level).toHaveTextContent('50%');
    expect(tree.style.zoom).toBe('0.5');
    expect(button('Zoom out')).toBeDisabled();
  });
});
