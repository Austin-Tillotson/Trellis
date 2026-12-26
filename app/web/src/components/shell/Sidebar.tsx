import { Leaf, RefreshCw } from 'lucide-react';
import { useRef } from 'react';
import { NavLink } from 'react-router';
import type { ViewerState } from '../../features/viewer/useViewer';
import { classNames } from '../../lib/classNames';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { useFocusAfterRetry } from '../ui/useFocusAfterRetry';
import { BADGE_TEXT, navForRole, type NavBadgeKey } from './nav';
import styles from './Sidebar.module.css';

type SidebarProps = {
  viewerState: ViewerState;
  /** Called when a nav link is followed, so the mobile drawer can close. */
  onNavigate?: () => void;
};

/**
 * The logo, the nav for the viewer's role (with counts such as approvals waiting), and the
 * signed-in person's card at the bottom.
 */
export function Sidebar({ viewerState, onNavigate }: SidebarProps) {
  const sections = navForRole(viewerState.viewer?.role);
  const counts: Record<NavBadgeKey, number> = {
    pendingApprovals: viewerState.pendingApprovalCount,
    unreadAnnouncements: viewerState.unreadAnnouncementCount,
  };
  return (
    <div className={styles['sidebar']}>
      <div className={styles['sidebar__brand']}>
        <span className={styles['sidebar__logo']}>
          <Icon icon={Leaf} size={14} strokeWidth={2.25} />
        </span>
        Trellis
      </div>

      <nav aria-label="Main" className={styles['sidebar__nav']}>
        {sections.map((section) => (
          <div key={section.id}>
            {section.label && <p className={styles['sidebar__section-label']}>{section.label}</p>}
            <ul className={styles['sidebar__list']}>
              {section.items.map((item) => {
                const badge = item.badgeKey ? counts[item.badgeKey] : 0;
                return (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      end={item.path === '/'}
                      onClick={onNavigate}
                      aria-label={
                        badge > 0 && item.badgeKey
                          ? `${item.label}, ${BADGE_TEXT[item.badgeKey](badge)}`
                          : undefined
                      }
                      className={({ isActive }) =>
                        classNames(
                          styles['sidebar__link'],
                          isActive && styles['sidebar__link--active'],
                        )
                      }
                    >
                      <Icon icon={item.icon} className={styles['sidebar__icon']} />
                      {item.label}
                      {badge > 0 && (
                        <span className={styles['sidebar__badge']} aria-hidden="true">
                          {badge}
                        </span>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <UserCard viewerState={viewerState} />
    </div>
  );
}

/** The signed-in person, at the bottom of the sidebar. */
function UserCard({ viewerState: { viewer, loading, retry } }: { viewerState: ViewerState }) {
  // The same element in every state, so a successful Retry can leave focus on it.
  const cardRef = useRef<HTMLDivElement>(null);
  const retryAndKeepFocus = useFocusAfterRetry(retry, cardRef);
  if (viewer) {
    return (
      <div ref={cardRef} className={styles['sidebar__user']}>
        <Avatar initials={viewer.initials} color={viewer.avatarColor} size="sm" />
        <div className={styles['sidebar__user-text']}>
          <strong className={styles['sidebar__user-name']}>{viewer.displayName}</strong>
          <span className={styles['sidebar__user-title']}>{viewer.jobTitle}</span>
        </div>
      </div>
    );
  }
  return (
    <div ref={cardRef} className={styles['sidebar__user']}>
      {loading ? (
        <>
          <span className={styles['sidebar__skeleton-avatar']} aria-hidden="true" />
          <span className="visually-hidden">Loading your profile</span>
        </>
      ) : (
        <>
          <span className={styles['sidebar__user-error']}>Couldn’t load your profile.</span>
          <Button variant="ghost" size="sm" icon={RefreshCw} onClick={retryAndKeepFocus}>
            Retry
          </Button>
        </>
      )}
    </div>
  );
}
