import { createSeeded, findScene } from './homeScenes';
import { HOLIDAY_PACKS, activePackId } from './holidayPacks';

/**
 * jsdom has no canvas, so nothing here can look at a pixel. What it can do is
 * run the engine against a context that accepts every call and counts the
 * ones that put something on the screen: enough to catch a throw on some
 * path through a shell, a still frame that keeps animating, or a show that
 * never launches anything.
 */
const fakeContext = () => {
  const calls: Record<string, number> = {};
  const gradient = { addColorStop: () => undefined };
  const ctx: any = new Proxy({}, {
    get: (store: any, prop: string) => {
      if (prop in store) return store[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'getImageData') {
        // Every pixel "inked", so the year always has points to be written with.
        return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
      }
      return (...args: unknown[]) => { calls[prop] = (calls[prop] || 0) + 1; return args.length ? undefined : undefined; };
    },
    set: (store: any, prop: string, value: unknown) => { store[prop] = value; return true; },
  });
  return { ctx, calls };
};

describe('Midnight Fireworks', () => {
  let shared: ReturnType<typeof fakeContext>;
  let getContext: jest.SpyInstance;

  beforeEach(() => {
    shared = fakeContext();
    getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => shared.ctx) as any);
  });
  afterEach(() => getContext.mockRestore());

  const scene = findScene('fireworks')!;
  const play = (frame: ReturnType<typeof createSeeded>, seconds: number, from = 0) => {
    for (let t = from; t < from + seconds; t += 1 / 60) frame.draw(shared.ctx, t, 1 / 60, false);
  };

  it('is a New Year scene with its own holiday pack', () => {
    expect(scene.season).toBe('newyear');
    expect(activePackId('fireworks', 'new_year_eve')).toBe('fireworks');
    // The quieter pack it joined keeps its id: a saved choice must still resolve.
    expect(HOLIDAY_PACKS.find(p => p.id === 'newyear')?.scene).toBe('champagne');
  });

  it.each([
    ['the front door, dark', { dark: true, lively: true }],
    ['the front door, light', { dark: false, lively: true }],
    ['behind Home on a phone', { dark: true, floor: 64, ceiling: 56 }],
  ])('runs a minute of the show on %s without throwing', (_, mode) => {
    const frame = createSeeded(scene, 7, 390, 844, mode);
    expect(() => play(frame, 60)).not.toThrow();
    // Sparks are stamped with drawImage and their tails are stroked.
    expect(shared.calls.drawImage).toBeGreaterThan(1000);
    expect(shared.calls.stroke).toBeGreaterThan(100);
  });

  it('fits a Settings preview tile and a wide desktop', () => {
    expect(() => play(createSeeded(scene, 3, 140, 96, { dark: true }), 12)).not.toThrow();
    expect(() => play(createSeeded(scene, 3, 2560, 1300, { dark: false, lively: true }), 12)).not.toThrow();
  });

  it('paints a still frame once and then leaves it alone', () => {
    const frame = createSeeded(scene, 11, 390, 844, { dark: true, lively: true });
    frame.draw(shared.ctx, 0, 1 / 30, true);
    const painted = shared.calls.drawImage;
    expect(painted).toBeGreaterThan(50);
    for (let i = 0; i < 180; i++) frame.draw(shared.ctx, i / 30, 1 / 30, true);
    expect(shared.calls.drawImage).toBe(painted);
    // Motion switched back on: the show starts again.
    expect(() => play(frame, 3, 10)).not.toThrow();
    expect(shared.calls.drawImage).toBeGreaterThan(painted);
  });

  it('sends a rocket up to a tap', () => {
    const frame = createSeeded(scene, 5, 390, 844, { dark: true, lively: true });
    expect(typeof frame.poke).toBe('function');
    // Past the opening, with the sky quiet, a tap alone has to light it.
    const quiet = createSeeded(scene, 5, 390, 844, { dark: true, floor: 64, ceiling: 56 });
    quiet.draw(shared.ctx, 0, 0, false);
    const before = shared.calls.stroke || 0;
    quiet.poke!(200, 200);
    play(quiet, 0.3, 1);
    expect(shared.calls.stroke).toBeGreaterThan(before);
  });
});
