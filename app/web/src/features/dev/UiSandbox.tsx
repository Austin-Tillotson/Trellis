// Development-only page showing every shared UI component in its variants, for checking how they
// look (http://localhost:5173/dev/ui). The router only includes it in development builds.
import {
  ArrowRight,
  Calendar,
  CircleExclamationPoint,
  Code,
  House,
  Inbox,
  Leaf,
  LogOut,
  type LucideIcon,
  Megaphone,
  Menu,
  Network,
  Plus,
  RefreshCw,
  Sprout,
  User,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { Pill, type PillTone } from '../../components/ui/Pill';
import { Spinner } from '../../components/ui/Spinner';
import styles from './UiSandbox.module.css';

const VARIANTS = ['primary', 'secondary', 'ghost', 'danger'] as const;
const PILL_TONES: PillTone[] = ['neutral', 'accent', 'success', 'warning', 'danger'];
const AVATAR_SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
/**
 * The Lucide icons the app uses so far, to check they look right at the default size. Add an
 * icon here when you first use it elsewhere. Labelled by `displayName`, which Lucide sets to the
 * component's name (this page only runs in development, where names aren't minified).
 */
const ICONS_IN_USE: readonly LucideIcon[] = [
  ArrowRight,
  Calendar,
  CircleExclamationPoint,
  Code,
  House,
  Inbox,
  Leaf,
  LogOut,
  Megaphone,
  Menu,
  Network,
  Plus,
  RefreshCw,
  Sprout,
  User,
  Users,
  X,
];

export function UiSandbox() {
  return (
    <main className={styles['sandbox']}>
      <h1 className={styles['sandbox__title']}>UI components</h1>

      <Card title="Button">
        {(['md', 'sm'] as const).map((size) => (
          <div key={size} className={styles['sandbox__row']}>
            {VARIANTS.map((variant) => (
              <Button key={variant} variant={variant} size={size} icon={Plus}>
                {variant} {size}
              </Button>
            ))}
            <Button size={size} loading>
              Loading
            </Button>
            <Button size={size} disabled>
              Disabled
            </Button>
          </div>
        ))}
      </Card>

      <Card title="Avatar, Pill and Spinner">
        <div className={styles['sandbox__row']}>
          {AVATAR_SIZES.map((size) => (
            <Avatar key={size} initials="JR" color="var(--accent)" size={size} />
          ))}
        </div>
        <div className={styles['sandbox__row']}>
          {PILL_TONES.map((tone) => (
            <Pill key={tone} tone={tone}>
              {tone}
            </Pill>
          ))}
          <Spinner label="Loading example" />
        </div>
      </Card>

      <Card title="Card with a flush body" actions={<a href="#icons">View all</a>} flush>
        <EmptyState
          icon={Calendar}
          title="No time off coming up"
          action={<Button variant="primary">Request time off</Button>}
        >
          Requests you make or approve will show up here.
        </EmptyState>
      </Card>

      <Card title="Icon (Lucide)">
        <ul id="icons" className={styles['sandbox__icons']}>
          {ICONS_IN_USE.map((icon) => (
            <li key={icon.displayName} className={styles['sandbox__icon']}>
              <Icon icon={icon} size={20} />
              {icon.displayName}
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
