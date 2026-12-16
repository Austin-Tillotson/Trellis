import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AbsencePill } from './AbsencePill';
import { LeaveTypeLabel } from './LeaveTypeLabel';
import { LEAVE_TYPES, LEAVE_TYPE_INFO } from './leaveTypes';
import { RequestStatusPill } from './RequestStatusPill';

describe('leaveTypes', () => {
  it('lists the types in the API order, with names and tones', () => {
    expect(LEAVE_TYPES).toEqual(['VACATION', 'SICK', 'PERSONAL']);
    expect(
      LEAVE_TYPES.map((type) => [LEAVE_TYPE_INFO[type].name, LEAVE_TYPE_INFO[type].tone]),
    ).toEqual([
      ['Vacation', 'accent'],
      ['Sick', 'danger'],
      ['Personal', 'success'],
    ]);
  });
});

describe('LeaveTypeLabel', () => {
  it('shows the name after a decorative dot', () => {
    const { container } = render(<LeaveTypeLabel type="SICK" />);
    expect(screen.getByText('Sick')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')?.className).toMatch(/--danger/);
  });

  it('can be a pill in the type’s tone', () => {
    const { container } = render(<LeaveTypeLabel type="PERSONAL" variant="pill" />);
    expect(screen.getByText('Personal').className).toMatch(/pill--success/);
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
  });
});

describe('RequestStatusPill', () => {
  it.each<[Parameters<typeof RequestStatusPill>[0], string, RegExp]>([
    [{ status: 'PENDING', approverName: 'Jordan' }, 'Pending · Jordan', /warning/],
    [{ status: 'PENDING' }, 'Pending', /warning/],
    [{ status: 'APPROVED', approverName: 'Jordan' }, 'Approved', /success/],
    [{ status: 'APPROVED', approverName: null }, 'Approved', /success/],
    [{ status: 'DENIED' }, 'Denied', /danger/],
    [{ status: 'CANCELLED' }, 'Cancelled', /neutral/],
  ])('shows %o as %j', (props, text, tone) => {
    render(<RequestStatusPill {...props} />);
    expect(screen.getByText(text).className).toMatch(tone);
  });
});

describe('AbsencePill', () => {
  it('says when someone is back, never why they are out', () => {
    render(
      <AbsencePill
        absence={{ startDate: '2026-12-14', endDate: '2026-12-18' }}
        today="2026-12-15"
      />,
    );
    const pill = screen.getByText('Out until Fri');
    expect(pill.className).toMatch(/warning/);
  });
});
