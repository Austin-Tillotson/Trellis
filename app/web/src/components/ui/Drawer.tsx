import { classNames } from '../../lib/classNames';
import { Dialog, type DialogProps } from './Dialog';
import styles from './Drawer.module.css';

type DrawerProps = Omit<DialogProps, 'placementClassName'> & {
  /** The edge it slides in from. Only `right` so far. */
  side?: 'right';
};

/**
 * A {@link Dialog} that fills the screen's height and slides in from the side, for detail views
 * on small screens (such as an employee's profile). Same behaviour and API as `Dialog`.
 */
export function Drawer({ side = 'right', ...dialogProps }: DrawerProps) {
  return (
    <Dialog
      {...dialogProps}
      placementClassName={classNames(styles['drawer'], styles[`drawer--${side}`])}
    />
  );
}
