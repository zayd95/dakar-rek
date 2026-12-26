import type * as THREE from 'three';
import type { GameState } from '../core/state';
import type { HubId } from '../core/types';
import type { Input } from '../core/input';
import type { Hud, MenuItem } from '../ui/hud';
import type { Interactions } from '../interact/system';
import type { Seat, Seats } from '../interact/seats';
import type { People } from '../interact/people';
import type { ActivityRunner } from '../activity/runner';
import type { Places } from '../activity/places';
import type { Inventory } from '../activity/inventory';
import type { HubWorld, Interactable } from '../world/types';
import type { Interior } from '../world/interiors';
import type { Humanoid } from '../actors/humanoid';
import type { FollowCamera } from '../actors/camera';
import type { BallRelay, BallWire, Peer, PresenceExtras } from '../multiplayer/protocol';
import { wolofModule } from '../i18n/module';
import { arenaModule } from '../arena/module';
import { assetKitModule } from './assetKit';
import { streetDressModule } from './streetDress';
import { pikineDnaModule } from './pikineDna';
import { signFitModule } from './signFit';
import { transport } from '../transport/module';
import { moto, tiakMoto } from '../transport/motoModule';
import { sabar } from '../transport/sportMotoModule';
import { pouceModule } from '../economy/pouceModule';
import { car } from '../transport/carModule';
import { berline, suv } from '../transport/premiumCars';
import { gainde, ndiayeSales, rafet, sarrSales, teranga } from '../transport/modelCars';
import { sarrAuto } from '../transport/sarrAuto';
import { creditClock } from '../economy/creditModule';
import { bankModule } from '../economy/bankModule';
import { streak } from '../economy/streakModule';
import { pistesModule } from '../economy/pistesModule';
import { navigation } from './navigation';
import { arrivalSignsModule } from '../world/arrivalSigns';
import { vtc } from '../transport/vtc';
import { garage } from '../transport/garageModule';
import { prestige } from '../transport/prestigeSales';
import { taxi } from '../transport/taxi';
import { arenaStreetsModule } from '../city/arena';
import { weatherModule } from '../city/weather';
import { streetVendorsModule } from '../city/vendors';
import { roadEventsModule } from '../city/roadEvents';
import { galaTrafficModule } from '../city/galaTraffic';
import { nightModule } from '../city/night';
import { VenuesModule } from '../venues';
import { RooftopModule } from '../venues/rooftop';
import { gareModule } from './gare';
import { ESTATE_MODULE } from '../economy/estate';
import { banaModule } from '../economy/banaModule';
import { shopsModule } from './shops';
import { ambientLife } from '../social/ambientLife';
import { arenaExteriorModule } from '../arena/exterior';
import { arenaInteriorModule } from '../arena/interior';
import { postersModule } from '../arena/posters';
import { fighterModule } from '../arena/fighter';
import { bakkModule } from '../arena/bakk';
import { eveningCallModule } from '../arena/eveningCall';
import { worldMarkers } from '../ui/worldMarkers';
import { minimapModule } from '../ui/minimap';
import { crowdModule } from '../crowd/module';
import { fightTalkModule } from '../social/fightTalkModule';
import { careerModule } from '../career/module';
import { tonightModule } from '../arena/tonight';
import { aroundModule } from './around';
import { supportersModule } from '../arena/supporters';
import { togetherModule } from '../arena/together';
import { arrivalModule } from '../arena/arrival';
import { meals } from './meals';
import { perform } from './perform';
import { football } from './football';
import { grandCamp } from './grandCamp';
import { campTitle } from './campTitle';
import { mermozModule } from '../districts/mermoz';
import { tradeModule } from '../districts/trade';
import { almadiesModule } from '../districts/almadies';
import { nightStreetModule } from '../districts/nightStreet';
import { VISIT_MODULE } from '../online/visit';
import { MEETUPS_MODULE } from '../online/meetups';
import { villaModule } from '../villa/module';
import { opening } from './opening';
import { miniGames } from '../minigames/host';

