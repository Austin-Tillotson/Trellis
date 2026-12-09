import { useRef } from 'react';
import { useDemoSignIn } from '../../lib/auth/useDemoSignIn';
import { DEMO_PEOPLE } from './demoPeople';
import { Icon, type IconName } from './icons';
import { LoginBackground } from './LoginBackground';
import styles from './LoginPage.module.css';
import { RoleCard } from './RoleCard';

const FEATURES: readonly { icon: IconName; name: string; text: string }[] = [
  { icon: 'users', name: 'Directory', text: 'Find anyone by name, team or skill' },
  { icon: 'org', name: 'Org chart', text: 'See who reports to whom' },
  { icon: 'calendar', name: 'Time off', text: 'Request leave, approve your team’s' },
  { icon: 'megaphone', name: 'Announcements', text: 'Company news, pinned and targeted' },
];

const TECH_STACK = ['React', 'GraphQL', 'Node.js', 'AWS', 'Postgres'];

const REPO_URL = 'https://github.com/Austin-Tillotson/Trellis';

/**
 * The login page: a pitch for the project on the left, and on the right three demo people to sign
 * in as. There are no passwords: each button signs in as a shared demo account.
 */
export function LoginPage() {
  const { signInAs, pendingRole, failedRole } = useDemoSignIn();
  // The background glow centres itself on this word in the headline.
  const glowAnchorRef = useRef<HTMLSpanElement>(null);

  return (
    <div className={styles['login']}>
      <LoginBackground anchorRef={glowAnchorRef} />

      <div className={styles['login__layout']}>
        <section className={styles['login__pitch']}>
          <div className={styles['login__brand']}>
            <span className={styles['login__logo']}>
              <Icon name="leaf" strokeWidth={2.25} />
            </span>
            Trellis
          </div>

          <div className={styles['login__intro']}>
            <p className={styles['login__eyebrow']}>Employee portal demo</p>
            <h1 className={styles['login__title']}>
              <span ref={glowAnchorRef}>Everything</span> your team needs, in one place.
            </h1>
            <p className={styles['login__lead']}>
              Trellis is a portfolio project: a working employee portal for a fictional 50-person
              company, built with React, GraphQL, Node.js and AWS.
            </p>
            <ul className={styles['login__features']}>
              {FEATURES.map((feature) => (
                <li key={feature.name} className={styles['login__feature']}>
                  <span className={styles['login__feature-icon']}>
                    <Icon name={feature.icon} />
                  </span>
                  <span>
                    <strong className={styles['login__feature-name']}>{feature.name}</strong>
                    <span className={styles['login__feature-text']}>{feature.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles['login__footer']}>
            <ul className={styles['login__stack']} aria-label="Built with">
              {TECH_STACK.map((tech) => (
                <li key={tech} className={styles['login__chip']}>
                  {tech}
                </li>
              ))}
            </ul>
            <a className={styles['login__source-link']} href={REPO_URL}>
              <Icon name="github" size={14} />
              View source on GitHub
            </a>
          </div>
        </section>

        <main className={styles['login__panel']} aria-labelledby="login-heading">
          <h2 id="login-heading" className={styles['login__heading']}>
            Pick a role to explore
          </h2>
          <p className={styles['login__subheading']}>
            No sign-up or password. You’ll be signed in as one of three demo people.
          </p>

          <ul className={styles['login__roles']}>
            {DEMO_PEOPLE.map((person) => (
              <li key={person.role}>
                <RoleCard
                  person={person}
                  loading={pendingRole === person.role}
                  disabled={pendingRole !== null && pendingRole !== person.role}
                  onSelect={() => signInAs(person.role)}
                />
              </li>
            ))}
          </ul>

          {failedRole && (
            <div className={styles['login__error']} role="alert">
              <Icon name="alert" className={styles['login__error-icon']} />
              Couldn’t sign you in. The demo service may be waking up.
              <button
                type="button"
                className={styles['login__retry']}
                onClick={() => signInAs(failedRole)}
              >
                Try again
              </button>
            </div>
          )}

          <p className={styles['login__note']}>
            <Icon name="refresh" size={14} />
            Shared demo accounts. Data resets nightly.
          </p>
        </main>
      </div>
    </div>
  );
}
