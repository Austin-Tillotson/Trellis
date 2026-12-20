import { Link } from 'react-router';

/**
 * Shown at a page the viewer's role can't use, such as Admin for an employee. The URL stays as
 * typed (no redirect), so it's clear which page this is about.
 */
export function NotAllowedPage() {
  return (
    <section>
      <h1>You don’t have access to this page</h1>
      <p>It’s only for some roles. If you think you should have access, ask an admin.</p>
      <Link to="/">Go to the home page</Link>
    </section>
  );
}