export type GameMode = 'play' | 'menu' | 'busy' | 'scene';

/**
 * What a gameplay module may use from the running game (main.ts builds it once). Modules compose places, seats,
 * targets and activities on top of the shared systems instead of adding one-off code to main.ts.
 */
export interface GameCtx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  follow: FollowCamera;
  /** Group cleared on every hub load: put per-hub objects (props, vehicles, people) here. */
  extra: THREE.Group;
  state: GameState;
  hud: Hud;
  input: Input;
  interactions: Interactions;
  seats: Seats;
  /** « Saluer » / « Demander son nom » on anyone: modules showing people add their bodies (`people.addBodies`). */
  people: People;
  places: Places;
  activities: ActivityRunner;
  inventory: Inventory;
  quality(): 'low' | 'medium' | 'high';
  world(): HubWorld | null;
  /** Interior the player is in, with its door. */
  inside(): { int: Interior; door: Interactable } | null;
  /** Interaction space: 'street', 'home' or the interior's door id. */
  space(): string;
  /** City clock (respects the debug hour override). */
  hour(): number;
  day(): number;
  /** Shared clock in ms (server time when online, the device clock otherwise): timetables every client agrees on. */
  now(): number;
  player: {
    pos: THREE.Vector3;
    facing(): number;
    body(): Humanoid | null;
    seated(): Seat | null;
    sit(seat: Seat): void;
    /** `inPlace`: clear the seat without moving the player (before a door, a trip…). */
    standUp(inPlace?: boolean): void;
    place(x: number, z: number, yaw: number): void;
    /** On a place in the arena's stands: up on the tier for a moment, arms up (others see it), then back down. */
    cheer(seconds?: number): boolean;
    /** While an activity holds the player ('busy'): walking speed for the legs and the way the body faces (null = stand still). */
    drive?(m: { speed: number; facing: number } | null): void;
  };
  /** The other players of this hub's group (positions, poses and their optional fields only; empty offline). */
  peers(): readonly Peer[];
  /**
   * The room's kickabout ball (src/game/kickabout.ts): this player's presence id ('' when not online), send a ball state
   * to the others (false when it is not relayed: offline, or a server without the 'ball' feature), the one handler for
   * the others' states.
   */
  ballNet: { self(): string; send(b: BallWire): boolean; listen(fn: (m: BallRelay) => void): void };
  mode(): GameMode;
  /** 'menu' and 'busy' lock movement; 'play' gives it back. */
  setMode(m: GameMode): void;
  /** Bottom sheet of choices; `extraHtml` (trusted markup built by the module) goes between the subtitle and the list. */
  menu(title: string, subtitle: string, items: MenuItem[], extraHtml?: string): void;
  /**
   * The next-step place to walk to, in the current hub (way-finding marker and goal compass, src/ui/worldMarkers.ts):
   * the walking destination when one is set, else the person of the suggested story beat, else (first job) the nearest
   * Tiak Tiak pick-up; null when there is none.
   */
  guide(): { name: string; x: number; z: number } | null;
  toast(msg: string): void;
  save(): void;
  /**
   * Walkable interior of the current hub behind `door` (built by the module; hidden until entered). Called again for the
   * same door, it replaces the previous interior (seats, meshes; the player inside stays in the new one).
   */
  addInterior(door: Interactable, int: Interior): void;
  enter(doorId: string): void;
  exit(): void;
  /**
   * Start a làmb bout at the arena now — the existing duel (src/lamb/duel.ts), its rules and result recording unchanged:
   * 'amical' or 'classe', optional opponent style; `after` runs once the duel is over. False if a bout or scene is running.
   */
  startBout(mode: 'amical' | 'classe', style?: string, after?: () => void): boolean;
  /** Set (or clear) the city's walking marker towards an interactable of the current hub (the places directory's marker). */
  walkTo(id: string | null): void;
  /**
   * What other players may read about this player under their name (presence `rec`, validated by the server):
   * a short line such as « Undercards · 3-1 · Écurie Baobab », or null for nothing. The career module sets it.
   */
  setPublicRecord(rec: string | null): void;
  /**
   * Go to another hub: a short fade with `label`, the hub built (modules' hubLoaded run, a ride may seat the player in
   * its vehicle there), the player at `at` or the hub's spawn. Charges nothing: the caller has taken any fare.
   */
  travel(dest: HubId, at?: { x: number; z: number; yaw: number }, label?: string): void;
  /**
   * Cross into the next district on a road that continues there (src/transport/hubLink.ts): no fade, no menu, nobody moved. The hub is built at the start of the next frame, around the
   * same pose (`at`: the driver's vehicle, already mapped to the new district's coordinates); the module that was driving puts the player back in its seat (`hubLoaded`).
   */
  crossHub(dest: HubId, at: { x: number; z: number; yaw: number }): void;
}

