import { Skeleton } from '../../components/ui/Skeleton';
import details from './ProfileDetails.module.css';
import styles from './ProfileSkeleton.module.css';

/** A placeholder in the shape of `ProfileDetails`, while a profile loads. */
export function ProfileSkeleton() {
  return (
    <div aria-hidden="true">
      <div className={details['profile-details__top']}>
        <Skeleton shape="circle" width={64} className={details['profile-details__avatar']} />
        <span className={styles['profile-skeleton__centred']}>
          <Skeleton width={150} height={16} />
          <Skeleton width={190} height={12} />
        </span>
      </div>
      <div className={details['profile-details__actions']}>
        <Skeleton height={34} />
      </div>
      <div className={details['profile-details__facts']}>
        {[180, 120, 140, 110].map((width) => (
          <span key={width} className={styles['profile-skeleton__fact']}>
            <Skeleton shape="circle" width={16} />
            <Skeleton width={width} height={12} />
          </span>
        ))}
      </div>
      <div className={details['profile-details__section']}>
        <span className={styles['profile-skeleton__lines']}>
          <Skeleton width={60} height={10} />
          <Skeleton height={12} />
          <Skeleton width="80%" height={12} />
        </span>
      </div>
    </div>
  );
}
