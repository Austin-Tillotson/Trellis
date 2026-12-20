import { MockedProvider } from '@apollo/client/testing/react';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { MockLink } from '@apollo/client/testing';
import { viewerMock } from '../../test/viewer';
import { ReviewersOnly } from './ReviewersOnly';

function renderWith(mocks: MockLink.MockedResponse[]) {
  const router = createMemoryRouter(
    [{ element: <ReviewersOnly />, children: [{ path: '/approvals', element: <p>Queue</p> }] }],
    { initialEntries: ['/approvals'] },
  );
  const { container } = render(
    <MockedProvider mocks={mocks}>
      <RouterProvider router={router} />
    </MockedProvider>,
  );
  return container;
}

describe('ReviewersOnly', () => {
  it('shows a placeholder while the viewer loads, then the page for a manager', async () => {
    const container = renderWith([viewerMock('MANAGER')]);
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(await screen.findByText('Queue')).toBeInTheDocument();
  });

  it('shows an error with Retry if the viewer fails to load', async () => {
    renderWith([
      { ...viewerMock('MANAGER'), result: undefined, error: new Error('Network error') },
      viewerMock('MANAGER'),
    ]);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your account");
    expect(screen.queryByText('Queue')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Queue')).toBeInTheDocument();
  });

  it('shows an employee the not-found page', async () => {
    renderWith([viewerMock('EMPLOYEE')]);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
