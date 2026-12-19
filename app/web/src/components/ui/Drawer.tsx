import { classNames } from '../../lib/classNames';
import { Dialog, type DialogProps } from './Dialog';
import styles from './Drawer.module.css';

type DrawerProps = Omit<DialogProps, 'placementClassName' | 'size'> & {
  /**
   * The edge it slides in from: `right` (full height, for detail views) or `bottom` (full width,
   * as tall as its content up to most of the screen, for short details on phones).
   */
  side?: 'right' | 'bottom';
};

/**
 * A {@link Dialog} that slides in from an edge of the screen, for detail views on small screens
 * (such as an employee's profile, or a person picked in the org chart). Same behaviour and API as
 * `Dialog`.
 */
export function Drawer({ side = 'right', ...dialogProps }: DrawerProps) {
  return (
    <Dialog
      {...dialogProps}
      placementClassName={classNames(styles['drawer'], styles[`drawer--${side}`])}
    />
  );
}
