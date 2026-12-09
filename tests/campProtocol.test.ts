import { describe, expect, it } from 'vitest';
import { ECONOMY } from '../src/economy/config';
import { GAIT } from '../src/game/stride';
import { SHORT } from '../src/districts/matchRules';
import { PITCH } from '../src/game/footballSim';
import {
  CAMP_BODY, CAMP_CURB, CAMP_FEE_MAX, CAMP_MATCH, CAMP_MAX_FRAME, CAMP_RATE, CAMP_SIZES, CAMP_TEAM_NAMES, CAMP_VERSION, campFullPool, campKickoffSpot, campRate, campTeamName,
  campWinnerShare, decodeSnap, encodeSnap, isMatchId, isRequestId, newMatchId, newRequestId, parseCampClient, parseCampServer, parseTerms, stepBody, wrapAngle,
  type CampBody, type CampSnapPlayer, type CampSnapshot,
} from '../src/multiplayer/campProtocol';
import { BODY, ENGINE_DT, KICK_KINDS, SKILL_KINDS, ST } from '../src/multiplayer/campEngine';
import { CampMatch } from '../src/multiplayer/campMatch';
import { campPayoutOp } from '../src/online/campLedger';

/**
 * 1.0.1 Grand Camp (docs/release/GRAND-CAMP-RULES-1.0.1.md): the wire contract between a client and its match object. Every incoming frame strictly
 * shaped (types, ranges, sizes), the rates, the body step both sides run, and the snapshot frame.
 */
const T = 'aaaaaaaaaaaaaaaa', U = 'bbbbbbbbbbbbbbbb', ID = '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0';
const terms = { fee: 1000, size: 10, dist: 'team', open: true, hub: 'corniche' };
const ok = (v: unknown) => { const r = parseCampClient(v); return r.ok ? r.msg : null; };
const why = (v: unknown) => { const r = parseCampClient(v); return r.ok ? 'ok' : `${r.reason}${r.id ? ':id' : ''}`; };

describe('Grand Camp protocol: the organizer’s terms', () => {
  it('the owner’s rules: fee 0 … one ledger operation (default 1 000 F), 6 / 10 / 14 players, team or single, public or private', () => {
    expect(CAMP_FEE_MAX).toBe(ECONOMY.online.opMax);
    expect([...CAMP_SIZES]).toEqual([6, 10, 14]);
    expect(parseTerms(terms)).toEqual(terms);
    for (const fee of [0, 1, 500, 1000, 2500, 5000, 12_345, CAMP_FEE_MAX]) expect(parseTerms({ ...terms, fee })?.fee).toBe(fee);
    for (const fee of [-1, 0.5, CAMP_FEE_MAX + 1, NaN, '1000', null]) expect(parseTerms({ ...terms, fee })).toBeNull();
    for (const size of [6, 10, 14]) expect(parseTerms({ ...terms, size })?.size).toBe(size);
    for (const size of [0, 2, 8, 12, 16, '10']) expect(parseTerms({ ...terms, size })).toBeNull();
    expect(parseTerms({ ...terms, dist: 'single' })?.dist).toBe('single');
    expect(parseTerms({ ...terms, dist: 'top3' })).toBeNull();
    expect(parseTerms({ ...terms, open: 'yes' })).toBeNull();
    expect(parseTerms({ ...terms, hub: 'mermoz' })?.hub).toBe('mermoz');
    expect(parseTerms({ ...terms, hub: 'dakar' })).toBeNull();
    expect(parseTerms({ ...terms, extra: 1 })).toBeNull();
  });
  it('what a player is shown before accepting: the pool if full, a winner’s share (equal teams divide exactly)', () => {
    expect(campFullPool({ fee: 1000, size: 10 })).toBe(10_000);
    expect(campWinnerShare({ fee: 1000, size: 10, dist: 'team' })).toBe(2000);
    expect(campWinnerShare({ fee: 1000, size: 10, dist: 'single' })).toBe(10_000);
    expect(campWinnerShare({ fee: 0, size: 14, dist: 'team' })).toBe(0);
  });
  it('team names: « Rouge » / « Jaune » by default, filtered like nicknames, short, never empty', () => {
    expect(CAMP_TEAM_NAMES).toEqual(['Rouge', 'Jaune']);
    expect(campTeamName('  Les   Lions  ')).toBe('Les Lions');
    expect(campTeamName('Ndar <b>FC</b>!!')).toBe('Ndar bFCb');
    expect(campTeamName('Téranga Boys United')).toBe('Téranga Boys');
    expect(campTeamName('🔥🔥')).toBeNull();
    expect(campTeamName('')).toBeNull();
    expect(campTeamName(42)).toBeNull();
    expect(campTeamName('x'.repeat(200))).toBeNull();
  });
  it('match ids: 16 lower-case hex characters, made fresh', () => {
    const a = newMatchId(), b = newMatchId();
    expect(isMatchId(a) && isMatchId(b) && a !== b).toBe(true);
    for (const bad of ['ABCDEF0123456789', 'abc', '0123456789abcdef0', null]) expect(isMatchId(bad)).toBe(false);
  });
});

