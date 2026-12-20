import { House, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from 'react-router';
import { Button } from '../components/ui/Button';
import { ButtonLink } from '../components/ui/ButtonLink';
import { PageHeader } from '../components/ui/PageHeader';
import { isChunkLoadError, reloadForChunkError } from '../lib/chunkReload';
import { NotFoundPage } from './NotFoundPage';
import styles from './RouteErrorPage.module.css';

type RouteErrorPageProps = {
  /**
   * Set where the page shows without the app shell around it (the root route), so it brings its
   * own `<main>`. Inside the shell, the shell's `<main>` holds it.
   */
  standalone?: boolean;
};

/**
 * React Router's `errorElement`: what shows when a page (or the shell) throws while loading or
 * rendering, instead of a blank screen.
 *
 * - A thrown 404 `Response` shows the not-found page.
 * - A failed load of page code (a stale deploy, see `lib/chunkReload.ts`) reloads once; if that
 *   already happened in the last minute, it says Trellis was updated and offers Reload.
 * - Anything else says something went wrong, with Try again (the same URL again) and Go home.
 *   In development the error and its stack show underneath; never in a production build.
 *
 * Focus moves to the heading, so keyboard and screen-reader users land on the explanation.
 */
export function RouteErrorPage({ standalone = false }: RouteErrorPageProps) {
  const error = useRouteError();
  const content =
    isRouteErrorResponse(error) && error.status === 404 ? (
      <NotFoundPage />
    ) : (
      <ErrorContent error={error} />
    );
  return standalone ? <main className="app-main">{content}</main> : content;
}

function ErrorContent({ error }: { error: unknown }) {
  // Asked once per error page: reloading is a one-off, and reloadForChunkError is idempotent
  // (StrictMode may call this twice).
  const [reloading] = useState(() => isChunkLoadError(error) && reloadForChunkError());
  const titleRef = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    titleRef.current?.focus();
  }, [error]);

  // The page is about to reload; an error message would only flash.
  if (reloading) return null;

  if (isChunkLoadError(error)) {
    return (
      <section>
        <PageHeader
          title="Trellis was updated"
          description="Reload to get the latest version."
          titleRef={titleRef}
        />
        <Button variant="primary" icon={RefreshCw} onClick={() => window.location.reload()}>
          Reload
        </Button>
      </section>
    );
  }

  /** Runs the route again: same URL and state, replacing this history entry. */
  function tryAgain() {
    void navigate(location, { replace: true, state: location.state as unknown });
  }

  return (
    <section>
      <PageHeader
        title="Something went wrong"
        description="This page hit an error. Try again, or go back to the home page."
        titleRef={titleRef}
      />
      <div className={styles['route-error__actions']}>
        <Button variant="primary" icon={RefreshCw} onClick={tryAgain}>
          Try again
        </Button>
        <ButtonLink to="/" icon={House}>
          Go home
        </ButtonLink>
      </div>
      {import.meta.env.DEV && (
        <pre className={styles['route-error__details']}>{describe(error)}</pre>
      )}
    </section>
  );
}

/** The error as text for developers: its stack (which starts with the message), or its value. */
function describe(error: unknown): string {
  if (error instanceof Error) return error.stack ?? `${error.name}: ${error.message}`;
  if (isRouteErrorResponse(error)) return `${error.status} ${error.statusText}`;
  return String(error);
}
