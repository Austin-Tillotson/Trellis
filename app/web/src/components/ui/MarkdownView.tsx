import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { classNames } from '../../lib/classNames';
import { MarkdownLink } from './MarkdownLink';
import styles from './MarkdownView.module.css';
import { safeMarkdownUrl } from './safeMarkdownUrl';

type MarkdownViewProps = {
  /** The Markdown to show, e.g. a post's body. */
  markdown: string;
  className?: string;
};

/** Markdown elements drawn as our own, so posts fit the page's outline and layout. */
const COMPONENTS: Components = {
  // The page has the one <h1>, so a post's headings start at <h2>: # and ## are both h2, ### is
  // h3, and anything deeper is h4, so the outline never skips more than a level.
  h1: ({ node: _node, ...props }) => <h2 {...props} />,
  h2: ({ node: _node, ...props }) => <h2 {...props} />,
  h3: ({ node: _node, ...props }) => <h3 {...props} />,
  h4: ({ node: _node, ...props }) => <h4 {...props} />,
  h5: ({ node: _node, ...props }) => <h4 {...props} />,
  h6: ({ node: _node, ...props }) => <h4 {...props} />,
  a: ({ node: _node, href, children }) => <MarkdownLink href={href}>{children}</MarkdownLink>,
  // A wide table scrolls sideways in its own box instead of widening the page.
  table: ({ node: _node, ...props }) => (
    <div className={styles['markdown__table-scroll']}>
      <table {...props} />
    </div>
  ),
};

/**
 * Shows Markdown safely, for posts written in the app: GitHub-flavoured Markdown (tables, task
 * lists, strikethrough, autolinks), but never raw HTML (`<script>` and the like are dropped) and
 * no images. Only http, https and mailto links and in-app paths are kept; any other link shows
 * as its text. It never uses `dangerouslySetInnerHTML`: react-markdown builds React elements.
 */
export function MarkdownView({ markdown, className }: MarkdownViewProps) {
  return (
    <div className={classNames(styles['markdown'], className)}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        disallowedElements={['img']}
        unwrapDisallowed
        urlTransform={safeMarkdownUrl}
        components={COMPONENTS}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