describe('Grand Camp protocol: client frames', () => {
  it('requests: every type, strictly shaped, answered by id', () => {
    expect(ok({ type: 'create', id: ID, terms })).toEqual({ type: 'create', id: ID, terms });
    expect(ok({ type: 'join', id: ID })).toEqual({ type: 'join', id: ID });
    expect(ok({ type: 'join', id: ID, team: 1 })).toEqual({ type: 'join', id: ID, team: 1 });
    expect(ok({ type: 'team', id: ID, team: 0 })).toEqual({ type: 'team', id: ID, team: 0 });
    expect(ok({ type: 'rename', id: ID, team: 1, name: ' Les Lions ' })).toEqual({ type: 'rename', id: ID, team: 1, name: 'Les Lions' });
    expect(ok({ type: 'ready', id: ID })).toEqual({ type: 'ready', id: ID });
    expect(ok({ type: 'ready', id: ID, fund: 600 })).toEqual({ type: 'ready', id: ID, fund: 600 });
    for (const type of ['leave', 'unready', 'cancel'] as const) expect(ok({ type, id: ID })).toEqual({ type, id: ID });
    expect(ok({ type: 'remove', id: ID, tag: T })).toEqual({ type: 'remove', id: ID, tag: T });
    expect(ok({ type: 'invite', id: ID, tags: [T, U, T] })).toEqual({ type: 'invite', id: ID, tags: [T, U] });
  });
  it('refuses the wrong type, field, value or size — with the id when it had a readable one', () => {
    expect(why({ type: 'start', id: ID })).toBe('invalid');                       // a client never starts a match
    expect(why({ type: 'join', id: ID, team: 2 })).toBe('invalid:id');
    expect(why({ type: 'join', id: 'short' })).toBe('invalid');
    expect(why({ type: 'join' })).toBe('invalid');
    expect(why({ type: 'join', id: ID, sneaky: true })).toBe('invalid:id');
    expect(why({ type: 'create', id: ID, terms: { ...terms, fee: -5 } })).toBe('invalid:id');
    expect(why({ type: 'rename', id: ID, team: 0, name: '!!!' })).toBe('invalid:id');
    expect(why({ type: 'ready', id: ID, fund: -1 })).toBe('invalid:id');
    expect(why({ type: 'ready', id: ID, fund: 1.5 })).toBe('invalid:id');
    expect(why({ type: 'remove', id: ID, tag: 'nobody' })).toBe('invalid:id');
    expect(why({ type: 'invite', id: ID, tags: [] })).toBe('invalid:id');
    expect(why({ type: 'invite', id: ID, tags: Array(21).fill(T) })).toBe('invalid:id');
    expect(why([])).toBe('invalid'); expect(why(null)).toBe('invalid'); expect(why('join')).toBe('invalid');
  });
  it('a request id is a uuid made on the device, nothing else: never a shape of the server’s own ids (a payout, a hold, a release)', () => {
    // a crafted « Prêt » id equal to an opponent's payout op once locked a whole pool (the review's C1): refused here, before the match sees it
    const forged = [campPayoutOp('a1b2c3d4e5f60718', T), `h-a1b2c3d4e5f60718-${T}-1`, `r-a1b2c3d4e5f60718-${T}-1`, 'A'.repeat(64), 'hold-other-press', '0f1e2d3c4b5a69788796a5b4c3d2e1f0'];
    for (const id of forged) { expect(isRequestId(id)).toBe(false); expect(why({ type: 'ready', id })).toBe('invalid'); }
    for (const id of [ID, ID.toUpperCase(), '00000000-0000-4000-8000-000000000004']) expect(isRequestId(id)).toBe(true);
    const made = new Set(Array.from({ length: 50 }, () => newRequestId()));
    expect(made.size).toBe(50);
    for (const id of made) expect(isRequestId(id)).toBe(true);
    // a browser without crypto.randomUUID (older Safari): still a uuid, from getRandomValues
    const c = globalThis.crypto as Crypto & { randomUUID?: unknown }, own = Object.prototype.hasOwnProperty.call(c, 'randomUUID'), had = c.randomUUID;
    try { Object.defineProperty(c, 'randomUUID', { value: undefined, configurable: true }); expect(isRequestId(newRequestId())).toBe(true); }
    finally { if (own) Object.defineProperty(c, 'randomUUID', { value: had, configurable: true }); else delete (c as unknown as Record<string, unknown>).randomUUID; }
  });
  it('the stick: a move vector no longer than the full stick (longer is an impossible move), a finite facing, an action with a power 0…1', () => {
    expect(ok({ type: 'in', s: 7, mx: 0.6, mz: -0.8, f: 1 })).toEqual({ type: 'in', s: 7, mx: 0.6, mz: -0.8, f: 1 });
    const just = ok({ type: 'in', s: 8, mx: 1.005, mz: 0, f: 0 }) as { mx: number };
    expect(just.mx).toBeCloseTo(1, 9);                                            // rounding at the stick's edge: brought back to the full stick
    expect(ok({ type: 'in', s: 9, mx: 1.2, mz: 0, f: 0 })).toBeNull();            // faster than the run: refused
    expect(ok({ type: 'in', s: 9, mx: 0.9, mz: 0.9, f: 0 })).toBeNull();
    expect(ok({ type: 'in', s: 9, mx: NaN, mz: 0, f: 0 })).toBeNull();
    expect(ok({ type: 'in', s: 9, mx: 0, mz: 0, f: Infinity })).toBeNull();
    expect(ok({ type: 'in', s: -1, mx: 0, mz: 0, f: 0 })).toBeNull();
    expect(ok({ type: 'in', s: 1.5, mx: 0, mz: 0, f: 0 })).toBeNull();
    expect((ok({ type: 'in', s: 1, mx: 0, mz: 0, f: 7 }) as { f: number }).f).toBeCloseTo(wrapAngle(7), 9);
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'shot', p: 0.8 })).toEqual({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'shot', p: 0.8 });
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'dribble' })).toMatchObject({ a: 'dribble', p: 0.6 });
    // Grand Camp 4: the pad's actions — ✕ pass, △ through ball, ○ lob or slide, □ shot or standing tackle, GESTE, CHANGER — and nothing else
    for (const a of ['pass', 'through', 'lob', 'shot', 'dribble', 'switch', 'tackle', 'slide']) expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a }), a).toEqual({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a, p: 0.6 });
    for (const a of ['cross', 'skill', 'sprint', 'contain', 'Pass', '', 'pass ', 0, 1, null, true, ['pass'], { a: 'pass' }]) expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a }), JSON.stringify(a)).toBeNull();
    // the buttons held (`h`: 1 SPRINT, 2 the keeper comes out, 4 contain): a whole number 0…7, left out of the frame when nothing is held
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, h: 1 })).toEqual({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, h: 1 });
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'through', p: 0.4, h: 3 })).toEqual({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'through', p: 0.4, h: 3 });
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, h: 2 })).toMatchObject({ h: 2 });
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, h: 0 })).toEqual({ type: 'in', s: 1, mx: 0, mz: 1, f: 0 });
    for (const h of [8, -1, 1.5, NaN, '1', true, null, [1]]) expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, h }), JSON.stringify(h)).toBeNull();
    // every frame the parser accepts survives the wire as it is
    for (const m of [{ type: 'in', s: 4, mx: 0.6, mz: -0.8, f: 1, a: 'switch', p: 0.6, h: 1 }, { type: 'in', s: 5, mx: 0, mz: 0, f: -2, h: 3 }, { type: 'in', s: 6, mx: 0, mz: 1, f: 0, a: 'tackle', p: 1 }])
      expect(ok(JSON.parse(JSON.stringify(ok(m))))).toEqual(m);
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, a: 'pass', p: 1.2 })).toBeNull();
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, p: 0.5 })).toBeNull();      // a power without an action
    expect(ok({ type: 'in', s: 1, mx: 0, mz: 1, f: 0, x: 3 })).toBeNull();        // never a position: the server integrates the body
  });
  it('rates: up to the limit, then dropped, then the socket is closed; a new second starts again', () => {
    const w = { at: 0, n: 0 }, seen: string[] = [];
    for (let i = 0; i < CAMP_RATE.inputAbuse + 1; i++) seen.push(campRate(w, 500, CAMP_RATE.inputs, CAMP_RATE.inputAbuse));
    expect(seen.filter(x => x === 'ok').length).toBe(CAMP_RATE.inputs);
    expect(seen.filter(x => x === 'drop').length).toBe(CAMP_RATE.inputAbuse - CAMP_RATE.inputs);
    expect(seen[seen.length - 1]).toBe('abuse');
    expect(campRate(w, 1600, CAMP_RATE.inputs, CAMP_RATE.inputAbuse)).toBe('ok');
    expect(CAMP_MAX_FRAME).toBeLessThanOrEqual(16_384);
  });
});

