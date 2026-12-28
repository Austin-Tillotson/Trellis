// Development-only page showing every shared UI component in its variants, for checking how they
// look (http://localhost:5173/dev/ui). The router only includes it in development builds.
import {
  ArrowLeft,
  ArrowRight,
  Bold,
  Calendar,
  CalendarDays,
  CalendarPlus,
  CalendarX,
  Check,
  CheckCheck,
  CircleCheck,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleExclamationPoint,
  Clock,
  Code,
  Crosshair,
  Heading2,
  House,
  Inbox,
  Info,
  Italic,
  Leaf,
  Link,
  List,
  ListOrdered,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  Minus,
  MousePointerClick,
  Network,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Sprout,
  Target,
  Trash2,
  TriangleAlert,
  User,
  UserCog,
  Users,
  UserX,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';
import { DepartmentLabel } from '../../components/employee/DepartmentLabel';
import { OfflineBanner } from '../../components/shell/OfflineBanner';
import { PersonSummary } from '../../components/employee/PersonSummary';
import { Avatar } from '../../components/ui/Avatar';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import table from '../../components/ui/DataTable.module.css';
import { DemoNotice } from '../../components/ui/DemoNotice';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pill, type PillTone } from '../../components/ui/Pill';
import { Skeleton } from '../../components/ui/Skeleton';
import { Spinner } from '../../components/ui/Spinner';
import { Tabs } from '../../components/ui/Tabs';
import { ComboboxSamples } from './ComboboxSamples';
import { FormSamples } from './FormSamples';
import { MarkdownSamples } from './MarkdownSamples';
import { OverlaySamples } from './OverlaySamples';
import { TimeOffSamples } from './TimeOffSamples';
import { classNames } from '../../lib/classNames';
import styles from './UiSandbox.module.css';

const PEOPLE = [
  {
    id: 'nina',
    displayName: 'Nina Alvarez',
    initials: 'NA',
    avatarColor: '#f0abfc',
    jobTitle: 'Senior Software Engineer',
    department: { name: 'Engineering', color: '#7c83ff' },
    location: 'Denver',
    manager: 'Jordan Reyes',
  },
  {
    id: 'ruby',
    displayName: 'Ruby Hughes',
    initials: 'RH',
    avatarColor: '#f87171',
    jobTitle: 'Brand Designer',
    department: { name: 'Design', color: '#f0abfc' },
    location: 'Denver',
    manager: 'Elena Rossi',
  },
  {
    id: 'carlos',
    displayName: 'Carlos Mendes',
    initials: 'CM',
    avatarColor: '#f87171',
    jobTitle: 'VP of Sales',
    department: { name: 'Sales', color: '#fb923c' },
    location: 'Remote · New York',
    manager: 'Helen Ward',
  },
];

const VARIANTS = ['primary', 'secondary', 'ghost', 'danger'] as const;
const PILL_TONES: PillTone[] = ['neutral', 'accent', 'success', 'warning', 'danger'];
const AVATAR_SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
/**
 * The Lucide icons the app uses so far, to check they look right at the default size. Add an
 * icon here when you first use it elsewhere. Labelled by `displayName`, which Lucide sets to the
 * component's name (this page only runs in development, where names aren't minified).
 */
