// The login page's "trellis": slowly drifting points, joined by faint lines when they're close.
// Every so often a pulse of light travels along a line, like a message moving through the org.
// Plain canvas 2D, no libraries.

/** Points closer than this (in CSS pixels) are joined by a line. */
const LINK_DISTANCE = 150;
const MAX_POINTS = 70;
/** One point per this many square pixels, up to MAX_POINTS. */
const AREA_PER_POINT = 16_000;
/** Largest drift speed on each axis, in pixels per millisecond (about 3.6 px/s). */
const MAX_SPEED = 0.0036;
/** Points that drift this far off screen come back in on the other side. */
const WRAP_MARGIN = 20;
const MAX_PULSES = 4;
/** On average, a new pulse starts every this many milliseconds (while under MAX_PULSES). */
const PULSE_INTERVAL_MS = 700;
const PULSE_DURATION_MS = 1800;
const PULSE_RADIUS = 10;
/** Sharper than this costs a lot of pixels for no visible gain. */
const MAX_PIXEL_RATIO = 2;
/** Longest frame step, so a slow frame doesn't make points jump. */
const MAX_FRAME_MS = 50;
/** The Graphite accent (`--accent`, #7c83ff) as RGB, for lines and pulse edges. */
const ACCENT_RGB = '124, 131, 255';

type Point = { x: number; y: number; vx: number; vy: number; radius: number; phase: number };
type Pulse = { from: Point; to: Point; progress: number };

const random = (min: number, max: number) => min + Math.random() * (max - min);

/** How many points suit a canvas of this size. */
function pointCount(width: number, height: number): number {
  return Math.round(Math.min(MAX_POINTS, (width * height) / AREA_PER_POINT));
}

/** Creates `count` points at random places on a canvas of this size. */
function createPoints(count: number, width: number, height: number): Point[] {
  return Array.from({ length: count }, () => ({
    x: random(0, width),
    y: random(0, height),
    vx: random(-MAX_SPEED, MAX_SPEED),
    vy: random(-MAX_SPEED, MAX_SPEED),
    radius: Math.random() < 0.15 ? 2.2 : 1.3,
    phase: random(0, Math.PI * 2),
  }));
}

/** Moves `value` back into [-margin, size + margin] by wrapping it to the other side. */
function wrap(value: number, size: number): number {
  if (value < -WRAP_MARGIN) return size + WRAP_MARGIN;
  if (value > size + WRAP_MARGIN) return -WRAP_MARGIN;
  return value;
}

/**
 * Starts the network animation on a canvas that fills its container.
 *
 * Draws a single still frame instead of animating when the user prefers reduced motion, pauses
 * while the tab is hidden, and redraws at the right size whenever the canvas changes size.
 *
 * @param canvas - The canvas to draw on, sized by CSS.
 * @returns A function that stops the animation and removes every listener.
 */
export function startTrellisNetwork(canvas: HTMLCanvasElement): () => void {
  const context = canvas.getContext('2d');
  if (!context) return () => undefined;
  // A const copy keeps the non-null type inside the functions below; TypeScript doesn't carry the
  // check above into closures for `context` itself.
  const ctx = context;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let width = 0;
  let height = 0;
  const points: Point[] = [];
  let pulses: Pulse[] = [];
  let frame = 0;
  let lastTime = 0;

  function spawnPulse() {
    // Try a few random pairs and use the first that's joined by a line.
    for (let attempt = 0; attempt < 20; attempt++) {
      const from = points[Math.floor(Math.random() * points.length)];
      const to = points[Math.floor(Math.random() * points.length)];
      if (from && to && from !== to && Math.hypot(from.x - to.x, from.y - to.y) < LINK_DISTANCE) {
        pulses.push({ from, to, progress: 0 });
        return;
      }
    }
  }

  function update(elapsed: number) {
    for (const point of points) {
      point.x = wrap(point.x + point.vx * elapsed, width);
      point.y = wrap(point.y + point.vy * elapsed, height);
      point.phase += elapsed * 0.0015; // twinkle
    }
    for (const pulse of pulses) pulse.progress += elapsed / PULSE_DURATION_MS;
    pulses = pulses.filter((pulse) => pulse.progress < 1);
    if (pulses.length < MAX_PULSES && Math.random() < elapsed / PULSE_INTERVAL_MS) spawnPulse();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);

    ctx.lineWidth = 1;
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i]!;
        const b = points[j]!;
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance >= LINK_DISTANCE) continue;
        ctx.strokeStyle = `rgba(${ACCENT_RGB}, ${0.26 * (1 - distance / LINK_DISTANCE)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    for (const point of points) {
      ctx.fillStyle = `rgba(190, 194, 255, ${0.35 + 0.25 * Math.sin(point.phase)})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, point.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const { from, to, progress } of pulses) {
      const x = from.x + (to.x - from.x) * progress;
      const y = from.y + (to.y - from.y) * progress;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, PULSE_RADIUS);
      glow.addColorStop(0, 'rgba(165, 170, 255, 0.9)');
      glow.addColorStop(1, `rgba(${ACCENT_RGB}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, PULSE_RADIUS, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function tick(time: number) {
    const elapsed = lastTime ? Math.min(time - lastTime, MAX_FRAME_MS) : 16;
    lastTime = time;
    update(elapsed);
    draw();
    frame = requestAnimationFrame(tick);
  }

  /** Runs the animation when allowed, otherwise shows one still frame. */
  function syncPlayback() {
    cancelAnimationFrame(frame);
    lastTime = 0;
    if (reducedMotion.matches || document.hidden) {
      pulses = [];
      draw();
    } else {
      frame = requestAnimationFrame(tick);
    }
  }

  /**
   * Matches the canvas to its displayed size. Existing points keep their place in proportion to
   * the new size (so a phone's address bar appearing doesn't reshuffle the background), and points
   * are only added or removed when the new size needs a different number of them.
   */
  function resize() {
    const newWidth = canvas.clientWidth;
    const newHeight = canvas.clientHeight;
    if (newWidth === width && newHeight === height) return;

    if (width > 0 && height > 0) {
      for (const point of points) {
        point.x *= newWidth / width;
        point.y *= newHeight / height;
      }
    }
    width = newWidth;
    height = newHeight;

    const count = pointCount(width, height);
    if (count > points.length) {
      points.push(...createPoints(count - points.length, width, height));
    } else if (count < points.length) {
      points.length = count;
      pulses = pulses.filter(({ from, to }) => points.includes(from) && points.includes(to));
    }

    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }

  resize();
  syncPlayback();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  document.addEventListener('visibilitychange', syncPlayback);
  reducedMotion.addEventListener('change', syncPlayback);

  return () => {
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', syncPlayback);
    reducedMotion.removeEventListener('change', syncPlayback);
  };
}