describe('Grand Camp protocol: the match on the wire', () => {
  /** A body in a snapshot: free unless said otherwise. */
  const body = (o: Partial<CampSnapPlayer> & { sid: number }): CampSnapPlayer => ({ x: 0, z: 0, vx: 0, vz: 0, f: 0, seq: 0, st: ST.free, t: 0, d: 0, k: 0, side: 1, hit: false, lx: 0, lz: 1, ...o });
  const snap: CampSnapshot = {
    k: 1234, clock: 61.25, half: 1, phase: 'play', score: [2, 1],
    ball: { x: 3.456, z: -7.891, h: 0.11, vx: 12.345, vz: -0.5, vh: 1.2 },
    players: [
      body({ sid: 1, x: -10.123, z: 4.567, vx: 6.5, vz: -1.25, f: 1.5708, seq: 812 }),
      body({ sid: 7, x: 19.7, z: -16.7, f: -3.1, st: ST.slide, t: 0.2345, d: 0.62, side: -1, hit: true, lx: Math.sin(2.2), lz: Math.cos(2.2) }),
      body({ sid: 100, st: ST.skill, t: 0.1, d: 0.3, k: SKILL_KINDS.indexOf('dragback'), side: 1, lx: Math.sin(-1.1), lz: Math.cos(-1.1) }),
      body({ sid: 201, st: ST.windup, t: 0.05, d: 0.16, k: KICK_KINDS.indexOf('throw'), side: -1 }),
    ],
    own: 1, ownTeam: 0, taker: -1, ctl: [[1, 100], [7, 7]],
  };
  it('a snapshot round-trips to the centimetre — the bodies’ states with it — and the client accepts what the server sends', () => {
    expect(CAMP_VERSION).toBe(8);
    const w = encodeSnap(snap), back = decodeSnap(w);
    expect(back.k).toBe(1234); expect(back.clock).toBeCloseTo(61.3, 5); expect(back.phase).toBe('play'); expect(back.score).toEqual([2, 1]);
    expect(Math.abs(back.ball.x - 3.456)).toBeLessThan(0.006); expect(Math.abs(back.players[0].f - 1.5708)).toBeLessThan(0.006);
    expect(back.players.map(p => p.seq)).toEqual([812, 0, 0, 0]);
    expect({ own: back.own, ownTeam: back.ownTeam, taker: back.taker }).toEqual({ own: 1, ownTeam: 0, taker: -1 });
    // Grand Camp 2: what a client draws a body with — the state, its clock and length (to the hundredth), its kind, the foot, the contact, the state's way
    back.players.forEach((p, i) => {
      const q = snap.players[i];
      expect({ sid: p.sid, st: p.st, k: p.k, side: p.side, hit: p.hit }).toEqual({ sid: q.sid, st: q.st, k: q.k, side: q.side, hit: q.hit });
      for (const key of ['x', 'z', 'vx', 'vz', 't', 'd', 'lx', 'lz'] as const) expect(Math.abs(p[key] - q[key]), `${q.sid}.${key}`).toBeLessThan(0.0051);
      expect(Math.hypot(p.lx, p.lz)).toBeCloseTo(1, 9);
    });
    // every state and every kind of kick and of skill fits the row
    for (const st of Object.values(ST)) for (let k = 0; k < Math.max(KICK_KINDS.length, SKILL_KINDS.length); k++) for (const side of [1, -1] as const) for (const hit of [true, false]) {
      const one = decodeSnap(encodeSnap({ ...snap, players: [body({ sid: 3, st, k, side, hit })] })).players[0];
      expect({ st: one.st, k: one.k, side: one.side, hit: one.hit }).toEqual({ st, k, side, hit });
    }
    expect(w.p.every(r => r.length === 12 && r.every(Number.isSafeInteger))).toBe(true);
    expect(parseCampServer(JSON.parse(JSON.stringify(w)))).not.toBeNull();
    expect(parseCampServer({ ...w, b: [1, 2, 3] })).toBeNull();
    expect(parseCampServer({ ...w, p: [[1, 2, 3, 4, 5, 6, 0.5]] })).toBeNull();
    expect(parseCampServer({ ...w, p: [[1, 2, 3, 4, 5, 6, 7]] })).toBeNull();          // a version-1 row (7 numbers): not this protocol's
    expect(parseCampServer({ ...w, p: [[...w.p[0], 0]] })).toBeNull();
    expect(parseCampServer({ type: 'news' })).toBeNull();                         // a newer server's message: ignored
    // Grand Camp 3: whose body is whose (`ctl`, on the wire `ct`) — pairs of whole numbers, as sent; none when nobody steers anything
    expect(w.ct).toEqual([[1, 100], [7, 7]]); expect(back.ctl).toEqual([[1, 100], [7, 7]]);
    expect(back.ctl).not.toBe(snap.ctl); expect(back.ctl[0]).not.toBe(snap.ctl[0]);   // (a copy: the wire does not share the match's arrays)
    expect(decodeSnap(JSON.parse(JSON.stringify(w)) as typeof w).ctl).toEqual(snap.ctl);
    expect(decodeSnap(encodeSnap({ ...snap, ctl: [] })).ctl).toEqual([]);
    expect(parseCampServer({ ...w, ct: [] })).not.toBeNull();
    const { ct: _ct, ...v2 } = w;
    expect(parseCampServer(v2)).toBeNull();                                         // a version-2 snapshot (no `ct`): not this protocol's
    for (const ct of [[[1]], [[1, 2, 3]], [[1, 0.5]], [[1, '2']], [1, 2], 'x', null, { 0: [1, 2] }]) expect(parseCampServer({ ...w, ct }), JSON.stringify(ct)).toBeNull();
  });
  it('a real match’s snapshots survive the wire: 5 a side with the AI and both keepers is 12 rows, 7 a side 16, each frame well inside the largest one', () => {
    for (const perSide of [3, 5, 7]) {
      const m = new CampMatch([{ sid: 1, team: 0 }, { sid: 2, team: 1 }], { seed: 5, perSide });
      let largest = 0;
      for (let i = 0; i < 20 * 12; i++) {
        m.input(1, i + 1, 1, 0, Math.PI / 2, i % 25 === 5 ? 'dribble' : i % 25 === 15 ? 'shot' : undefined);       // tackles and slides among the states sent
        m.step();
        const s = m.snapshot(), w = JSON.parse(JSON.stringify(encodeSnap(s))) as ReturnType<typeof encodeSnap>;
        expect(parseCampServer(w)).not.toBeNull();
        const back = decodeSnap(w);
        expect(back.players.length).toBe(2 * (perSide + 1));
        for (let j = 0; j < s.players.length; j++) {
          const p = s.players[j], q = back.players[j];
          expect(Math.abs(q.x - p.x)).toBeLessThan(0.0051); expect(Math.abs(q.z - p.z)).toBeLessThan(0.0051);
          expect({ sid: q.sid, st: q.st, k: q.k, side: q.side, hit: q.hit, seq: q.seq }).toEqual({ sid: p.sid, st: p.st, k: p.k, side: p.side, hit: p.hit, seq: p.seq });
        }
        largest = Math.max(largest, JSON.stringify(w).length);
      }
      // size: 20 of these a second to every player (measured on the wire by scripts/check-grand-camp.mjs)
      expect(largest, `${perSide} a side`).toBeLessThan(110 + 75 * 2 * (perSide + 1));
      expect(largest).toBeLessThan(CAMP_MAX_FRAME / 4);
    }
  });
  it('Grand Camp 2 on the wire: « go », the terms’ level, a roster with the AI’s bodies, the football’s new events', () => {
    expect(ok({ type: 'go', id: ID })).toEqual({ type: 'go', id: ID });
    expect(why({ type: 'go' })).toBe('invalid'); expect(why({ type: 'go', id: ID, now: true })).toBe('invalid:id');
    for (const level of [0, 1, 2]) expect(parseTerms({ ...terms, level })).toEqual({ ...terms, level });
    expect(parseTerms(terms)).toEqual(terms);                                      // none given: the server plays the normal one
    for (const level of [3, -1, 1.5, '1', null]) expect(parseTerms({ ...terms, level }), String(level)).toBeNull();
    const start = (roster: unknown[]) => parseCampServer({ type: 'start', roster, kick: 0, seconds: 240, goals: 5, tick: 0 });
    expect(start([{ sid: 1, tag: T, team: 0 }, { sid: 100, tag: '', team: 0, ai: true }, { sid: 200, tag: '', team: 0, ai: true, keeper: true }, { sid: 201, tag: '', team: 1, ai: true, keeper: true }])).not.toBeNull();
    expect(start([{ sid: 100, tag: '', team: 0 }])).toBeNull();                    // no tag and not the AI's: nobody
    expect(start([{ sid: 1, tag: 'x', team: 0, ai: true }])).toBeNull();
    expect(parseCampServer({ type: 'ev', e: ['tackle', 'slide', 'save', 'skill', 'block', 'steal', 'catch', 'whiff'].map((k, i) => ({ n: i + 1, k, c: 10, team: 1, who: 100, d: 'won' })) })).not.toBeNull();
    expect(parseCampServer({ type: 'result', result: { end: 'friendly', total: 1000, payouts: [{ tag: T, amount: 1000 }], money: 'settled' } })).not.toBeNull();
    expect(parseCampServer({ type: 'ack', id: ID, ok: false, reason: 'not-ready' })).not.toBeNull();
  });
  it('events, money and the result are checked before the client relies on them', () => {
    expect(parseCampServer({ type: 'ev', e: [{ n: 1, k: 'kickoff', c: 0, team: 0 }, { n: 2, k: 'goal', c: 231, team: 0, who: 5, sc: [1, 0] }] })).not.toBeNull();
    expect(parseCampServer({ type: 'ev', e: [{ n: 0, k: 'goal', c: 1 }] })).toBeNull();
    expect(parseCampServer({ type: 'money', step: 'hold', op: ID, amount: 1000, balance: 4000 })).not.toBeNull();
    expect(parseCampServer({ type: 'money', step: 'gift', op: ID, amount: 1000 })).toBeNull();
    expect(parseCampServer({ type: 'result', result: { end: 'win', total: 10_000, payouts: [{ tag: T, amount: 2000 }], money: 'settled' } })).not.toBeNull();
    expect(parseCampServer({ type: 'result', result: { end: 'win', total: 10_000, payouts: [{ tag: 'x', amount: 2000 }], money: 'settled' } })).toBeNull();
  });
});

