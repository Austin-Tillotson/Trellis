import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router';

/** Elements that do something of their own when clicked, so the row leaves those clicks alone. */
const INTERACTIVE = 'a, button, input, select, textarea, label';

/**
 * A click handler for a table row whose real link is inside it (on the name): a plain click
 * anywhere else on the row follows `to` too, unless it's on something interactive, modified
 * (Ctrl, Shift…), not the main button, or the end of selecting text. Keyboard, middle-click and
 * screen readers use the real link.
 */
export function useRowLink(to: string): (event: MouseEvent<HTMLTableRowElement>) => void {
  const navigate = useNavigate();
  return (event) => {
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (event.defaultPrevented || event.button !== 0 || modified) return;
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return;
    void navigate(to);
  };
}
