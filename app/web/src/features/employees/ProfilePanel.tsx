import { skipToken, useQuery } from '@apollo/client/react';
import { UserX } from 'lucide-react';
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Drawer } from '../../components/ui/Drawer';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useViewer } from '../viewer/useViewer';
import { EditProfileDialog } from './EditProfileDialog';
import { ProfileDetails } from './ProfileDetails';
import styles from './ProfilePanel.module.css';
import { ProfileSkeleton } from './ProfileSkeleton';
import { EmployeeProfileQuery } from './queries';

/** Below this width the profile opens in a drawer. Matches the 1100px in the stylesheets. */
export const NARROW_SCREEN = '(max-width: 1100px)';

type ProfilePanelProps = {
  /** The open profile's employee ID, from the URL. No panel without one. */
  employeeId: string | undefined;
};

/**
 * The open employee's profile: beside the directory on wide screens (an `<aside>`), in a drawer
 * on narrow ones. Loads the profile and shows its states: loading, not found (a bad, unknown or
 * departed employee's ID), error with Retry, or the profile.
 *
 * Links stay on the Employees page and keep the directory's filters. When another person is
 * shown (a manager or report clicked, Back, a row), focus moves to their name, so keyboard and
 * screen-reader users know the panel changed; a page opened straight at a profile leaves focus
 * where the browser puts it.
 */
export function ProfilePanel({ employeeId }: ProfilePanelProps) {
  const { search, key } = useLocation();
  const navigate = useNavigate();
  const narrow = useMediaQuery(NARROW_SCREEN);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // The shell's viewer query, already loaded: admins get "Edit in Admin" on every profile.
  const isAdmin = useViewer().viewer?.role === 'ADMIN';

  const { data, loading, error, refetch } = useQuery(
    EmployeeProfileQuery,
    employeeId ? { variables: { id: employeeId } } : skipToken,
  );
  const profile = data?.employee;
  const [editing, setEditing] = useState(false);
  /** Read out once after a save ("Profile saved"); cleared when the person shown changes. */
  const [status, setStatus] = useState('');

  // What had focus when the panel opened (usually the row's link), to return to on close. Kept
  // while the panel switches between people. (On narrow screens the drawer does this itself.)
  // Declared before the heading effect below, so it sees focus before that effect moves it.
  const panelOpen = employeeId !== undefined;
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const active = document.activeElement;
    openerRef.current =
      panelOpen && active instanceof HTMLElement && active !== document.body ? active : null;
  }, [panelOpen]);

  const shownId = profile?.id;
  const focusHeading = useEffectEvent(() => {
    if (key !== 'default') headingRef.current?.focus();
  });
  useEffect(() => {
    if (shownId) focusHeading();
  }, [shownId]);
  const [statusFor, setStatusFor] = useState(shownId);
  if (statusFor !== shownId) {
    setStatusFor(shownId);
    setStatus('');
  }

  const close = () => {
    const opener = openerRef.current;
    void navigate(`/employees${search}`);
    if (!narrow && opener?.isConnected) opener.focus();
  };
  const directoryLink = (id: string) => `/employees/${id}${search}`;
  const skillLink = (skillId: string) => {
    const params = new URLSearchParams(search);
    params.set('skill', skillId);
    return `/employees/${employeeId ?? ''}?${params.toString()}`;
  };

  let content: ReactNode = null;
  if (employeeId) {
    if (error && !data) {
      content = (
        <ErrorState
          title="Couldn't load this profile"
          onRetry={() => void refetch().catch(() => undefined)}
          retrying={loading}
        />
      );
    } else if (loading || data === undefined) {
      content = <ProfileSkeleton />;
    } else if (!profile) {
      content = (
        <EmptyState
          icon={UserX}
          title="This employee doesn't exist or has left"
          action={<Link to={`/employees${search}`}>Back to all employees</Link>}
        >
          The link may be out of date.
        </EmptyState>
      );
    } else {
      content = (
        <ProfileDetails
          profile={profile}
          personHref={directoryLink}
          skillHref={skillLink}
          orgChartHref={`/employees/org/${profile.id}`}
          adminHref={isAdmin ? `/admin/employees/${encodeURIComponent(profile.id)}` : undefined}
          onClose={narrow ? undefined : close}
          onEdit={() => {
            setStatus('');
            setEditing(true);
          }}
          headingId={headingId}
          headingRef={headingRef}
        />
      );
    }
  }

  content = (
    <>
      {content}
      <p role="status" className="visually-hidden">
        {status}
      </p>
      {profile?.isViewer && (
        <EditProfileDialog
          open={editing}
          profile={profile}
          onClose={() => setEditing(false)}
          onSaved={() => setStatus('Profile saved')}
        />
      )}
    </>
  );

  if (narrow) {
    // Always rendered on narrow screens, so closing runs the dialog's close (focus goes back).
    return (
      <Drawer open={employeeId !== undefined} onClose={close} title="Employee profile" flush>
        {content}
      </Drawer>
    );
  }

  if (!employeeId) return null;
  return (
    <aside
      className={styles['profile-panel']}
      aria-labelledby={profile ? headingId : undefined}
      aria-label={profile ? undefined : 'Employee profile'}
      aria-busy={loading || undefined}
    >
      {content}
    </aside>
  );
}
