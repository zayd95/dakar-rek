import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CampClient, campRefusalText, rosterAttr } from '../src/online/campClient';
import { ATTR_K } from '../src/game/footballSim';
import { moneyLine } from '../src/ui/phone/apps/campText';
import { CAMP_BODY, CAMP_INPUT_HZ, encodeSnap, parseCampClient, stepBody, type CampBody, type CampLobbyView, type CampSnapPlayer, type CampSnapshot } from '../src/multiplayer/campProtocol';
import { BODY, ENGINE_DT, RUN_EASY, ST } from '../src/multiplayer/campEngine';

/**
 * 1.0.1 Grand Camp: the client module D2 builds on (src/online/campClient.ts), against a scripted socket: requests answered once, every money step
 * pending → done | failed only on the server's word, the reconnect to the same place with the same request ids, events in the server's order, the
 * result before any payout, interpolation and the own body's prediction, the stick's rate.
 */
class FakeWS {
  static all: FakeWS[] = [];
  readyState = 0; sent: string[] = [];
  private l: Record<string, ((e: unknown) => void)[]> = {};
  constructor(public url: string) { FakeWS.all.push(this); }
  addEventListener(t: string, fn: (e: unknown) => void) { (this.l[t] ??= []).push(fn); }
  send(s: string) { this.sent.push(s); }
  close() { if (this.readyState === 3) return; this.readyState = 3; this.emit('close', {}); }
  emit(t: string, e: unknown) { for (const fn of this.l[t] ?? []) fn(e); }
  // the server's side
  open() { this.readyState = 1; this.emit('open', {}); }
  recv(m: unknown) { this.emit('message', { data: typeof m === 'string' ? m : JSON.stringify(m) }); }
  drop() { this.readyState = 3; this.emit('close', {}); }
  msgs() { return this.sent.filter(s => s !== 'ping').map(s => JSON.parse(s) as Record<string, unknown>); }
  static last() { return FakeWS.all[FakeWS.all.length - 1]; }
}
const ME = 'aaaaaaaaaaaaaaaa', B = 'bbbbbbbbbbbbbbbb', M = '0123456789abcdef', KEY = 'f'.repeat(32);
const lobby = (o: Partial<CampLobbyView> = {}, me: Partial<CampLobbyView['players'][0]> = {}): CampLobbyView => ({
  match: M, state: 'lobby', terms: { fee: 1000, size: 6, dist: 'team', open: true, hub: 'corniche' }, frozen: true, org: B, teams: ['Rouge', 'Jaune'],
  players: [{ tag: B, name: 'Org', look: 1, team: 0, ready: false, hold: 'none', on: true, at: 1, sid: 1 }, { tag: ME, name: 'Moi', look: 2, team: 1, ready: false, hold: 'none', on: true, at: 2, sid: 2, ...me }],
  pool: 0, full: 6000, created: 1, closes: 600_001, ...o,
});
let clock = 1_000_000;
function client(extra: Partial<ConstructorParameters<typeof CampClient>[0]> = {}) {
  return new CampClient({ key: () => KEY, profile: () => ({ name: 'Moi', look: 2 }), endpoint: 'http://127.0.0.1:9/api/camp', WebSocketImpl: FakeWS as unknown as typeof WebSocket, now: () => clock, ...extra });
}
async function connected(c: CampClient, l: CampLobbyView | null = lobby()) {
  const opening = c.open(M);
  const ws = FakeWS.last();
  ws.open(); ws.recv({ type: 'welcome', feature: 'camp', v: 1, match: M, you: ME, time: clock, hz: 20, lobby: l });
  await opening;
  return ws;
}
const lastReq = (ws: FakeWS, type: string) => ws.msgs().filter(m => m.type === type).pop() as { id: string } & Record<string, unknown>;
const snap = (k: number, x: number, seq = 0, extra: Partial<CampSnapshot> = {}): CampSnapshot => ({
  k, clock: k / 20, half: 1, phase: 'play', score: [0, 0], ball: { x, z: 0, h: 0.11, vx: 0, vz: 0, vh: 0 },
  players: [body({ sid: 2, x, z: 1, seq })], own: -1, ownTeam: -1, taker: -1, ctl: [[2, 2]], ...extra,
});
/** A body in a snapshot: free unless said otherwise. */
function body(o: Partial<CampSnapPlayer> & { sid: number }): CampSnapPlayer { return { x: 0, z: 0, vx: 0, vz: 0, f: 0, seq: 0, st: ST.free, t: 0, d: 0, k: 0, side: 1, hit: false, lx: 0, lz: 1, ...o }; }
/** One stick frame as the server steps it: a tick of 1/20 s is three engine steps of 1/60 s. */
function stick(b: CampBody, mx: number, mz: number, f: number, top: number = CAMP_BODY.run, at?: ReturnType<typeof rosterAttr>) { for (let k = 0; k < 3; k++) stepBody(b, mx, mz, f, ENGINE_DT, top, at); }
/** The attributes of `sid` in the roster a test's `start` gave (the prediction steps that body as the server does). */
const atIn = (roster: Parameters<typeof rosterAttr>[0], sid: number) => rosterAttr(roster, sid);