/** A gameplay module: hooks are called by main.ts in this order every hub / frame. */
export interface GameModule {
  name: string;
  /** Once, when the game starts (before the first hub). */
  init?(ctx: GameCtx): void;
  /** After a hub is built and the shared registries were reset: register places, seats, targets, interiors here. */
  hubLoaded?(ctx: GameCtx, hub: HubWorld): void;
  /** The same load as `hubLoaded`, in steps (a `yield` between two pieces of work): a district swapped in along a road finishes loading a few ms a frame (src/main.ts `loadHubStaged`). Optional; `hubLoaded` must do the same work at once. */
  hubLoadedSteps?(ctx: GameCtx, hub: HubWorld): Generator<void, void, void>;
  /** Needed in the very frame a district is swapped in along a road (the one that drives the player): the others finish loading in the frames after (src/main.ts `loadHubStaged`). */
  critical?: boolean;
  /**
   * The player has crossed the middle of a road between districts (src/road): the district at its other end is about to be loaded, its frame differing from this one's by (dx, dz).
   * A module that has the player in a vehicle takes the ride across (records the pose in the new frame, as a border crossing does) and returns true.
   */
  corridorCross?(ctx: GameCtx, dest: HubId, dx: number, dz: number): boolean;
  /** Every frame after the activity runner, before the interaction focus. */
  update?(ctx: GameCtx, dt: number): void;
  /**
   * Steers the player's body this frame instead of the walk (1.0.1 Grand Camp: the body is the server's on the pitch, predicted from the stick).
   * `move` is the stick in world space (length ≤ 1; zero while the phone or a sheet is up). Returns where the body is (world x, z), its facing and
   * its ground speed, or null to leave the player to the walk.
   */
  pilot?(ctx: GameCtx, dt: number, move: { x: number; z: number }): { x: number; z: number; facing: number; speed: number } | null;
  /** The player entered or left an interior (space = new interaction space). */
  spaceChanged?(ctx: GameCtx, space: string): void;
  /**
   * A space of the module's own the player is in right now (a vehicle id while riding), or null. While set, it is the
   * interaction space (targets, seats) and the presence / chat space; street-only content is not offered.
   */
  space?(ctx: GameCtx): string | null;
  /**
   * Presence / chat space while the module's interaction space is set, when it should differ (on one's own motorbike
   * the player stays visible to the street: 'street'). Null = same as `space`.
   */
  presenceSpace?(ctx: GameCtx): string | null;
  /**
   * Drive the camera this frame (passenger view, cut-scene…); return true when done, and the follow camera is skipped.
   * `drag` is the player's camera drag of this frame (mouse, touch, Q/R keys).
   */
  camera?(ctx: GameCtx, dt: number, drag: { yaw: number; pitch: number }): boolean;
  /**
   * Where to save the player right now instead of their position (e.g. riding: the pavement of the next stop), so a
   * reload never resumes inside a moving vehicle. Null = save the position as usual.
   */
  safePlace?(ctx: GameCtx): { x: number; z: number; yaw: number } | null;
  /**
   * A làmb moment ended — a finished bout (any mode) or an écurie session with Coach Ablaye. Returns extra lines for the
   * result toast (purse, rank). The career module (src/career) keeps the record from it.
   */
  lamb?(ctx: GameCtx, e: LambEvent): string[] | void;
  /**
   * Who the player faces in a làmb bout of this mode (the career's roster: name, duel style, level), or null to keep
   * the duel's own rotation. Asked by main.ts when a friendly or ranked bout starts.
   */
  opponent?(ctx: GameCtx, mode: 'amical' | 'classe'): { name: string; style: string; level: number } | null;
  /**
   * Optional fields this module adds to the player's presence this frame (own fields only, each validated by the
   * protocol's parseMove; never money, inventory or saves). Null or absent: nothing.
   */
  presence?(ctx: GameCtx): Partial<PresenceExtras> | null;
  /** The player chose « Encourager » on a place in the stands and rose (arms up). */
  cheered?(ctx: GameCtx): void;
  /** Entries merged into window.__dakar (?debug) for the checks. */
  debug?(ctx: GameCtx): Record<string, unknown>;
}

