import type { SceneFrame, SceneMode } from './homeScenes';

/**
 * Midnight Fireworks: the New Year's scene.
 *
 * A harbour at midnight. Rockets climb from behind a far skyline, break into
 * shells high over the water, and the water gives the light back. Registered
 * in homeScenes.ts as `fireworks`; it lives in its own file because it is a
 * small particle engine rather than a drawing.
 *
 * WHAT IS DRAWN, BACK TO FRONT
 *
 *   back   the sky wash and the fixed stars            (painted once)
 *   fx     every spark, on its own transparent layer   (cleared each frame)
 *   glow   fx shrunk twice and stretched back up, which is a blur: the bloom
 *   front  the skyline and the water                   (painted once)
 *   water  the glow layer flipped and rippled, in strips
 *
 * Sparks keep no pixels from the frame before. Each one drags three chained
 * followers behind it and its tail is drawn through them, so a trail is the
 * same at 30 and at 120 frames a second, a frozen frame can be composed by
 * stepping the simulation without drawing it, and there is no slowly fading
 * buffer to leave a ghost of every shell on the sky by the end of the night.
 *
 * WHY A SHELL LOOKS LIKE A SHELL
 *
 * A burst is a sphere, not a ring: its stars leave in evenly spaced
 * directions (a Fibonacci sphere, turned at random) and are projected flat,
 * which is what crowds them toward the rim and makes the front ones brighter.
 * They leave fast and are stopped by drag, not by a timer, then sink. Each
 * star is white-hot for an instant, holds its colour, and gutters out.
 *
 * LIGHT MODE
 *
 * Light cannot be added to a pale page, so light mode is a different
 * picture rather than a dimmer one: a champagne sky, and the fireworks drawn
 * in ink and gold foil, the way they are printed on an invitation.
 *
 * QUIET
 *
 * Bursts are small, soft and local; nothing lights the whole screen, and at
 * its busiest the show stays far below three flashes a second. On a page with
 * work in front of it (`lively` is false) it runs a gentler show at half the
 * frame rate. `still` paints one composed moment and stops.
 */

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const mulberry = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const x = clamp((v - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};

// ---------------------------------------------------------------------------
// Colour. `d` is the light a star gives off on the night sky; `l` is the ink
// that stands for it on the champagne one.
// ---------------------------------------------------------------------------

const TONES = [
  { d: '255,186,84', l: '170,112,6' }, //   0 gold
  { d: '255,224,170', l: '196,146,36' }, // 1 champagne
  { d: '208,222,255', l: '104,116,148' }, // 2 silver
  { d: '255,58,124', l: '226,20,79' }, //   3 electric pink
  { d: '84,146,255', l: '34,82,212' }, //   4 sapphire
  { d: '170,112,255', l: '118,54,226' }, // 5 violet
  { d: '72,226,214', l: '10,140,130' }, //  6 aqua
  { d: '255,104,66', l: '208,68,24' }, //   7 ember
  { d: '255,255,255', l: '150,104,10' }, // 8 white heat (deep gold as ink)
] as const;
const GOLD = 0, CHAMPAGNE = 1, SILVER = 2, PINK = 3, SAPPHIRE = 4, VIOLET = 5, AQUA = 6, EMBER = 7, WHITE = 8;

const spriteCache = new Map<string, HTMLCanvasElement>();

/** A star's head: a hot core in a halo of its colour (or a bead of ink). */
const headSprite = (tone: number, dark: boolean): HTMLCanvasElement => {
  const key = `${tone}|${dark}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const size = 48;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const r = size / 2;
    const rgb = dark ? TONES[tone].d : TONES[tone].l;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    if (dark) {
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.12, `rgba(${rgb},1)`);
      grd.addColorStop(0.3, `rgba(${rgb},.42)`);
      grd.addColorStop(0.62, `rgba(${rgb},.1)`);
      grd.addColorStop(1, `rgba(${rgb},0)`);
    } else {
      grd.addColorStop(0, `rgba(${rgb},1)`);
      grd.addColorStop(0.3, `rgba(${rgb},1)`);
      grd.addColorStop(0.4, `rgba(${rgb},.28)`);
      grd.addColorStop(0.72, `rgba(${rgb},.06)`);
      grd.addColorStop(1, `rgba(${rgb},0)`);
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  }
  spriteCache.set(key, c);
  return c;
};

/** The breath of light a shell gives the air around it as it breaks. */
const flashSprite = (tone: number, dark: boolean): HTMLCanvasElement => {
  const key = `f${tone}|${dark}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const size = 160;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const r = size / 2;
    const rgb = dark ? TONES[tone].d : TONES[tone].l;
    const peak = dark ? 0.5 : 0.3;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    // Eased all the way out, so the light has no rim where it stops.
    for (let i = 0; i <= 10; i++) grd.addColorStop(i / 10, `rgba(${rgb},${(peak * Math.pow(1 - i / 10, 2.6)).toFixed(4)})`);
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  }
  spriteCache.set(key, c);
  return c;
};

// ---------------------------------------------------------------------------
// The things that move.
// ---------------------------------------------------------------------------

interface Spark {
  x: number; y: number; vx: number; vy: number;
  /** Three followers chained behind the head; the tail is drawn through them. */
  ax: number; ay: number; bx: number; by: number; cx: number; cy: number;
  drag: number; grav: number;
  /** Seconds before gravity takes hold (the numerals hang, then melt). */
  hang: number;
  age: number; life: number;
  size: number; width: number;
  tone: number;
  /** Tone it turns to part-way through, or -1. */
  tone2: number; turn: number;
  /** Seconds it burns white before it takes its colour. */
  hot: number;
  /** How hard it flickers as it dies, 0 to 1; `strobe` flickers from the start. */
  twinkle: number; strobe: boolean; ph: number;
  /** Glitter shed per second, and the fraction of one owed. */
  shed: number; owed: number;
  /** Tail stiffness: how many times a second each follower closes on the one ahead. */
  tail: number;
  /** Seconds until it breaks into four (crossette), or 0. */
  split: number;
  crackle: boolean;
  /** 0.55 at the back of the shell, 1 at the front. */
  depth: number;
}

/** A fleck of glitter: shed by a willow, a palm or a climbing rocket. */
interface Dust { x: number; y: number; vx: number; vy: number; age: number; life: number; tone: number; ph: number; size: number }

interface Rocket {
  x0: number; y0: number; x1: number; y1: number;
  x: number; y: number; px: number; py: number;
  age: number; dur: number; ph: number; sway: number;
  owed: number;
  shell: Shell;
}

interface Flash { x: number; y: number; r: number; age: number; life: number; tone: number }