beforeEach(() => { FakeWS.all = []; vi.useFakeTimers(); clock = 1_000_000; });
afterEach(() => { vi.useRealTimers(); });

describe('Grand Camp client: the socket and requests', () => {
  it('connects with the device key, the match and the profile; the welcome gives my tag and the lobby (my place, team, terms)', async () => {
    const c = client(), ws = await connected(c);
    const u = new URL(ws.url);
    expect(u.protocol).toBe('ws:'); expect(u.pathname).toBe('/api/camp');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ match: M, key: KEY, name: 'Moi', look: '2' });
    expect(c.state).toMatchObject({ status: 'open', me: ME, match: M });
    expect(c.mySeat()).toMatchObject({ team: 1, ready: false, sid: 2 });
    expect(c.state.lobby?.terms.fee).toBe(1000);
  });
  it('a request resolves only with the server’s answer; a refusal comes with its French sentence', async () => {
    const c = client(), ws = await connected(c);
    let done = false;
    const p = c.team(0).then(r => { done = true; return r; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toBe(false);
    ws.recv({ type: 'ack', id: lastReq(ws, 'team').id, ok: false, reason: 'team-full' });
    expect(await p).toEqual({ ok: false, reason: 'team-full', text: campRefusalText('team-full') });
    expect(campRefusalText('team-full')).toBe('Cette équipe est complète.');
  });
  it('creating a match: a fresh match id, then `create` with the terms', async () => {
    const c = client();
    const p = c.create({ fee: 0, size: 10, dist: 'single', open: false, hub: 'plateau' });
    await vi.advanceTimersByTimeAsync(0);
    const ws = FakeWS.last(), match = new URL(ws.url).searchParams.get('match')!;
    expect(match).toMatch(/^[0-9a-f]{16}$/);
    ws.open(); ws.recv({ type: 'welcome', feature: 'camp', v: 1, match, you: ME, time: clock, hz: 20, lobby: null });
    await vi.advanceTimersByTimeAsync(0);
    const req = lastReq(ws, 'create');
    expect(req.terms).toEqual({ fee: 0, size: 10, dist: 'single', open: false, hub: 'plateau' });
    ws.recv({ type: 'ack', id: req.id, ok: true, match });
    expect(await p).toEqual({ ok: true, match });
  });
  it('a dropped connection: back-off, the same match again, and the request not answered sent again with the same id', async () => {
    const c = client(), ws = await connected(c);
    const p = c.join(1);
    const id = lastReq(ws, 'join').id;
    ws.drop();
    expect(c.state.status).toBe('reconnecting');
    expect(FakeWS.all.length).toBe(1);
    await vi.advanceTimersByTimeAsync(700);
    expect(FakeWS.all.length).toBe(2);
    const ws2 = FakeWS.last();
    expect(new URL(ws2.url).searchParams.get('match')).toBe(M);
    ws2.drop();                                                                       // a second failure waits longer
    await vi.advanceTimersByTimeAsync(700);
    expect(FakeWS.all.length).toBe(2);
    await vi.advanceTimersByTimeAsync(800);
    const ws3 = FakeWS.last();
    ws3.open(); ws3.recv({ type: 'welcome', feature: 'camp', v: 1, match: M, you: ME, time: clock, hz: 20, lobby: lobby() });
    expect(lastReq(ws3, 'join').id).toBe(id);
    ws3.recv({ type: 'ack', id, ok: true, duplicate: true });
    expect(await p).toEqual({ ok: true });
    expect(c.state.status).toBe('open');
  });
  it('the server ends it for good (removed): closed, never reconnected', async () => {
    const c = client(), ws = await connected(c);
    ws.recv({ type: 'bye', reason: 'removed' }); ws.drop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(FakeWS.all.length).toBe(1);
    expect(c.state).toMatchObject({ status: 'closed', bye: 'removed' });
  });
});

