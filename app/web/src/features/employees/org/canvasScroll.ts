// Scroll maths for the org chart's canvas: centring a card, and keeping the same point in the
// middle when the zoom changes. Pure, so it's unit-tested without a browser's layout.

/** Where a scroll container is and how far it's scrolled, in viewport pixels. */
export type ScrollBox = {
  /** The visible area's top-left corner on screen (inside the border). */
  left: number;
  top: number;
  /** The visible area's size (`clientWidth`, `clientHeight`). */
  width: number;
  height: number;
  scrollLeft: number;
  scrollTop: number;
};

/** A box on screen, as `getBoundingClientRect` gives it. */
export type Box = { left: number; top: number; width: number; height: number };

/** The scroll position that puts the middle of `target` in the middle of `box`. Never negative. */
export function centreScroll(box: ScrollBox, target: Box): { left: number; top: number } {
  const offset = offsetFromCentre(box, target);
  return {
    left: Math.max(0, box.scrollLeft + offset.x),
    top: Math.max(0, box.scrollTop + offset.y),
  };
}

/** How far a box's middle is from the middle of the visible area, in screen pixels. */
export function offsetFromCentre(box: ScrollBox, target: Box): { x: number; y: number } {
  return {
    x: target.left + target.width / 2 - (box.left + box.width / 2),
    y: target.top + target.height / 2 - (box.top + box.height / 2),
  };
}

/**
 * The scroll position that keeps the middle of the view on the same spot of the chart after a
 * zoom, using a card near the middle as the anchor: its distance from the middle scales with the
 * zoom, whatever the padding and centring around the chart do. Never negative.
 *
 * @param scroll - The scroll position after the zoom (the browser may have clamped it).
 * @param before - The anchor's offset from the middle before the zoom.
 * @param after - The anchor's offset from the middle after the zoom, at `scroll`.
 * @param ratio - The new zoom ÷ the old zoom.
 */
export function scrollKeepingAnchor(
  scroll: { left: number; top: number },
  before: { x: number; y: number },
  after: { x: number; y: number },
  ratio: number,
): { left: number; top: number } {
  return {
    left: Math.max(0, scroll.left + after.x - before.x * ratio),
    top: Math.max(0, scroll.top + after.y - before.y * ratio),
  };
}
