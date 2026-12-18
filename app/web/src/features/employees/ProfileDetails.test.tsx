import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { ProfileFieldsFragment } from '../../gql/graphql';
import {
  absenceDates,
  GRAPHQL_SKILL,
  HELEN_ID,
  JORDAN_ID,
  MARCUS_ID,
  personSummary,
  profile,
} from '../../test/employees';
import { ProfileDetails } from './ProfileDetails';

type Options = {
  today?: string;
  orgChartHref?: string;
  onClose?: () => void;
  onEdit?: () => void;
  skillHref?: (skillId: string) => string;
};

function renderDetails(data: ProfileFieldsFragment, options: Options = {}) {
  return render(
    <MemoryRouter>
      <ProfileDetails profile={data} personHref={(id) => `/employees/${id}?q=x`} {...options} />
    </MemoryRouter>,
  );
}

/** The titled section, by its heading. */
function section(title: string | RegExp) {
  return screen.getByRole('region', { name: title });
}

describe('ProfileDetails', () => {
  it('shows the reporting line from the CEO down, each name linking to their profile', () => {
    renderDetails(profile());
    const line = screen.getByRole('navigation', { name: 'Reporting line' });
    const links = within(line).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Helen Ward',
      'Marcus Lee',
      'Jordan Reyes',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/employees/${HELEN_ID}?q=x`,
      `/employees/${MARCUS_ID}?q=x`,
      `/employees/${JORDAN_ID}?q=x`,
    ]);
    expect(line).toHaveTextContent('Helen Ward›Marcus Lee›Jordan Reyes');
    // An ordered list; the separators are decoration.
    expect(within(line).getAllByRole('listitem')).toHaveLength(3);
    expect(within(line).getAllByText('›')[0]).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows no reporting line for the CEO', () => {
    renderDetails(profile({ manager: null, reportingChain: [] }));
    expect(screen.queryByRole('navigation', { name: 'Reporting line' })).not.toBeInTheDocument();
  });

  it('shows In org chart next to Email when given where it goes', () => {
    const { unmount } = renderDetails(profile());
    expect(screen.queryByRole('link', { name: 'In org chart' })).not.toBeInTheDocument();
    unmount();

    renderDetails(profile(), { orgChartHref: '/employees/org/nina' });
    const inChart = screen.getByRole('link', { name: 'In org chart' });
    expect(inChart).toHaveAttribute('href', '/employees/org/nina');
    expect(inChart.parentElement).toBe(screen.getByRole('link', { name: 'Email' }).parentElement);
  });

  it('shows the name as a heading, the title with pronouns, and the contact facts', () => {
    renderDetails(profile());
    expect(screen.getByRole('heading', { level: 2, name: 'Nina Alvarez' })).toBeInTheDocument();
    expect(screen.getByText(/Senior Software Engineer/)).toHaveTextContent(
      'Senior Software Engineer · she/her',
    );
    expect(screen.getByRole('link', { name: 'Email' })).toHaveAttribute(
      'href',
      'mailto:nina.alvarez@trellis.dev',
    );

    const facts = screen.getByText('nina.alvarez@trellis.dev').closest('dl') as HTMLElement;
    expect(within(facts).getByText('Email')).toHaveClass('visually-hidden');
    expect(within(facts).getByText('nina.alvarez@trellis.dev')).toBeInTheDocument();
    expect(within(facts).getByRole('link', { name: '(555) 014-2231' })).toHaveAttribute(
      'href',
      'tel:5550142231',
    );
    expect(within(facts).getByText('Denver')).toBeInTheDocument();
    expect(within(facts).getByText('Joined Mar 2021')).toBeInTheDocument();
  });

  it('leaves out pronouns and phone when not set, and says when there is no bio or skills', () => {
    renderDetails(profile({ pronouns: null, phone: null, bio: null, skills: [] }));
    expect(screen.getByText('Senior Software Engineer')).toHaveTextContent(
      /^Senior Software Engineer$/,
    );
    expect(screen.queryByText('Phone')).not.toBeInTheDocument();
    expect(within(section('About')).getByText('No bio yet.')).toBeInTheDocument();
    expect(within(section('Skills')).getByText('No skills yet.')).toBeInTheDocument();
  });

  it('shows the bio and skills, as links when skillHref is given', () => {
    const { unmount } = renderDetails(profile());
    expect(
      within(section('About')).getByText('Platform team. Ask me about caching.'),
    ).toBeVisible();
    expect(within(section('Skills')).queryByRole('link')).not.toBeInTheDocument();
    expect(within(section('Skills')).getByText('GraphQL')).toBeInTheDocument();
    unmount();

    renderDetails(profile(), { skillHref: (id) => `/employees?skill=${id}` });
    expect(
      within(section('Skills')).getByRole('link', { name: 'Show employees with GraphQL' }),
    ).toHaveAttribute('href', `/employees?skill=${GRAPHQL_SKILL.id}`);
  });

  it('links the manager, and leaves Reports to out for the CEO', () => {
    const { unmount } = renderDetails(profile());
    expect(
      within(section('Reports to')).getByRole('link', { name: 'Jordan Reyes' }),
    ).toHaveAttribute('href', `/employees/${JORDAN_ID}?q=x`);
    unmount();

    renderDetails(profile({ manager: null }));
    expect(screen.queryByRole('region', { name: 'Reports to' })).not.toBeInTheDocument();
  });

  it('lists direct reports with a count, and leaves the section out when there are none', () => {
    const reports = [
      personSummary('r-1', 'Sam Chen', 'Software Engineer'),
      personSummary('r-2', 'Leo Park', 'Software Engineer'),
    ];
    const { unmount } = renderDetails(profile({ directReports: reports }));
    const list = section('Direct reports · 2');
    expect(
      within(list)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Sam Chen', 'Leo Park']);
    expect(within(list).getByRole('link', { name: 'Leo Park' })).toHaveAttribute(
      'href',
      '/employees/r-2?q=x',
    );
    unmount();

    renderDetails(profile());
    expect(screen.queryByRole('region', { name: /Direct reports/ })).not.toBeInTheDocument();
  });

  it('shows Edit profile only on the viewer’s own profile, when it can be edited', () => {
    const onEdit = vi.fn();
    const { unmount } = renderDetails(profile({ isViewer: false }), { onEdit });
    expect(screen.queryByRole('button', { name: 'Edit profile' })).not.toBeInTheDocument();
    unmount();

    const { unmount: unmountViewer } = renderDetails(profile({ isViewer: true }));
    expect(screen.queryByRole('button', { name: 'Edit profile' })).not.toBeInTheDocument();
    unmountViewer();

    renderDetails(profile({ isViewer: true }), { onEdit });
    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it('has a close button only when onClose is given', () => {
    const onClose = vi.fn();
    const { unmount } = renderDetails(profile());
    expect(screen.queryByRole('button', { name: 'Close profile' })).not.toBeInTheDocument();
    unmount();

    renderDetails(profile(), { onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Close profile' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('ProfileDetails out status', () => {
  // Tue Dec 15, 2026.
  const TODAY = '2026-12-15';
  const top = () => screen.getByRole('heading', { level: 2 }).parentElement!;

  it('shows nothing for someone who is in and has no leave coming up', () => {
    renderDetails(profile(), { today: TODAY });
    expect(top()).not.toHaveTextContent(/Out|Back|Away/);
  });

  it('shows "Out until Fri" under the title for someone out today, never the leave type', () => {
    renderDetails(profile({ currentAbsence: absenceDates('2026-12-14', '2026-12-18') }), {
      today: TODAY,
    });
    expect(within(top()).getByText('Out until Fri')).toBeInTheDocument();
    expect(top()).not.toHaveTextContent(/vacation|sick|personal/i);
  });

  it('mentions leave starting within 14 days, and not leave further off', () => {
    const { unmount } = renderDetails(
      profile({ nextAbsence: absenceDates('2026-12-22', '2027-01-02') }),
      { today: TODAY },
    );
    expect(within(top()).getByText('Away Dec 22, 2026 – Jan 2, 2027')).toBeInTheDocument();
    unmount();

    renderDetails(profile({ nextAbsence: absenceDates('2026-12-30', '2027-01-02') }), {
      today: TODAY,
    });
    expect(top()).not.toHaveTextContent('Away');
  });

  it('shows both when someone is out now and away again soon', () => {
    renderDetails(
      profile({
        currentAbsence: absenceDates(TODAY, TODAY),
        nextAbsence: absenceDates('2026-12-21', '2026-12-23'),
      }),
      { today: TODAY },
    );
    expect(within(top()).getByText('Out today')).toBeInTheDocument();
    expect(within(top()).getByText('Away Dec 21 – 23')).toBeInTheDocument();
  });
});
