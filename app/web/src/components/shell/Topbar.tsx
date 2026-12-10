import { Menu } from 'lucide-react';
import type { Viewer } from '../../features/viewer/useViewer';
import { Icon } from '../ui/Icon';
import { AvatarMenu } from './AvatarMenu';
import styles from './Topbar.module.css';

type TopbarProps = {
  viewer: Viewer | undefined;
  /** Whether the mobile nav drawer is open, for the menu button's `aria-expanded`. */
  navOpen: boolean;
  onOpenNav: () => void;
  /** The drawer's id, for the menu button's `aria-controls`. */
  drawerId: string;
};

/**
 * The sticky bar above every page: the drawer's menu button (small screens only) and the account
 * menu. Search and notifications join it when those features exist.
 */
export function Topbar({ viewer, navOpen, onOpenNav, drawerId }: TopbarProps) {
  return (
    <header className={styles['topbar']}>
      <button
        type="button"
        className={styles['topbar__menu-button']}
        aria-label="Open navigation"
        aria-expanded={navOpen}
        aria-controls={drawerId}
        onClick={onOpenNav}
      >
        <Icon icon={Menu} />
      </button>
      <div className={styles['topbar__spacer']} />
      <AvatarMenu viewer={viewer} />
    </header>
  );
}
