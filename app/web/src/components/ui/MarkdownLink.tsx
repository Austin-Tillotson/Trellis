import type { ReactNode } from 'react';
import { Link } from 'react-router';

/** What kind of place a link goes to, from a URL `safeMarkdownUrl` kept. */
function linkKind(href: string): 'app' | 'external' | 'plain' {
  if (href.startsWith('/')) return 'app';
  if (/^https?:/i.test(href)) return 'external';
  return 'plain'; // mailto: and #fragment
}

type MarkdownLinkProps = {
  /** The URL after `safeMarkdownUrl`: missing when it was dropped. */
  href?: string;
  children?: ReactNode;
};

/**
 * A link in a post. In-app paths use React Router's `Link`, so they don't reload the page; web
 * addresses open in a new tab, safely (`rel="noopener noreferrer"`), and say so to screen readers;
 * `mailto:` and `#fragment` are ordinary links. A dropped URL leaves just the link's text.
 */
export function MarkdownLink({ href, children }: MarkdownLinkProps) {
  if (!href) return <>{children}</>;
  switch (linkKind(href)) {
    case 'app':
      return <Link to={href}>{children}</Link>;
    case 'external':
      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      );
    case 'plain':
      return <a href={href}>{children}</a>;
  }
}
