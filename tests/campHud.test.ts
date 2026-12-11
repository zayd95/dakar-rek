import { describe, expect, it } from 'vitest';
import { BANNER_MIN_MS, BANNER_MS, BannerQueue, CampHud, diffScore, inkOn, miniPoint, type ScoreView } from '../src/game/campHud';

const sv = (o: Partial<ScoreView> = {}): ScoreView => ({ teams: ['ASC Mermoz', 'Ouakam'], colors: [0xc8302a, 0xf2c12e], score: [0, 0], clock: '0:00', period: '1re MT', solo: true, ...o });

describe('the banner queue', () => {
  it('shows a banner at once and takes it away after BANNER_MS', () => {
    const q = new BannerQueue();
    expect(q.push({ text: 'PETIT PONT !', tone: 'good' }, 0)).toBe(true);
    expect(q.cur?.text).toBe('PETIT PONT !');
    expect(q.nextAt()).toBe(BANNER_MS);
    expect(q.step(BANNER_MS - 1)).toBe(false);
    expect(q.step(BANNER_MS)).toBe(true);
    expect(q.cur).toBe(null);
    expect(q.nextAt()).toBe(Infinity);
  });
  it('keeps at most one waiting, the newest, and shows it once the current has been seen BANNER_MIN_MS', () => {
    const q = new BannerQueue();
    q.push({ text: 'A', tone: 'neutral' }, 0);
    expect(q.push({ text: 'B', tone: 'neutral' }, 100)).toBe(false);
    expect(q.push({ text: 'C', tone: 'bad' }, 200)).toBe(false);
    expect(q.cur?.text).toBe('A');
    expect(q.wait?.text).toBe('C');
    expect(q.nextAt()).toBe(BANNER_MIN_MS);
    expect(q.step(BANNER_MIN_MS)).toBe(true);
    expect(q.cur?.text).toBe('C');
    expect(q.wait).toBe(null);
    expect(q.step(BANNER_MIN_MS + BANNER_MS)).toBe(true);
    expect(q.cur).toBe(null);
  });
  it('replaces the current one at once when it has already been seen long enough', () => {
    const q = new BannerQueue();
    q.push({ text: 'A', tone: 'neutral' }, 0);
    expect(q.push({ text: 'B', tone: 'good' }, BANNER_MIN_MS + 10)).toBe(true);
    expect(q.cur?.text).toBe('B');
    expect(q.at).toBe(BANNER_MIN_MS + 10);
  });
});

describe('the scoreboard diff', () => {
  it('draws everything the first time, nothing when nothing changed', () => {
    expect(diffScore(null, sv()).any).toBe(true);
    const d = diffScore(sv(), sv());
    expect(d.any).toBe(false);
    expect(d.scored).toBe(-1);
  });
  it('touches only the clock as it runs', () => {
    const d = diffScore(sv(), sv({ clock: '0:01' }));
    expect(d).toMatchObject({ clock: true, s0: false, s1: false, teams: false, period: false, scored: -1, any: true });
  });
  it('says which team scored, not on a reset or a new match', () => {
    expect(diffScore(sv({ score: [1, 0] }), sv({ score: [1, 1] })).scored).toBe(1);
    expect(diffScore(sv(), sv({ score: [1, 0] })).scored).toBe(0);
    expect(diffScore(sv({ score: [2, 1] }), sv({ score: [0, 0] })).scored).toBe(-1);
    expect(diffScore(sv(), sv({ teams: ['X', 'Y'], score: [1, 0] })).scored).toBe(-1);
  });
  it('sees the net line and the solo flag', () => {
    expect(diffScore(sv(), sv({ net: 'Reconnexion…' })).net).toBe(true);
    expect(diffScore(sv({ net: '' }), sv()).net).toBe(false);
    expect(diffScore(sv(), sv({ solo: false })).solo).toBe(true);
  });
});

describe('the minimap', () => {
  const W = 132, H = 92, PAD = 7;
  it('puts the centre spot in the middle and the corners at the margins', () => {
    expect(miniPoint(0, 0, 20, 15, W, H, PAD, false)).toEqual([66, 46]);
    expect(miniPoint(20, 15, 20, 15, W, H, PAD, false)).toEqual([W - PAD, H - PAD]);
    expect(miniPoint(-20, -15, 20, 15, W, H, PAD, false)).toEqual([PAD, PAD]);
  });
  it('turns everything half round from the other touchline', () => {
    expect(miniPoint(20, 15, 20, 15, W, H, PAD, true)).toEqual([PAD, PAD]);
    const [a, b] = miniPoint(5, -3, 20, 15, W, H, PAD, false), [c, d] = miniPoint(5, -3, 20, 15, W, H, PAD, true);
    expect(a + c).toBeCloseTo(W); expect(b + d).toBeCloseTo(H);
  });
  it('holds a ball out of play near the edge', () => {
    const [x] = miniPoint(1000, 0, 20, 15, W, H, PAD, false);
    expect(x).toBeLessThanOrEqual(W);
    expect(x).toBeGreaterThan(W - PAD);
  });
});

describe('the HUD without a page', () => {
  it('is a quiet no-op (a test, the server)', () => {
    const h = new CampHud(null);
    expect(h.el).toBe(null);
    h.show(true);
    h.score(sv());
    h.banner('QUEL ARRÊT !', 'good');
    h.goal({ team: 'Ouakam', color: 0xf2c12e, scorer: 'Kunle', line: 'ASC Mermoz 0 – 1 Ouakam' }, () => {});
    h.result({ title: 'Victoire !', line: '2 – 1', win: true });
    expect(h.minimap({ players: [], ball: { x: 0, z: 0 }, hx: 20, hz: 15, flip: false })).toBe(false);
    h.endGoal(); h.dispose();
  });
  it('writes black on the yellow team, white on the red', () => {
    expect(inkOn(0xf2c12e)).toBe('#111');
    expect(inkOn(0xc8302a)).toBe('#fff');
  });
});