const ICONS_IN_USE: readonly LucideIcon[] = [
  ArrowLeft,
  ArrowRight,
  Bold,
  Calendar,
  CalendarDays,
  CalendarPlus,
  CalendarX,
  Check,
  CheckCheck,
  CircleCheck,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleExclamationPoint,
  Clock,
  Code,
  Crosshair,
  Heading2,
  House,
  Inbox,
  Info,
  Italic,
  Leaf,
  Link,
  List,
  ListOrdered,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  Minus,
  MousePointerClick,
  Network,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Sprout,
  Target,
  Trash2,
  TriangleAlert,
  User,
  UserCog,
  Users,
  UserX,
  WifiOff,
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
            <ButtonLink href="mailto:nina.alvarez@trellis.dev" size={size} icon={Mail}>
              ButtonLink
            </ButtonLink>
            <ButtonLink to="/employees" size={size} icon={User}>
              ButtonLink to a page
            </ButtonLink>
          </div>
        ))}
      </Card>

      <Card title="IconButton">
        {(['md', 'sm'] as const).map((size) => (
          <div key={size} className={styles['sandbox__row']}>
            {VARIANTS.map((variant) => (
              <IconButton
                key={variant}
                icon={Plus}
                label={`Add (${variant} ${size})`}
                variant={variant}
                size={size}
              />
            ))}
            <IconButton icon={X} label="Close (disabled)" size={size} disabled />
          </div>
        ))}
      </Card>

      <Card title="Tabs">
        {/* Links: this page's tab is active; the other goes to the org chart. */}
        <Tabs
          label="Sample views"
          items={[
            { label: 'UI sandbox', to: '/dev/ui', icon: List },
            { label: 'Org chart', to: '/employees/org', icon: Network },
          ]}
        />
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

      <Card title="DemoNotice">
        <DemoNotice>Changes here are visible to every visitor and reset every night.</DemoNotice>
      </Card>

      <Card title="PageHeader">
        <PageHeader
          title="Employees"
          description="50 people across 7 departments"
          actions={<Button icon={Plus}>Action</Button>}
        />
      </Card>

      <Card title="TextField, SearchField, Select and Tag">
        <FormSamples />
      </Card>

      <Card title="Combobox and EmployeePicker">
        <ComboboxSamples />
      </Card>

      <Card title="DateField, RadioCards, Checkbox, SegmentedControl, Meter and time off labels">
        <TimeOffSamples />
      </Card>

      <Card title="MarkdownEditor, MarkdownView and Switch">
        <MarkdownSamples />
      </Card>

      <Card title="Dialog, ConfirmDialog and Drawer">
        <OverlaySamples />
      </Card>

      <Card title="DataTable styles, PersonSummary and DepartmentLabel" flush>
        <table className={table['data-table']}>
          <thead>
            <tr>
              <th className={table['data-table__head']}>Name</th>
              <th className={table['data-table__head']}>Department</th>
              <th
                className={classNames(
                  table['data-table__head'],
                  table['data-table__cell--hide-md'],
                )}
              >
                Location
              </th>
              <th
                className={classNames(
                  table['data-table__head'],
                  table['data-table__cell--hide-md'],
                )}
              >
                Manager
              </th>
            </tr>
          </thead>
          <tbody>
            {PEOPLE.map((person, index) => (
              <tr
                key={person.id}
                className={classNames(
                  table['data-table__row'],
                  index === 0 && table['data-table__row--selected'],
                )}
              >
                <td className={table['data-table__cell']}>
                  <PersonSummary person={person} to="#" size="sm" />
                </td>
                <td className={table['data-table__cell']}>
                  <DepartmentLabel name={person.department.name} color={person.department.color} />
                </td>
                <td
                  className={classNames(
                    table['data-table__cell'],
                    table['data-table__cell--muted'],
                    table['data-table__cell--hide-md'],
                  )}
                >
                  {person.location}
                </td>
                <td
                  className={classNames(
                    table['data-table__cell'],
                    table['data-table__cell--muted'],
                    table['data-table__cell--hide-md'],
                  )}
                >
                  {person.manager}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Skeleton and ErrorState">
        <div className={styles['sandbox__row']}>
          <Skeleton shape="circle" width={28} />
          <span className={styles['sandbox__stack']}>
            <Skeleton width={140} height={12} />
            <Skeleton width={96} height={10} />
          </span>
          <Skeleton width={110} height={12} />
        </div>
        <ErrorState title="Couldn't load employees" onRetry={() => undefined} />
      </Card>

      <Card title="OfflineBanner">
        <div className={styles['sandbox__samples']}>
          <p className={styles['sandbox__text']}>
            The shell shows this above the page while the browser is offline (DevTools → Network →
            Offline).
          </p>
          <OfflineBanner offline />
        </div>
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
