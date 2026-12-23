import { localDayKey } from './homeScenes';

/**
 * The Christmas elf scout: a little felt elf who hides on the app's three
 * front pages. Whoever spots him taps him, he bursts into sparkles with "You
 * found me, fa la la la la!", and he stays gone until the app is opened
 * again, when he is back, sitting somewhere else.
 *
 * A super admin switches him on in Settings → Christmas elf (columns elf_* on
 * home_scene_setting, migration v82).
 *
 * WHERE: only the front door ("/", the menu where people choose Staff or
 * Parent), staff Home (/dashboard) and the parent portal home (/portal), the
 * last one only when "Parents can find him too" is on. He used to hide on one
 * of six staff pages a day, which meant the owner, who mostly opens Home, saw
 * him about one day in six; this is the owner's call from December 2026.
 *
 * WHEN HE COMES BACK: every "visit" of the app. A visit starts when the app
 * is opened (a fresh page load: sessionStorage is empty) or when it comes
 * back after being in the background for VISIT_GAP_MS, which is what
 * reopening an installed app on a phone usually is. Each visit has its own
 * random seed, so he sits on a different card each time, and "found" is kept
 * for the visit only.
 *
 * "Perch" is any visible card-like box on the page; he sits on its top edge
 * with his legs over the front, like a shelf. A component can offer itself
 * explicitly with data-elf-perch, and data-elf-perch="off" keeps him off it.
 */

export type ElfSpot = 'front' | 'home' | 'portal';

export interface ElfPage {
  key: ElfSpot;
  /** What a super admin is told in Settings. */
  label: string;
  path: string;
}

export const ELF_PAGES: ElfPage[] = [
  { key: 'front', label: 'the front menu', path: '/' },
  { key: 'home', label: 'staff Home', path: '/dashboard' },
  { key: 'portal', label: 'the parent portal home', path: '/portal' },
];

/** Fired on window when Settings brings him back on this device. */
export const ELF_RESET_EVENT = 'didc-elf-reset';

export const ELF_MESSAGE = 'You found me, fa la la la la!';

export interface ElfSetting {
  enabled: boolean;
  /** Last day he hides, YYYY-MM-DD; null = until switched off. */
  endsOn: string | null;
  /** Parents can find him on the portal too. */
  onPortal: boolean;
}

/** Is he out today? Off the morning after endsOn. */
export const elfIsOut = (s: ElfSetting | null | undefined, today: string = localDayKey()): boolean =>
  !!s && s.enabled && (!s.endsOn || today <= s.endsOn);

/**
 * Which of his three pages this path is, for this visitor, or null when he
 * does not hide here. Staff Home needs a signed-in visitor (anyone else is
 * redirected away from it anyway); the portal home needs the portal switch.
 */
export const elfSpotFor = (
  pathname: string,
  opts: { signedIn: boolean; onPortal: boolean },
): ElfSpot | null => {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return 'front';
  if (path === '/dashboard') return opts.signedIn ? 'home' : null;
  if (path === '/portal') return opts.onPortal ? 'portal' : null;
  return null;
};

/** FNV-1a: small, stable, and the same in every browser. */
export const hashString = (str: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};

export interface ElfPerchPlan {
  /** Index into the candidate list (document order). */
  index: number;
  /** Where along the top edge he sits, 0 = left, 1 = right. */
  along: number;
}

/** Which of the page's perches, and where along it, for this visit. */
export const elfPerchPlan = (seed: string, spot: ElfSpot, count: number): ElfPerchPlan => {
  const h = hashString(`elf-perch-${spot}:${seed}`);
  // Prefer the first few perches: a hiding place three screens down on a
  // long list is a hiding place nobody finds.
  const reach = Math.max(1, Math.min(count, 6));
  return {
    index: count > 0 ? h % reach : 0,
    along: 0.12 + ((h >>> 8) % 1000) / 1000 * 0.76,
  };
};

// ------------------------------------------------------------------- visits

/** Back from the background after this long counts as reopening the app. */
export const VISIT_GAP_MS = 20 * 60 * 1000;

const VISIT_KEY = 'didc_elf_visit';

interface Visit {
  seed: string;
  found: boolean;
}

const newVisit = (): Visit => ({ seed: Math.random().toString(36).slice(2, 10), found: false });

let memoryVisit: Visit | null = null;

const readVisit = (): Visit | null => {
  try {
    const raw = sessionStorage.getItem(VISIT_KEY);
    return raw ? (JSON.parse(raw) as Visit) : null;
  } catch {
    return memoryVisit;
  }
};

const writeVisit = (v: Visit) => {
  memoryVisit = v;
  try {
    sessionStorage.setItem(VISIT_KEY, JSON.stringify(v));
  } catch {
    /* private window: the in-memory copy lasts as long as the page */
  }
};

/** This visit's seed and whether he has been found in it; starts one if needed. */
export const currentElfVisit = (): Visit => {
  const v = readVisit();
  if (v && typeof v.seed === 'string') return v;
  const fresh = newVisit();
  writeVisit(fresh);
  return fresh;
};

/** Reopening the app: he is back, somewhere new. */
export const startElfVisit = (): Visit => {
  const fresh = newVisit();
  writeVisit(fresh);
  return fresh;
};

export const markElfFound = () => writeVisit({ ...currentElfVisit(), found: true });
