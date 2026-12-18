import { fireEvent, render, screen, within } from '@testing-library/react';
import { List, Mail, Network, User } from 'lucide-react';
import {
  createMemoryRouter,
  MemoryRouter,
  Route,
  RouterProvider,
  Routes,
  useLocation,
} from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ButtonLink } from './ButtonLink';
import { Dialog } from './Dialog';
import { Tag } from './Tag';
import { activeTabIndex, type TabItem } from './activeTab';
import { Tabs } from './Tabs';

describe('ButtonLink', () => {
  it('is a real link styled as a button', () => {
    render(
      <ButtonLink href="mailto:a@b.dev" icon={Mail} size="sm" variant="primary">
        Email
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Email' });
    expect(link).toHaveAttribute('href', 'mailto:a@b.dev');
    expect(link.className).toMatch(/button--primary/);
    expect(link.className).toMatch(/button--sm/);
  });

  it('with `to`, is a router link that moves within the app', () => {
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: (
            <ButtonLink to="/employees/nina" icon={User}>
              Full profile
            </ButtonLink>
          ),
        },
        { path: '/employees/:id', element: <p>Profile page</p> },
      ],
      { initialEntries: ['/'] },
    );
    render(<RouterProvider router={router} />);
    const link = screen.getByRole('link', { name: 'Full profile' });
    expect(link).toHaveAttribute('href', '/employees/nina');
    expect(link.className).toMatch(/button--secondary/);

    fireEvent.click(link);
    expect(router.state.location.pathname).toBe('/employees/nina');
    expect(screen.getByText('Profile page')).toBeInTheDocument();
  });
});

describe('Tag as a link', () => {
  it('links to the path, named by linkLabel', () => {
    render(
      <MemoryRouter>
        <Tag to="/employees?skill=1" linkLabel="Show employees with GraphQL">
          GraphQL
        </Tag>
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Show employees with GraphQL' });
    expect(link).toHaveAttribute('href', '/employees?skill=1');
    expect(link).toHaveTextContent('GraphQL');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('is named by its text without linkLabel', () => {
    render(
      <MemoryRouter>
        <Tag to="/x">GraphQL</Tag>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'GraphQL' })).toBeInTheDocument();
  });
});

describe('Dialog flush', () => {
  it('marks the body flush only when asked', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Dialog open title="Profile" onClose={onClose}>
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByText('Body').parentElement?.className).not.toMatch(/dialog__body--flush/);
    rerender(
      <Dialog open title="Profile" onClose={onClose} flush>
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByText('Body').parentElement?.className).toMatch(/dialog__body--flush/);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('activeTabIndex', () => {
  const items: TabItem[] = [
    { label: 'Directory', to: '/employees?q=nina' },
    { label: 'Org chart', to: '/employees/org' },
  ];

  it.each([
    ['/employees', 0],
    ['/employees/1234', 0],
    ['/employees/org', 1],
    ['/employees/org/1234', 1],
    ['/', -1],
    ['/employeesx', -1],
  ])('on %s gives %i, preferring the longest matching path', (pathname, expected) => {
    expect(activeTabIndex(items, pathname)).toBe(expected);
  });

  it('matches only the exact path for an end item', () => {
    const ended: TabItem[] = [{ label: 'Directory', to: '/employees', end: true }];
    expect(activeTabIndex(ended, '/employees')).toBe(0);
    expect(activeTabIndex(ended, '/employees/1234')).toBe(-1);
  });
});

describe('Tabs', () => {
  /** Shows the current path and search, so tests can see where a click went. */
  function Where() {
    const { pathname, search } = useLocation();
    return <output>{pathname + search}</output>;
  }

  function renderTabs(path: string) {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Tabs
          label="Employees views"
          items={[
            { label: 'Directory', to: '/employees?q=nina', icon: List },
            { label: 'Org chart', to: '/employees/org', icon: Network },
          ]}
        />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('is a labelled nav of real links, with the search string kept in the href', () => {
    renderTabs('/employees');
    const nav = screen.getByRole('navigation', { name: 'Employees views' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Directory', 'Org chart']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/employees?q=nina',
      '/employees/org',
    ]);
    // Icons are decorative: the label is the name.
    expect(nav.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  });

  it('shows a count after the label above zero, with words for screen readers', () => {
    render(
      <MemoryRouter initialEntries={['/time-off']}>
        <Tabs
          label="Time off views"
          items={[
            {
              label: 'My time off',
              to: '/time-off',
              end: true,
              count: { value: 0, label: 'none' },
            },
            {
              label: 'Approvals',
              to: '/time-off/approvals',
              count: { value: 3, label: '3 waiting' },
            },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'My time off' })).toHaveTextContent(/^My time off$/);
    const approvals = screen.getByRole('link', { name: 'Approvals, 3 waiting' });
    expect(approvals.querySelector('[aria-hidden="true"]')).toHaveTextContent('3');
  });

  it('marks only the active tab, on paths below it too', () => {
    renderTabs('/employees/org/1234');
    expect(screen.getByRole('link', { name: 'Org chart' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Org chart' }).className).toMatch(/tabs__link--active/);
    expect(screen.getByRole('link', { name: 'Directory' })).not.toHaveAttribute('aria-current');
  });

  it('navigates on click and moves the active mark', () => {
    renderTabs('/employees/org');
    fireEvent.click(screen.getByRole('link', { name: 'Directory' }));
    expect(screen.getByRole('status')).toHaveTextContent('/employees?q=nina');
    expect(screen.getByRole('link', { name: 'Directory' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Org chart' })).not.toHaveAttribute('aria-current');
  });
});