/** What main.ts reports when a làmb bout or an écurie session ends (GameModule.lamb). */
export type LambEvent =
  | { kind: 'bout'; mode: 'entrainement' | 'amical' | 'classe'; outcome: 'projection' | 'decision' | 'egalite' | 'abandon' | 'entrainement';
      winner: 'player' | 'opponent' | null; opponent: { name: string; style: string; label: string }; level: number;
      /** 'avec_frappe' for a Làmb 2.0 bout (src/lamb/stand.ts); absent or 'sans_frappe' otherwise. */
      discipline?: 'sans_frappe' | 'avec_frappe' }
  | { kind: 'training'; scene: 'training' | 'entrance' | 'prep' | 'watch' | 'celebration' }
  /**
   * Làmb 2.0: a moment of the player's own bout as it happens (the stands and the announcer react): a clean strike, a
   * knockdown (« vacille »), the fall that ends it, the referee raising the winner's arm, the result. `winner`: for a
   * strike or a knockdown, the one who landed it; `strike`: its kind; `opponent`: the opponent's name.
   */
  | { kind: 'moment'; moment: 'strike' | 'stagger' | 'fall' | 'arm' | 'result'; winner: 'player' | 'opponent' | null; outcome: 'projection' | 'decision' | 'egalite' | 'abandon' | 'entrainement';
      strike?: 'quick' | 'big'; opponent?: string };

/**
 * Installed modules. Each lane adds its module here (one import + one entry), so main.ts stays the host only.
 */
/** Opening hours of content actions read the city clock (server time, debug override) through the state. */
const clock: GameModule = { name: 'clock', init: ctx => { ctx.state.hour = ctx.hour; } };