describe('Grand Camp protocol: bodies and line-ups', () => {
  it('the body step: never faster than the run, stopped by the curb, turns at a bounded rate, the same numbers every time', () => {
    expect(CAMP_BODY.run).toBe(GAIT.run);
    // the clock is the single-device match's; Grand Camp 2 plays to more goals than its first-to-3
    expect(CAMP_MATCH.seconds).toBe(SHORT.seconds); expect(CAMP_MATCH.goals).toBeGreaterThanOrEqual(SHORT.goals);
    // the client predicts with the engine's own body (src/multiplayer/campEngine.ts BODY)
    expect(CAMP_BODY).toEqual({ run: BODY.run, acc: BODY.acc, dec: BODY.dec, turn: BODY.turn, radius: BODY.radius });
    const b: CampBody = { x: 0, z: 0, vx: 0, vz: 0, f: 0 }, dt = 1 / 20;
    let top = 0;
    for (let i = 0; i < 400; i++) { stepBody(b, 1, 0, Math.PI / 2, dt); top = Math.max(top, Math.hypot(b.vx, b.vz)); }
    expect(top).toBeLessThanOrEqual(CAMP_BODY.run + 1e-9);
    expect(b.x).toBe(CAMP_CURB.x); expect(CAMP_CURB.x).toBeLessThan(PITCH.ex);
    expect(b.vx).toBe(0);                                                         // stopped by the curb, not pressed against it
    expect(b.f).toBeCloseTo(Math.PI / 2, 9);
    const c: CampBody = { x: 0, z: 0, vx: 0, vz: 0, f: 0 };
    stepBody(c, 0, 0, Math.PI, dt);
    expect(Math.abs(c.f)).toBeCloseTo(Math.min(Math.PI, CAMP_BODY.turn * dt), 9);  // one tick turns at most turn × dt
    const run = () => { const x: CampBody = { x: 1, z: 2, vx: 0, vz: 0, f: 0 }; for (let i = 0; i < 50; i++) stepBody(x, Math.sin(i), Math.cos(i * 0.7) * 0.5, i * 0.3, dt); return x; };
    expect(run()).toEqual(run());
    // a stick longer than the full one runs no faster; half a stick is half the run
    const long: CampBody = { x: 0, z: 0, vx: 0, vz: 0, f: 0 }, half: CampBody = { x: 0, z: 0, vx: 0, vz: 0, f: 0 };
    for (let i = 0; i < 120; i++) { stepBody(long, 0, 3, 0, ENGINE_DT); stepBody(half, 0, 0.5, 0, ENGINE_DT); }
    expect(Math.hypot(long.vx, long.vz)).toBeCloseTo(CAMP_BODY.run, 9); expect(Math.hypot(half.vx, half.vz)).toBeCloseTo(CAMP_BODY.run / 2, 9);
  });
  it('Grand Camp 2, the body’s acceleration and cutting: up to the run at `acc`, braking and cutting back at `dec` (sharper), slower with the ball (`top`)', () => {
    const B = CAMP_BODY, dt = ENGINE_DT, fresh = (): CampBody => ({ x: 0, z: 0, vx: 0, vz: 0, f: 0 });
    expect(B.dec).toBeGreaterThan(B.acc);
    // from standing: the speed grows by acc × dt a step (the first steps), the last of the pace more slowly: at the run after run / acc seconds at
    // the soonest, well within twice that
    const d = fresh(); let steps = 0;
    stepBody(d, 0, 1, 0, dt);
    expect(Math.hypot(d.vx, d.vz)).toBeCloseTo(Math.min(B.run, B.acc * dt), 9);
    for (steps = 1; Math.hypot(d.vx, d.vz) < B.run - 1e-9 && steps < 600; steps++) stepBody(d, 0, 1, 0, dt);
    expect(steps * dt).toBeGreaterThanOrEqual(B.run / B.acc - dt - 1e-9); expect(steps * dt).toBeLessThanOrEqual(2 * B.run / B.acc);
    // the stick let go at full pace: stopped after run / dec seconds — sooner than it took to get going
    let stop = 0;
    for (; Math.hypot(d.vx, d.vz) > 1e-9 && stop < 600; stop++) stepBody(d, 0, 0, 0, dt);
    expect(stop * dt).toBeLessThanOrEqual(B.run / B.dec + 2 * dt); expect(stop).toBeLessThan(steps);
    // a cut back the other way from full pace: the speed changes by dec × dt a step, never more
    const e = fresh(); for (let i = 0; i < 60; i++) stepBody(e, 0, 1, 0, dt);
    for (let i = 0; i < 40; i++) {
      const vx = e.vx, vz = e.vz; stepBody(e, 0, -1, Math.PI, dt);
      expect(Math.hypot(e.vx - vx, e.vz - vz)).toBeLessThanOrEqual(B.dec * dt + 1e-9);
    }
    expect(e.vz).toBeCloseTo(-B.run, 9);
    // a 90° cut at full pace takes a moment (the weight) but under half a second
    const g = fresh(); for (let i = 0; i < 60; i++) stepBody(g, 0, 1, 0, dt);
    let cut = 0; for (; (Math.abs(g.vz) > 0.05 || g.vx < B.run - 0.05) && cut < 600; cut++) stepBody(g, 1, 0, Math.PI / 2, dt);
    expect(cut * dt).toBeGreaterThan(0.2); expect(cut * dt).toBeLessThan(0.5);
    // `top`: the run with the ball at the foot is slower (the engine's BODY.ballRun), at any stick
    const h = fresh(); let fastest = 0;
    for (let i = 0; i < 120; i++) { stepBody(h, Math.sin(i * 0.05), Math.cos(i * 0.05), 0, dt, BODY.ballRun); fastest = Math.max(fastest, Math.hypot(h.vx, h.vz)); }
    expect(fastest).toBeLessThanOrEqual(BODY.ballRun + 1e-9); expect(fastest).toBeGreaterThan(BODY.ballRun * 0.9); expect(BODY.ballRun).toBeLessThan(B.run);
  });
  it('kick-off line-ups: the kicking team in its half with its centre forward on the ball, the other outside the centre circle', () => {
    for (const n of [3, 5, 7]) for (const team of [0, 1] as const) for (const kicking of [true, false]) {
      for (let slot = 0; slot < n; slot++) {
        const k = campKickoffSpot(n, team, slot, kicking), d = team === 0 ? 1 : -1;
        expect(k.x * d).toBeLessThanOrEqual(0);
        if (!kicking) expect(Math.hypot(k.x, k.z)).toBeGreaterThan(3.2);
        if (kicking && slot === n - 1) expect(Math.hypot(k.x, k.z)).toBeLessThan(0.7);
        expect(Math.abs(k.x)).toBeLessThan(PITCH.hx); expect(Math.abs(k.z)).toBeLessThan(PITCH.hz);
        expect(Math.sin(k.f) * d).toBeCloseTo(1, 9);                              // facing the goal it attacks
      }
    }
  });
});
