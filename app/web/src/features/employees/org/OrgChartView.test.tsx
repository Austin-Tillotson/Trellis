import { MockedProvider } from '@apollo/client/testing/react';
import type { MockLink } from '@apollo/client/testing';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../test/a11y';
import type { Role } from '../../../gql/graphql';
import { createCache } from '../../../lib/apollo';
import { addDays, companyToday } from '../../../lib/dates';
import { absenceDates } from '../../../test/employees';
import {
  orgChartErrorMock,
  orgChartMock,
  orgPersonMocks,
  ORG_CHART,
  withAbsences,
} from '../../../test/orgChart';
import { viewerMock } from '../../../test/viewer';
import { OrgChartView } from './OrgChartView';
import { OrgPersonQuery } from './queries';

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
    <MockedProvider mocks={[viewerMock(role), ...mocks, ...orgPersonMocks()]} cache={createCache()}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return router;
}

/** The tree items showing, by name (the viewer's has " You" at the end). */
function visibleNames(): string[] {
  return screen.getAllByRole('treeitem').map((item) => item.getAttribute('aria-label') ?? '');
}

const item = (name: string) => screen.getByRole('treeitem', { name });

/** Presses a key on whatever has focus. */
function press(key: string) {
  fireEvent.keyDown(document.activeElement ?? document.body, { key });
}

/** Makes `(min-width: 768px)` match, as on a tablet or desktop (tests otherwise run as a phone). */
function wideScreen() {
  const original = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...original(query),
    matches: query === '(min-width: 768px)',
  }));
}

