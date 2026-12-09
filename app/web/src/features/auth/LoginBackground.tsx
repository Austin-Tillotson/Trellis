import { type RefObject, useEffect, useRef } from 'react';
import styles from './LoginBackground.module.css';
import { startTrellisNetwork } from './trellisNetwork';

type LoginBackgroundProps = {
  /** The element the glow centres on (the word "Everything" in the headline). */
  anchorRef: RefObject<HTMLElement | null>;
};

/**
 * The login page's animated backdrop, fixed behind the content: a soft accent glow, a faint grain
 * that hides colour banding, and a canvas "trellis" of drifting points (see `trellisNetwork.ts`).
 * Purely decorative, so it's hidden from screen readers and ignores the pointer.
 */
export function LoginBackground({ anchorRef }: LoginBackgroundProps) {
  const glowRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Keep the glow centred on the anchor. The background is fixed, so viewport coordinates are
  // what's needed: re-measure whenever the page or the anchor changes size (window resizes, fonts
  // loading, text reflowing) and on scroll. On narrow screens the stylesheet places the glow itself.
  useEffect(() => {
    const glow = glowRef.current;
    const anchor = anchorRef.current;
    if (!glow || !anchor) return;

    const place = () => {
      const box = anchor.getBoundingClientRect();
      glow.style.setProperty('--glow-x', `${box.left + box.width / 2}px`);
      glow.style.setProperty('--glow-y', `${box.top + box.height / 2}px`);
    };

    // Calls `place` straight away, then on every size change.
    const observer = new ResizeObserver(place);
    observer.observe(document.documentElement);
    observer.observe(anchor);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', place);
    };
  }, [anchorRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return canvas ? startTrellisNetwork(canvas) : undefined;
  }, []);

  return (
    <div className={styles['login-background']} aria-hidden="true">
      <div ref={glowRef} className={styles['login-background__glow']} />
      <div className={styles['login-background__grain']} />
      <canvas ref={canvasRef} className={styles['login-background__network']} />
    </div>
  );
}
