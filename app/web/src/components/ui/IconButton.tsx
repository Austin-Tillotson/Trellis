import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { classNames } from '../../lib/classNames';
import { Button } from './Button';
import styles from './IconButton.module.css';

type IconButtonProps = Omit<ComponentProps<typeof Button>, 'icon' | 'children' | 'aria-label'> & {
  /** The icon, from `lucide-react`. */
  icon: LucideIcon;
  /** What the button does, e.g. "Zoom in". Required: it's the button's accessible name (its
      `aria-label`) and its tooltip (`title`), since there's no visible text. */
  label: string;
};

/** A square {@link Button} showing only an icon, such as zoom or close. */
export function IconButton({ icon, label, size = 'md', className, ...rest }: IconButtonProps) {
  return (
    <Button
      icon={icon}
      size={size}
      aria-label={label}
      title={label}
      className={classNames(
        styles['icon-button'],
        size === 'sm' && styles['icon-button--sm'],
        className,
      )}
      {...rest}
    />
  );
}
