import { LogOut, User } from 'lucide-react';
import { type FocusEvent, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Viewer } from '../../features/viewer/useViewer';
import { ROLE_DISPLAY } from '../../features/viewer/roles';
import { useAuth } from '../../lib/auth/useAuth';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { Pill } from '../ui/Pill';
import styles from './AvatarMenu.module.css';

/**
 * The top bar's account menu: the signed-in person, their role, and Sign out.
 *
 * A disclosure (a button that shows and hides a panel), not an ARIA `menu`, because the panel
 * holds text as well as the button. Escape closes it and puts focus back on the button; clicking
 * outside it or tabbing out of it closes it too. Sign out stays available when the profile
 * couldn't be loaded.
 */
export function AvatarMenu({ viewer }: { viewer: Viewer | undefined }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { signOut } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const closeIfOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    // On the document, so Escape works wherever focus is while the menu is open.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeIfOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  function handleBlur(event: FocusEvent) {
    if (!rootRef.current?.contains(event.relatedTarget)) setOpen(false);
  }

  /** Forgets the session (which also empties the Apollo cache, see lib/apollo.ts). */
  function handleSignOut() {
    signOut();
    void navigate('/login', { replace: true });
  }

  return (
    <div ref={rootRef} className={styles['avatar-menu']} onBlur={handleBlur}>
      <button
        ref={buttonRef}
        type="button"
        className={styles['avatar-menu__button']}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        // Starts with the visible initials, so voice control can say "click JR" (WCAG 2.5.3).
        aria-label={
          viewer ? `${viewer.initials}, account menu for ${viewer.displayName}` : 'Account'
        }
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        {viewer ? (
          <Avatar initials={viewer.initials} color={viewer.avatarColor} size="sm" />
        ) : (
          <Icon icon={User} />
        )}
      </button>

      {open && (
        <div id={panelId} className={styles['avatar-menu__panel']}>
          {viewer && <ProfileSummary viewer={viewer} />}
          <button type="button" className={styles['avatar-menu__sign-out']} onClick={handleSignOut}>
            <Icon icon={LogOut} />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** The panel's header: who's signed in, and as which role. */
function ProfileSummary({ viewer }: { viewer: Viewer }) {
  const roleDisplay = ROLE_DISPLAY[viewer.role];
  return (
    <div className={styles['avatar-menu__profile']}>
      <Avatar initials={viewer.initials} color={viewer.avatarColor} size="md" />
      <div className={styles['avatar-menu__text']}>
        <strong className={styles['avatar-menu__name']}>{viewer.displayName}</strong>
        <span className={styles['avatar-menu__title']}>{viewer.jobTitle}</span>
        <Pill tone={roleDisplay.tone} className={styles['avatar-menu__role']}>
          Signed in as {roleDisplay.label}
        </Pill>
      </div>
    </div>
  );
}