export const MODULES: GameModule[] = [
  clock,                // the city hour for content actions' opening hours (src/world/content.ts `during`)
  opening,              // 1.0.1: the first launch's fly-in over Pikine; first in the list: its camera wins while it flies (src/game/opening.ts)
  miniGames,            // the mini games' host: posters, stages, results, the playground's wall (src/minigames/host.ts, docs/minigames/README.md)
  campTitle,            // Grand Camp's own start screen in its standalone build (src/game/campTitle.ts): its camera films the pitch behind the menu
  wolofModule,
  ESTATE_MODULE,        // before the parked cars (assetKit): the homes' gates and directory entries are places they keep clear of
  banaModule,           // the player's bana-bana table by the Maïga du marché (src/economy/banaModule.ts): before the street dressing, which keeps off its ground
  assetKitModule, streetDressModule, transport, VenuesModule, RooftopModule, moto, tiakMoto, sabar, car, teranga, rafet, berline, suv, gainde, garage, prestige, ndiayeSales, sarrSales, sarrAuto, streak, pistesModule, pouceModule, creditClock, bankModule, vtc, navigation, arrivalSignsModule, taxi, gareModule, arenaModule, arenaExteriorModule, arenaInteriorModule, crowdModule, fightTalkModule, postersModule, fighterModule, bakkModule,
  arenaStreetsModule, weatherModule, streetVendorsModule, roadEventsModule,   // city lane: the arena's streets, weather, vendors, road events (docs/CITY.md)
  galaTrafficModule,    // the gala-night road to the arena: the jam, the agent, moto-taxis, the rank, fans on the step, horns (docs/CITY.md)
  nightModule,          // the city at night: lamps (some out, some flickering), vehicle lights, the arena's floodlights, lit shops (docs/CITY.md)
  eveningCallModule,    // the evening's call to the arena and the goal line to it (src/arena/eveningCall.ts)
  shopsModule,          // shops lane: walk-in cafés, night glow, showroom; customers are ambientLife's (docs/SHOPS.md)
  mermozModule,         // Mermoz · Sacré-Cœur (M1): Pape Diouf at the Filaos' gate, his two rides on « Courses VTC », his memory (docs/districts/M1-MERMOZ.md)
  tradeModule,          // Plateau · Médina (M2): Oumar Diallo's lots, the Comptoir Sall, the porters' pousse-pousse (docs/districts/M2-PLATEAU-MEDINA.md)
  almadiesModule,       // Almadies · Ngor (M4): Awa Sy on the Terrasse de Ngor, the hand-off to La Vague, the end-of-evening card (docs/districts/M4-ALMADIES.md)
  nightStreetModule,    // the night street's counters (Chez Binta, Le Comptoir de Ngor, Café du Phare, Lounge 221): their hours and menus, the ambient people's tables (docs/districts/ALMADIES-NIGHTLIFE.md)
  grandCamp,            // 1.0.1 Grand Camp: a players' match on the Corniche's pitch, drawn from the server's snapshots, played with PASSE · DRIBBLE · TIR (src/game/grandCamp.ts)
  football,             // NPC football on the Corniche's pitch: plays the ambient life's footballers, before it draws them (src/game/football.ts)
  ambientLife,          // NPC & social life lane, after the places and seats the others register (docs/NPC_LIFE.md)
  worldMarkers(),       // UI lane: focus ring and way-finding pin, reads what the others registered (docs/UI.md)
  minimapModule(),      // UI lane: the round minimap, top-left, and the data of the phone's full map (src/ui/minimap.ts)
  careerModule,         // career lane: fight record, ladder, purses, Forme / Richesse / Réputation / Influence (docs/CAREER.md)
  togetherModule,       // friends at the arena: seated together, one bout for the group (src/arena/together.ts)
  arrivalModule,        // getting to the fight: the guarded moto parking, fans aboard the Ligne 23 (src/arena/arrival.ts)
  tonightModule,        // the phone's « Ce soir »: tonight's card, getting there, after, the day's weather and roads (src/arena/tonight.ts)
  aroundModule,         // 1.0.1 the phone's « Autour de moi »: Tiak Tiak, Grand Camp, friends online, places and activities here and now (src/game/around.ts)
  supportersModule,     // who supports whom: the écurie colours worn, seen by the others, the stands answering (src/arena/supporters.ts)
  meals,                // table service: the plate in front of the seat, eaten spoonful by spoonful (src/game/meals.ts)
  perform,              // actions done in the world: carrying, handwork, cups to the lips, washing… (src/game/perform.ts)
  signFitModule,        // every painted board repainted at its plane's own proportions after the hub is built (src/game/signFit.ts)
  pikineDnaModule,      // Pikine Street DNA phase 2: the first walk's walls, gates, wires, landmarks, in one draw call (src/game/pikineDna.ts)
  VISIT_MODULE,         // LD2.0-B: home invitations — the host's snapshot, the guest at the door and inside, read-only; presence `home:<tag>` (src/online/visit.ts)
  MEETUPS_MODULE,       // LD2.0-B: meetings at real places of the city at a city time — places, « Y aller », being there (src/online/meetups.ts)
  villaModule,          // LD2.0-D: the flagship villa's life — its gate, « Garer à la villa », the swim, the reception, the helicopter (src/villa/module.ts)
];
