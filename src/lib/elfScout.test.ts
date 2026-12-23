import {
  ELF_PAGES,
  currentElfVisit,
  elfIsOut,
  elfPerchPlan,
  elfSpotFor,
  markElfFound,
  startElfVisit,
} from './elfScout';

describe('elfIsOut', () => {
  it('is off without a setting or when disabled', () => {
    expect(elfIsOut(null, '2026-12-01')).toBe(false);
    expect(elfIsOut({ enabled: false, endsOn: null, onPortal: false }, '2026-12-01')).toBe(false);
  });
  it('goes home the morning after the last day', () => {
    const s = { enabled: true, endsOn: '2026-12-25', onPortal: false };
    expect(elfIsOut(s, '2026-12-25')).toBe(true);
    expect(elfIsOut(s, '2026-12-26')).toBe(false);
    expect(elfIsOut({ ...s, endsOn: null }, '2027-03-01')).toBe(true);
  });
});

describe('elfSpotFor: only the front menu, staff Home and the portal home', () => {
  const staff = { signedIn: true, onPortal: true };
  it('finds his three pages', () => {
    expect(elfSpotFor('/', staff)).toBe('front');
    expect(elfSpotFor('/dashboard', staff)).toBe('home');
    expect(elfSpotFor('/dashboard/', staff)).toBe('home');
    expect(elfSpotFor('/portal', staff)).toBe('portal');
    expect(ELF_PAGES.map(p => p.key)).toEqual(['front', 'home', 'portal']);
  });
  it('is nowhere else', () => {
    for (const p of ['/calendar', '/sop', '/my-tasks', '/profile', '/reports', '/login', '/portal/academy', '/portal/academy/classes', '/portal/profile']) {
      expect(elfSpotFor(p, staff)).toBeNull();
    }
  });
  it('respects who is looking', () => {
    expect(elfSpotFor('/dashboard', { signedIn: false, onPortal: true })).toBeNull();
    expect(elfSpotFor('/portal', { signedIn: true, onPortal: false })).toBeNull();
    expect(elfSpotFor('/', { signedIn: false, onPortal: false })).toBe('front');
  });
});

describe('perch plan', () => {
  it('picks a perch that exists, sitting within the card', () => {
    for (let i = 0; i < 40; i++) {
      for (const n of [1, 3, 12]) {
        const p = elfPerchPlan(`seed${i}`, 'home', n);
        expect(p.index).toBeGreaterThanOrEqual(0);
        expect(p.index).toBeLessThan(n);
        expect(p.along).toBeGreaterThanOrEqual(0.12);
        expect(p.along).toBeLessThanOrEqual(0.88);
      }
    }
  });
  it('moves between visits', () => {
    const spots = new Set(Array.from({ length: 30 }, (_, i) => {
      const p = elfPerchPlan(`v${i}`, 'home', 6);
      return `${p.index}:${p.along.toFixed(2)}`;
    }));
    expect(spots.size).toBeGreaterThan(10);
  });
});

describe('visits', () => {
  beforeEach(() => sessionStorage.clear());
  it('stays found for the rest of the visit only', () => {
    const v = currentElfVisit();
    expect(v.found).toBe(false);
    expect(currentElfVisit().seed).toBe(v.seed);
    markElfFound();
    expect(currentElfVisit().found).toBe(true);
    const next = startElfVisit();
    expect(next.found).toBe(false);
    expect(currentElfVisit().found).toBe(false);
  });
  it('a fresh open of the app is a new visit, with him back', () => {
    markElfFound();
    sessionStorage.clear();
    expect(currentElfVisit().found).toBe(false);
  });
});