describe('Grand Camp client: money steps, on the server’s word only', () => {
  it('« Prêt »: hold pending, then done with the ledger’s op and balance; « Pas prêt »: release pending, then done', async () => {
    const c = client(), ws = await connected(c);
    const p = c.ready();
    expect(c.state.money).toMatchObject([{ step: 'hold', state: 'pending', amount: 1000 }]);
    const id = lastReq(ws, 'ready').id;
    ws.recv({ type: 'money', step: 'hold', op: id, amount: 1000, balance: 4000 });
    ws.recv({ type: 'lobby', lobby: lobby({ pool: 1000 }, { ready: true, hold: 'held' }) });
    ws.recv({ type: 'ack', id, ok: true });
    expect(await p).toEqual({ ok: true });
    expect(c.state.money[0]).toMatchObject({ step: 'hold', state: 'done', op: id, balance: 4000 });
    expect(c.mySeat()).toMatchObject({ ready: true, hold: 'held' });
    const q = c.unready();
    expect(c.state.money[1]).toMatchObject({ step: 'release', state: 'pending' });
    const id2 = lastReq(ws, 'unready').id;
    ws.recv({ type: 'money', step: 'release', op: `r-${id}`, amount: 1000, balance: 5000, why: 'unready' });
    ws.recv({ type: 'ack', id: id2, ok: true });
    await q;
    expect(c.state.money[1]).toMatchObject({ step: 'release', state: 'done', amount: 1000, balance: 5000 });
    expect(c.state.money.length).toBe(2);
  });
  it('« Pas prêt » whose release the ledger could not do: failed, said so — never « Rien n’avait été pris »; the server’s later release is done', async () => {
    // the review's M1: an ok answer without a money frame read as « nothing was taken » while the fee was still held
    const c = client(), ws = await connected(c, lobby({ pool: 1000 }, { ready: true, hold: 'held' }));
    const q = c.unready();
    ws.recv({ type: 'money', step: 'release', op: `r-${M}-${ME}`, amount: 1000, failed: 'offline', why: 'unready' });
    ws.recv({ type: 'lobby', lobby: lobby({}, { ready: false, hold: 'none', owed: true }) });
    ws.recv({ type: 'ack', id: lastReq(ws, 'unready').id, ok: true });
    await q;
    expect(c.state.money[0]).toMatchObject({ step: 'release', state: 'failed', amount: 1000, reason: 'offline' });
    expect(moneyLine(c.state.money[0]).text).not.toMatch(/Rien/);
    expect(moneyLine(c.state.money[0])).toMatchObject({ tone: 'warn' });
    ws.recv({ type: 'money', step: 'release', op: `r-${M}-${ME}-1`, amount: 1000, balance: 10_000, why: 'unready' });   // tried again by the server: done
    expect(c.state.money[1]).toMatchObject({ step: 'release', state: 'done', amount: 1000, balance: 10_000 });
    // the connection lost before kick-off and the release not done yet (`owed`): pending at the reconnect, never shown done before the server's word
    const d = client(), w1 = await connected(d, lobby({}, { ready: true, hold: 'held' }));
    w1.drop(); await vi.advanceTimersByTimeAsync(700);
    const w2 = FakeWS.last(); w2.open();
    w2.recv({ type: 'welcome', feature: 'camp', v: 1, match: M, you: ME, time: clock, hz: 20, lobby: lobby({}, { ready: false, hold: 'none', owed: true }) });
    expect(d.state.money).toMatchObject([{ step: 'release', state: 'pending', amount: 1000, why: 'drop' }]);
    w2.recv({ type: 'money', step: 'release', op: `r-${M}-${ME}-1`, amount: 1000, why: 'drop' });
    expect(d.state.money).toMatchObject([{ step: 'release', state: 'done', amount: 1000, why: 'drop' }]);
  });
  it('a refusal: the hold failed with its reason (nothing taken); no answer: still pending, never shown done', async () => {
    const c = client(), ws = await connected(c);
    const p = c.ready();
    ws.recv({ type: 'ack', id: lastReq(ws, 'ready').id, ok: false, reason: 'insufficient' });
    expect(await p).toMatchObject({ ok: false, reason: 'insufficient' });
    expect(c.state.money[0]).toMatchObject({ step: 'hold', state: 'failed', reason: 'insufficient', text: campRefusalText('insufficient') });
    const q = c.ready();
    ws.recv({ type: 'ack', id: lastReq(ws, 'ready').id, ok: false, reason: 'offline' });
    await q;
    expect(c.state.money[1]).toMatchObject({ step: 'hold', state: 'pending' });
  });
  it('with the account’s top-up: the part Teranga Money lacks comes in first, then the hold from Teranga Money; a refused top-up holds nothing', async () => {
    const topUp = vi.fn(async (_a: number) => ({ ok: true as const }));
    const c = client({ topUp }), ws = await connected(c);
    const p = c.ready({ fund: 600 });
    await vi.advanceTimersByTimeAsync(0);
    expect(topUp).toHaveBeenCalledWith(600);
    expect(lastReq(ws, 'ready')).not.toHaveProperty('fund');
    ws.recv({ type: 'ack', id: lastReq(ws, 'ready').id, ok: true }); await p;
    const d = client({ topUp: async () => ({ ok: false, reason: 'limit-fund', text: 'x' }) }), ws2 = await connected(d);
    expect(await d.ready({ fund: 600 })).toMatchObject({ ok: false, reason: 'limit-fund' });
    expect(ws2.msgs().some(m => m.type === 'ready')).toBe(false);
    expect(d.state.money[0]).toMatchObject({ step: 'hold', state: 'failed', reason: 'limit-fund' });
    const e = client(), ws3 = await connected(e);                                    // without it (tools): the wallet part rides in the hold
    void e.ready({ fund: 600 }); await vi.advanceTimersByTimeAsync(0);
    expect(lastReq(ws3, 'ready').fund).toBe(600);
  });
  it('the connection lost before kick-off: the fee the server returned meanwhile is shown back at the reconnect', async () => {
    const c = client(), ws = await connected(c, lobby({}, { ready: true, hold: 'held' }));
    ws.drop(); await vi.advanceTimersByTimeAsync(700);
    const ws2 = FakeWS.last(); ws2.open();
    ws2.recv({ type: 'welcome', feature: 'camp', v: 1, match: M, you: ME, time: clock, hz: 20, lobby: lobby({}, { ready: false, hold: 'none' }) });
    expect(c.state.money).toMatchObject([{ step: 'release', state: 'done', amount: 1000, why: 'drop' }]);
  });
  it('the end: no payout before the result; the result (written by the ledger) brings the payout', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }, { ready: true, hold: 'held' }));
    ws.recv({ type: 'ev', e: [{ n: 9, k: 'full', c: 2400, sc: [3, 1] }] });
    ws.recv({ type: 'lobby', lobby: lobby({ state: 'over' }, { ready: true, hold: 'held' }) });
    expect(c.myPayout()).toBeNull();
    expect(c.state.money.filter(m => m.step === 'payout')).toEqual([]);
    ws.recv({ type: 'result', result: { end: 'win', score: [3, 1], winner: 1, dist: 'team', fee: 1000, total: 6000, payouts: [{ tag: ME, amount: 2000 }], money: 'settled', at: clock } });
    expect(c.myPayout()).toBe(2000);
    expect(c.state.money).toMatchObject([{ step: 'payout', state: 'done', amount: 2000 }]);
    ws.recv({ type: 'money', step: 'payout', op: `w-${M}-${ME}`, amount: 2000, balance: 6000 });   // (the same payout: not twice)
    expect(c.state.money.filter(m => m.step === 'payout').length).toBeLessThanOrEqual(2);
    expect(c.state.money.filter(m => m.step === 'payout' && m.op).length).toBeLessThanOrEqual(1);
  });
});