type Kind = 'peony' | 'chrysanthemum' | 'pistil' | 'willow' | 'ring' | 'palm' | 'crossette' | 'crackle' | 'strobe' | 'numerals';
interface Shell { kind: Kind; tone: number; tone2: number; scale: number }

// Trails are batched into a handful of strokes: by colour, by weight, by
// brightness. One path of a thousand segments is cheap; a thousand paths is not.
const LEVELS = 5;
const WEIGHTS = 3;
const BUCKETS = TONES.length * WEIGHTS * LEVELS;

export const createFireworks = (w: number, h: number, mode: SceneMode, rand: () => number): SceneFrame => {
  const { dark, floor = 0, ceiling = 0, lively = false } = mode;
  const seed = Math.floor(rand() * 2 ** 31);
  let prng = mulberry(seed);
  const R = () => prng();
  const rr = (a: number, b: number) => a + prng() * (b - a);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(prng() * list.length) % list.length];

  // --- Layout ---------------------------------------------------------------
  const foot = h - floor;
  const small = h < 260; // a preview tile in Settings
  // A tall phone has room for a deep harbour; a wide desktop has a page that
  // reaches nearly to the foot of it, so the water stays a band.
  const waterH = clamp(h * (small ? 0.2 : w > h ? 0.1 : lively ? 0.14 : 0.11), 14, 150);
  const horizon = foot - waterH;
  /** The radius of a full-size shell. Everything is measured against it. */
  const RAD = clamp(Math.min(w * 0.36, (horizon - ceiling) * 0.27), 16, 215);
  /** Line weights and head sizes, in step with the shell so a preview is a miniature, not a blob. */
  const u = clamp(RAD / 130, 0.34, 1.45);
  /** Half the width the year is written at. */
  const yearHalf = Math.min(w * 0.36, RAD * 1.3, 180);
  const skyTop = ceiling + RAD * 0.8 + 6;
  const skyLow = Math.max(skyTop + 4, ceiling + (horizon - ceiling) * 0.58);

  const S = Math.min(1.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const layer = (lw: number, lh: number, scale: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(lw * scale));
    c.height = Math.max(1, Math.round(lh * scale));
    const g = c.getContext('2d');
    if (g) g.setTransform(scale, 0, 0, scale, 0, 0);
    return { c, g };
  };
  const back = layer(w, h, S);
  const front = layer(w, h, S);
  const fx = layer(w, h, S);
  // The bloom: a third, then a ninth, of the size. Stretched back up they blur.
  const g1 = layer(w, h, 1 / 3);
  const g2 = layer(w, h, 1 / 9);

  // --- The sky and its stars (once) ------------------------------------------
  const twinklers: { x: number; y: number; r: number; ph: number; sp: number }[] = [];
  if (back.g) {
    const c = back.g;
    const sky = c.createLinearGradient(0, 0, 0, horizon);
    if (dark) {
      sky.addColorStop(0, 'rgba(5,7,22,.96)');
      sky.addColorStop(0.45, 'rgba(10,11,36,.95)');
      sky.addColorStop(0.8, 'rgba(26,17,54,.95)');
      sky.addColorStop(0.94, 'rgba(58,28,66,.95)');
      sky.addColorStop(1, 'rgba(96,48,70,.95)');
    } else {
      sky.addColorStop(0, 'rgba(250,247,241,.96)');
      sky.addColorStop(0.4, 'rgba(247,240,238,.96)');
      sky.addColorStop(0.78, 'rgba(249,232,226,.96)');
      sky.addColorStop(1, 'rgba(252,226,190,.96)');
    }
    c.fillStyle = sky;
    c.fillRect(0, 0, w, horizon + 1);

    // The town's own glow on the low air, warm against the cold above it.
    const haze = c.createRadialGradient(w / 2, horizon, 0, w / 2, horizon, Math.max(w * 0.75, 200));
    haze.addColorStop(0, dark ? 'rgba(255,170,110,.2)' : 'rgba(255,200,130,.26)');
    haze.addColorStop(0.45, dark ? 'rgba(226,60,120,.06)' : 'rgba(255,186,150,.1)');
    haze.addColorStop(1, 'rgba(0,0,0,0)');
    c.save();
    c.translate(0, horizon);
    c.scale(1, 0.36);
    c.translate(0, -horizon);
    c.fillStyle = haze;
    c.fillRect(0, horizon - w * 3, w, w * 3);
    c.restore();

    const n = Math.round(clamp((w * horizon) / 5200, 14, 240));
    for (let i = 0; i < n; i++) {
      const x = rand() * w;
      const yy = Math.pow(rand(), 1.5) * horizon * 0.9;
      const r = (0.4 + Math.pow(rand(), 3) * 1.1) * clamp(u * 1.15, 0.5, 1.15);
      const a = (0.25 + rand() * 0.6) * (1 - (yy / horizon) * 0.6);
      if (dark) {
        c.fillStyle = `rgba(${rand() < 0.25 ? '255,226,190' : '214,224,255'},${a})`;
      } else {
        // On the pale sky a star is a fleck of gold leaf.
        c.fillStyle = `rgba(190,140,40,${a * 0.5})`;
      }
      c.beginPath();
      c.arc(x, yy, r, 0, TAU);
      c.fill();
      if (r > 0.95 * clamp(u * 1.15, 0.5, 1.15) && twinklers.length < 28) twinklers.push({ x, y: yy, r, ph: rand() * TAU, sp: 0.5 + rand() * 1.2 });
    }
  }

  // --- The skyline and the water (once) --------------------------------------
  const windows: { x: number; y: number; s: number; ph: number; sp: number }[] = [];
  /** The red lamps on the tallest masts. */
  const beacons: { x: number; y: number; ph: number }[] = [];
  if (front.g) {
    const c = front.g;
    // Low on purpose: the front door's last line of text sits just above it.
    const maxH = clamp((horizon - ceiling) * (small ? 0.1 : 0.06), 6, 52);
    const bu = clamp(maxH / 46, 0.2, 1.3);
    // Two downtowns and the low town between them.
    const c1 = w * (0.18 + rand() * 0.16), c2 = w * (0.62 + rand() * 0.2);
    const spread = Math.max(w * 0.13, 60 * bu);
    const massing = (x: number) =>
      0.2 + 0.8 * Math.max(Math.exp(-(((x - c1) / spread) ** 2)), 0.78 * Math.exp(-(((x - c2) / (spread * 0.8)) ** 2)));

    const row = (far: boolean) => {
      const col = dark ? (far ? '#191a36' : '#07070f') : far ? '#c3c5dc' : '#878db1';
      let x = -8;
      while (x < w + 8) {
        const bw = (far ? 9 + rand() * 16 : 11 + rand() * 20) * bu;
        const bh = Math.max(2, maxH * massing(x + bw / 2) * (0.5 + rand() * 0.5) * (far ? 1.12 : 0.86));
        const top = horizon - bh;
        c.fillStyle = col;
        c.fillRect(x, top, bw + 0.6, bh + 1);
        const crown = rand();
        if (crown < 0.22 && bh > maxH * 0.42) {
          // A setback and a mast.
          c.fillRect(x + bw * 0.25, top - bh * 0.14, bw * 0.5, bh * 0.14 + 1);
          c.fillRect(x + bw * 0.5 - 0.5 * bu, top - bh * 0.42, Math.max(0.7, bu), bh * 0.3);
          if (!far && bu > 0.45 && bh > maxH * 0.6 && beacons.length < 4) beacons.push({ x: x + bw * 0.5, y: top - bh * 0.42, ph: rand() * TAU });
        } else if (crown < 0.36) {
          c.beginPath();
          c.moveTo(x, top + 0.5);
          c.lineTo(x + bw * 0.5, top - bw * 0.42);
          c.lineTo(x + bw, top + 0.5);
          c.closePath();
          c.fill();
        } else if (crown < 0.5) {
          c.fillRect(x + bw * 0.15, top - 2.2 * bu, bw * 0.3, 2.2 * bu + 1);
        }
        if (!far && bu > 0.45) {
          const step = 3.6 * bu, ws = Math.max(0.8, 1.15 * bu);
          for (let wy = top + 2.6 * bu; wy < horizon - 2 * bu; wy += step) {
            for (let wx = x + 1.8 * bu; wx < x + bw - 1.6 * bu; wx += step) {
              if (rand() < 0.3) {
                c.fillStyle = dark ? `rgba(255,${200 + Math.floor(rand() * 40)},140,${0.45 + rand() * 0.5})` : `rgba(255,236,186,${0.6 + rand() * 0.4})`;
                c.fillRect(wx, wy, ws, ws);
                if (rand() < 0.07) windows.push({ x: wx, y: wy, s: ws, ph: rand() * TAU, sp: 0.3 + rand() * 0.7 });
              }
            }
          }
          c.fillStyle = col;
        }
        x += bw + (rand() < 0.14 ? rand() * 5 * bu : 0);
      }
    };
    row(true);
    row(false);

    // The water. A mirror of the sky, a shade deeper.
    const water = c.createLinearGradient(0, horizon, 0, foot);
    if (dark) {
      water.addColorStop(0, 'rgba(40,22,52,.98)');
      water.addColorStop(0.18, 'rgba(15,12,36,.98)');
      water.addColorStop(1, 'rgba(4,5,15,.98)');
    } else {
      water.addColorStop(0, 'rgba(246,220,196,.98)');
      water.addColorStop(0.22, 'rgba(238,228,232,.98)');
      water.addColorStop(1, 'rgba(240,238,240,.98)');
    }
    c.fillStyle = water;
    c.fillRect(0, horizon, w, h - horizon);

    // The skyline again, upside down and half remembered, with the window
    // lights drawn out into streaks on the ripples.
    c.save();
    c.beginPath();
    c.rect(0, horizon, w, waterH);
    c.clip();
    c.globalAlpha = dark ? 0.55 : 0.3;
    c.fillStyle = dark ? '#05050c' : '#9da2c2';
    c.fillRect(0, horizon, w, Math.max(1.5, maxH * 0.22));
    c.globalAlpha = 1;
    const streaks = Math.round(clamp(w / 22, 5, 70));
    for (let i = 0; i < streaks; i++) {
      const x = rand() * w;
      const len = waterH * (0.18 + rand() * 0.5) * massing(x);
      const grd = c.createLinearGradient(0, horizon, 0, horizon + len);
      const tint = dark ? (rand() < 0.2 ? '255,120,170' : '255,206,140') : rand() < 0.2 ? '226,60,110' : '214,160,50';
      grd.addColorStop(0, `rgba(${tint},${dark ? 0.3 : 0.26})`);
      grd.addColorStop(1, `rgba(${tint},0)`);
      c.fillStyle = grd;
      c.fillRect(x, horizon, Math.max(0.8, (0.8 + rand() * 1.6) * bu), len);
    }
    c.restore();

    // The waterline: one bright thread where the town meets the harbour.
    c.fillStyle = dark ? 'rgba(255,200,150,.22)' : 'rgba(190,140,60,.3)';
    c.fillRect(0, horizon - 0.5, w, 1);
  }

  // --- State -----------------------------------------------------------------
  let sparks: Spark[] = [];
  let dust: Dust[] = [];
  let rockets: Rocket[] = [];
  let flashes: Flash[] = [];
  /** 0.45 to 1. Falls if the device cannot keep up; every count is scaled by it. */
  let quality = 1;
  let slow = 0;
  const cap = () => Math.round((lively ? 1500 : 1000) * quality);
  const dustCap = () => Math.round((lively ? 2200 : 1300) * quality);

  const buckets: number[][] = Array.from({ length: BUCKETS }, () => []);

  const spark = (x: number, y: number, vx: number, vy: number, tone: number, life: number): Spark => ({
    x, y, vx, vy, ax: x, ay: y, bx: x, by: y, cx: x, cy: y,
    drag: 2.1, grav: 36 * u, hang: 0, age: 0, life,
    size: 1.5 * u, width: 0, tone, tone2: -1, turn: 0.5, hot: 0.1,
    twinkle: 0, strobe: false, ph: R() * TAU, shed: 0, owed: 0, tail: 17, split: 0, crackle: false, depth: 1,
  });

  /** `n` directions spread evenly over a sphere, turned at random, flattened. */
  const sphere = (n: number, each: (dx: number, dy: number, dz: number) => void) => {
    const yaw = R() * TAU, pitch = rr(-0.6, 0.6), off = R() * TAU;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    for (let i = 0; i < n; i++) {
      const z0 = 1 - (2 * (i + 0.5)) / n;
      const r0 = Math.sqrt(1 - z0 * z0);
      const a = i * GOLDEN + off;
      const x0 = Math.cos(a) * r0, y0 = Math.sin(a) * r0;
      const x1 = x0 * cy + z0 * sy, z1 = -x0 * sy + z0 * cy;
      const y2 = y0 * cp - z1 * sp, z2 = y0 * sp + z1 * cp;
      each(x1, y2, z2);
    }
  };

  const flash = (x: number, y: number, r: number, tone: number, life = 0.42) => {
    flashes.push({ x, y, r, age: 0, life, tone });
  };

  // The year the fireworks are for: from July on, that is next year.
  const now = new Date();
  const YEAR = String(now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0));
  let glyphs: { x: number; y: number }[] | null = null;
  /** Points inside the year's digits, set in the brand's headline face. */
  const numerals = () => {
    if (glyphs) return glyphs;
    glyphs = [];
    const c = document.createElement('canvas');
    c.width = 300;
    c.height = 96;
    const g = c.getContext('2d');
    if (!g || typeof g.getImageData !== 'function') return glyphs;
    let face = 'system-ui, -apple-system, "Segoe UI", sans-serif';
    try {
      if (document.fonts && document.fonts.check('italic 800 64px Kanit')) face = `Kanit, ${face}`;
    } catch { /* an old browser: the system face will do */ }
    g.font = `italic 800 64px ${face}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(YEAR, 150, 50);
    const data = g.getImageData(0, 0, 300, 96).data;
    let area = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) area++;
    if (!area) return glyphs;
    const want = clamp(Math.round(300 * quality * clamp(u * 1.1, 0.5, 1.1)), 90, 330);
    const step = Math.max(1.6, Math.sqrt(area / want));
    let minX = 300, maxX = 0;
    const pts: { x: number; y: number }[] = [];
    let rowI = 0;
    for (let y = 0; y < 96; y += step * 0.87, rowI++) {
      for (let x = rowI % 2 ? step / 2 : 0; x < 300; x += step) {
        if (data[(Math.floor(y) * 300 + Math.floor(x)) * 4 + 3] > 128) {
          pts.push({ x, y });
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    const half = Math.max(1, (maxX - minX) / 2), mid = (minX + maxX) / 2;
    glyphs = pts.map(p => ({ x: (p.x - mid) / half, y: (p.y - 50) / half }));
    return glyphs;
  };

  const burst = (x: number, y: number, shell: Shell) => {
    const rad = RAD * shell.scale;
    // Fewer stars for a small shell, more for a big one, never more than the
    // device has shown it can carry.
    const many = (n: number) => Math.max(6, Math.round(n * quality * clamp(0.45 + shell.scale * 0.55, 0.5, 1.2) * clamp(u * 1.25, 0.42, 1.15)));
    const room = cap() - sparks.length;
    if (room < 40) return;
    const { kind, tone, tone2 } = shell;
    const add = (s: Spark) => { sparks.push(s); return s; };

    switch (kind) {
      case 'peony':
      case 'chrysanthemum':
      case 'pistil':
      case 'crackle': {
        const drag = 2.15;
        sphere(many(kind === 'chrysanthemum' ? 104 : 124), (dx, dy, dz) => {
          const v = rad * drag * rr(0.965, 1.035);
          const s = add(spark(x, y, dx * v, dy * v, tone, rr(1.55, 2.05) * (kind === 'chrysanthemum' ? 1.18 : 1)));
          s.drag = drag;
          s.depth = 0.72 + 0.28 * dz;
          if (kind === 'chrysanthemum') { s.tail = 9; s.shed = 7; s.twinkle = 0.5; }
          if (kind === 'crackle') { s.crackle = true; s.life *= 0.82; }
          if (tone2 >= 0 && kind !== 'pistil') { s.tone2 = tone2; s.turn = rr(0.4, 0.5); }
        });
        if (kind === 'pistil') {
          sphere(many(46), (dx, dy, dz) => {
            const v = rad * 0.42 * drag * rr(0.95, 1.05);
            const s = add(spark(x, y, dx * v, dy * v, tone2 >= 0 ? tone2 : CHAMPAGNE, rr(1.3, 1.7)));
            s.drag = drag;
            s.depth = 0.75 + 0.25 * dz;
            s.hot = 0.3;
            s.size = 1.7 * u;
          });
        }
        flash(x, y, rad * 1.9, tone);
        break;
      }
      case 'willow': {
        // Kamuro: gold that hangs in the air and comes down like hair.
        const drag = 1.32;
        sphere(many(84), (dx, dy, dz) => {
          const v = rad * 1.02 * drag * rr(0.9, 1.06);
          const s = add(spark(x, y, dx * v, dy * v, tone, rr(3.3, 4.5)));
          s.drag = drag;
          s.grav = 58 * u;
          s.depth = 0.7 + 0.3 * dz;
          s.shed = 34;
          s.tail = 7;
          s.twinkle = 0.75;
          s.hot = 0.22;
          s.tone2 = tone2;
          s.turn = 0.55;
        });
        flash(x, y, rad * 2.1, tone, 0.5);
        break;
      }
      case 'ring': {
        // A ring is a circle seen from the side: turn it and it is an ellipse.
        const drag = 2.3;
        const tilt = rr(0.25, 0.95), spin = R() * TAU;
        const n = many(46);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          const ex = Math.cos(a), ey = Math.sin(a) * Math.cos(tilt * 1.35);
          const v = rad * drag;
          const s = add(spark(x, y, (ex * Math.cos(spin) - ey * Math.sin(spin)) * v, (ex * Math.sin(spin) + ey * Math.cos(spin)) * v, tone, rr(1.7, 2)));
          s.drag = drag;
          s.size = 1.75 * u;
          s.depth = 0.8 + 0.2 * Math.sin(a);
        }
        sphere(many(34), (dx, dy, dz) => {
          const v = rad * 0.3 * drag * rr(0.9, 1.1);
          const s = add(spark(x, y, dx * v, dy * v, tone2 >= 0 ? tone2 : CHAMPAGNE, rr(1.1, 1.5)));
          s.drag = drag;
          s.depth = 0.75 + 0.25 * dz;
          s.twinkle = 0.6;
        });
        flash(x, y, rad * 1.6, tone);
        break;
      }
      case 'palm': {
        // A few heavy fronds, each trailing a thick tail of glitter.
        const drag = 1.55;
        const n = Math.max(7, Math.round(11 * clamp(quality * 1.2, 0.7, 1)));
        const off = R() * TAU;
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * TAU + rr(-0.12, 0.12);
          const lift = rr(0.72, 1.05);
          const v = rad * 0.95 * drag * lift;
          const s = add(spark(x, y, Math.cos(a) * v, Math.sin(a) * v * 0.92 - rad * 0.25, tone, rr(2.3, 2.9)));
          s.drag = drag;
          s.grav = 66 * u;
          s.size = 2.5 * u;
          s.width = 2;
          s.shed = 46;
          s.tail = 7;
          s.hot = 0.35;
          s.tone2 = tone2;
          s.turn = 0.6;
        }
        flash(x, y, rad * 1.5, tone);
        break;
      }
      case 'crossette': {
        // Each star flies out, then breaks into a cross of four.
        const drag = 1.7;
        const n = Math.max(8, Math.round(14 * clamp(quality * 1.2, 0.7, 1)));
        const off = R() * TAU;
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * TAU;
          const v = rad * 0.72 * drag * rr(0.92, 1.08);
          const s = add(spark(x, y, Math.cos(a) * v, Math.sin(a) * v, tone, 3));
          s.drag = drag;
          s.size = 2.1 * u;
          s.width = 1;
          s.split = rr(0.62, 0.74);
          s.hot = 0.6;
          s.tone2 = tone2;
        }
        flash(x, y, rad * 1.3, tone);
        break;
      }
      case 'strobe': {
        // Time rain: silver that hangs and glitters, each star on its own clock.
        const drag = 2.7;
        sphere(many(96), (dx, dy, dz) => {
          const v = rad * 0.94 * drag * rr(0.55, 1.05);
          const s = add(spark(x, y, dx * v, dy * v, tone, rr(2.4, 3.6)));
          s.drag = drag;
          s.grav = 17 * u;
          s.depth = 0.75 + 0.25 * dz;
          s.strobe = true;
          s.twinkle = 1;
          s.tail = 60;
          s.size = 1.6 * u;
        });
        flash(x, y, rad * 1.6, tone);
        break;
      }
      case 'numerals': {
        // The year, written in gold: every star is sent exactly as far as its
        // place in a digit, and drag does the rest.
        const pts = numerals();
        if (!pts.length) { burst(x, y, { ...shell, kind: 'willow' }); return; }
        const drag = 4.2;
        const half = yearHalf;
        for (const p of pts) {
          if (sparks.length >= cap() + 340) break;
          const tx = p.x * half, ty = p.y * half;
          const s = add(spark(x, y, tx * drag, ty * drag, R() < 0.12 ? CHAMPAGNE : tone, rr(3.5, 4.3)));
          s.drag = drag;
          s.grav = 26 * u;
          s.hang = rr(2.1, 2.5);
          s.size = 1.55 * u;
          s.tail = 40;
          s.twinkle = 0.85;
          s.hot = 0.5;
          s.depth = rr(0.8, 1);
        }
        flash(x, y, half * 1.5, tone, 0.6);
        break;
      }
    }
  };

  const launch = (x1: number, y1: number, shell: Shell, from?: number, quick = false) => {
    if (rockets.length > 14) return;
    // Most of a shell should open on the screen, not past the edge of it.
    const edge = Math.min(w * 0.5, RAD * shell.scale * 0.72);
    x1 = clamp(x1, edge, w - edge);
    const x0 = from ?? x1 + rr(-0.12, 0.12) * w * 0.4;
    const y0 = horizon - 1;
    const dur = (quick ? 0.62 : rr(1.05, 1.5)) * clamp(0.6 + ((y0 - y1) / Math.max(1, horizon)) * 0.7, 0.6, 1.15);
    rockets.push({ x0, y0, x1, y1, x: x0, y: y0, px: x0, py: y0, age: 0, dur, ph: R() * TAU, sway: rr(0.6, 1.6) * u, owed: 0, shell });
  };

  // --- The show ---------------------------------------------------------------
  const JEWELS = [PINK, SAPPHIRE, VIOLET, AQUA, EMBER] as const;
  /** Gold and silver carry the night; a jewel colour is the exception that makes them read as gold. */
  const design = (big = false): Shell => {
    const roll = R();
    const scale = big ? rr(1.02, 1.18) : rr(0.66, 1.04);
    if (roll < 0.17) return { kind: 'willow', tone: GOLD, tone2: R() < 0.3 ? EMBER : -1, scale: scale * 1.08 };
    if (roll < 0.33) return { kind: 'peony', tone: pick(JEWELS), tone2: R() < 0.45 ? pick([GOLD, SILVER, CHAMPAGNE]) : -1, scale };
    if (roll < 0.46) return { kind: 'pistil', tone: pick([SAPPHIRE, VIOLET, PINK, AQUA]), tone2: pick([GOLD, CHAMPAGNE, SILVER]), scale };
    if (roll < 0.58) return { kind: 'chrysanthemum', tone: pick([GOLD, CHAMPAGNE, SILVER]), tone2: R() < 0.4 ? pick(JEWELS) : -1, scale };
    if (roll < 0.67) return { kind: 'ring', tone: pick([PINK, AQUA, SAPPHIRE, GOLD]), tone2: pick([CHAMPAGNE, SILVER]), scale: scale * 0.92 };
    if (roll < 0.76) return { kind: 'palm', tone: GOLD, tone2: pick([EMBER, -1]), scale };
    if (roll < 0.84) return { kind: 'crossette', tone: pick([SILVER, CHAMPAGNE, AQUA]), tone2: -1, scale };
    if (roll < 0.92) return { kind: 'strobe', tone: pick([SILVER, CHAMPAGNE]), tone2: -1, scale };
    return { kind: 'crackle', tone: pick([GOLD, PINK, VIOLET]), tone2: SILVER, scale };
  };

  /** Somewhere in the sky that is not where the last one went. */
  let lastSlot = -1;
  const place = () => {
    const slots = w < 520 ? 3 : 5;
    let slot = Math.floor(R() * slots);
    if (slot === lastSlot) slot = (slot + 1 + Math.floor(R() * (slots - 1))) % slots;
    lastSlot = slot;
    const x = w * (0.1 + ((slot + rr(0.2, 0.8)) / slots) * 0.8);
    return { x, y: rr(skyTop, skyLow) };
  };

  /** Where the year is written: high and centred, clear of the logo below it. */
  const yearSpot = () => ({ x: w / 2, y: ceiling + clamp((horizon - ceiling) * 0.125, yearHalf * 0.36 + 14, yearHalf * 0.36 + 50) });

  type Cue = { at: number; run: () => void };
  let cues: Cue[] = [];
  const cue = (at: number, run: () => void) => { cues.push({ at, run }); cues.sort((a, b) => a.at - b.at); };
  let clock = 0;
  let nextShell = 0;
  let nextFinale = 0;

  const finale = (at: number, withYear: boolean) => {
    // A fan from one side to the other, then the gold.
    const n = w < 520 ? 5 : 7;
    const dir = R() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      const x = w * (0.5 + dir * (f - 0.5) * 0.84);
      const y = skyTop + (skyLow - skyTop) * (0.25 + 0.5 * Math.abs(f - 0.5) * 2) * rr(0.8, 1.1);
      const kinds: Kind[] = ['peony', 'pistil', 'chrysanthemum', 'ring'];
      cue(at + i * 0.26, () => launch(x, y, { kind: pick(kinds), tone: pick([GOLD, SILVER, PINK, SAPPHIRE, CHAMPAGNE, VIOLET]), tone2: pick([GOLD, SILVER, -1]), scale: rr(0.62, 0.85) }, w * (0.5 + dir * (f - 0.5) * 0.6), true));
    }
    const after = at + n * 0.26 + 0.5;
    if (withYear) {
      const spot = yearSpot();
      cue(after, () => launch(spot.x, spot.y, { kind: 'numerals', tone: GOLD, tone2: -1, scale: 1 }, w / 2));
      cue(after + 1.0, () => launch(w * 0.2, skyTop + (skyLow - skyTop) * 0.75, { kind: 'willow', tone: GOLD, tone2: -1, scale: 0.95 }));
      cue(after + 1.15, () => launch(w * 0.8, skyTop + (skyLow - skyTop) * 0.75, { kind: 'willow', tone: GOLD, tone2: -1, scale: 0.95 }));
      return after + 5.2;
    }
    cue(after, () => launch(w / 2, skyTop + (skyLow - skyTop) * 0.3, { kind: 'willow', tone: GOLD, tone2: EMBER, scale: 1.2 }, w / 2));
    return after + 4;
  };

  const opening = () => {
    cues = [];
    clock = 0;
    if (lively) {
      // Nobody stays on a front door for long: the first thing it does is its best.
      cue(0.05, () => launch(w * 0.5, skyTop + (skyLow - skyTop) * 0.35, { kind: 'willow', tone: GOLD, tone2: -1, scale: 1.12 }, w * 0.5, true));
      cue(0.45, () => launch(w * 0.2, skyTop + (skyLow - skyTop) * 0.6, { kind: 'pistil', tone: SAPPHIRE, tone2: CHAMPAGNE, scale: 0.8 }, w * 0.26, true));
      cue(0.7, () => launch(w * 0.8, skyTop + (skyLow - skyTop) * 0.55, { kind: 'peony', tone: PINK, tone2: SILVER, scale: 0.8 }, w * 0.74, true));
      const spot = yearSpot();
      cue(2.6, () => launch(spot.x, spot.y, { kind: 'numerals', tone: GOLD, tone2: -1, scale: 1 }, w / 2));
      nextShell = 3.6;
      nextFinale = rr(30, 36);
    } else {
      cue(0.3, () => { const p = place(); launch(p.x, p.y, design(true)); });
      nextShell = rr(1.6, 2.6);
      nextFinale = rr(50, 70);
    }
  };
  opening();

  const direct = (dt: number) => {
    clock += dt;
    while (cues.length && cues[0].at <= clock) cues.shift()!.run();
    if (clock >= nextFinale) {
      const done = finale(clock + 0.4, lively);
      nextShell = done;
      nextFinale = done + (lively ? rr(26, 34) : rr(55, 80));
      return;
    }
    if (clock >= nextShell) {
      const busy = sparks.length > cap() * 0.72;
      if (!busy) {
        const p = place();
        launch(p.x, p.y, design(R() < 0.22));
        // Now and then two go up together, mirrored.
        if (lively && R() < 0.2) launch(w - p.x, p.y * rr(0.9, 1.15), design());
      }
      nextShell = clock + (lively ? rr(0.75, 1.7) : rr(2.3, 4.4));
    }
  };

  // --- Simulation -------------------------------------------------------------
  const shedDust = (x: number, y: number, vx: number, vy: number, tone: number, life: number, size: number) => {
    if (dust.length >= dustCap()) return;
    dust.push({ x, y, vx, vy, age: 0, life, tone, ph: R() * TAU, size });
  };

  const step = (dt: number) => {
    direct(dt);

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.age += dt;
      const p = clamp(r.age / r.dur, 0, 1);
      // Leaves fast and runs out of climb exactly where it breaks.
      const e = 1 - Math.pow(1 - p, 2.3);
      r.px = r.x;
      r.py = r.y;
      r.x = r.x0 + (r.x1 - r.x0) * e + Math.sin(r.age * 11 + r.ph) * r.sway * (1 - p);
      r.y = r.y0 + (r.y1 - r.y0) * e;
      r.owed += dt * 70 * quality * (1 - p * 0.5);
      while (r.owed >= 1) {
        r.owed -= 1;
        const f = R();
        shedDust(r.px + (r.x - r.px) * f + rr(-1, 1) * u, r.py + (r.y - r.py) * f, rr(-9, 9) * u, rr(4, 26) * u, R() < 0.25 ? CHAMPAGNE : GOLD, rr(0.3, 0.75), rr(0.7, 1.3) * u);
      }
      if (p >= 1) {
        rockets[i] = rockets[rockets.length - 1];
        rockets.pop();
        burst(r.x1, r.y1, r.shell);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.age += dt;
      const k = Math.exp(-s.drag * dt);
      s.vx *= k;
      s.vy *= k;
      if (s.age > s.hang) s.vy += s.grav * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const f = 1 - Math.exp(-s.tail * dt);
      s.ax += (s.x - s.ax) * f;
      s.ay += (s.y - s.ay) * f;
      s.bx += (s.ax - s.bx) * f;
      s.by += (s.ay - s.by) * f;
      s.cx += (s.bx - s.cx) * f;
      s.cy += (s.by - s.cy) * f;

      if (s.shed) {
        s.owed += dt * s.shed * quality * (1 - 0.6 * (s.age / s.life));
        while (s.owed >= 1) {
          s.owed -= 1;
          shedDust(s.x + rr(-1, 1) * u, s.y + rr(-1, 1) * u, s.vx * 0.12 + rr(-5, 5) * u, s.vy * 0.12 + rr(2, 12) * u, R() < 0.3 ? CHAMPAGNE : s.tone, rr(0.6, 1.5), rr(0.55, 1.1) * u);
        }
      }

      if (s.split && s.age >= s.split) {
        const base = Math.atan2(s.vy, s.vx) + Math.PI / 4;
        const v = RAD * 0.5;
        for (let j = 0; j < 4; j++) {
          const a = base + (j * TAU) / 4;
          const c = spark(s.x, s.y, s.vx * 0.3 + Math.cos(a) * v, s.vy * 0.3 + Math.sin(a) * v, s.tone2 >= 0 ? s.tone2 : s.tone, rr(0.8, 1.05));
          c.drag = 2.6;
          c.size = 1.5 * u;
          c.hot = 0.2;
          c.twinkle = 0.4;
          sparks.push(c);
        }
        flash(s.x, s.y, RAD * 0.22, s.tone, 0.2);
        s.age = s.life;
      }

      if (s.age >= s.life) {
        if (s.crackle && s.y < horizon) {
          // A dragon's egg: it ends in a snap of white.
          for (let j = 0; j < 3; j++) {
            const a = R() * TAU, v = rr(30, 80) * u;
            const c = spark(s.x, s.y, Math.cos(a) * v, Math.sin(a) * v, s.tone2 >= 0 ? s.tone2 : WHITE, rr(0.16, 0.34));
            c.drag = 5;
            c.size = 1.2 * u;
            c.tail = 50;
            c.hot = 0.3;
            sparks.push(c);
          }
        }
        sparks[i] = sparks[sparks.length - 1];
        sparks.pop();
      }
    }

    for (let i = dust.length - 1; i >= 0; i--) {
      const d = dust[i];
      d.age += dt;
      const k = Math.exp(-2.4 * dt);
      d.vx *= k;
      d.vy = d.vy * k + 30 * u * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.age >= d.life) {
        dust[i] = dust[dust.length - 1];
        dust.pop();
      }
    }

    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt;
      if (flashes[i].age >= flashes[i].life) {
        flashes[i] = flashes[flashes.length - 1];
        flashes.pop();
      }
    }
  };

  // --- Drawing ----------------------------------------------------------------
  const tones = TONES.map(t => (dark ? t.d : t.l));
  const heads = TONES.map((_, i) => headSprite(i, dark));
  const white = headSprite(WHITE, true);

  /** Everything that burns, onto its own layer. */
  const drawFx = (t: number) => {
    const c = fx.g;
    if (!c) return;
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, w, h);
    // Light adds up; ink does not.
    c.globalCompositeOperation = dark ? 'lighter' : 'source-over';

    for (const f of flashes) {
      const a = Math.pow(1 - f.age / f.life, 2);
      c.globalAlpha = a * (dark ? 0.85 : 0.7);
      const r = f.r * (0.75 + 0.25 * (f.age / f.life));
      c.drawImage(flashSprite(f.tone, dark), f.x - r, f.y - r, r * 2, r * 2);
    }

    // Trails: sort every segment into its bucket, then stroke each bucket once.
    for (const b of buckets) b.length = 0;
    const seg = (tone: number, weight: number, alpha: number, x0: number, y0: number, x1: number, y1: number) => {
      const level = Math.min(LEVELS - 1, Math.floor(alpha * LEVELS));
      if (alpha <= 0.02) return;
      buckets[(tone * WEIGHTS + weight) * LEVELS + level].push(x0, y0, x1, y1);
    };

    c.lineCap = 'round';
    for (const s of sparks) {
      const p = s.age / s.life;
      let a = (1 - smooth(0.62, 1, p)) * s.depth;
      if (s.twinkle) {
        const from = s.strobe ? 0.08 : 0.5;
        if (p > from) {
          const flick = 0.5 + 0.5 * Math.sin(t * (s.strobe ? 21 : 27) + s.ph * 7);
          const gate = flick > 0.45 ? 1 : 0.12;
          a *= 1 - s.twinkle * smooth(from, from + 0.2, p) * (1 - gate);
        }
      }
      if (a <= 0.02) continue;
      const tone = s.tone2 >= 0 && p > s.turn ? s.tone2 : s.tone;
      const wgt = s.width;
      seg(tone, wgt, a, s.x, s.y, s.ax, s.ay);
      seg(tone, wgt, a * 0.55, s.ax, s.ay, s.bx, s.by);
      seg(tone, wgt, a * 0.24, s.bx, s.by, s.cx, s.cy);
    }
    for (const r of rockets) {
      seg(CHAMPAGNE, 0, 0.9, r.x, r.y, r.px + (r.px - r.x) * 2.5, r.py + (r.py - r.y) * 2.5);
    }
    const widths = [1.25 * u, 1.9 * u, 2.9 * u];
    for (let tone = 0; tone < TONES.length; tone++) {
      for (let wgt = 0; wgt < WEIGHTS; wgt++) {
        for (let level = 0; level < LEVELS; level++) {
          const b = buckets[(tone * WEIGHTS + wgt) * LEVELS + level];
          if (!b.length) continue;
          c.globalAlpha = dark ? ((level + 0.6) / LEVELS) * 0.9 : Math.min(1, (level + 1.2) / LEVELS);
          c.strokeStyle = `rgb(${tones[tone]})`;
          c.lineWidth = widths[wgt] * (0.62 + (0.38 * (level + 1)) / LEVELS);
          c.beginPath();
          for (let i = 0; i < b.length; i += 4) {
            c.moveTo(b[i], b[i + 1]);
            c.lineTo(b[i + 2], b[i + 3]);
          }
          c.stroke();
        }
      }
    }

    // Heads.
    for (const s of sparks) {
      const p = s.age / s.life;
      let a = (1 - smooth(0.62, 1, p)) * s.depth;
      let pop = 1;
      if (s.twinkle) {
        const from = s.strobe ? 0.08 : 0.5;
        if (p > from) {
          const flick = 0.5 + 0.5 * Math.sin(t * (s.strobe ? 21 : 27) + s.ph * 7);
          const gate = flick > 0.45 ? 1 : 0.12;
          a *= 1 - s.twinkle * smooth(from, from + 0.2, p) * (1 - gate);
          // A glitter star flares as it catches: bigger for the instant it is lit.
          if (gate === 1) pop = 1 + 0.5 * s.twinkle * smooth(from, from + 0.2, p);
        }
      }
      if (a <= 0.02) continue;
      const tone = s.tone2 >= 0 && p > s.turn ? s.tone2 : s.tone;
      const r = s.size * 2.7 * pop * (dark ? 1 : 0.9);
      c.globalAlpha = Math.min(1, a);
      c.drawImage(heads[tone], s.x - r, s.y - r, r * 2, r * 2);
      if (dark && s.age < s.hot) {
        c.globalAlpha = (1 - s.age / s.hot) * 0.9;
        const hr = r * 1.25;
        c.drawImage(white, s.x - hr, s.y - hr, hr * 2, hr * 2);
      }
    }
    for (const r of rockets) {
      const rad = 4.4 * u;
      c.globalAlpha = 1;
      c.drawImage(heads[CHAMPAGNE], r.x - rad, r.y - rad, rad * 2, rad * 2);
    }

    // Glitter: every fleck flickers on its own clock.
    for (const d of dust) {
      const p = d.age / d.life;
      const flick = Math.sin(t * 31 + d.ph * 9) > -0.15 ? 1 : 0.2;
      const a = (1 - p * p) * flick;
      if (a <= 0.03) continue;
      const r = d.size * (dark ? 2.3 : 1.9);
      c.globalAlpha = a * (dark ? 0.9 : 0.8);
      c.drawImage(heads[d.tone], d.x - r, d.y - r, r * 2, r * 2);
    }
    c.globalAlpha = 1;
  };

  /** Lay the layers down on the page's canvas. */
  const compose = (ctx: CanvasRenderingContext2D, t: number, moving: boolean) => {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(back.c, 0, 0, w, h);

    if (moving) {
      for (const s of twinklers) {
        const a = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
        ctx.globalAlpha = a * (dark ? 0.8 : 0.5);
        ctx.fillStyle = dark ? '#ffffff' : '#b8860b';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (0.9 + a * 0.5), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    const lit = sparks.length + dust.length + rockets.length + flashes.length > 0;
    const bloom = lit && quality > 0.5 && !!g1.g && !!g2.g;
    if (bloom) {
      g1.g!.clearRect(0, 0, w, h);
      g1.g!.drawImage(fx.c, 0, 0, w, h);
      g2.g!.clearRect(0, 0, w, h);
      g2.g!.drawImage(g1.c, 0, 0, w, h);
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      // On the pale sky only the wide, faint wash: a tint in the paper, not a smudge.
      ctx.globalAlpha = dark ? 0.5 : 0.4;
      ctx.drawImage(g2.c, 0, 0, w, h);
      if (dark) {
        ctx.globalAlpha = 0.55;
        ctx.drawImage(g1.c, 0, 0, w, h);
      }
    }
    if (lit) {
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(fx.c, 0, 0, w, h);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.drawImage(front.c, 0, 0, w, h);

    if (moving) {
      // A window going dark, another coming on: the town is awake.
      for (const win of windows) {
        const a = 0.5 + 0.5 * Math.sin(t * win.sp + win.ph);
        ctx.globalAlpha = a * 0.8;
        ctx.fillStyle = dark ? '#06060e' : '#878db1';
        ctx.fillRect(win.x - 0.2, win.y - 0.2, win.s + 0.4, win.s + 0.4);
      }
      // And the lamps on the masts, breathing slowly.
      for (const b of beacons) {
        const a = Math.pow(0.5 + 0.5 * Math.sin(t * 2.1 + b.ph), 3);
        const r = 3.2 * u;
        ctx.globalAlpha = a * (dark ? 0.95 : 0.8);
        ctx.drawImage(heads[dark ? EMBER : PINK], b.x - r, b.y - r, r * 2, r * 2);
      }
      ctx.globalAlpha = 1;
    }

    // The water gives it back: the glow layer, upside down, in strips that
    // slide against each other the way ripples break a reflection.
    if (bloom && waterH > 10) {
      const src = g1.c;
      const ky = src.height / h;
      const stripH = waterH > 80 ? 3 : 2;
      // The whole sky is folded into the water, nearest the skyline first.
      const reach = (horizon - ceiling) * 0.8;
      const up = (d: number) => Math.pow(clamp(d, 0, 1), 0.85) * reach;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, horizon, w, waterH);
      ctx.clip();
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (let y = horizon; y < foot; y += stripH) {
        const d = (y - horizon) / waterH;
        const sy = horizon - up(d + stripH / waterH);
        const sh = Math.max(1, (up(d + stripH / waterH) - up(d)) * ky);
        const dx = Math.sin(y * 0.55 + t * 1.5) * (0.6 + d * 5) * u + Math.sin(y * 0.17 - t * 0.8) * 2.4 * d * u;
        ctx.globalAlpha = (dark ? 1 : 0.7) * (1 - d * 0.7);
        ctx.drawImage(src, 0, Math.max(0, sy * ky), src.width, sh, dx, y, w, stripH + 0.5);
        if (dark) {
          // The wide glow as well: light on water spreads further than it does in air.
          ctx.drawImage(g2.c, 0, Math.max(0, sy * (g2.c.height / h)), g2.c.width, Math.max(0.5, sh * (g2.c.height / src.height)), dx * 1.6, y, w, stripH + 0.5);
        }
      }
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  };

  /** One composed moment, for reduced motion and for the pictures in Settings. */
  const composeStill = () => {
    prng = mulberry(seed);
    sparks = [];
    dust = [];
    rockets = [];
    flashes = [];
    cues = [];
    nextShell = nextFinale = Infinity;
    const run = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) step(1 / 60); };
    const mid = skyTop + (skyLow - skyTop) * 0.4;
    burst(w * 0.52, mid * 0.92, { kind: 'willow', tone: GOLD, tone2: -1, scale: small ? 1.05 : 1.12 });
    run(0.62);
    burst(w * 0.19, mid * 1.3, { kind: 'pistil', tone: SAPPHIRE, tone2: CHAMPAGNE, scale: 0.72 });
    run(0.3);
    burst(w * 0.83, mid * 1.18, { kind: 'peony', tone: PINK, tone2: -1, scale: 0.7 });
    launch(w * 0.36, mid * 1.5, { kind: 'peony', tone: SILVER, tone2: -1, scale: 0.6 }, w * 0.4);
    run(0.5);
  };

  let stillDone = false;
  let wasStill = false;
  let half = 0;

  return {
    draw(ctx, t, dt, still) {
      if (still) {
        // The runner calls this many times to let a scene settle. This one is
        // composed in one go, so every call after the first has nothing to do.
        if (stillDone) return;
        composeStill();
        drawFx(0);
        compose(ctx, 0, false);
        stillDone = true;
        wasStill = true;
        return;
      }
      if (wasStill) {
        // Motion has been switched back on: start the show from the top.
        wasStill = false;
        stillDone = false;
        prng = mulberry(seed ^ Math.floor(t * 1000));
        sparks = [];
        dust = [];
        rockets = [];
        flashes = [];
        opening();
      }
      // Behind somebody's work, every other frame is plenty.
      if (!lively) {
        half += dt;
        if (half < 1 / 34) return;
        dt = half;
        half = 0;
      }
      const began = typeof performance !== 'undefined' ? performance.now() : 0;
      if (dt > 0) {
        const sub = dt > 1 / 45 ? 2 : 1;
        for (let i = 0; i < sub; i++) step(Math.min(dt, 0.1) / sub);
      }
      drawFx(t);
      compose(ctx, t, true);
      // A device that cannot keep up gets a lighter show, not a slower one.
      // "Cannot keep up" is the work itself running long, or frames arriving
      // under 24 a second. It is not 30 a second: that is a phone in Low Power
      // Mode, which is throttled, not struggling.
      const cost = typeof performance !== 'undefined' ? performance.now() - began : 0;
      slow = slow * 0.96 + (cost > (lively ? 11 : 15) || dt > 1 / 24 ? 0.04 : 0);
      if (slow > 0.55 && quality > 0.45) { quality = Math.max(0.45, quality * 0.82); slow = 0; }
    },
    poke(x, y) {
      // A tap on the sky sends one up to where the finger was.
      if (rockets.length > 6) return;
      const ty = clamp(y, ceiling + RAD * 0.5, horizon - RAD * 0.35);
      launch(clamp(x, 8, w - 8), ty, { ...design(), scale: rr(0.7, 0.95) }, clamp(x + rr(-30, 30) * u, 0, w), true);
    },
  };
};
