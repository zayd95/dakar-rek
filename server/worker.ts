import { DurableObject } from 'cloudflare:workers';
import { isHub, nickname, lookIndex, deviceKey, parseMove, parseBall, recordTag, appearanceCode, homeHost, BALL_FEATURE, PROTOCOL_VERSION, ROOM_CAPACITY, MAX_ROOMS_PER_HUB, type Peer, type ServerMessage, type ChatMessage } from '../src/multiplayer/protocol';
import { parseChatRequest, parseReport, rateLimit, nearRecipients, isPrivateSpace, DedupeMemory, type ChatFailure } from '../src/multiplayer/chatRules';
import { ECONOMY } from '../src/economy/config';
import type { HubId } from '../src/core/types';
import { CAMP_FEATURE, CAMP_VERSION, isMatchId } from '../src/multiplayer/campProtocol';
import { Social } from './social';
import { GrandCamp } from './camp';

export { Social };
interface Env {
  ASSETS: Fetcher; ROOMS: DurableObjectNamespace<CityRoom>; /** By name: `<hub>` allocates the presence rooms; `camp:<match>` and `list:<hub>` are Grand Camp's (1.0.1). */ LOBBIES: DurableObjectNamespace<HubLobby>; SOCIAL: DurableObjectNamespace<Social>;
  ALLOWED_ORIGINS?: string; CAMP_TEST_CLOCK?: string; CAMP_TEST_FAIL?: string;
}
interface Session {
  id: string; name: string; look: number; tag?: string; rec?: string; app?: string; hub: HubId; room: number; peer: Peer | null; windowAt: number; messages: number;
  /** Accepted chat timestamps (sliding window) and players already reported by this connection. */
  chat?: number[]; reported?: string[];
  /** Kickabout ball relays (src/game/kickabout.ts): this second's window and count, kept apart from the presence budget. */
  ballAt?: number; balls?: number;
}
/** Ball states relayed per second at most (the client sends 10); more are dropped, far more ends the session. */
const BALL_RATE = 15, BALL_ABUSE = 60;
const MAX_REPORTS_PER_CONNECTION = 20;
/** Largest frame accepted: a full chat message (CHAT_MAX_CHARS, any script or emoji) plus its envelope. */
const MAX_FRAME = 4096;
const CHAT_DEDUPE_TTL = 15 * 60_000;
/**
 * Public tag = hash of the private device key. Lets players mute/block across reconnects; the key itself is never broadcast. LD2.0-B: it is also the
 * player's account address (`/api/me` → SOCIAL `acct:<tag>`), so a player met in the street can be messaged.
 */