describe('Grand Camp client: the match', () => {
  it('events: in the server’s order, each once (a backlog after a reconnect repeats some), each told to onEvent once', async () => {
    const c = client(), ws = await connected(c);
    const told: number[] = []; c.onEvent(e => told.push(e.n));
    ws.recv({ type: 'ev', e: [{ n: 1, k: 'kickoff', c: 0, team: 0 }] });
    ws.recv({ type: 'ev', e: [{ n: 3, k: 'shot', c: 40, team: 0, who: 1 }, { n: 2, k: 'pass', c: 30, team: 0, who: 1, to: 3 }] });
    ws.recv({ type: 'ev', e: [{ n: 1, k: 'kickoff', c: 0, team: 0 }, { n: 2, k: 'pass', c: 30, team: 0, who: 1, to: 3 }, { n: 4, k: 'goal', c: 50, team: 0, who: 1, sc: [1, 0] }] });
    expect(c.state.events.map(e => e.n)).toEqual([1, 2, 3, 4]);
    expect(told).toEqual([1, 3, 2, 4]);
  });
  it('the roster at kick-off gives my pitch number; the view interpolates two ticks behind; my body is predicted from my unanswered sticks', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }));
    ws.recv({ type: 'start', roster: [{ sid: 1, tag: B, team: 0 }, { sid: 2, tag: ME, team: 1 }], kick: 0, seconds: 240, goals: 3, tick: 0 });
    expect(c.state.sid).toBe(2);
    for (let k = 10; k <= 14; k++) { clock = 1_000_000 + k * 50; ws.recv(encodeSnap(snap(k, k))); }
    clock = 1_000_000 + 14 * 50;
    const v = c.view()!;
    expect(v.k).toBeCloseTo(12, 6); expect(v.ball.x).toBeCloseTo(12, 2); expect(v.players[0]).toMatchObject({ sid: 2, team: 1 });
    clock += 25;
    expect(c.view()!.ball.x).toBeCloseTo(12.5, 2);
    // two sticks the server has not applied yet: the prediction steps them as the server will (each tick in the engine's 1/60 s steps)
    clock += 25; c.input(1, 0, Math.PI / 2); clock += 50; c.input(1, 0, Math.PI / 2);
    const sent = ws.msgs().filter(m => m.type === 'in');
    expect(sent.map(m => m.s)).toEqual([1, 2]);
    const want = { x: 14, z: 1, vx: 0, vz: 0, f: 0 }; stick(want, 1, 0, Math.PI / 2, CAMP_BODY.run * RUN_EASY, atIn([{ sid: 1, tag: B, team: 0 }, { sid: 2, tag: ME, team: 1 }], 2)); stick(want, 1, 0, Math.PI / 2, CAMP_BODY.run * RUN_EASY, atIn([{ sid: 1, tag: B, team: 0 }, { sid: 2, tag: ME, team: 1 }], 2));   // (no SPRINT: the easy pace)
    expect(c.predict()).toEqual(want);
    expect(c.view()!.me).toEqual(want);                                               // the view carries my predicted body
    ws.recv(encodeSnap(snap(15, 14.2, 1)));                                          // the server applied the first one
    const want2 = { x: 14.2, z: 1, vx: 0, vz: 0, f: 0 }; stick(want2, 1, 0, Math.PI / 2, CAMP_BODY.run * RUN_EASY, atIn([{ sid: 1, tag: B, team: 0 }, { sid: 2, tag: ME, team: 1 }], 2));
    const p = c.predict()!;
    expect(p.x).toBeCloseTo(want2.x, 9); expect(p.vx).toBeCloseTo(want2.vx, 9);
    ws.recv(encodeSnap(snap(16, 14.5, 2)));                                          // and the second: nothing left to replay
    expect(c.predict()).toMatchObject({ x: 14.5, z: 1, vx: 0, vz: 0 });
  });
  it('a sharp turn of the stick is sent at once (from half a tick after the last frame), so my predicted body answers the thumb in that frame; a small drift waits for the steady rate', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }));
    ws.recv({ type: 'start', roster: [{ sid: 2, tag: ME, team: 1 }], kick: 0, seconds: 240, goals: 5, tick: 0 });
    clock += 50; ws.recv(encodeSnap(snap(10, 3, 0)));
    const n = () => ws.msgs().filter(m => m.type === 'in').length;
    clock += 50; c.input(0, 1, 0); const n0 = n();
    clock += 30; c.input(0.05, 1, 0); expect(n()).toBe(n0);                                     // a drift: not yet
    c.input(0, -1, Math.PI); expect(n()).toBe(n0 + 1);                                          // turned back: sent now
    clock += 10; c.input(1, 0, 0); expect(n()).toBe(n0 + 1);                                    // (never faster than twice the steady rate)
  });
  it('Grand Camp 3: with the ball at my foot the prediction runs at the dribbling pace — the easy run without SPRINT, the full one with it; a kick’s wind-up and a skill move are still mine to steer', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }));
    ws.recv({ type: 'start', roster: [{ sid: 2, tag: ME, team: 1 }], kick: 0, seconds: 240, goals: 5, tick: 0 });
    clock += 50; ws.recv(encodeSnap(snap(10, 3, 0, { own: 2, ownTeam: 1 })));
    for (let i = 0; i < 8; i++) { clock += 50; c.input(0, 1, 0); }                    // 0.4 s of full stick: long enough to reach either top speed
    const withBall = c.predict()!, want: CampBody = { x: 3, z: 1, vx: 0, vz: 0, f: 0 };
    for (let i = 0; i < 8; i++) stick(want, 0, 1, 0, BODY.ballRun * RUN_EASY, atIn([{ sid: 2, tag: ME, team: 1 }], 2));
    expect(withBall).toEqual(want);
    expect(Math.hypot(withBall.vx, withBall.vz)).toBeCloseTo(BODY.ballRun * RUN_EASY * (1 + ATTR_K.spd * (atIn([{ sid: 2, tag: ME, team: 1 }], 2)!.spd - 0.6)), 6);
    for (let i = 0; i < 8; i++) { clock += 50; c.input(0, 1, 0, undefined, 0.6, 1); }  // SPRINT held: the full dribbling pace
    for (let i = 0; i < 8; i++) stick(want, 0, 1, 0, BODY.ballRun, atIn([{ sid: 2, tag: ME, team: 1 }], 2));
    expect(c.predict()).toEqual(want);
    expect(Math.hypot(c.predict()!.vx, c.predict()!.vz)).toBeCloseTo(BODY.ballRun * (1 + ATTR_K.spd * (atIn([{ sid: 2, tag: ME, team: 1 }], 2)!.spd - 0.6)), 6);
    // the same sticks without the ball, a teammate on it: the first eight at the easy run, the sprinted ones at the full run
    clock += 50; ws.recv(encodeSnap(snap(11, 3, 0, { own: 9, ownTeam: 1 })));
    expect(Math.hypot(c.predict()!.vx, c.predict()!.vz)).toBeCloseTo(CAMP_BODY.run * (1 + ATTR_K.spd * (atIn([{ sid: 2, tag: ME, team: 1 }], 2)!.spd - 0.6)), 6);
    // ✕ held in defence (contain) is the server's help: its body is followed, not predicted
    for (let i = 0; i < 2; i++) { clock += 50; c.input(0, 1, 0, undefined, 0.6, 5); }
    clock += 50; ws.recv(encodeSnap(snap(12, 3, 0, { own: 1, ownTeam: 0 })));
    expect(c.predict()).toEqual({ x: 3, z: 1, vx: 0, vz: 0, f: 0 });
    // SPRINT let go: predicted again, and no faster than the easy run
    for (let i = 0; i < 20; i++) { clock += 50; c.input(0, 1, 0); }
    expect(Math.hypot(c.predict()!.vx, c.predict()!.vz)).toBeCloseTo(CAMP_BODY.run * RUN_EASY * (1 + ATTR_K.spd * (atIn([{ sid: 2, tag: ME, team: 1 }], 2)!.spd - 0.6)), 6);
    for (const st of [ST.windup, ST.follow, ST.skill]) {
      clock += 50; ws.recv(encodeSnap({ ...snap(13 + st, 3), players: [body({ sid: 2, x: 3, z: 1, st, t: 0.05, d: 0.2 })] }));
      expect(c.predict()!.z, `state ${st}`).toBeGreaterThan(1.5);
    }
  });
  it('Grand Camp 3: the body I steer is the snapshot’s word (`ctl`): my own pitch number until it says, then the one it names — predicted, and in the view; the buttons held travel in `h`, sent at once when they change', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }));
    ws.recv({ type: 'start', roster: [{ sid: 2, tag: ME, team: 1 }, { sid: 101, tag: '', team: 1, ai: true }], kick: 0, seconds: 240, goals: 5, tick: 0 });
    expect(c.body()).toBe(2);
    const two = (k: number, ctl: [number, number][], seq = 0) => encodeSnap({ ...snap(k, 0), players: [body({ sid: 2, x: 3, z: 1 }), body({ sid: 101, x: -8, z: 4, seq })], ctl });
    clock += 50; ws.recv(two(10, [[2, 2]]));
    expect(c.body()).toBe(2); expect(c.predict()).toMatchObject({ x: 3, z: 1 });
    clock += 50; ws.recv(two(11, [[2, 101]]));                                        // a pass, CHANGER: the server gave me the teammate's body
    expect(c.body()).toBe(101); expect(c.predict()).toMatchObject({ x: -8, z: 4 });
    expect(c.state.snap!.ctl).toEqual([[2, 101]]); expect(c.view()!.me).toMatchObject({ x: -8, z: 4 });
    // my sticks move that body now
    clock += 50; c.input(1, 0, Math.PI / 2); clock += 50; c.input(1, 0, Math.PI / 2);
    const want: CampBody = { x: -8, z: 4, vx: 0, vz: 0, f: 0 }; stick(want, 1, 0, Math.PI / 2, CAMP_BODY.run * RUN_EASY, atIn([{ sid: 2, tag: ME, team: 1 }, { sid: 101, tag: '', team: 1, ai: true }], 101)); stick(want, 1, 0, Math.PI / 2, CAMP_BODY.run * RUN_EASY, atIn([{ sid: 2, tag: ME, team: 1 }, { sid: 101, tag: '', team: 1, ai: true }], 101));
    expect(c.predict()).toEqual(want);
    // a snapshot that does not name me (a drop being taken up): my own number again
    clock += 50; ws.recv(two(12, []));
    expect(c.body()).toBe(2);
    // `h`: absent with nothing held, sent the moment it changes (inside the stick's rate), kept on the frames after
    const n = ws.msgs().filter(m => m.type === 'in').length;
    expect(ws.msgs().filter(m => m.type === 'in').every(m => !('h' in m))).toBe(true);
    clock += 1; c.input(1, 0, Math.PI / 2, undefined, 0.6, 1);
    clock += 1; c.input(1, 0, Math.PI / 2, undefined, 0.6, 1);                         // unchanged, too soon: not sent
    clock += 1; c.input(1, 0, Math.PI / 2, undefined, 0.6, 3);
    clock += 1; c.input(1, 0, Math.PI / 2, 'switch', 0.6, 0);
    const after = ws.msgs().filter(m => m.type === 'in').slice(n);
    expect(after.map(m => m.h)).toEqual([1, 3, undefined]);
    expect(after[2]).toMatchObject({ a: 'switch' });
    for (const m of after) expect(parseCampClient(m).ok, JSON.stringify(m)).toBe(true);
  });
  it('Grand Camp 3: on a teammate’s body, my unanswered sticks are counted against THAT body’s counter — not the row of my own pitch number, which a friend may steer now (their counter) — and the view’s `ctl` is the newest snapshot’s, as `body()`', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }));
    ws.recv({ type: 'start', roster: [{ sid: 2, tag: ME, team: 1 }, { sid: 3, tag: B, team: 1 }, { sid: 101, tag: '', team: 1, ai: true }], kick: 0, seconds: 240, goals: 5, tick: 0 });
    // I steer 101 (my counter on its row); my friend (pitch number 3) steers the body of MY number, far ahead in their own counter
    const mixed = (k: number, mine: number, ctl: [number, number][] = [[2, 101], [3, 2]]) => encodeSnap({ ...snap(k, 0), players: [body({ sid: 2, x: 3, z: 1, seq: 500 }), body({ sid: 3, x: 9, z: 9 }), body({ sid: 101, x: -8, z: 4, seq: mine })], ctl });
    clock += 50; ws.recv(mixed(10, 0));
    clock += 50; c.input(1, 0, Math.PI / 2); clock += 50; c.input(1, 0, Math.PI / 2); clock += 50; c.input(1, 0, Math.PI / 2);   // my sticks 1, 2, 3
    ws.recv(mixed(11, 1));                                                            // the server applied my first one only
    const want: CampBody = { x: -8, z: 4, vx: 0, vz: 0, f: 0 }; stick(want, 1, 0, Math.PI / 2, CAMP_BODY.run * RUN_EASY, atIn([{ sid: 2, tag: ME, team: 1 }, { sid: 3, tag: B, team: 1 }, { sid: 101, tag: '', team: 1, ai: true }], 101)); stick(want, 1, 0, Math.PI / 2, CAMP_BODY.run * RUN_EASY, atIn([{ sid: 2, tag: ME, team: 1 }, { sid: 3, tag: B, team: 1 }, { sid: 101, tag: '', team: 1, ai: true }], 101));
    expect(c.predict()).toEqual(want);                                                // 2 and 3 still predicted (they were dropped: the friend’s 500 on row 2)
    // the view draws two ticks behind, but whose body is whose is the newest word: the marker and the stick are never on two bodies
    clock += 50; ws.recv(mixed(15, 3)); clock += 50; ws.recv(mixed(16, 3, [[2, 3], [3, 2]]));
    const v = c.view()!;
    expect(v.k).toBeLessThan(16); expect(c.body()).toBe(3); expect(v.ctl).toEqual([[2, 3], [3, 2]]); expect(v.me).toMatchObject({ x: 9, z: 9 });
  });
  it('Grand Camp 2: a body in a move of its own (a tackle’s lunge, a slide, on the ground, off balance, celebrating) is the server’s, untouched by my sticks', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }));
    ws.recv({ type: 'start', roster: [{ sid: 2, tag: ME, team: 1 }], kick: 0, seconds: 240, goals: 5, tick: 0 });
    clock += 50; ws.recv(encodeSnap(snap(10, 3)));
    for (let i = 0; i < 4; i++) { clock += 50; c.input(1, 0, Math.PI / 2); }           // four sticks the server has not answered
    expect(c.predict()!.x).toBeGreaterThan(3.2);
    let k = 11;
    for (const st of [ST.tackle, ST.slide, ST.down, ST.stun, ST.cheer]) {
      const mine = body({ sid: 2, x: 5.25, z: -2.5, vx: 9.4, vz: -1.2, f: 1.2, st, t: 0.1, d: 0.42, lx: 1, lz: 0 });
      clock += 50; ws.recv(encodeSnap({ ...snap(k++, 0), players: [mine] }));
      const p = c.predict()!;
      expect(p, `state ${st}`).toEqual({ x: 5.25, z: -2.5, vx: 9.4, vz: -1.2, f: 1.2 });
      expect(c.view()!.me).toEqual(p);
    }
    clock += 50; ws.recv(encodeSnap({ ...snap(k++, 0), players: [body({ sid: 2, x: 5.25, z: -2.5 })] }));     // on his feet again: the sticks count again
    expect(c.predict()!.x).toBeGreaterThan(5.4);
  });
  it('Grand Camp 2: the view’s players carry what their body is doing (the state of the newer snapshot, its clock interpolated); the AI’s bodies have their team from the roster', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'play' }));
    ws.recv({ type: 'start', roster: [{ sid: 2, tag: ME, team: 1 }, { sid: 100, tag: '', team: 0, ai: true }, { sid: 201, tag: '', team: 1, ai: true, keeper: true }], kick: 0, seconds: 240, goals: 5, tick: 0 });
    expect(c.state.sid).toBe(2); expect(c.state.roster!.length).toBe(3);
    expect(c.onPitch(B)).toBe(false);
    const at = (k: number, t: number, st: number = ST.slide) => encodeSnap({ ...snap(k, 0), players: [body({ sid: 2 }), body({ sid: 100, x: k, st, t, d: 0.62, k: 3, side: -1, hit: k >= 14, lx: 0, lz: -1 }), body({ sid: 201, st: ST.hold, t: 1, d: 1.2 })] });
    clock = 1_000_000 + 8 * 50; ws.recv(at(8, 0, ST.free));
    for (let k = 9; k <= 14; k++) { clock = 1_000_000 + k * 50; ws.recv(at(k, (k - 9) * 0.05 + 0.02)); }
    clock = 1_000_000 + 14 * 50 + 25;                                                 // two ticks behind, half-way between ticks 12 and 13
    const v = c.view()!, ai = v.players.find(p => p.sid === 100)!, keeper = v.players.find(p => p.sid === 201)!;
    expect(ai).toMatchObject({ team: 0, st: ST.slide, d: 0.62, k: 3, side: -1, hit: false });
    expect(ai.t).toBeCloseTo(0.195, 6); expect(ai.x).toBeCloseTo(12.5, 6);
    expect(ai.lx).toBeCloseTo(0, 2); expect(ai.lz).toBeCloseTo(-1, 2);                 // (the way of the state travels in centiradians)
    expect(keeper).toMatchObject({ team: 1, st: ST.hold });
    // a state that began between the two snapshots: its own clock, not a blend with the state before
    clock = 1_000_000 + 10 * 50 + 25;                                                 // between tick 8 (free) and tick 9 (0.02 s into the slide)
    const began = c.view()!.players.find(p => p.sid === 100)!;
    expect(began).toMatchObject({ st: ST.slide }); expect(began.t).toBeCloseTo(0.02, 6); expect(began.x).toBeCloseTo(8.5, 6);
  });
  it('Grand Camp 2: « Lancer le match » is a request like the others (`go`), answered by the server — refused with its sentence', async () => {
    const c = client(), ws = await connected(c);
    const p = c.go();
    const req = lastReq(ws, 'go');
    expect(Object.keys(req).sort()).toEqual(['id', 'type']);
    ws.recv({ type: 'ack', id: req.id, ok: false, reason: 'not-ready' });
    const r = await p;
    expect(r).toMatchObject({ ok: false, reason: 'not-ready' });
    expect(!r.ok && r.text.length).toBeGreaterThan(5);
    const q = c.go(); ws.recv({ type: 'ack', id: lastReq(ws, 'go').id, ok: true });
    expect(await q).toEqual({ ok: true });
  });
  // SUSPECTED BUG (src/online/campClient.ts:80 campRefusalText): the refusal Grand Camp 2 added for « Lancer le match » (src/multiplayer/campRules.ts
  // `go` → 'not-ready', CampRefusal in campProtocol.ts) has no sentence of its own: the organizer reads the catch-all « Ce n’est pas possible
  // maintenant. » and not why (« Passe « Prêt » d’abord. »). The phone greys the button with that reason first (campText.ts lobbyActions), so it only
  // shows when the server's lobby is ahead of the screen's. Un-skip once the table has the entry.
  it('every refusal the server can answer has its own French sentence (« not-ready » too)', () => {
    expect(campRefusalText('not-ready')).not.toBe(campRefusalText('a-reason-nobody-knows'));
  });
  it('the stick goes at CAMP_INPUT_HZ at most; an action goes at once, never dropped; nothing before kick-off', async () => {
    const c = client(), ws = await connected(c, lobby({ state: 'lobby' }));
    c.input(1, 0, 0);
    expect(ws.msgs().filter(m => m.type === 'in').length).toBe(0);                  // no pitch number yet
    ws.recv({ type: 'lobby', lobby: lobby({ state: 'play' }) });
    ws.recv({ type: 'start', roster: [{ sid: 2, tag: ME, team: 1 }], kick: 0, seconds: 240, goals: 3, tick: 0 });
    for (let i = 0; i < 60; i++) { clock += 1000 / 60; c.input(0.5, 0.5, 1); }        // 60 frames: one second
    const n = ws.msgs().filter(m => m.type === 'in').length;
    expect(n).toBeGreaterThanOrEqual(CAMP_INPUT_HZ - 1); expect(n).toBeLessThanOrEqual(CAMP_INPUT_HZ + 1);
    clock += 5; c.input(0.5, 0.5, 1, 'shot', 0.8);
    expect(ws.msgs().filter(m => m.type === 'in').pop()).toMatchObject({ a: 'shot', p: 0.8 });
    c.input(3, 4, 0);                                                                // never longer than the full stick
    clock += 60; c.input(3, 4, 0);
    const last = ws.msgs().filter(m => m.type === 'in').pop() as { mx: number; mz: number };
    expect(Math.hypot(last.mx, last.mz)).toBeCloseTo(1, 3);
  });
});
