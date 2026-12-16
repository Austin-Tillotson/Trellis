import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useMediaQuery } from '../../../lib/useMediaQuery';
import {
  centreScroll,
  offsetFromCentre,
  scrollKeepingAnchor,
  type ScrollBox,
} from './canvasScroll';
import { DEFAULT_ZOOM, stepZoom } from './orgChartModel';
import { CARD_ATTRIBUTE, ITEM_ID_ATTRIBUTE } from './useTreeKeyboard';

export type CanvasView = {
  /** The chart's zoom, as a fraction (1 is 100%). Per visit only: not in the URL or storage. */
  zoom: number;
  /** One step in or out, keeping the middle of the view where it is; `undefined` at the end. */
  zoomIn: (() => void) | undefined;
  zoomOut: (() => void) | undefined;
  /**
   * Scrolls a person's card to the middle of the canvas (on phones, of the page), after the
   * render that shows it (so open their path in the same event). Smooth, unless the visitor
   * prefers reduced motion or `instant` is set: for a selection made outside the chart (a page
   * that has just loaded, or Back and Forward), where a smooth scroll can be cut short while the
   * page settles, and where jumping straight there reads better anyway.
   */
  centreOn: (id: string, options?: { instant?: boolean }) => void;
};

/** The canvas's visible area and scroll position, for the pure scroll maths. */
function measure(canvas: HTMLElement): ScrollBox {
  const box = canvas.getBoundingClientRect();
  return {
    left: box.left + canvas.clientLeft,
    top: box.top + canvas.clientTop,
    width: canvas.clientWidth,
    height: canvas.clientHeight,
    scrollLeft: canvas.scrollLeft,
    scrollTop: canvas.scrollTop,
  };
}

/** The card whose middle is nearest the middle of the canvas's visible area. */
function cardNearestCentre(canvas: HTMLElement): Element | undefined {
  const box = measure(canvas);
  let nearest: Element | undefined;
  let best = Infinity;
  for (const card of canvas.querySelectorAll(`[${CARD_ATTRIBUTE}]`)) {
    const { x, y } = offsetFromCentre(box, card.getBoundingClientRect());
    const distance = Math.hypot(x, y);
    if (distance < best) {
      best = distance;
      nearest = card;
    }
  }
  return nearest;
}

/** A person's card inside the canvas, found by the ID on their tree item. */
function findCard(canvas: HTMLElement, id: string): Element | null {
  const item = [...canvas.querySelectorAll<HTMLElement>(`[${ITEM_ID_ATTRIBUTE}]`)].find(
    (element) => element.getAttribute(ITEM_ID_ATTRIBUTE) === id,
  );
  return item?.querySelector(`:scope > [${CARD_ATTRIBUTE}]`) ?? null;
}

/**
 * Zoom and scrolling for the org chart's canvas.
 *
 * @param canvasRef - The canvas's scrolling element.
 */
export function useCanvasView(canvasRef: RefObject<HTMLElement | null>): CanvasView {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  // From 768px the canvas scrolls; on phones it's as tall as the list and the page scrolls.
  const canvasScrolls = useMediaQuery('(min-width: 768px)');
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  // Each request is a new object, so asking for the same person twice still scrolls.
  const [centreRequest, setCentreRequest] = useState<{ id: string; instant: boolean } | null>(null);
  // The card nearest the middle before a zoom, and how far from the middle it was, so the view
  // can be put back around it once the new zoom is laid out.
  const zoomAnchor = useRef<{ card: Element; offset: { x: number; y: number }; ratio: number }>(
    null,
  );

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const anchor = zoomAnchor.current;
    zoomAnchor.current = null;
    if (!canvas || !anchor?.card.isConnected) return;
    const box = measure(canvas);
    const { left, top } = scrollKeepingAnchor(
      { left: box.scrollLeft, top: box.scrollTop },
      anchor.offset,
      offsetFromCentre(box, anchor.card.getBoundingClientRect()),
      anchor.ratio,
    );
    canvas.scrollLeft = left;
    canvas.scrollTop = top;
  }, [zoom, canvasRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!centreRequest || !canvas) return;
    const card = findCard(canvas, centreRequest.id);
    if (!card) return;
    const behavior = reduceMotion || centreRequest.instant ? 'auto' : 'smooth';
    // scrollTo and scrollIntoView are missing in jsdom.
    if (!canvasScrolls) {
      card.scrollIntoView?.({ block: 'center', behavior });
      return;
    }
    const { left, top } = centreScroll(measure(canvas), card.getBoundingClientRect());
    canvas.scrollTo?.({ left, top, behavior });
  }, [centreRequest, canvasRef, reduceMotion, canvasScrolls]);

  function zoomTo(next: number) {
    const canvas = canvasRef.current;
    const card = canvas && cardNearestCentre(canvas);
    if (canvas && card) {
      zoomAnchor.current = {
        card,
        offset: offsetFromCentre(measure(canvas), card.getBoundingClientRect()),
        ratio: next / zoom,
      };
    }
    setZoom(next);
  }

  const zoomedIn = stepZoom(zoom, 1);
  const zoomedOut = stepZoom(zoom, -1);
  return {
    zoom,
    zoomIn: zoomedIn === zoom ? undefined : () => zoomTo(zoomedIn),
    zoomOut: zoomedOut === zoom ? undefined : () => zoomTo(zoomedOut),
    centreOn: (id, options) => setCentreRequest({ id, instant: options?.instant ?? false }),
  };
}