/** A person card's facts, as "Label: value" lines. */
function factsOf(card: HTMLElement): string[] {
  return [...card.querySelectorAll('dt')].map(
    (dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent ?? ''}`,
  );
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

  it('passes the axe checks with the tree and a person selected', async () => {
    renderAt('/employees/org/nina');
    await screen.findByRole('tree', { name: 'Org chart' });
    await expectNoA11yViolations();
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
    // Beside the chart, focus stays in the tree; on a phone the person opens in a sheet.
    wideScreen();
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
    // Beside the chart, focus stays in the tree; on a phone the person opens in a sheet.
    wideScreen();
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
    expect(within(findBox().closest('form')!).getByRole('status')).toHaveTextContent(
      'No one called "Xyz"',
    );
    expect(router.state.location.pathname).toBe('/employees/org');

    fireEvent.input(findBox(), { target: { value: 'Xy' }, inputType: 'deleteContentBackward' });
    expect(within(findBox().closest('form')!).getByRole('status')).toBeEmptyDOMElement();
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

describe('OrgChartView person card', () => {
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollTo');
    vi.restoreAllMocks();
  });

  const card = (name: string) => screen.getByRole('region', { name });
  /** Clicks a person's card in the tree (the card inside their tree item). */
  const clickCard = (name: string) => fireEvent.click(item(name).firstElementChild!);

  it('opens on a click, in the URL, keeping focus in the tree; Back returns to the last one', async () => {
    wideScreen();
    const router = renderAt('/employees/org?department=engineering');
    await screen.findByRole('tree');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();

    clickCard('Nina Alvarez');
    expect(router.state.location.pathname).toBe('/employees/org/nina');
    expect(router.state.location.search).toBe('?department=engineering');
    expect(card('Nina Alvarez')).toBeInTheDocument();
    expect(item('Nina Alvarez')).toHaveFocus();
    // The canvas leaves room on the right, so nobody has to stay under the card.
    expect(
      document.querySelector('[class*="org-chart-canvas__content--beside-card"]'),
    ).not.toBeNull();

    press('ArrowUp');
    expect(item('Jordan Reyes')).toHaveFocus();
    press('Enter');
    expect(card('Jordan Reyes')).toBeInTheDocument();
    expect(item('Jordan Reyes')).toHaveFocus();
    // The card comes after the tree, so Tab reaches it next.
    expect(
      screen.getByRole('tree').compareDocumentPosition(card('Jordan Reyes')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await act(() => router.navigate(-1));
    expect(card('Nina Alvarez')).toBeInTheDocument();
  });

  it("shows the CEO's facts: no manager, and everyone below her", async () => {
    wideScreen();
    renderAt('/employees/org/helen');
    const helen = await screen.findByRole('region', { name: 'Helen Ward' });
    expect(within(helen).getByText('Chief Executive Officer')).toBeInTheDocument();
    // Location and team load separately, with placeholders meanwhile.
    expect(helen.querySelector('dl')).toHaveAttribute('aria-busy', 'true');
    expect(await within(helen).findByText('New York')).toBeInTheDocument();
    expect(factsOf(helen)).toEqual([
      'Department: Executive',
      'Status: Available',
      'Location: New York',
      'Team: Leads 8 (3 direct)',
    ]);
  });

  it("says when the card's details fail, with Retry for just those", async () => {
    wideScreen();
    renderAt('/employees/org/helen', {
      mocks: [
        orgChartMock(),
        {
          request: { query: OrgPersonQuery, variables: { id: 'helen' } },
          error: new Error('Network error'),
        },
      ],
    });
    const helen = await screen.findByRole('region', { name: 'Helen Ward' });
    expect(await within(helen).findByRole('alert')).toHaveTextContent('Couldn’t load all details.');
    expect(factsOf(helen)).toContain('Location: Unavailable');

    fireEvent.click(within(helen).getByRole('button', { name: 'Retry' }));
    expect(await within(helen).findByText('New York')).toBeInTheDocument();
    expect(within(helen).queryByRole('alert')).not.toBeInTheDocument();
  });

  it("shows a manager's facts, with their manager as a button that selects them", async () => {
    wideScreen();
    const router = renderAt('/employees/org/e-jordan');
    const jordan = await screen.findByRole('region', { name: 'Jordan Reyes' });
    await within(jordan).findByText('Denver');
    expect(factsOf(jordan)).toEqual([
      'Department: Engineering',
      'Status: Available',
      'Location: Denver',
      'Manager: Marcus Lee',
      'Team: Leads 2',
    ]);

    fireEvent.click(within(jordan).getByRole('button', { name: 'Marcus Lee' }));
    expect(router.state.location.pathname).toBe('/employees/org/marcus');
    expect(card('Marcus Lee')).toBeInTheDocument();
    expect(item('Marcus Lee')).toHaveFocus();
  });

  it('shows "No reports" for someone without a team, and links to their full profile', async () => {
    wideScreen();
    renderAt('/employees/org/nina');
    const nina = await screen.findByRole('region', { name: 'Nina Alvarez' });
    expect(await within(nina).findByText('No reports')).toBeInTheDocument();
    expect(within(nina).getByRole('link', { name: 'Full profile' })).toHaveAttribute(
      'href',
      '/employees/nina',
    );
  });

  it('Focus opens the path to the person and their own team, and centres them', async () => {
    wideScreen();
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    renderAt('/employees/org/e-jordan');
    await screen.findByRole('region', { name: 'Jordan Reyes' });
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(visibleNames()).toEqual(['Helen Ward']);
    scrollTo.mockClear();

    fireEvent.click(within(card('Jordan Reyes')).getByRole('button', { name: 'Focus' }));
    expect(item('Marcus Lee')).toHaveAttribute('aria-expanded', 'true');
    expect(item('Jordan Reyes')).toHaveAttribute('aria-expanded', 'true');
    expect(item('Nina Alvarez')).toBeInTheDocument();
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('centres a selection from a bookmark or Back, but not one clicked in the chart', async () => {
    wideScreen();
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    const router = renderAt('/employees/org/ruby');
    await screen.findByRole('region', { name: 'Ruby Hughes' });
    expect(item('Elena Rossi')).toHaveAttribute('aria-expanded', 'true');
    expect(item('Ruby Hughes')).toHaveAttribute('aria-selected', 'true');
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // At once: a smooth scroll can be cut short while a freshly loaded page settles.
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'auto' }));

    clickCard('Helen Ward');
    expect(scrollTo).toHaveBeenCalledTimes(1);

    await act(() => router.navigate(-1));
    expect(card('Ruby Hughes')).toBeInTheDocument();
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('closes with its close button or Escape in the tree, keeping the department, focus back in the tree', async () => {
    wideScreen();
    const router = renderAt('/employees/org/nina?department=engineering');
    const nina = await screen.findByRole('region', { name: 'Nina Alvarez' });

    fireEvent.click(within(nina).getByRole('button', { name: 'Close' }));
    expect(router.state.location.pathname).toBe('/employees/org');
    expect(router.state.location.search).toBe('?department=engineering');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(document.querySelector('[class*="org-chart-canvas__content--beside-card"]')).toBeNull();
    expect(item('Nina Alvarez')).toHaveFocus();
    expect(item('Nina Alvarez')).toHaveAttribute('aria-selected', 'false');

    press('Enter');
    expect(card('Nina Alvarez')).toBeInTheDocument();
    press('Escape');
    expect(router.state.location.pathname).toBe('/employees/org');
    expect(item('Nina Alvarez')).toHaveFocus();
  });

  it('says when the URL names someone not in the chart, and selects nobody', async () => {
    wideScreen();
    renderAt('/employees/org/someone-who-left');
    await screen.findByRole('tree');
    expect(screen.getByText("That person isn't in the org chart")).toHaveAttribute(
      'role',
      'status',
    );
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('treeitem').filter((li) => li.getAttribute('aria-selected') === 'true'),
    ).toEqual([]);
  });

  it('is a drawer on phones, closing with focus back on the tree card', async () => {
    const router = renderAt('/employees/org');
    await screen.findByRole('tree');
    clickCard('Nina Alvarez');

    const drawer = screen.getByRole('dialog', { name: 'Nina Alvarez' });
    expect(drawer.className).toMatch(/drawer--bottom/);
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(await within(drawer).findByText('No reports')).toBeInTheDocument();
    expect(factsOf(drawer)).toContain('Manager: Jordan Reyes');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
    expect(router.state.location.pathname).toBe('/employees/org');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(item('Nina Alvarez')).toHaveFocus();
  });
});

describe('OrgChartView from links', () => {
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollTo');
    vi.restoreAllMocks();
  });

  it('centres someone selected by a link from another page (a push, not Back)', async () => {
    wideScreen();
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo;
    const router = createMemoryRouter(
      [
        { path: '/employees/:employeeId', element: <p>Profile</p> },
        { path: '/employees/org/:employeeId?', element: <OrgChartView /> },
      ],
      { initialEntries: ['/employees/ruby'] },
    );
    render(
      <MockedProvider
        mocks={[viewerMock('EMPLOYEE'), orgChartMock(), ...orgPersonMocks()]}
        cache={createCache()}
      >
        <RouterProvider router={router} />
      </MockedProvider>,
    );
    await act(() => router.navigate('/employees/org/ruby'));
    expect(await screen.findByRole('treeitem', { name: 'Ruby Hughes' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'auto' }));
  });
});

describe('OrgChartView from My team', () => {
  // "View team" opens the chart on the team's manager: the viewer's manager for an employee,
  // the viewer for a manager or admin.
  it.each([
    ['EMPLOYEE', 'e-jordan', 'Jordan Reyes', ['Nina Alvarez', 'Sam Chen You']],
    ['MANAGER', 'e-jordan', 'Jordan Reyes You', ['Nina Alvarez', 'Sam Chen']],
    ['ADMIN', 'e-priya', 'Priya Shah You', ['Omar Haddad']],
  ] as const)(
    'as the %s, selects the team manager with the whole team open beneath them',
    async (role, id, manager, team) => {
      renderAt(`/employees/org/${id}`, { role });
      const selected = await screen.findByRole('treeitem', { name: manager });
      expect(selected).toHaveAttribute('aria-selected', 'true');
      expect(selected).toHaveAttribute('aria-expanded', 'true');
      const group = within(selected).getByRole('group');
      for (const name of team) {
        expect(within(group).getByRole('treeitem', { name })).toBeInTheDocument();
      }
    },
  );
});

describe('OrgChartView out status', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Out from yesterday until two days from now: "Out until <weekday>" whatever day tests run.
  const today = companyToday();
  const endDate = addDays(today, 2);
  const weekday = (style: 'short' | 'long') =>
    new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: style }).format(
      new Date(`${endDate}T00:00:00Z`),
    );
  const OUT = withAbsences({
    'e-sam': absenceDates(addDays(today, -1), endDate),
    ruby: absenceDates(today, today),
  });

  it('marks the people out today with a dot and in their name, and nobody else', async () => {
    wideScreen();
    renderAt('/employees/org/ruby', { mocks: [orgChartMock(OUT)] });
    await screen.findByRole('tree');

    const sam = item(`Sam Chen You, out until ${weekday('long')}`);
    const samDot = sam.querySelector('[class*="org-node__away"]');
    expect(samDot).toHaveAttribute('title', `Out until ${weekday('short')}`);
    expect(item('Ruby Hughes, out today')).toBeInTheDocument();

    const dots = document.querySelectorAll('[class*="org-node__away"]');
    expect(dots).toHaveLength(2);
    expect(item('Nina Alvarez').querySelector('[class*="org-node__away"]')).toBeNull();
  });

  it('shows the Status row in the person card: the pill when out, else "Available"', async () => {
    wideScreen();
    const router = renderAt('/employees/org/ruby', { mocks: [orgChartMock(OUT)] });
    const ruby = await screen.findByRole('region', { name: 'Ruby Hughes' });
    expect(factsOf(ruby)).toContain('Status: Out today');

    await act(() => router.navigate('/employees/org/nina'));
    const nina = await screen.findByRole('region', { name: 'Nina Alvarez' });
    expect(factsOf(nina)).toContain('Status: Available');
  });

  it('reads every out status from one company date, and keeps long titles clear of the dot', async () => {
    // Noon on Tue Dec 15, 2026 in Denver. Only Date is faked, so Apollo and React run as usual.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T19:00:00Z'));
    wideScreen();
    renderAt('/employees/org/e-sam', {
      mocks: [orgChartMock(withAbsences({ 'e-sam': absenceDates('2026-12-14', '2026-12-18') }))],
    });

    const sam = await screen.findByRole('region', { name: 'Sam Chen' });
    expect(factsOf(sam)).toContain('Status: Out until Fri');
    const samCard = item('Sam Chen You, out until Friday').firstElementChild!;
    expect(samCard.querySelector('[class*="org-node__away"]')).toHaveAttribute(
      'title',
      'Out until Fri',
    );
    // The modifier reserves room on the right for the dot; cards of people who are in don't get it.
    expect(samCard).toHaveClass(/org-node--away/);
    expect(item('Nina Alvarez').firstElementChild).not.toHaveClass(/org-node--away/);
  });
});
