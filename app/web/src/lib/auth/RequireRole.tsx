import type { ReactNode } from 'react';
import { Outlet } from 'react-router';
import { isVisibleTo } from '../../features/viewer/roles';
import { useViewer } from '../../features/viewer/useViewer';
import type { Role } from '../../gql/graphql';
import { NotAllowedPage } from '../../pages/NotAllowedPage';

type RequireRoleProps = {
  /** The roles that may see the page. */
  roles: readonly Role[];
  /** What to show them; without it, the child routes. */
  children?: ReactNode;
};

/**
 * Route guard by role: the page for `roles`, the not-allowed page for everyone else, at the same
 * URL. Nothing is shown while the viewer is loading, so a page for admins (and its queries) is
 * never mounted for anyone else. The API checks the role itself; this only keeps people away
 * from pages that would refuse them.
 */
export function RequireRole({ roles, children }: RequireRoleProps) {
  const { viewer } = useViewer();
  if (!viewer) return null;
  if (!isVisibleTo(roles, viewer.role)) return <NotAllowedPage />;
  return children ?? <Outlet />;
}