export async function publicTag(key: string | null): Promise<string | undefined> {
  if (!key) return undefined;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`dakar-rek:tag:${key}`)));
  return [...digest.slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return Response.json({ ok: true, protocol: PROTOCOL_VERSION, roomCapacity: ROOM_CAPACITY, features: [CAMP_FEATURE] }, { headers: { 'Cache-Control': 'no-store' } });
    const originRejected = () => { const origin = request.headers.get('Origin'); return !!origin && origin !== url.origin && !env.ALLOWED_ORIGINS?.split(',').map(x => x.trim()).includes(origin); };
    if (url.pathname === '/api/me') {
      // LD2.0-B: the player's own account (Messages, Teranga Money, invitations, meetings): one socket handed to SOCIAL `acct:<tag>`
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required', { status: 426 });
      if (originRejected()) return new Response('Origin rejected', { status: 403 });
      const key = deviceKey(url.searchParams.get('key'));
      if (!key) return new Response('Device key required', { status: 400 });
      const tag = (await publicTag(key))!;
      const forwarded = new URL(request.url); forwarded.searchParams.delete('key');   // the key never goes further than here
      const headers = new Headers(request.headers); headers.set('X-Dakar-Tag', tag);
      return env.SOCIAL.getByName(`acct:${tag}`).fetch(new Request(forwarded, { method: 'GET', headers }));
    }
    if (url.pathname === '/api/camp') {
      // 1.0.1 Grand Camp: one socket per player and match, handed to the match's object `camp:<match>` with the player's tag (the key goes no further)
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required', { status: 426 });
      if (originRejected()) return new Response('Origin rejected', { status: 403 });
      const key = deviceKey(url.searchParams.get('key'));
      if (!key) return new Response('Device key required', { status: 400 });
      const match = url.searchParams.get('match');
      if (!isMatchId(match)) return new Response('Unknown match', { status: 400 });
      const tag = (await publicTag(key))!;
      const forwarded = new URL(request.url); forwarded.searchParams.delete('key');
      const headers = new Headers(request.headers); headers.set('X-Dakar-Tag', tag); headers.set('X-Camp-Match', match);
      return env.LOBBIES.getByName(`camp:${match}`).fetch(new Request(forwarded, { method: 'GET', headers }));
    }
    if (url.pathname === '/api/camp/list') {
      // the lobbies of a district that take players (the private ones only to their organizer and the invited: the key, when given, says who asks)
      if (request.method !== 'GET') return new Response('GET only', { status: 405 });
      if (originRejected()) return new Response('Origin rejected', { status: 403 });
      const hub = url.searchParams.get('hub');
      if (!isHub(hub)) return new Response('Unknown hub', { status: 400 });
      const key = deviceKey(url.searchParams.get('key')), tag = key ? (await publicTag(key))! : null;
      const matches = await env.LOBBIES.getByName(`list:${hub}`).campList(hub, tag);
      return Response.json({ feature: CAMP_FEATURE, v: CAMP_VERSION, matches }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/api/presence') {
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required', { status: 426 });
      if (originRejected()) return new Response('Origin rejected', { status: 403 });
      const hub = url.searchParams.get('hub');
      if (!isHub(hub)) return new Response('Unknown hub', { status: 400 });
      const requestedRoom = url.searchParams.get('room');
      if (requestedRoom !== null && (!/^\d+$/.test(requestedRoom) || +requestedRoom < 1 || +requestedRoom > MAX_ROOMS_PER_HUB)) return new Response('Unknown room', { status: 400 });
      return env.LOBBIES.getByName(hub).fetch(request);
    }
    if (url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

/**
 * One allocator per hub; room capacity is enforced atomically in CityRoom.
 *
 * The same class also answers for Grand Camp (server/camp.ts, inherited), chosen by the object's name: a free Cloudflare account holds 100 Durable Object
 * classes, every branch preview takes one per class, and with the account full a release that brings a new class is refused (23 November and 13 December 2026).
 * Nothing is shared but the class: each name is an object with its own storage, and the two roles' keys differ. The path decides (the Worker sets it; a client's
 * header cannot): `/api/camp` is a match's socket, and only a match's object ever holds hibernating sockets or an alarm.
 */
export class HubLobby extends GrandCamp<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/camp') return super.fetch(request);
    if (url.pathname === '/vacancy') {
      const room = Number(url.searchParams.get('room'));
      if (room >= 1 && room <= MAX_ROOMS_PER_HUB) {
        const preferred = await this.ctx.storage.get<number>('preferred') ?? 1;
        if (room < preferred) await this.ctx.storage.put('preferred', room);
      }
      return new Response(null, { status: 204 });
    }
    const hub = url.searchParams.get('hub');
    if (!isHub(hub)) return new Response('Unknown hub', { status: 400 });
    const specific = Number(url.searchParams.get('room')) || null;
    let room = specific ?? (await this.ctx.storage.get<number>('preferred') ?? 1);
    // Bound work per join; a full city returns a retryable response instead of unbounded fanout.
    for (let tries = 0; tries < 8 && room <= MAX_ROOMS_PER_HUB; tries++, room++) {
      const forwarded = new URL(request.url); forwarded.searchParams.set('room', String(room));
      const response = await this.env.ROOMS.getByName(`${hub}:${room}`).fetch(new Request(forwarded, request));
      if (response.status !== 409 || specific) return response;
      await this.ctx.storage.put('preferred', Math.min(room + 1, MAX_ROOMS_PER_HUB));
    }
    return new Response('Rooms busy, retry shortly', { status: 503, headers: { 'Retry-After': '3' } });
  }
}

export class CityRoom extends DurableObject<Env> {
  private sessions = new Map<WebSocket, Session>();
  /** LD2.0-B: the host accounts' answers to « may this guest be in my home? » (`home:<tag>` spaces), kept ECONOMY.online.visitCacheMs. */
  private visits = new Map<string, { ok: boolean; at: number }>();
  /**
   * Delivered chat ids: a bounded memory, backed by small `chat:<id>` storage entries so a resend after a reconnect is
   * still recognised when the room has hibernated in between. Entries older than CHAT_DEDUPE_TTL are pruned.
   * Clients also drop ids they already showed (a reconnect may land in another room).
   */
  private delivered = new DedupeMemory<{ delivered: number; at: number }>();
  private chatWrites = 0;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    for (const ws of ctx.getWebSockets()) { const session = ws.deserializeAttachment() as Session | null; if (session) this.sessions.set(ws, session); }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async fetch(request: Request): Promise<Response> {
    if (this.sessions.size >= ROOM_CAPACITY) return new Response('Room full', { status: 409 });
    const url = new URL(request.url), hub = url.searchParams.get('hub'), room = Number(url.searchParams.get('room'));
    if (!isHub(hub) || room < 1 || room > MAX_ROOMS_PER_HUB || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Invalid room', { status: 400 });
    const tag = await publicTag(deviceKey(url.searchParams.get('key')));
    if (this.sessions.size >= ROOM_CAPACITY) return new Response('Room full', { status: 409 });
    const [client, server] = Object.values(new WebSocketPair());
    const rec = recordTag(url.searchParams.get('rec')), app = appearanceCode(url.searchParams.get('app'));   // (app: the studio's look, strictly shaped; absent from older clients)
    const session: Session = { id: crypto.randomUUID(), name: nickname(url.searchParams.get('name')), look: lookIndex(url.searchParams.get('look')), tag, ...(rec ? { rec } : {}), ...(app ? { app } : {}), hub, room, peer: null, windowAt: Date.now(), messages: 0, chat: [], reported: [] };
    this.ctx.acceptWebSocket(server); server.serializeAttachment(session); this.sessions.set(server, session);
    this.send(server, { type: 'welcome', version: PROTOCOL_VERSION, id: session.id, hub, room, time: Date.now(), count: this.sessions.size, peers: [...this.sessions.values()].flatMap(s => s.peer ? [homeHost(s.peer.space) ? masked(s.peer) : s.peer] : []), features: [BALL_FEATURE, CAMP_FEATURE] });
    this.broadcast({ type: 'count', count: this.sessions.size }, server);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const s = this.sessions.get(ws); if (!s) return;
    if (typeof message !== 'string' || message.length > MAX_FRAME) { this.reject(ws, 1009); return; }
    const now = Date.now();
    let data: unknown; try { data = JSON.parse(message); } catch { this.reject(ws, 1008); return; }
    const kind = (data as { type?: unknown } | null)?.type;
    if (kind === 'ball') { this.ball(ws, s, data, now); return; }
    if (now - s.windowAt >= 1000) { s.windowAt = now; s.messages = 0; }
    if (++s.messages > 20) { this.reject(ws, 1008); return; }
    if (kind === 'chat') { await this.chat(ws, s, data, now); return; }
    if (kind === 'report') { await this.report(ws, s, data); return; }
    if (kind === 'rec') {                                    // the public sporting record under the name (validated shape only)
      const raw = (data as { rec?: unknown }).rec, rec = raw === null ? undefined : recordTag(raw);
      if (raw !== null && rec === undefined) { this.reject(ws, 1008); return; }
      if (rec) s.rec = rec; else delete s.rec;
      if (s.peer) { s.peer = { ...s.peer, updatedAt: now }; if (s.rec) s.peer.rec = s.rec; else delete s.peer.rec; if (homeHost(s.peer.space)) this.relayHome(ws, s.peer, s.peer.space); else this.broadcast({ type: 'peer', peer: s.peer }, ws); }
      ws.serializeAttachment(s); return;
    }
    const move = parseMove(data, s.hub); if (!move) { this.reject(ws, 1008); return; }
    // LD2.0-B: a player's home (`home:<tag>`) is for its owner and the guests their account confirms; any other move there is refused (that move only)
    const host = homeHost(move.space);
    if (host && host !== s.tag && !(s.tag && await this.mayVisit(host, s.tag))) return;
    if (this.sessions.get(ws) !== s) return;                 // left while the host's account answered
    const before = s.peer?.space;
    s.peer = { ...move, id: s.id, name: s.name, look: s.look, ...(s.tag ? { tag: s.tag } : {}), ...(s.rec ? { rec: s.rec } : {}), ...(s.app ? { app: s.app } : {}), updatedAt: now };
    ws.serializeAttachment(s);
    if (!host && !homeHost(before ?? '')) { this.broadcast({ type: 'peer', peer: s.peer }, ws); return; }
    this.relayHome(ws, s.peer, before);
  }
  /**
   * A peer in or around a home space: its positions go only to the sessions in the same space. The others are told once, when it goes in, that it is
   * « at home » (the old private space, no position), so its avatar leaves their street; whoever goes in is sent the ones already there.
   */
  private relayHome(ws: WebSocket, peer: Peer, before: string | undefined) {
    const inside = JSON.stringify({ type: 'peer', peer } satisfies ServerMessage), hidden = JSON.stringify({ type: 'peer', peer: masked(peer) } satisfies ServerMessage);
    const space = peer.space, isHome = !!homeHost(space), moved = before !== space;
    for (const [other, o] of [...this.sessions]) {
      if (other === ws) continue;
      const text = !isHome || o.peer?.space === space ? inside : moved ? hidden : null;
      if (text) { try { other.send(text); } catch { this.reject(other, 1011); } }
    }
    if (isHome && moved) for (const [other, o] of this.sessions) if (other !== ws && o.peer && o.peer.space === space) this.send(ws, { type: 'peer', peer: o.peer });
  }
  /**
   * Asks the host's account, and keeps its answer ECONOMY.online.visitCacheMs (a guest moves five times a second). A « no » is kept 5 s only, so a guest
   * whose invitation was just accepted is not held at the door by an answer from before.
   */
  private async mayVisit(host: string, guest: string): Promise<boolean> {
    const key = `${host}:${guest}`, now = Date.now(), hit = this.visits.get(key);
    if (hit && now - hit.at < (hit.ok ? ECONOMY.online.visitCacheMs : 5_000)) return hit.ok;
    let ok = false;
    try { ok = await this.env.SOCIAL.getByName(`acct:${host}`).mayVisit(guest, host); } catch { ok = false; }
    this.visits.set(key, { ok, at: now });
    if (this.visits.size > 256) for (const [k, v] of this.visits) if (now - v.at >= ECONOMY.online.visitCacheMs) this.visits.delete(k);
    return ok;
  }
  /**
   * The kickabout ball (additive to v1): a sender with a street position relays its ball state to the rest of the room,
   * validated (finite, clamped to the pitch, no absurd speed), its times never ahead of the server's (a touch cannot
   * claim the ball in the future), rate-limited apart from presence. Malformed or too frequent: dropped, not answered.
   */
  private ball(ws: WebSocket, s: Session, data: unknown, now: number) {
    if (s.ballAt === undefined || now - s.ballAt >= 1000) { s.ballAt = now; s.balls = 0; }
    s.balls = (s.balls ?? 0) + 1;
    if (s.balls > BALL_ABUSE) { this.reject(ws, 1008); return; }
    if (s.balls > BALL_RATE || !s.peer || s.peer.space !== 'street') return;
    const b = parseBall(data, now); if (!b) return;
    this.broadcast({ ...b, t: Math.min(b.t, now), a: Math.min(b.a, now), from: s.id, s: now }, ws);
  }
  /** Proximity or private text. Validated, rate-limited and idempotent by message id; never an economic action. */
  private async chat(ws: WebSocket, s: Session, data: unknown, now: number) {
    const parsed = parseChatRequest(data);
    if (!parsed.ok) { if (parsed.id) this.send(ws, { type: 'chat-ack', id: parsed.id, ok: false, reason: parsed.reason }); else this.reject(ws, 1008); return; }
    const req = parsed.request;
    const fail = (reason: ChatFailure) => this.send(ws, { type: 'chat-ack', id: req.id, ok: false, reason });
    const seen = this.delivered.get(req.id) ?? await this.ctx.storage.get<{ delivered: number; at: number }>(`chat:${req.id}`);
    if (seen) { this.send(ws, { type: 'chat-ack', id: req.id, ok: true, duplicate: true, delivered: seen.delivered, at: seen.at }); return; }
    const rate = rateLimit(s.chat ?? [], now); s.chat = rate.times; ws.serializeAttachment(s);
    if (!rate.allowed) { fail('rate-limited'); return; }
    let targets: WebSocket[];
    if (req.channel === 'dm') {
      const target = [...this.sessions].find(([other, o]) => other !== ws && o.id === req.to);
      if (!target) { fail('offline'); return; }
      targets = [target[0]];
    } else {
      if (!s.peer) { fail('no-position'); return; }
      if (isPrivateSpace(s.peer.space)) { fail('private-space'); return; }
      const placed = [...this.sessions].flatMap(([other, o]) => o.peer && other !== ws ? [{ id: o.id, x: o.peer.x, z: o.peer.z, space: o.peer.space, ws: other }] : []);
      targets = nearRecipients({ id: s.id, x: s.peer.x, z: s.peer.z, space: s.peer.space }, placed).map(p => p.ws);
    }
    const out: ChatMessage = { type: 'chat', id: req.id, from: s.id, name: s.name, ...(s.tag ? { tag: s.tag } : {}), channel: req.channel, text: req.text, at: now };
    for (const target of targets) this.send(target, out);
    this.delivered.remember(req.id, { delivered: targets.length, at: now });
    await this.ctx.storage.put(`chat:${req.id}`, { delivered: targets.length, at: now });
    if (++this.chatWrites % 64 === 0) await this.pruneChat(now);
    this.send(ws, { type: 'chat-ack', id: req.id, ok: true, delivered: targets.length, at: now });
  }
  private async pruneChat(now: number) {
    const old = [...(await this.ctx.storage.list<{ at: number }>({ prefix: 'chat:', limit: 1000 }))].filter(([, v]) => now - v.at > CHAT_DEDUPE_TTL).map(([k]) => k);
    for (let i = 0; i < old.length; i += 128) await this.ctx.storage.delete(old.slice(i, i + 128));
  }
  /** Provisional moderation: a per-player counter in this room's storage plus a Workers log line. No moderator queue yet. */
  private async report(ws: WebSocket, s: Session, data: unknown) {
    const report = parseReport(data); if (!report) { this.reject(ws, 1008); return; }
    const target = [...this.sessions.values()].find(o => o.id === report.target && o !== s);
    if (!target) { this.send(ws, { type: 'report-ack', target: report.target, ok: false }); return; }
    const key = target.tag ?? `session:${target.id}`, reported = s.reported ?? [];
    if (reported.includes(key)) { this.send(ws, { type: 'report-ack', target: report.target, ok: true }); return; }
    if (reported.length >= MAX_REPORTS_PER_CONNECTION) { this.send(ws, { type: 'report-ack', target: report.target, ok: false }); return; }
    s.reported = [...reported, key]; ws.serializeAttachment(s);
    const count = (await this.ctx.storage.get<number>(`report:${key}`) ?? 0) + 1;
    await this.ctx.storage.put(`report:${key}`, count);
    console.log(JSON.stringify({ event: 'player-report', hub: s.hub, room: s.room, target: key, name: target.name, reason: report.reason, count }));
    this.send(ws, { type: 'report-ack', target: report.target, ok: true });
  }
  webSocketClose(ws: WebSocket): void { this.remove(ws); }
  webSocketError(ws: WebSocket): void { this.reject(ws, 1011); }
  private reject(ws: WebSocket, code: number) { try { ws.close(code, 'Session ended'); } catch { /* already closed */ } this.remove(ws); }
  private remove(ws: WebSocket) {
    const session = this.sessions.get(ws); if (!session) return;
    this.sessions.delete(ws);
    this.broadcast({ type: 'leave', id: session.id, count: this.sessions.size });
    this.ctx.waitUntil(this.env.LOBBIES.getByName(session.hub).fetch(`https://lobby/vacancy?room=${session.room}`).catch(() => new Response()));
  }
  private send(ws: WebSocket, message: ServerMessage) { try { ws.send(JSON.stringify(message)); } catch { this.reject(ws, 1011); } }
  private broadcast(message: ServerMessage, except?: WebSocket) {
    const encoded = JSON.stringify(message);
    for (const ws of [...this.sessions.keys()]) if (ws !== except) { try { ws.send(encoded); } catch { this.reject(ws, 1011); } }
  }
}
/** A peer in a home as the sessions outside it see it: « at home » (the old private space), no position, no pose. */
function masked(peer: Peer): Peer {
  return { id: peer.id, name: peer.name, look: peer.look, ...(peer.tag ? { tag: peer.tag } : {}), ...(peer.rec ? { rec: peer.rec } : {}), ...(peer.app ? { app: peer.app } : {}),
    type: 'move', x: 0, y: 0, z: 0, yaw: 0, speed: 0, space: 'home', clip: 'Idle', updatedAt: peer.updatedAt };
}
