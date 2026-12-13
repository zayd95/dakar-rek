import * as THREE from 'three';
import { gtDrive, loadAt } from './gt';
import { GT_SOUND } from './vehicleAudio';
import type { HubId } from '../core/types';
import type { GameCtx, GameModule } from '../game/modules';
import type { Collider, HubWorld } from '../world/types';
import type { Affordance, Target, TargetSource } from '../interact/types';
import { shop } from '../activity/templates';
import type { ActivitySpec } from '../activity/types';
import { ROADSIDE_REACH, ROADSIDE_SECONDS, bandWarning, canMakeshift, healthAlert, healthTag, hitDamage, roadsideResult, scaledDrive } from './condition';
import { buildVehicle, type VehicleKind } from '../actors/vehicleKit';
import { fcfa } from '../ui/hud';
import { say } from '../i18n/wolof';
import { ROAD_Y, Vehicle } from './vehicle';
import { daylight } from '../core/clock';
import { PassengerCamera } from './camera';
import { RideCard } from './ui';
import { fovFor } from '../core/view';
import { vehicleAudio, profileFor, brakeIntensity, PROFILES, HORNS } from './vehicleAudio';
import { mountAudioDiag } from './audioDiag';
import { ContactTracker, type Impact } from './contact';
import { buzz, impactPattern as impactBuzz, HORN_TICK } from './haptics';
import { setMuted } from '../core/audioSettings';
import { driveSteps, newDriveState, stopping, type DriveState } from './drive';
import { DriveControls, type DriveCmd } from './controls';
import { assetsRevision, buyAsset, buyAssetFinanced, cannotBuy, holding, pushNotice, setCondition } from '../economy/assets';
import type { AssetState } from '../core/types';
import { specOf } from '../economy/catalog';
import { buildCourierBox, type CourierBox } from './courierBox';
import { ridePad } from './ridePad';
import { forgetIfSold, migrateLegacyVehicles, migrateOwned, ownsVehicle, paintSeed, park, parked, returnStranded, setPaintSeed, unpark, type VehicleAsset } from './owned';
import { prestige, roadTestAt, type FloorCarInfo, type FloorOwner, type PrestigeSales } from './prestigeSales';

/** A kerb dealer's price card is drawn within this distance of it only (m): farther, its 0.5 m face is a few unreadable pixels. */
export const CARD_LOD = 30;
/** … and its pole sign within this one. */
export const SIGN_LOD = 45;
import { SUPERVISED_S } from './trialRules';
import { streak } from '../economy/streakModule';
import { trafficPositions } from '../actors/npc';
import { radio, STATIONS } from './radio';
import { CarInterior, SEAT_VIEW, cabinOf, cockpitSight } from './carInterior';
import { navigation } from '../game/navigation';
import { SIT_HIPS, seatClip, sitOriginY } from '../interact/seats';
import { CABINS, SITTERS, rowOf, scaleAt } from './cabinFit';
import { cabinInfo, cabinView, eyeInside, holdCabin, sitterOrder } from './carCabin';
import { headlightPool } from './headlightPool';
import { nightOf } from '../city/nightRules';
import { clearKerb, type KerbZone } from './passengers';
import { GRID, roadCentre } from './lines';
import { crossing } from './hubLink';
import { transport } from './module';
import { driveFeel } from './driveFeel';
import { speedo, speedOver } from './speedo';
import type { DriveSpec, VehicleSpec } from './spec';
import { hubBounds } from '../world/builder';
import { HUB_NAMES } from '../world/content';
import { roadsOf } from '../road/routes';

/** The brake (m/s²) the braking sound was mixed against (src/transport/vehicleAudio.ts `brakeIntensity`). */
const BRAKE_AS_MIXED = 7.6;
/** How much quicker the chase view's heading catches up per radian it is behind the driven vehicle's (src/transport/camera.ts `chase`). */
const CAM_CHASE = 6.5;

/**
 * Where a vehicle can stand in a district, known without building it (a parked record of any district is checked at load: src/transport/owned.ts `returnStranded`):
 * its streets (`HubWorld.bounds`, src/world/builder.ts `hubBounds`) or the ground of a road that leaves it, in the district's frame (`HubWorld.corridors` once loaded).
 */
export function onDistrictGround(hub: HubId, x: number, z: number): boolean {
  const b = hubBounds(hub);
  if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return true;
  return roadsOf(hub).some(r => { const o = r.offset(hub); return r.ground.contains(x - o.x, z - o.z, 0); });
}

/**
 * A vehicle the player owns and drives (the Jakarta motorbike, the used saloon…), on the same vehicle framework as the
 * car rapide. One instance per catalogue item, described by an `OwnedDef`:
 *   - a dealer corner in one hub (shop recipe: « Voir les articles » → the price → « Confirmer l'achat »; paid once
 *     through the universal runner), the vehicle delivered at the kerb;
 *   - « Monter » on the driver seat → drive mode (stick: up accelerates, down brakes then reverses, left / right
 *     steers; walls, parked vehicles, stairs, the car rapides and the hub's edge stop it), the kit's camera anchors;
 *   - « Descendre / Sortir » → parked where it is (a solid footprint the player walks around), the player beside it
 *     (a car: on the pavement side), saved in that hub across reloads (a reload while driving parks it there).
 * Ownership is the asset model (src/economy/assets.ts: `buyAsset`, the catalogue's price and name, « Biens »); only the
 * parking spot is kept by src/transport/owned.ts. Bought from « Biens », it waits at its dealer's kerb; sold there,
 * it is gone.
 */
export interface Spot { x: number; z: number; yaw: number }
export interface DealerSite {
  /** Where the seller stands (the shop anchor). */
  counter: { x: number; z: number };
  /** The sign on its pole (the plate faces ±z at yaw 0; `w` m wide, default 1.5). */
  sign: Spot & { w?: number };
  /** Vehicles on display (other kit seeds: other colours). */
  displays: (Spot & { seed: number })[];
  /** Where the bought vehicle waits. */
  delivery: Spot;
  /** Kerb kept clear of the hub's parked vehicles. */
  kerb: KerbZone[];
  /** A small desk at the counter (a dealer on the pavement). */
  desk?: Spot;
  /**
   * The display that IS the catalogue's vehicle (a showroom's lot, src/world/shopKit.ts `showroom_cars`): off the floor
   * while the player owns it — the one bought is the one waiting outside — back if it is sold again.
   */
  forSale?: number;
  /** Where that vehicle's price card stands (painted here: the catalogue's name and price). */
  card?: Spot;
  /** Vehicles on show in all, the shop's own included (a showroom's lots); default: the displays. */
  lots?: number;
  /**
   * A hall built by the world generator with real cars standing on its floor (src/world/prestige.ts): each slot is a real vehicle, the very one the player
   * test-drives and buys (no stand-in on display, no copy delivered). `colour` names its paint for the price card and the menus.
   */
  floor?: { slots: { x: number; z: number; yaw: number; seed: number; colour: string }[] };
}

/** A car standing on a floor dealer's floor: its vehicle (null when it is out with the player, or sold), its solid boxes, and what it is doing. */
interface FloorCar {
  slot: number; spot: Spot; seed: number; colour: string; vehicle: Vehicle | null; cols: Collider[];
  /** display: for sale · unlocked: the salesperson has unlocked it for the customer · out: the player has it (trial or bought) · sold: bought, and the car left (the bay stays empty). */
  state: 'display' | 'unlocked' | 'out' | 'sold';
  card: THREE.Mesh[];
}

export interface OwnedDef {
  /** Module name and debug key (`__dakar.moto`, `__dakar.car`). */
  key: string;
  /** Catalogue id (src/economy/catalog.ts): name and price come from there. */
  asset: VehicleAsset;
  /** One line under its name at the dealer. */
  detail: string;
  icon: string;
  kit: VehicleKind;
  /** A replacement look for the vehicle on display at the dealer (a prepared GLB body, src/actors/glbVehicle.ts); null keeps the kit model. */
  visual?(seed: number): THREE.Object3D | null;
  seed(): number;
  spec(): VehicleSpec;
  /** Height of the parked footprint (m). */
  height: number;
  /** Interaction space while driving: `<hub>:<space>`. */
  space: string;
  dealer?: DealerDef;
  /** The same model sold at other dealerships too (another hub each): its floor there, its salesperson. */
  branches?: DealerDef[];
  /**
   * A lent vehicle (the Tiak depot's motorbike): no dealer and no price, it is in every hub where the player stands, at
   * the spot returned here until they leave it somewhere (then it stays there, in that hub).
   */
  loaner?: { depot(hub: HubWorld): { x: number; z: number; yaw: number } | null };
  /** A courier's box on the back; a parcel shows in it while a Tiak run is in hand. */
  box?: boolean;
  text: {
    /** Name of the parked vehicle as a target (« Ta moto Jakarta »). */
    mine: string;
    getOn: string; getOff: string;
    /** Title of the confirmation (« Acheter la … ? ») and its line under « Confirmer l'achat ». */
    confirm: string; delivered: string;
    /** Toasts: just bought, parked. */
    welcome: string; parked: string;
    /** In the catalogue once bought. */
    owned: string;
  };
  /** Getting off: on the left (a motorbike) or on the pavement side (a car: away from the traffic). */
  exit: 'left' | 'pavement';
  /** How close to the body « Monter » is offered (m). */
  reach: number;
  /** Its engine and horn (src/transport/vehicleAudio.ts PROFILES / HORNS) when they are not its kit's: the sport motorbike's bigger engine. */
  sound?: string;
}

export interface DealerDef {
  hub: HubId; name: string; catalogue: string;
  site(hub: HubWorld): DealerSite | null;
  sign: { bg: string; band: string; title: string; sub: string; subColor: string };
  /** A floor dealer's salesperson (default: Prestige Auto's). */
  sales?: PrestigeSales;
  /** The counter's prompt priority among the dealership's modules (one of them leads: −0.2; the default 4 stays behind). */
  counterBias?: number;
  /** Not on the phone's list of dealers (a model no longer shown on the floor: still delivered when bought from the catalogue, still the owners' own). */
  unlisted?: boolean;
  /**
   * A kerb dealer's own colourway of the model (the sport motorbike: one at Garage Modou, another at Ndiaye Auto): its display, its test ride and the one it
   * delivers wear this paint (a seed of the model's, saved with the vehicle: src/transport/owned.ts `paintSeed`), named on its price card and in its menus.
   */
  paint?: { seed: number; colour: string };
}

const HINT = '↑ accélérer (Maj : à fond) · ↓ freiner · ← → tourner · H klaxon';

/**
 * An action offered at the wheel by another module, first among the driver's (LD2.0-D: « Garer à la villa », src/villa/villaModule.ts), or null
 * when it does not apply to this vehicle where it stands. Read while the driver's actions are listed; it must not allocate.
 */
export const rideHooks: { extra: ((m: OwnedVehicleModule) => Affordance | null) | null } = { extra: null };

/** Distance from (x, z) to the nearest road centre line (pavements are 5–7 m from it). */
export function roadDistance(x: number, z: number): number {
  let d = Infinity;
  for (let k = 0; k <= GRID.nb; k++) { const c = roadCentre(k); d = Math.min(d, Math.abs(x - c), Math.abs(z - c)); }
  return d;
}

/**
 * Solid boxes of a parked vehicle: one square around each of its front, middle and back (so a vehicle parked at an
 * angle does not block a whole axis-aligned rectangle around it).
 */
export function footprint(d: DriveSpec, x: number, z: number, yaw: number, h: number): Collider[] {
  const l = Math.max(0, d.halfLength - d.halfWidth), r = d.halfWidth, fx = Math.sin(yaw), fz = Math.cos(yaw);
  return [-l, 0, l].map(t => ({ x0: x + fx * t - r, x1: x + fx * t + r, z0: z + fz * t - r, z1: z + fz * t + r, h }));
}

/**
 * A dealer on the pavement of the road nearest to (px, pz): the counter on the pavement, the vehicles at the kerb
 * facing the way the traffic goes on that side (Senegal drives on the right). `along` distances follow that heading.
 */
export function kerbDealer(px: number, pz: number, o: { displays: { along: number; seed: number }[]; delivery: number; sign: number; desk?: boolean; clear: [number, number]; displayLateral?: number }): DealerSite {
  const near = (v: number) => roadCentre(Math.max(0, Math.min(GRID.nb, Math.round((v - roadCentre(0)) / GRID.pitch))));
  const rx = near(px), rz = near(pz);
  const alongZ = Math.abs(px - rx) <= Math.abs(pz - rz);                   // the nearest road is a line x = rx
  const road = alongZ ? rx : rz, side = Math.sign((alongZ ? px : pz) - road) || -1;
  const yaw = alongZ ? (side < 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2);
  const fx = Math.sin(yaw), fz = Math.cos(yaw), nx = alongZ ? side : 0, nz = alongZ ? 0 : side;
  const bx = alongZ ? road : px, bz = alongZ ? pz : road;
  const at = (along: number, lateral: number, y = yaw): Spot => ({ x: bx + fx * along + nx * lateral, z: bz + fz * along + nz * lateral, yaw: y });
  const delivery = at(o.delivery, 4.3);
  const counter = at(0, 6.2);
  return {
    counter: { x: counter.x, z: counter.z },
    sign: { ...at(o.sign, 6.6, alongZ ? Math.PI / 2 : 0), w: 2.4 },
    displays: o.displays.map(d => ({ ...at(d.along, o.displayLateral ?? 4.3), seed: d.seed })),
    delivery,
    kerb: [{ x: delivery.x, z: delivery.z, dx: fx, dz: fz, rx: nx, rz: nz, offset: 4.3, from: o.clear[0] - o.delivery, to: o.clear[1] - o.delivery }],
    desk: o.desk ? at(0, 6.75, yaw + Math.PI / 2) : undefined,
  };
}

/** Vertical field of view at the wheel in portrait (the page's is 66°), how far down the eye looks at rest, the camera's near plane there (src/transport/carInterior.ts SEAT_VIEW). */
const INSIDE_FOV_PORTRAIT = SEAT_VIEW.fovPortrait, SEAT_PITCH_PORTRAIT = SEAT_VIEW.pitchPortrait, SEAT_PITCH = SEAT_VIEW.pitch, SEAT_NEAR = SEAT_VIEW.near;

interface Dealer {
  group: THREE.Group; site: DealerSite; sign: THREE.CanvasTexture | null; card: THREE.CanvasTexture | null; mats: THREE.Material[]; geos: THREE.BufferGeometry[];
  /** The vehicle for sale on the floor with its card, and its solid boxes (`forSale`). */
  sale: { group: THREE.Group; cols: Collider[] } | null;
  /** The showroom's sign textures. */
  extraTex: THREE.Texture[];
}

export class OwnedVehicleModule implements GameModule, FloorOwner {
  readonly name: string;
  private ctx!: GameCtx;
  private hub: HubWorld | null = null;
  private vehicle: Vehicle | null = null;
  private spec: VehicleSpec | null = null;
  private st: DriveState = newDriveState(0, 0, 0);
  private driving = false;
  /** The horn button went down or up (ridePad.onHorn): the horn sounds from the touch itself. */
  private readonly hornEvent = (on: boolean) => { if (on && this.driving && this.ctx.mode() === 'play') { vehicleAudio.hornOn(this.def.sound ?? this.def.kit); buzz(HORN_TICK); } else if (!on) vehicleAudio.hornOff(); };
  /** « Descendre » asked while moving: brake, then get off. */
  private leaving = false;
  private cam = new PassengerCamera();
  private card: RideCard | null = null;
  private dealer: Dealer | null = null;
  /** This hub's dealership of the model (the main one or a branch), and the salesperson the floor is registered with. */
  private dd: DealerDef | null = null;
  private salesReg: PrestigeSales | null = null;
  private cardT = 0;
  private camMs = 0;
  /** The roadside fix of a car that will not run (src/transport/condition.ts): its affordance, built once. */
  private fixAff: Affordance | null = null;
  /** A crossing into the next district in progress: the pose, speed and steering the ride resumes with once the hub is built. */
  private carry: { x: number; z: number; yaw: number; speed: number; steer: number; odo: number; paint?: number; leaving?: boolean } | null = null;
  private obst: { x: number; z: number; yaw: number; hl: number; hw: number }[] = [];
  private bumps = 0;
  /** Purchases made (debug: the checks verify it is paid once). */
  private bought = 0;
  /** The parked vehicle's solid boxes in the hub's colliders (none while driving). */
  private solid: Collider[] = [];
  /** Re-check once after a hub load that another module's kerb clearing did not take the parked boxes away. */
  private solidCheck = false;
  /** The model's lean this frame (a motorbike in a turn), for the rider. */
  private lean = 0;
  /** Asset model revision last looked at. */
  private rev = -1;
  /** The courier's box on the back (a Tiak bike). */
  private box: CourierBox | null = null;
  /** Stepping up to the saddle (0.28 s) before the seat is taken: from where the player stood. */
  private mounting: { t: number; fx: number; fz: number } | null = null;
  /** The analog controls' state (boost level, brake-to-reverse hold): reset on every boarding. */
  private ctl = new DriveControls();
  /** A free test drive from the dealer (« Essayer »): the vehicle on the road is the dealer's, not the player's. Never saved; it goes back when the player gets off. */
  private trial = false;
  // Offline contract cars share the dealer loan controls and seats, never the parking ledger.
  private contract: string | null = null;
  contractBody?: () => THREE.Group;
  private surge = 0;
  private impulse = 0;
  contractEvent(kind:'boost'|'bump'|'reset') {
    if (!this.contract || !this.driving) return;
    if (kind==='boost') this.surge=1.25;
    else if (kind==='reset') {this.surge=0;this.st.speed=0;this.st.slip=0;this.st.steer=0;this.ctl.reset()}
    else {this.surge=0;this.st.speed*=.52;this.vehicle?.jolt(.07,.05,.04);driveFeel.crash(.52,Math.abs(this.st.speed))}
  }
  lendForContract(id:string,x:number,z:number,yaw:number,seed=0) {
    if(!this.hub || this.vehicle || this.trial || ownsVehicle(this.ctx.state,this.def.asset)) return false;
    this.contract=id; this.seed=seed;this.surge=0;this.impulse=0;
    this.trial=true;
    this.road={ok:true,supervised:false,line:'',saidHeld:false,saidEdge:false,t:0,called:false};
    this.parkedTarget.name=this.contractBody ? 'Sillage GT' : 'Atelier Sillage';
    this.spawn(x,z,yaw);
    return true;
  }
  contractCar(){
    return this.contract && this.vehicle && this.hub ? {id:this.contract,hub:this.hub.id,x:this.st.x,z:this.st.z,
      yaw:this.st.yaw,speed:this.st.speed,slip:this.st.slip??0,surge:this.surge,driving:this.driving} : null;
  }
  boardContract(){
    if(!this.contract || !this.vehicle || this.driving || this.entry || this.exit ||
       this.ctx.player.seated() || this.ctx.activities.running) return false;
    const p=this.ctx.player.pos, door=this.stepPoint();
    if(Math.hypot(door.x-p.x,door.z-p.z)>this.def.reach) return false;
    this.getOn();
    return true;
  }
  recallContract(){
    if(this.contract && !this.driving && !this.entry && !this.exit) this.endTrial();
  }
  /**
   * What the trial allows (src/transport/trialRules.ts): `road` false is « l'essai à l'arrêt » (sit, look, start the engine: the salesperson keeps the handbrake
   * on); `supervised` a Prestige loop he calls back after SUPERVISED_S; `line` his words; `said*` whether the held car and the district's edge were explained.
   */
  private road = { ok: true, supervised: false, line: '', saidHeld: false, saidEdge: false, t: 0, called: false };
  /** The field of view is the wheel view's own (portrait): given back when the view ends. */
  private fovSet = false;
  /** The cars on a showroom's floor (a floor dealer), the interaction targets of their cards and the cards' textures. */
  private floor: FloorCar[] = [];
  private floorTargets: Target[] = [];
  private cardTex: THREE.CanvasTexture[] = [];
  /** The floor slot the vehicle in hand was taken from (-1: none); handed back to the dealership; and how long it has stood parked (s). */
  private trialSlot = -1;
  private returned = false;
  private parkedT = 0;
  private lookT = 0;
  /** Seconds of game time this vehicle has been updated (debug: the checks' pilot reads yaw rates against it, the headless clock being slower than the wall's). */
  private simT = 0;
  /** Paint (kit seed) of the vehicle in hand: the floor car's; saved when it is bought. 0: the catalogue's. */
  private seed = 0;
  /** Getting in through the driver's door: the door opens, the body slips onto the seat, the door shuts, then the engine starts (stepEntry). */
  private entry: { t: number; from: THREE.Vector3; face: number; opened: boolean; seated: boolean } | null = null;
  /** Getting out: the door opens, the body stands and steps out, the door shuts (stepExit). */
  private exit: { t: number; from: THREE.Vector3; to: { x: number; z: number }; stood: boolean; trial: boolean } | null = null;
  /** The driver's door of the vehicle in hand, 0 shut … 1 open, and where it is heading; the shut sound plays when it lands. */
  private doorK = 0; private doorGoal = 0; private doorSound = false;
  /** The player's body at the wheel (src/transport/cabinFit.ts): the scale this module has drawn it at (1: none), and whether it holds the car's glass see-through. */
  private fitK = 1; private seen = false;
  private readonly frustum = new THREE.Frustum(); private readonly pm = new THREE.Matrix4(); private readonly sph = new THREE.Sphere(); private readonly v3 = new THREE.Vector3();
  /** Feel (camera only): the settle at the engine start, the dip under a hard brake, the shake of a contact; and when the brake last squealed. */
  private fx = { settle: 0, ignite: 0, dip: 0, shake: 0, hard: 0, kickX: 0, kickZ: 0 };
  private readonly contact = new ContactTracker();
  /** What contacts did (the checks): each bump / hit with its speed and strength, the frames spent scraping, the largest shake and camera kick seen. */
  private feelLog = { impacts: [] as { kind: string; speed: number; strength: number; headOn: boolean; t?: number; x?: number; z?: number; yaw?: number }[], shakePeak: 0, kickPeak: 0 };
  private scrapeFrames = 0;

  readonly def: OwnedDef;
  /** The vehicle the player drives across a road's middle is carried over in the swap frame itself. */
  readonly critical = true;
  private readonly parkedTarget: Target;
  private readonly rideTarget: Target;
  private readonly targets: TargetSource;

  constructor(def: OwnedDef) {
    this.def = def; this.name = def.key;
    this.parkedTarget = { id: `${def.key}:parked`, name: def.text.mine, kind: 'vehicle', space: 'street', x: 0, z: 0, y: 1.6, radius: def.reach, bias: -0.2, affordances: () => this.parkedAffordances() };
    this.rideTarget = { id: `${def.key}:ride`, name: this.label(), kind: 'self', space: '', x: 0, z: 0, radius: 2, bias: -1, affordances: () => this.rideAffordances() };
    this.targets = { name: def.key, collect: (space, x, z, out) => this.collect(space, x, z, out) };
  }

  init(ctx: GameCtx) {
    this.ctx = ctx;
    const ui = document.getElementById('ui');
    if (ui) this.card = new RideCard(ui, `${this.def.key}-card`);
    ctx.interactions.add(this.targets);
    if (ui) { ridePad.init(ui); speedo.init(ui); }
    vehicleAudio.unlockOnGesture();
    mountAudioDiag();                              // the first tap or key lets the page play sound (iPhone Safari)
  }

  hubLoaded(ctx: GameCtx, hub: HubWorld) {
    this.ctx = ctx;
    this.clear();
    this.hub = hub;
    this.spec = this.def.spec();
    this.dd = this.dealerFor(hub.id);
    if (this.dd) this.buildDealer(ctx, hub);
    migrateOwned(ctx.state);                                    // a save from before the asset model
    migrateLegacyVehicles(ctx.state);                           // a retired vehicle (the old « Voiture d'occasion ») becomes its successor, same asset
    this.returnIfStranded();
    this.sync(); this.rev = assetsRevision();
    if (this.carry && this.contract) {
      const id=this.contract; this.contract=null;
      this.lendForContract(id,this.carry.x,this.carry.z,this.carry.yaw,this.carry.paint);
    }
    if (this.carry) this.resume();
  }

  /**
   * This model's record on no ground of its district (a save hit by the road swap of 1.0 and the 1.0.1 candidate, src/transport/owned.ts `rehomeOnRoad`): it goes back
   * to its dealer's kerb (the lent motorbike to the Tiak Tiak counter), and the player is told where.
   */
  private returnIfStranded() {
    const s = this.ctx.state, a = this.def.asset;
    if (!returnStranded(s.data, onDistrictGround, a).length || !ownsVehicle(s, a)) return;
    if (this.def.loaner) { pushNotice(`${this.def.text.mine} n’était sur aucune route : elle est rentrée au dépôt, reprends-la au comptoir Tiak Tiak`); return; }
    const at = [this.def.dealer, ...(this.def.branches ?? [])].filter((d): d is DealerDef => !!d).map(d => `${d.name} (${HUB_NAMES[d.hub].split(' · ')[0]})`);
    pushNotice(`${this.def.text.mine} n’était sur aucune route ni dans aucune rue : dépannage gratuit jusque devant ${at.join(' ou ') || 'son concessionnaire'}`);
  }
  /** The model's dealership in hub `h` (the main one or a branch). */
  private dealerFor(h: HubId): DealerDef | null { return [this.def.dealer, ...(this.def.branches ?? [])].find(d => d?.hub === h) ?? null; }
  /** The salesperson of this hub's floor. */
  private sales(): PrestigeSales { return this.dd?.sales ?? prestige; }
  /** The dealerships as the phone's map lists them: one row for each (src/transport/dealers.ts). */
  directoryRows(state: GameCtx['state']) {
    return [this.def.dealer, ...(this.def.branches ?? [])].filter((d): d is DealerDef => !!d && !d.unlisted).map(D => ({ id: `${this.def.key}:dealer:${D.hub}`, name: D.name, hub: D.hub, vehicle: this.label(), icon: this.def.icon, price: this.price(), owned: ownsVehicle(state, this.def.asset) }));
  }
  /** Name and price from the catalogue. */
  /** The dealer as the phone's map lists it, from any district (src/transport/dealers.ts). */
  directoryRow(state: GameCtx['state']) {
    const D = this.def.dealer;
    return D ? { id: `${this.def.key}:dealer`, name: D.name, hub: D.hub, vehicle: this.label(), icon: this.def.icon, price: this.price(), owned: ownsVehicle(state, this.def.asset) } : null;
  }
  private rideName() { return this.contract && this.contractBody ? "Sillage GT" : this.label(); }
  private label() { return specOf(this.def.asset)?.name ?? this.def.text.mine; }
  private price() { return specOf(this.def.asset)?.price ?? 0; }

  /**
   * The vehicle in this hub follows the asset model: owned and parked here → it stands there; owned with no spot yet
   * (bought from « Biens ») → delivered at the dealer's kerb when this is its hub; no longer owned (sold) → gone.
   */
  private sync() {
    const s = this.ctx.state, a = this.def.asset;
    this.showSale();
    if (!ownsVehicle(s, a)) {
      forgetIfSold(s, a);                                         // sold wherever it stood (another district too): bought again, it is delivered at the dealer's kerb (a trial car is never saved)
      if (this.trial) return;                                     // the dealer's vehicle on a test drive: not the player's, not touched by the asset model
      if (this.vehicle) { if (this.driving) this.getOff(false); this.setSolid(false); this.vehicle.dispose(); this.vehicle = null; }
      return;
    }
    if (this.vehicle || !this.hub) return;
    let p = parked(s.data, a);
    if (!p && !this.def.loaner && this.dealer && this.dd?.paint && paintSeed(s.data, a) === null) { setPaintSeed(s.data, a, this.dd.paint.seed); this.showSale(); }   // bought from « Biens »: delivered here in this dealer's colourway
    this.seed = paintSeed(s.data, a) ?? 0;                      // a car bought from a showroom's floor keeps the paint of the one chosen
    if (this.def.loaner && (!p || p.hub !== this.hub.id)) { const d = this.def.loaner.depot(this.hub); p = d ? { asset: a, hub: this.hub.id, ...d } : null; }   // lent: at this hub's depot until left elsewhere
    else if (!p && this.dealer) { p = { asset: a, hub: this.hub.id, ...this.dealer.site.delivery }; park(s.data, p); }
    if (p && p.hub === this.hub.id) this.spawn(p.x, p.z, p.yaw);
  }

  spaceChanged(_ctx: GameCtx, _space: string) { /* the vehicle stays where it is parked */ }

  /** Where the player's vehicle stands parked in this hub (null: ridden now, not in this hub, or a dealer's car out on a test drive: never theirs). */
  parkedHere(): { x: number; z: number; yaw: number } | null {
    return this.vehicle && !this.driving && this.hub && !this.trial ? { x: this.st.x, z: this.st.z, yaw: this.st.yaw } : null;
  }
  /** The player is riding / driving it now. */
  get ridden() { return this.driving; }
  /** This model's own car in this hub (parked or driven; never a dealer's car out on trial): a VTC passenger rides in it (src/transport/vtc.ts). */
  carNow(): { v: Vehicle; spec: VehicleSpec; x: number; z: number; yaw: number; speed: number; driving: boolean } | null {
    return this.vehicle && this.spec && !this.trial ? { v: this.vehicle, spec: this.spec, x: this.st.x, z: this.st.z, yaw: this.st.yaw, speed: this.st.speed, driving: this.driving } : null;
  }
  /**
   * Move the parked vehicle to another spot of this hub (a guarded parking's place, src/arena/arrival.ts), saved like a
   * parking spot. False while it is ridden or not here.
   */
  moveParked(x: number, z: number, yaw: number): boolean {
    if (!this.vehicle || this.driving || !this.hub || this.trial) return false;
    this.st.x = x; this.st.z = z; this.st.yaw = yaw; this.st.speed = 0;
    this.vehicle.place(x, z, yaw, 0, 0, this.st.odo, 0);
    this.setSolid(true);
    park(this.ctx.state.data, { asset: this.def.asset, hub: this.hub.id, x, z, yaw });
    return true;
  }

  /**
   * LD2.0-D: the vehicle being driven goes into a parking place of this hub (a villa's bay, src/villa/villaModule.ts): set down there at once,
   * stopped, the driver getting out beside it; saved like any parking spot (it is there after a reload, « Monter » takes it). False when it is
   * not being driven, is a dealer's car on trial, or is not in this hub.
   */
  parkAt(x: number, z: number, yaw: number): boolean {
    if (!this.vehicle || !this.driving || !this.hub || this.trial || this.entry || this.exit) return false;
    this.st.x = x; this.st.z = z; this.st.yaw = yaw; this.st.speed = 0; this.st.steer = 0; this.leaving = false;
    this.vehicle.place(x, z, yaw, 0, 0, this.st.odo, 0);
    this.getOff(true);
    return true;
  }
  /** The vehicle in hand is a dealer's car on a trial (never the player's own). */
  get onTrial() { return this.trial; }
  /** Its speed now (m/s, signed), while driven. */
  get speedNow() { return this.driving ? this.st.speed : 0; }

  /** Driving: its own interaction space (no shop counters while driving)… */
  space(): string | null { return this.driving && this.hub ? `${this.hub.id}:${this.def.space}` : null; }
  /** …but the player stays visible to the street. */
  presenceSpace(): string | null { return this.driving ? 'street' : null; }

  /** Saved while driving: the vehicle is parked where it is, the player standing beside it. */
  safePlace(): { x: number; z: number; yaw: number } | null {
    if (!(this.driving || this.entry || this.exit) || !this.hub || !this.vehicle) return null;
    if (!this.trial) park(this.ctx.state.data, { asset: this.def.asset, hub: this.hub.id, x: this.st.x, z: this.st.z, yaw: this.st.yaw });
    const p = this.beside();
    return { x: p.x, z: p.z, yaw: this.st.yaw };
  }

  update(ctx: GameCtx, dt: number) {
    const r = assetsRevision(); if (r !== this.rev && this.hub) { this.rev = r; this.sync(); }   // bought or sold in « Biens »
    if (this.floor.length) this.watchFloor(ctx, dt);
    if (!this.driving) { headlightPool.release(this); speedo.hide(this); }      // on foot (or nobody at the wheel): no light on the road, no speedometer
    const m = this.vehicle; if (!m || !this.spec?.drive) return;
    this.simT += dt;
    this.stepDoor(dt, m);
    this.cabin(ctx, m);
    if (this.box) this.box.parcel.visible = ctx.state.data.jobs.active?.stage === 'deliver';   // the run's parcel is in the box
    if (this.solidCheck) { this.solidCheck = false; this.setSolid(!this.driving); }
    if (this.entry) { this.stepEntry(ctx, dt, m); return; }
    if (this.exit) { this.stepExit(ctx, dt, m); return; }
    if (this.mounting) {
      const g = this.mounting, st = m.driverSeat; g.t = Math.min(1, g.t + dt / 0.28);
      const k = g.t * g.t * (3 - 2 * g.t);
      ctx.player.place(g.fx + (st.x - g.fx) * k, g.fz + (st.z - g.fz) * k, this.st.yaw);
      if (g.t >= 1) { this.mounting = null; this.mountNow(); }
      return;
    }
    if (!this.driving) { if (this.trial && this.trialSlot >= 0) this.watchTrial(ctx, dt); return; }
    if (ctx.player.seated()?.id !== m.driverSeat.id) { this.getOff(false); return; }   // taken off by a door, a trip…
    const mv = ctx.mode() === 'play' ? ctx.input.move() : { x: 0, y: 0 };
    const moto = this.def.kit === 'moto';
    ridePad.show(this, Math.abs(this.st.speed) < 0.3 && !this.leaving, () => { if (Math.abs(this.st.speed) < 0.5) this.getOff(true); }, { car: !moto, view: () => this.cam.next(this.spec?.cameras.length ?? 1), ...(moto ? {} : { radio: () => this.radioNext() }) });
    { const ex = rideHooks.extra?.(this) ?? null; ridePad.extra(this, ex && !ex.disabled ? ex : null); }   // LD2.0-D: « Garer à la villa » on the pad (the action button is hidden while driving)
    // the stick: forward = throttle, left / right = steering, both at once on a diagonal. « Accélérer » (held) opens the boosted speed range, « Frein » brakes and, held at a standstill, backs a car up gently.
    // On a phone the joystick is not used: the steering rocker turns the wheel, the gas pedal gives the throttle by how far down the toe is (and, to the floor, the boosted range), the brake pedal brakes.
    const keys = ctx.input.keys, pressed = (...c: string[]) => ctx.mode() === 'play' && c.some(k => keys.has(k));
    ridePad.tick(this, dt);
    const cmd: DriveCmd = ridePad.active
      ? { fwd: ridePad.gasAmount, steer: ridePad.steer, boost: ridePad.boostOn, brake: ridePad.brake }
      : { fwd: pressed('KeyW', 'ArrowUp') ? 1 : 0, steer: mv.x, boost: pressed('ShiftLeft', 'ShiftRight'), brake: pressed('KeyS', 'ArrowDown') };
    const baseDrive = scaledDrive(this.spec.drive, this.hp());
    this.surge=Math.max(0,this.surge-dt);
    if(this.contract && cmd.fwd>0)cmd.fwd=Math.min(1,Math.sqrt(cmd.fwd)*1.15);
    const drv = this.contract ? gtDrive(baseDrive,cmd,this.st.speed,this.surge>0) : baseDrive;                              // a worn car is slower (the same object when whole: the physics are untouched)
    const input = this.leaving ? stopping() : this.ctl.update(dt, cmd, this.st.speed, drv, moto ? 'paddle' : true);
    if(this.contract && !this.leaving) {
      input.slide=cmd.brake && Math.abs(cmd.steer)>.28 && this.st.speed>7;
      if (this.surge>0 && !cmd.brake && cmd.fwd>.1) input.target=drv.maxSpeed;
      this.impulse += (Math.min(1,Math.abs(this.st.speed)/31) + (this.surge>0?.28:0) - this.impulse)*(1-Math.exp(-dt*5));
    }
    if (moto) { const want = this.ctl.paddling ? 'RidePaddle' : this.spec.driver.clip ?? 'Ride'; if (m.driverSeat.clip !== want) m.driverSeat.clip = want; }   // pushing it backwards: both feet on the ground; riding, the seat's own pose (the sport bike's tucked 'RideSport')
    const held = this.trial && !this.road.ok;                                     // « essai à l'arrêt »: the engine runs, the car stays in its bay
    const rev = held ? Math.max(cmd.fwd, cmd.boost ? 1 : 0) : 0;
    if (held) {
      if ((cmd.fwd > 0.3 || cmd.boost || cmd.brake) && !this.road.saidHeld) { this.road.saidHeld = true; ctx.toast(`Essai à l’arrêt : ${this.road.line}`); }
      hold(input, 0);
    } else if (this.trial && !this.contract && this.leavingDistrict()) {                          // a road test keeps to its district: slowed to a stop at its way out, and told why
      if (input.throttle > 0 || ('target' in input && (input.target ?? 0) > 0)) hold(input, 0);
      if (!this.road.saidEdge) { this.road.saidEdge = true; ctx.toast(`${this.sales().cfg.person === 'le vendeur' ? 'Le vendeur' : this.sales().cfg.person} : « L’essai reste dans le quartier. Fais demi-tour, s’il te plaît. »`); }
    } else if (this.trial && !this.contract && this.leavingDistrict(12) && 'target' in input && (input.target ?? 0) > 5) input.target = 5;   // nearing it: slower, so the stop is gentle
    else if (this.road.saidEdge && !this.nearDistrictEdge(10)) this.road.saidEdge = false;
    if (this.trial && this.road.supervised && this.road.ok) {
      this.road.t += dt;
      if (!this.road.called && this.road.t > SUPERVISED_S) { this.road.called = true; ctx.toast('Le vendeur t’appelle : « Ramenez-la au garage maintenant, s’il vous plaît. »'); }
    }
    ridePad.reversing = this.ctl.showR;
    if (this.hub && !this.leaving) driveFeel.report({ hub: this.hub.id, x: this.st.x, z: this.st.z, yaw: this.st.yaw, speed: this.st.speed, top: drv.maxSpeed, kind: moto ? 'moto' : 'car' }, dt, ridePad.horn || (ctx.mode() === 'play' && ctx.input.keys.has('KeyH')));
    transport.obstacles(this.obst, this.def.kit);
    vehicleAudio.traffic = this.trafficAround();                                  // the city's noise bed only where there is traffic (src/transport/vehicleAudio.ts)
    const vs0 = this.st.speed, v0 = Math.abs(vs0);
    const z0 = this.st.z, odo0 = this.st.odo, hit = driveSteps(this.st, input, drv, dt, this.blocked);
    speedo.show(this, speedOver(this.st.odo - odo0, dt), dt);                    // the compact speedometer: what the vehicle really covered this frame (src/transport/speedo.ts)
    if (hit && vs0 > 0 && this.st.speed <= 0) this.ctl.stoppedBy();          // run into something square on: the brake backs it out after a much shorter hold (src/transport/controls.ts)
    // how it FEELS (src/transport/contact.ts): one bump or hit per contact, a scrape while it slides, never a knock on every frame of a push against a wall
    const cf = this.contact.step(dt, hit, vs0, this.st.speed);
    if (cf.impact) { this.onImpact(cf.impact, m); this.hurt(cf.impact); if (cf.impact.kind === 'hit') driveFeel.crash(cf.impact.strength, cf.impact.speed); else driveFeel.bump(cf.impact.speed); }   // the people round the car feel it too (src/transport/driveFeel.ts)
    if (cf.scraping) vehicleAudio.scrape(cf.scrape); else vehicleAudio.scrapeOff();
    if (cf.scraping) this.scrapeFrames++;
    m.place(this.st.x, this.st.z, this.st.yaw, Math.abs(this.st.speed), this.st.accel, this.st.odo, dt);
    // at night the headlights light the street ahead (src/transport/headlightPool.ts: the street's own materials take the beam; no light source), from the front bumper
    headlightPool.place(this, this.st.x, m.pose.y - ROAD_Y, this.st.z, this.st.yaw, this.spec.drive.halfLength, nightOf(daylight(ctx.hour())), moto);
    if ((!this.trial || this.contract) && !this.leaving && ctx.mode() === 'play' && this.hub) { const c = crossing(this.hub.id, this.st.x, z0, this.st.z, this.st.speed * Math.cos(this.st.yaw)); if (c) { this.cross(c.link.to, c.x, c.z); return; } }
    this.lean = m.animate(this.st.speed, this.st.steer, dt);                     // wheels, steering, a motorbike's lean
    if (this.ctl.paddling) this.lean = 0;                                        // pushed backwards with the feet: the rider sits upright
    // sound and feel: the engine follows the speed, a hard brake squeals and dips the camera a little, the horn is held
    // (the squeal is judged against the brakes this was mixed with, 7.6 m/s²: the stronger brakes of today stop shorter, they are not louder; a full stop sounds as it did)
    const bi = brakeIntensity((-this.st.accel * Math.sign(this.st.speed || 1) * BRAKE_AS_MIXED) / Math.max(1, drv.brake), v0);
    if (bi > 0.05 && input.throttle !== 0) { vehicleAudio.brake(this.contract ? bi*.3 : bi); if (bi > 0.3) this.fx.hard = 0.6; }
    if (!vehicleAudio.running && this.hp() > 0) vehicleAudio.run(this.contract ? GT_SOUND : profileFor(this.def.sound ?? this.def.kit));       // the first tap may come after getting in: the engine joins then (never for a dead car)
    vehicleAudio.cabin = this.insideCar();                                                       // the wheel view of a car: its own engine is heard through the cabin
    if (vehicleAudio.running) vehicleAudio.update(dt, this.st.speed, drv.boostSpeed ?? drv.maxSpeed, held ? rev : this.contract ? loadAt(this.st.accel,input.throttle,this.st.speed) : input.throttle);
    // the car's radio (src/transport/radio.ts): scheduled while the player is at the wheel, under the engine when accelerating, lowered by the horn and the phone
    if (!moto) radio.update(vehicleAudio.radioBus(), { throttle: held ? rev : Math.max(0, ('target' in input ? (input.target ?? 0) / (drv.boostSpeed ?? drv.maxSpeed) : input.throttle)), horn: vehicleAudio.honking, phone: ctx.mode() === 'menu' });
    ridePad.onHorn(this, this.hornEvent);                                         // the button tells the horn at once; this frame is the safety net (a key, a missed « up »)
    if (ctx.mode() === 'play' && (ctx.input.keys.has('KeyH') || ridePad.horn)) vehicleAudio.hornOn(this.def.sound ?? this.def.kit); else vehicleAudio.hornOff();
    this.fx.hard = Math.max(0, this.fx.hard - dt);
    if (this.leaving && Math.abs(this.st.speed) < 0.3) this.getOff(true);
    this.cardT -= dt;
    if (this.cardT <= 0) { this.cardT = 0.25; this.refreshCard(); }
  }

  // ---------------------------------------------------------------- the driver's door, getting in and out
  /** The door follows its goal at 2.4 turns of the full swing per second; the shut sound plays as it lands. */
  /** The player sits inside a car with the wheel view on (the motorbike has no cabin; the chase and bird's-eye views are outside it). */
  private insideCar(): boolean {
    if (this.def.kit === 'moto' || !this.cam.active || !this.spec) return false;
    return !!this.spec.cameras[this.cam.view % this.spec.cameras.length]?.inside;
  }

  /**
   * The player in this car (at the wheel, or getting in or out of it): their body drawn at the size that fits under its roof (src/transport/cabinFit.ts),
   * and seen through its glass from the street (src/transport/carCabin.ts). Each frame.
   */
  private cabin(ctx: GameCtx, m: Vehicle) {
    const inside = this.def.kit !== 'moto' && (this.driving || !!this.entry || (!!this.exit && !this.exit.stood));
    if (this.driving && this.fitK !== this.fitScale()) this.applyFit(this.fitScale());
    const b = ctx.player.body();
    if (inside !== this.seen) { this.seen = inside; holdCabin(m.body, 'driver', inside); if (b && !inside) sitterOrder(b.group, false); }
    if (inside && b) sitterOrder(b.group, true);                                 // (every frame: a body made again while driving)
    cabinView(m.body, this.spec ?? null);
  }
  /** The scale of the player's body on this car's driver's seat (1 where it fits as drawn, and on a motorbike). */
  private fitScale(): number {
    const spec = this.spec, b = this.ctx.player.body(), fit = spec && CABINS[spec.id];
    return spec && b && fit ? scaleAt(rowOf(fit, 'driver'), spec.driver.y - SIT_HIPS, SITTERS[b.body]).scale : 1;
  }
  private applyFit(k: number) { const b = this.ctx.player.body(); if (b) b.seatScale = k; this.fitK = k; }

  private stepDoor(dt: number, m: Vehicle) {
    if (!m.hasDoor) return;
    const was = this.doorK;
    this.doorK += Math.max(-dt * 2.4, Math.min(dt * 2.4, this.doorGoal - this.doorK));
    if (this.doorK !== was) m.setDoor(this.doorK * this.doorK * (3 - 2 * this.doorK));
    if (this.doorSound && this.doorK <= 0.02) { this.doorSound = false; vehicleAudio.door(false); }
  }
  private openDoor() { this.doorGoal = 1; this.doorSound = false; vehicleAudio.door(true); }
  private shutDoor() { this.doorGoal = 0; this.doorSound = true; }

  /** Where the customer stands to open the driver's door: on the door's step, off the body's left side. */
  private stepPoint(x = this.st.x, z = this.st.z, yaw = this.st.yaw) {
    const door = this.spec?.doors[0], lx = door?.x ?? 1.5, lz = door?.z ?? 0.4, c = Math.cos(yaw), si = Math.sin(yaw);
    return { x: x + c * lx + si * lz, z: z - si * lx + c * lz };
  }
  private left(yaw = this.st.yaw) { return { x: Math.cos(yaw), z: -Math.sin(yaw) }; }

  /** « Ouvrir » / « Monter »: the vehicle in hand is entered through its driver's door (a vehicle with no door of its own keeps the short glide). */
  private beginEntry() {
    const ctx = this.ctx, m = this.vehicle; if (!m || this.driving || this.entry || this.exit || ctx.activities.running) return;
    const p = ctx.player.pos, seat = m.driverSeat;
    this.entry = { t: 0, from: p.clone(), face: Math.atan2(seat.x - p.x, seat.z - p.z), opened: false, seated: false };
    ctx.setMode('busy');
  }
  private stepEntry(ctx: GameCtx, dt: number, m: Vehicle) {
    const e = this.entry!, OPEN = 0.5, GLIDE = 1.05, CLOSE = 0.55;
    e.t += dt;
    if (!e.opened) { e.opened = true; this.openDoor(); }
    const seat = m.driverSeat, yaw = this.st.yaw, L = this.left(yaw), body = ctx.player.body();
    const mouth = { x: seat.x + L.x * 0.62, z: seat.z + L.z * 0.62 };
    if (e.t >= OPEN && e.t < OPEN + GLIDE) {
      const k = (e.t - OPEN) / GLIDE, ease = (u: number) => u * u * (3 - 2 * u);
      const a = e.from, to = k < 0.42 ? { u: ease(k / 0.42), p0: { x: a.x, z: a.z }, p1: mouth } : { u: ease((k - 0.42) / 0.58), p0: mouth, p1: { x: seat.x, z: seat.z } };
      const x = to.p0.x + (to.p1.x - to.p0.x) * to.u, z = to.p0.z + (to.p1.z - to.p0.z) * to.u;
      const turn = Math.max(0, (k - 0.5) / 0.5), face = e.face + Math.atan2(Math.sin(yaw - e.face), Math.cos(yaw - e.face)) * ease(turn);
      ctx.player.place(x, z, face);
      const sy = sitOriginY(seat), gy = a.y, low = ease(Math.max(0, (k - 0.38) / 0.62));
      ctx.player.pos.y = gy + (sy - gy) * low;
      this.applyFit(1 + (this.fitScale() - 1) * low);
      if (body && k > 0.5) body.hold = seatClip(seat);
    } else if (e.t >= OPEN + GLIDE && !e.seated) {
      e.seated = true; ctx.player.sit(seat);
      if (ctx.player.seated()?.id !== seat.id) { this.entry = null; this.shutDoor(); ctx.setMode('play'); return; }
      this.shutDoor();
    }
    if (e.seated && e.t >= OPEN + GLIDE + CLOSE && this.doorK <= 0.02) { this.entry = null; ctx.setMode('play'); this.mountNow(false); }
  }
  private stepExit(ctx: GameCtx, dt: number, m: Vehicle) {
    const x = this.exit!, OPEN = 0.5, OUT = 0.8;
    if (x.t === 0) this.openDoor();
    x.t += dt;
    const seat = m.driverSeat, L = this.left(), mouth = { x: seat.x + L.x * 0.62, z: seat.z + L.z * 0.62 };
    if (x.t >= OPEN && !x.stood) { x.stood = true; ctx.player.standUp(true); x.from.set(seat.x, sitOriginY(seat), seat.z); const b = ctx.player.body(); if (b) b.hold = null; }
    if (x.stood) {
      const k = Math.min(1, (x.t - OPEN) / OUT), ease = (u: number) => u * u * (3 - 2 * u);
      const first = k < 0.5, u = ease(first ? k / 0.5 : (k - 0.5) / 0.5), p0 = first ? { x: x.from.x, z: x.from.z } : mouth, p1 = first ? mouth : x.to;
      const gy = 0.1 + (ctx.world()?.heightAt(x.to.x, x.to.z) ?? 0);
      ctx.player.place(p0.x + (p1.x - p0.x) * u, p0.z + (p1.z - p0.z) * u, this.st.yaw);
      ctx.player.pos.y = x.from.y + (gy - x.from.y) * ease(Math.min(1, k * 1.6));
      this.applyFit(1 + (this.fitScale() - 1) * (1 - ease(Math.min(1, k * 1.6))));
      if (k >= 1) {
        const trial = x.trial; this.exit = null; ctx.setMode('play'); this.shutDoor(); this.applyFit(1);
        ctx.player.place(x.to.x, x.to.z, this.st.yaw);
        if (trial && this.errand) this.errandParked();
        else if (trial) { this.parkedT = 0; ctx.toast(`Voiture garée. ${this.sales().cfg.person === 'le vendeur' ? 'Le vendeur' : this.sales().cfg.person} vient te voir.`); this.sales().trialEnded(this, x.to.x, x.to.z); }
        else ctx.toast(this.def.text.parked);
        ctx.save();
      }
    }
  }

  // ---------------------------------------------------------------- a showroom's floor
  private onScreen(ctx: GameCtx, x: number, z: number, r = 3.5) {
    const c = ctx.camera; c.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    return this.frustum.intersectsSphere(this.sph.set(this.v3.set(x, 1, z), r));
  }
  /** A bay that was emptied (a car sold, then the car sold back in « Biens ») is stocked again once nobody can see it filled. */
  private watchFloor(ctx: GameCtx, dt: number) {
    this.lookT -= dt; if (this.lookT > 0) return; this.lookT = 0.5;
    if (!this.hub || this.def.asset === undefined) return;
    const owns = ownsVehicle(ctx.state, this.def.asset);
    for (const fc of this.floor) {
      if (fc.state !== 'sold' || fc.vehicle) continue;
      const stillHis = owns && paintSeed(ctx.state.data, this.def.asset) === fc.seed;
      if (!stillHis && !this.onScreen(ctx, fc.spot.x, fc.spot.z)) { this.spawnFloor(fc); fc.state = 'display'; this.syncCards(); }
    }
  }
  /** A parked trial vehicle that was handed back, or left for good, goes back to its bay, but only when neither the car nor its bay is in view: it is never seen to vanish or to appear. */
  private watchTrial(ctx: GameCtx, dt: number) {
    this.parkedT += dt;
    this.lookT -= dt; if (this.lookT > 0) return; this.lookT = 0.5;
    const fc = this.floor[this.trialSlot], p = ctx.player.pos; if (!fc || !this.vehicle) return;
    if (!this.returned && this.parkedT < 40) return;
    if (Math.hypot(p.x - this.st.x, p.z - this.st.z) < 14 || this.onScreen(ctx, this.st.x, this.st.z) || this.onScreen(ctx, fc.spot.x, fc.spot.z)) return;
    this.collectTrial(ctx, true);
  }
  /** The trial vehicle goes back to its bay at the dealership (the same car, in the same paint). */
  private collectTrial(ctx: GameCtx, say: boolean) {
    const fc = this.floor[this.trialSlot]; if (!fc) return;
    if (this.driving) this.getOff(false);
    this.setSolid(false);
    this.vehicle?.dispose(); this.vehicle = null; this.entry = null; this.exit = null; this.doorK = this.doorGoal = 0;
    this.trial = false; this.returned = false; this.trialSlot = -1; this.seed = 0; this.parkedTarget.name = this.def.text.mine;
    this.spawnFloor(fc); fc.state = 'display'; this.syncCards();
    if (say) ctx.toast(`${this.sales().cfg.title} a repris sa voiture d’essai.`);
  }

  /** A real car on the floor, in its bay, solid. */
  private spawnFloor(fc: FloorCar) {
    if (!this.spec || !this.hub) return;
    const s = fc.spot, v = new Vehicle(this.spec, `${this.hub.id}:${this.def.space}`, 1, fc.seed);
    v.group.name = `${this.def.key}:floor:${fc.slot}`;
    v.place(s.x, s.z, s.yaw, 0, 0, 0, 0);
    this.ctx.extra.add(v.group);
    fc.vehicle = v;
    fc.cols = this.spec.drive ? footprint(this.spec.drive, s.x, s.z, s.yaw, this.def.height) : [];
    this.hub.colliders.push(...fc.cols);
  }
  private dropFloorCols(fc: FloorCar) {
    const cs = this.hub?.colliders; if (cs) for (const c of fc.cols) { const i = cs.indexOf(c); if (i >= 0) cs.splice(i, 1); }
    fc.cols = [];
  }
  /** The floor car becomes the vehicle in hand: the same Vehicle, where it stands (its bay's boxes make way for the vehicle's own). */
  private adoptFloor(fc: FloorCar) {
    const v = fc.vehicle; if (!v || !this.hub) return;
    this.dropFloorCols(fc); this.setSolid(false);
    this.vehicle?.dispose();
    this.vehicle = v; fc.vehicle = null; fc.state = 'out'; this.syncCards();
    this.st = newDriveState(fc.spot.x, fc.spot.z, fc.spot.yaw);
    this.seed = fc.seed; this.doorK = this.doorGoal = 0; v.setDoor(0);
    this.ctx.seats.add(v.driverSeat);
    this.setSolid(true); this.solidCheck = true;
  }

  // FloorOwner: what the salesperson and the catalogue ask of this module
  get model() { return this.def.key; }
  get tall() { return this.def.kit === 'suv'; }
  floorCars(): FloorCarInfo[] {
    const sp = this.spec; if (!sp) return [];
    return this.floor.map(fc => {
      const y = fc.spot.yaw, c = Math.cos(y), si = Math.sin(y), w = (lx: number, lz: number) => ({ x: fc.spot.x + c * lx + si * lz, z: fc.spot.z - si * lx + c * lz });
      return { slot: fc.slot, x: fc.spot.x, z: fc.spot.z, yaw: y, stand: w(0.9, sp.length / 2 + 0.95), step: this.stepPoint(fc.spot.x, fc.spot.z, y), name: this.label(), colour: fc.colour, price: this.price(), state: fc.state === 'sold' ? 'out' as const : fc.state, locked: ownsVehicle(this.ctx.state, this.def.asset) ? this.def.text.owned : this.vehicle ? 'Rends d’abord ta voiture d’essai' : null };
    });
  }
  unlockFloor(slot: number) { const fc = this.floor[slot]; if (fc?.state === 'display') fc.state = 'unlocked'; }
  lockFloor(slot: number) { const fc = this.floor[slot]; if (fc?.state === 'unlocked') fc.state = 'display'; }
  trialCar() {
    return this.trial && this.vehicle && this.trialSlot >= 0 && !this.returned ? { x: this.st.x, z: this.st.z, yaw: this.st.yaw, driving: this.driving, slot: this.trialSlot, name: this.label(), price: this.price() } : null;
  }
  /** A dealer's car still out of its bay (on a trial or an errand, handed back or not, until it is collected). */
  get carOut() { return this.trial && !!this.vehicle; }
  returnTrial() {
    if (!this.trial || !this.vehicle || this.driving) return;
    this.returned = true; this.ctx.toast(`Rendue : ${this.sales().cfg.title} la reprend, dès qu’elle ne gêne plus la vue.`);
  }
  /** « Ouvrir » on the driver's door, with the salesperson's keys: the floor car becomes the player's test vehicle (the same car) and is entered through its door. */
  private enterFloor(slot: number) {
    const fc = this.floor[slot], ctx = this.ctx;
    if (!fc?.vehicle || fc.state !== 'unlocked' || !this.sales().hasKeys(this, slot) || this.vehicle || ctx.activities.running) return;
    this.adoptFloor(fc);
    this.trial = true; this.trialSlot = slot; this.returned = false; this.parkedT = 0;
    const rt = this.errand ? { ok: true, supervised: false, line: '' } : roadTestAt(this.sales().cfg, ctx, this.price());
    this.road = { ok: rt.ok, supervised: rt.supervised, line: rt.line, saidHeld: false, saidEdge: false, t: 0, called: false };
    if (rt.line) ctx.toast(`${this.sales().cfg.person === 'le vendeur' ? 'Le vendeur' : this.sales().cfg.person} : « ${rt.line} »`);
    this.parkedTarget.name = 'Voiture d’essai';
    this.sales().trialStarted(this);
    this.beginEntry();
  }
  /** The price and the confirmation (for floor car `slot`, or the trial vehicle in hand), then the purchase right where the car stands. */
  askBuy(slot?: number) {
    const ctx = this.ctx, s = slot ?? this.trialSlot, price = this.price(), why = cannotBuy(ctx.state, this.def.asset);
    const tried = this.trial && s === this.trialSlot && !!this.vehicle;
    const fc = this.floor[s]; if (!tried && (!fc || !fc.vehicle)) return;
    ctx.menu(this.def.text.confirm, `Prix : ${fcfa(price)} · Ton argent : ${fcfa(ctx.state.wallet)}${tried ? '' : ` · ${this.label()} ${fc.colour}`}`, [
      ...(tried ? [] : [{ icon: '🔑', label: 'Essayer gratuitement d’abord', detail: 'Rien n’est payé', right: 'Gratuit', disabled: !!this.vehicle || ownsVehicle(ctx.state, this.def.asset), onPick: () => { ctx.hud.closeModal(); ctx.setMode('play'); this.sales().requestTrial(this, s); } }]),
      { icon: '✅', label: 'Confirmer l’achat', right: '−' + fcfa(price), detail: why ?? 'Cette voiture-là, là où elle est : pas de livraison, pas de copie', disabled: !!why, onPick: () => this.buyInPlace(s) },
      { icon: '↩️', label: 'Pas maintenant', onPick: () => { ctx.hud.closeModal(); ctx.setMode('play'); } },
    ]);
  }
  /**
   * Bought on the spot: paid once through the asset model, and the car that was chosen (the trial vehicle where the player left it, or the floor car where it
   * stands) becomes the owned vehicle, its parking spot and paint saved. Nothing is delivered and nothing is copied: the bay is simply left empty if the car drives off.
   */
  private buyInPlace(slot: number, financed?: { down: number; lender: string; then(a: AssetState): void }): boolean {
    const ctx = this.ctx, s = ctx.state, a = this.def.asset;
    ctx.hud.closeModal(); ctx.setMode('play');
    if (!this.hub) return false;
    if (this.errand) { ctx.toast('Termine d’abord la course pour le vendeur.'); return false; }
    const tried = this.trial && slot === this.trialSlot && !!this.vehicle, fc = this.floor[slot];
    if (!tried && (!fc || !fc.vehicle)) return false;
    const why = financed ? (ownsVehicle(s, a) ? this.def.text.owned : !s.canAfford(financed.down) ? 'Pas assez pour l’avance' : null) : cannotBuy(s, a); if (why) { ctx.toast(why); return false; }
    const at = tried ? { x: this.st.x, z: this.st.z, yaw: this.st.yaw } : { x: fc.spot.x, z: fc.spot.z, yaw: fc.spot.yaw }, seed = tried ? (this.seed || this.def.seed()) : fc.seed;
    park(s.data, { asset: a, hub: this.hub.id, ...at }); setPaintSeed(s.data, a, seed);
    const asset = financed ? buyAssetFinanced(s, a, financed.down, financed.lender) : buyAsset(s, a);
    if (!asset) { unpark(s.data, a); return false; }
    financed?.then(asset);
    this.bought++; s.count('vehicules'); this.rev = assetsRevision();
    if (!tried) this.adoptFloor(fc);
    this.floor[slot].state = 'sold'; this.syncCards();
    this.trial = false; this.returned = false; this.seed = seed; this.parkedTarget.name = this.def.text.mine;
    ctx.toast(`Elle est à toi ! ${say('Jërëjëf')} : le vendeur te serre la main.`);
    ctx.save();
    return true;
  }
  /**
   * Bought on credit (src/transport/sarrAuto.ts): the same car, the one on the floor or the one just tried, where it stands; only the down payment is paid
   * (src/economy/assets.ts `buyAssetFinanced`) and `then` records the debt against its asset. False when nothing was bought.
   */
  buyFinanced(slot: number, down: number, lender: string, then: (a: AssetState) => void): boolean { return this.buyInPlace(slot, { down, lender, then }); }

  // ---------------------------------------------------------------- errands with a dealership's car (src/transport/sarrAuto.ts)
  /**
   * An errand for the dealer: the floor car `slot` is lent (the same machinery as a free trial: the same car, nothing saved, it goes back to its bay when
   * nobody sees it); each time the player gets out of it, `parked(pose)` says whether the errand is done (then the car is handed back).
   */
  private errand: { parked(p: { x: number; z: number; yaw: number }): boolean } | null = null;
  lendFloor(slot: number, parked: (p: { x: number; z: number; yaw: number }) => boolean): boolean {
    const fc = this.floor[slot];
    if (!fc?.vehicle || fc.state !== 'display' || this.vehicle || ownsVehicle(this.ctx.state, this.def.asset)) return false;
    fc.state = 'unlocked'; this.errand = { parked };
    this.sales().giveKeys(this, slot);
    return true;
  }
  /** Out of the lent car: is it where the dealer wanted it? Done: the dealership takes it back (out of sight, as a returned trial car). */
  private errandParked() {
    const e = this.errand; if (!e) return;
    this.parkedT = 0;
    if (e.parked({ x: this.st.x, z: this.st.z, yaw: this.st.yaw })) { this.errand = null; this.returned = true; }
    else this.ctx.toast('Pas encore là : gare-la à l’endroit indiqué.');
  }
  /** The errand ends (done or given up): the car is the dealer's again. */
  endErrand() { if (!this.errand) return; this.errand = null; if (this.trial && this.vehicle) { this.returned = true; } else for (const fc of this.floor) if (fc.state === 'unlocked') { fc.state = 'display'; } }
  get onErrand() { return !!this.errand; }

  // ---------------------------------------------------------------- condition (Pass 3: src/transport/condition.ts, saved in the asset model)
  /** The asset behind the vehicle the player drives; null for a dealer's trial car and the courier's loaner (not theirs: never worn). */
  private asset() { return this.trial || !this.ctx ? null : holding(this.ctx.state, this.def.asset) ?? null; }
  /** Its condition, 0–100 (100 for anything without one: every vehicle bought before this existed is whole). */
  private hp(): number { return this.asset()?.condition ?? 100; }
  /** A hard hit wears the vehicle (a tap, a bump or a scrape costs nothing); a car at 0 stalls where it is. */
  private hurt(im: Impact) {
    const a = this.asset(); if (!a || im.kind !== 'hit') return;
    const lost = hitDamage(im.speed, im.headOn); if (lost <= 0) return;
    const before = a.condition; setCondition(a, before - lost);
    const warn = bandWarning(before, a.condition);
    if (warn) { this.ctx.toast(warn); this.ctx.save(); }                                  // the band changed: kept now, not only when the player gets out
    if (a.condition <= 0) { vehicleAudio.stop(); this.fx.hard = 0; }                      // the engine dies; the car coasts to a stop (its top speed is 0 now)
    this.refreshCard();
  }
  /** In front of the bonnet, where the player works on a car that will not run. */
  private hoodPoint() { const d = this.spec?.drive, f = (d?.halfLength ?? 2) + 0.5; return { x: this.st.x + Math.sin(this.st.yaw) * f, z: this.st.z + Math.cos(this.st.yaw) * f }; }
  /** The roadside fix, physical: the player stands at the bonnet and works for a few seconds (the activity runner's progress bar); only when it finishes the car is lifted to « enough to crawl ». */
  private roadside() {
    const ctx = this.ctx, a = this.asset(); if (!a || !canMakeshift(a.condition)) return;
    const p = this.hoodPoint(), me = ctx.player.pos;
    if (Math.hypot(me.x - p.x, me.z - p.z) > ROADSIDE_REACH) { ctx.toast('Place-toi devant le capot.'); return; }
    const spec: ActivitySpec = {
      id: `${this.def.key}:roadside`, primitive: 'work', label: 'Réparation de fortune', icon: '🔧', quiet: true,
      steps: [{ label: 'Tu bricoles le moteur…', primitive: 'work', seconds: ROADSIDE_SECONDS, then: () => this.roadsideDone() }],
    };
    ctx.activities.start(spec, { place: this.rideName(), at: p });
  }
  private roadsideDone() {
    const a = this.asset(); if (!a) return;
    const up = roadsideResult(a.condition); if (up <= a.condition) return;
    setCondition(a, up);
    this.ctx.toast('Ça repart, mais au ralenti. Le Garage Modou la remettra en état.'); this.ctx.save();
  }

  /** One contact, felt: the crash (or tap) sound, the shake and the lurch of the camera, the knock of the body, a buzz of the phone where it has one. */
  private onImpact(im: Impact, m: Vehicle) {
    this.bumps++; if (!this.trial) streak.bump();                              // the job in hand's « sans accroc » (src/economy/streakModule.ts)
    vehicleAudio.impact(im.speed);                                               // a tap or a real impact, by the speed at contact
    const hit = im.kind === 'hit', side = Math.sign(this.st.steer) || 1;
    this.fx.shake = Math.max(this.fx.shake, hit ? 0.35 + 0.65 * im.strength : 0.12);
    this.fx.kickZ = im.dir * (hit ? (im.headOn ? 0.1 + 0.32 * im.strength : 0.05 + 0.12 * im.strength) : 0.03);     // the camera lurches the way the vehicle was going, then settles back
    this.fx.kickX = im.headOn ? 0 : -side * (0.05 + 0.16 * im.strength);                                             // a glancing blow throws it sideways
    m.jolt(im.dir * (hit ? 0.025 + 0.065 * im.strength : 0.008), im.headOn ? 0 : -side * 0.05 * (0.4 + im.strength), hit ? 0.02 + 0.04 * im.strength : 0);
    buzz(impactBuzz(im.kind, im.strength));
    this.feelLog.shakePeak = Math.max(this.feelLog.shakePeak, this.fx.shake);      // read at the knock itself: the frame loop may be slow and decay it before it is seen
    this.feelLog.impacts.push({ kind: im.kind, speed: +im.speed.toFixed(2), strength: +im.strength.toFixed(2), headOn: im.headOn, t: +this.simT.toFixed(2), x: +this.st.x.toFixed(2), z: +this.st.z.toFixed(2), yaw: +this.st.yaw.toFixed(2) });   // (when and where, on the vehicle's own clock: a stall is explained from its log, not re-run)
    if (this.feelLog.impacts.length > 60) this.feelLog.impacts.shift();
  }

  /** A few centimetres of the camera, never the physics: it settles when the engine catches, dips under a hard brake, shakes at a contact (a tap a little, a crash more). */
  private feel(cam: THREE.Camera, dt: number, inside: boolean) {
    const f = this.fx, k = inside ? 0.6 : 1, kk = inside ? 0.25 : 1;     // at the wheel the head lurches a few centimetres, never into the wheel
    f.settle = Math.max(0, f.settle - dt / 0.9); f.ignite = Math.max(0, f.ignite - dt);
    f.dip += ((f.hard > 0 ? 0.06 : 0) - f.dip) * Math.min(1, dt * 9);
    f.shake = Math.max(0, f.shake - dt * 2.6);
    const t = performance.now() / 1000;
    let y = -0.055 * Math.sin(Math.PI * (1 - f.settle)) - f.dip, x = 0;
    x += Math.sin(t * 170) * 0.006 * (f.ignite / 0.55); y += Math.sin(t * 150) * 0.004 * (f.ignite / 0.55);
    if (f.shake > 0) { x += (Math.random() - 0.5) * 0.14 * f.shake; y += (Math.random() - 0.5) * 0.1 * f.shake; }
    cam.position.x += x * k; cam.position.y += y * k;
    this.feelLog.shakePeak = Math.max(this.feelLog.shakePeak, f.shake);
    if (Math.abs(f.kickZ) > 1e-3 || Math.abs(f.kickX) > 1e-3) {
      cam.translateZ(-f.kickZ * kk); cam.translateX(f.kickX * kk);                // along the camera's own axes: forward lurch, sideways throw
      this.feelLog.kickPeak = Math.max(this.feelLog.kickPeak, Math.abs(f.kickZ), Math.abs(f.kickX));
      const keep = Math.max(0, 1 - dt * 9); f.kickZ *= keep; f.kickX *= keep;      // and back in about a third of a second
    } else { f.kickZ = 0; f.kickX = 0; }
  }

  /**
   * Getting in or out through the door: the camera stands off the car's front-left corner, above the neighbouring cars, and looks at the door: the
   * leaf swinging, the body slipping onto the seat. It moves only as far as the open space allows (never into a wall or another car) and eases in and out.
   */
  private doorCam(ctx: GameCtx, m: Vehicle, dt: number) {
    const yaw = this.st.yaw, c = Math.cos(yaw), si = Math.sin(yaw), cols = this.hub?.colliders ?? [];
    const w = (lx: number, lz: number) => ({ x: this.st.x + c * lx + si * lz, z: this.st.z - si * lx + c * lz });
    const aim = w(0.6, 0.15), far = w(2.5, 3.9);
    const free = (x: number, z: number) => !cols.some(cl => !this.solid.includes(cl) && x > cl.x0 - 0.3 && x < cl.x1 + 0.3 && z > cl.z0 - 0.3 && z < cl.z1 + 0.3);
    let k = 1, p = far;
    for (let i = 0; i < 7 && !free(p.x, p.z); i++) { k *= 0.72; p = { x: aim.x + (far.x - aim.x) * k, z: aim.z + (far.z - aim.z) * k }; }
    const cam = ctx.camera, want = new THREE.Vector3(p.x, 1.9 + 0.5 * k, p.z), a = 1 - Math.exp(-dt * 5);
    cam.position.lerp(want, a); cam.lookAt(aim.x, 0.95, aim.z); m.setCockpit(false);
    const base = fovFor(cam.aspect * 1000, 1000); if (Math.abs(cam.fov - base) > 0.01) { cam.fov = base; cam.updateProjectionMatrix(); }
  }

  camera(ctx: GameCtx, dt: number, drag: { yaw: number; pitch: number }): boolean {
    const m = this.vehicle;
    if (m && (this.entry || this.exit)) { const t = performance.now(), real = this.camMs ? Math.min(1, (t - this.camMs) / 1000) : dt; this.camMs = t; this.hideInterior(); this.eyeAt(m, false); this.nearAt(ctx.camera, false); this.doorCam(ctx, m, Math.max(dt, real)); return true; }
    if (m && !(this.driving && this.cam.active && this.spec)) { m.setCockpit(false); this.hideInterior(); this.eyeAt(m, false); }    // never leave the body hidden after the inside view
    if (!m || !this.driving || !this.cam.active || !this.spec) {
      if (this.fovSet) { this.fovSet = false; ctx.camera.fov = fovFor(ctx.camera.aspect * 1000, 1000); ctx.camera.updateProjectionMatrix(); }
      this.nearAt(ctx.camera, false);
      return false;
    }
    const t = performance.now(), real = this.camMs ? Math.min(1, (t - this.camMs) / 1000) : dt; this.camMs = t;
    const a = this.spec.cameras[this.cam.view % this.spec.cameras.length], cam = ctx.camera;
    // at the wheel of a car: the eye sits in the car's own interior (src/transport/carInterior.ts), fixed in its frame; only the head turns
    const seat = a.inside && this.def.kit !== 'moto' ? this.interiorOf(m) : null;
    if (seat) this.cam.seat(Math.max(dt, real), cam, m.body, seat.eye, cam.aspect < 1 ? SEAT_PITCH_PORTRAIT : SEAT_PITCH, drag, m.pose);
    else this.cam.update(Math.max(dt, real), cam, m.pose, m.bounce, a, drag, this.hub?.colliders ?? [], Math.min(1, Math.abs(this.st.speed) / Math.max(1, scaledDrive(this.spec.drive!, this.hp()).boostSpeed ?? this.spec.drive!.maxSpeed)), CAM_CHASE);
    this.feel(cam, Math.max(dt, real), !!a.inside);
    if(this.contract && a.id==='chase') cam.rotateZ(-this.st.steer*this.impulse*.034);
    m.setCockpit(!!a.inside);                                  // a body not made to be seen from inside is not drawn in that view
    this.eyeAt(m, !!a.inside);                                 // nor its own cabin (seats, lining): the interior stands in for them
    // at the wheel on a phone held upright (narrow field of view): a wider vertical angle so the road shows above the dashboard; the page's own angle comes back outside
    const base = fovFor(cam.aspect * 1000, 1000), want = a.inside && cam.aspect < 1 ? INSIDE_FOV_PORTRAIT : base + (this.contract && a.id==='chase' ? -4+this.impulse*13 : 0);
    if (Math.abs(cam.fov - want) > 0.01) { cam.fov = want; cam.updateProjectionMatrix(); }
    this.fovSet = want !== base;
    this.nearAt(cam, !!seat);
    if (seat) this.dashboard(ctx, m, seat, Math.max(dt, real)); else this.hideInterior();
    const body = ctx.player.body();
    if (body && a.inside) body.group.visible = false;         // at the wheel: looking out (shown again next frame)
    if (body) this.leanRider(body.group, m);
    return true;
  }

  /**
   * The rider leans with the motorbike, about the same ground line (main.ts has just put the body on the seat, upright,
   * this frame; the roll is undone when getting off).
   */
  private leanRider(g: THREE.Object3D, m: Vehicle) {
    const a = this.lean;
    g.rotation.z = a;
    if (!a) return;
    const h = g.position.y - m.pose.y, dx = -h * Math.sin(a), yaw = m.pose.yaw;
    g.position.x += Math.cos(yaw) * dx; g.position.z -= Math.sin(yaw) * dx; g.position.y += h * (Math.cos(a) - 1);
  }

  debug(ctx: GameCtx): Record<string, unknown> {
    this.ctx = ctx;
    return {
      [this.def.key]: {
        info: () => ({ id: this.def.asset, drive: this.spec?.drive ? { maxSpeed: this.spec.drive.maxSpeed, boostSpeed: this.spec.drive.boostSpeed ?? null, turnRadius: this.spec.drive.turnRadius, grip: this.spec.drive.grip ?? null, accel: this.spec.drive.accel } : null, name: this.label(), price: this.price(), owned: ownsVehicle(ctx.state, this.def.asset), asset: holding(ctx.state, this.def.asset) ?? null, record: parked(ctx.state.data, this.def.asset), here: !!this.vehicle, trial: this.trial, driving: this.driving, x: this.st.x, z: this.st.z, yaw: this.st.yaw, speed: this.st.speed, bumps: this.bumps, bought: this.bought,
          floor: this.floorCars().map(c => ({ slot: c.slot, state: c.state, x: c.x, z: c.z, stand: c.stand, step: c.step, colour: c.colour, here: !!this.floor[c.slot]?.vehicle })), entry: !!this.entry, exit: !!this.exit, door: +this.doorK.toFixed(2), road: { ...this.road }, trialSlot: this.trialSlot, returned: this.returned, seed: this.seed, paint: paintSeed(ctx.state.data, this.def.asset), cockpit: !!this.vehicle?.hasDoor,
          dealer: this.dealer ? { x: this.dealer.site.counter.x, z: this.dealer.site.counter.z, delivery: this.dealer.site.delivery, displays: this.dealer.site.lots ?? this.dealer.site.displays.length, onSale: this.dealer.sale ? this.dealer.sale.group.visible : null, card: !!this.dealer.card, colour: this.dd?.paint?.colour ?? null, display: this.dealer.site.displays[this.dealer.site.forSale ?? 0] ?? null, cardAt: this.dealer.site.card ?? null, owned: this.dd ? this.ownedLine() : null } : null,
          space: this.space(), presence: this.presenceSpace(), camera: this.cam.active, views: this.spec?.cameras.map(c => c.id) ?? [], view: this.spec?.cameras[this.cam.view % (this.spec?.cameras.length || 1)]?.id ?? null,
          solid: this.solid.length > 0 && !!this.hub && this.solid.every(c => this.hub!.colliders.includes(c)) }),
        at: () => this.vehicle ? { t: +this.simT.toFixed(3), x: +this.st.x.toFixed(2), z: +this.st.z.toFixed(2), yaw: +this.st.yaw.toFixed(2), speed: +this.st.speed.toFixed(2), driving: this.driving, mounting: !!this.mounting, box: !!this.box, parcel: this.box?.parcel.visible ?? null, pad: ridePad.active, paddling: this.ctl.paddling, rBadge: this.ctl.showR, clip: this.vehicle.driverSeat?.clip ?? null, model: this.vehicle.body.children.find(c => c.userData.vehicleSpec)?.name ?? null, steer: +this.st.steer.toFixed(3), fork: +((this.vehicle.body.children.find(c => c.userData.glbRig)?.userData.glbRig as { angle?: number } | undefined)?.angle ?? 0).toFixed(3), lean: +this.lean.toFixed(3) } : null,
        card: () => this.card?.text ?? '',
        /** Checks: what the compact speedometer reads (« 43 km/h », empty when hidden) and how many times its text was written. */
        speedo: () => ({ text: speedo.text, on: speedo.active, writes: speedo.writes }),
        /** Checks: the vehicle sounds (counts asked and played, whether the engine runs). */
        audio: () => vehicleAudio.info(),
        radio: () => radio.info(),
        radioNext: () => this.radioNext(),
        /** Checks: the headlights' light on the road at night (src/transport/headlightPool.ts). */
        headlights: () => headlightPool.info(),
        /** Checks: turn the head at the wheel (rad: + left, + up) and hold it there a while. */
        lookAt: (yaw: number, pitch = 0, s = 30) => this.cam.holdLook(yaw, pitch, s),
        /** Checks: the interior at the wheel (drawn or not, its triangles, the eye and the design eye in the car's frame, what is seen from it, where the head is turned, the camera's near plane, the body's own cabin). */
        interior: () => this.interior ? { visible: this.interior.group.visible && !!this.interior.group.parent, attached: this.interior.group.parent === this.vehicle?.body, tris: this.interior.tris, eye: this.interior.eye.toArray().map(x => +x.toFixed(3)), design: this.interior.design.toArray().map(x => +x.toFixed(3)), sight: cockpitSight(this.interior.cabin, this.interior.eye.toArray()), head: this.seatedHead(), cabin: this.interior.cabin, look: this.cam.look, near: ctx.camera.near, shellInside: !!this.vehicle?.shellInside, cabinView: this.vehicle ? cabinInfo(this.vehicle.body) : null } : null,
        feel: () => ({ ...this.feelLog, impacts: [...this.feelLog.impacts], shake: this.fx.shake, scrapeFrames: this.scrapeFrames, scraping: vehicleAudio.scraping, contact: this.contact.active }),   // what contacts did (scripts/check-collision.mjs)
        feelReset: () => { this.feelLog = { impacts: [], shakePeak: 0, kickPeak: 0 }; this.scrapeFrames = 0; this.contact.reset(); },
        lab: () => ({ va: vehicleAudio, PROFILES, HORNS }),                                // the audio review's recordings (scripts/audio/render-clips.mjs)
        audioMeter: () => vehicleAudio.meter(),                                   // dBFS of what the vehicle bus plays (scripts/check-horn.mjs)
        audioMute: (on: boolean) => setMuted(on),                                 // the phone's sound setting
        audioSuspend: () => vehicleAudio.suspendForTest(),                        // what a call or the lock screen does to the context
        /** Checks: the bike's speed in m/s while it is ridden (the online check rides above the 6 m/s presence limit). */
        /** Checks: the condition of the player's vehicle, and a hard hit at `speed` (what a crash does). */
        health: () => this.hp(),
        hurt: (speed: number, headOn = true) => this.hurt({ kind: 'hit', speed, strength: Math.min(1, speed / 12), headOn, dir: 1 }),
        /** Checks: the people round the car feel a crash of that strength (src/transport/driveFeel.ts), without the car being hurt. */
        crashNow: (strength = 0.8, speed = 12) => driveFeel.crash(strength, speed),
        own: () => this.buy(),
        boost: (v: number) => { if (this.driving) this.st.speed = v; },
        /** Checks: what would stop this vehicle at (x, z) with radius r (the drive's own test, footprints of the other systems refreshed). */
        solidAt: (x: number, z: number, r = 1) => { transport.obstacles(this.obst, this.def.kit); const why = this.solidAt(x, z, r); const i = why?.startsWith('footprint:') ? +why.slice(10) : -1, k = why?.startsWith('collider:') ? +why.slice(9) : -1; return why === null ? null : { why, foot: i >= 0 ? this.obst[i] : null, rect: k >= 0 ? this.hub?.colliders[k] ?? null : null }; },
        /** Checks: put the vehicle (and its driver) at a spot, stopped. */
        place: (x: number, z: number, yaw: number) => { if (!this.vehicle) return; this.st.x = x; this.st.z = z; this.st.yaw = yaw; this.st.speed = 0; this.vehicle.place(x, z, yaw, 0, 0, this.st.odo, 0); if (!this.driving) this.setSolid(true); },
      },
    };
  }

  /**
   * What makes a kerb dealer read as a dealership from the street: a coloured strip of forecourt under the cars and the desk,
   * and a canopy over the desk whose fascia repeats the sign toward the road (the pole sign alone looked like street furniture).
   */
  private buildForecourt(site: DealerSite, o: DealerDef['sign'], sign: THREE.CanvasTexture | null, mesh: (geo: THREE.BufferGeometry, mat: THREE.Material) => THREE.Mesh, hub: HubWorld) {
    const f = { x: Math.sin(site.delivery.yaw), z: Math.cos(site.delivery.yaw) };
    const dx = site.counter.x - site.delivery.x, dz = site.counter.z - site.delivery.z, dAlong = dx * f.x + dz * f.z;
    let nx = dx - f.x * dAlong, nz = dz - f.z * dAlong; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;   // toward the buildings
    const along = (p: { x: number; z: number }) => (p.x - site.counter.x) * f.x + (p.z - site.counter.z) * f.z;
    const lo = Math.min(...site.displays.map(along), 0) - 3.2, hi = Math.max(along(site.delivery) + 2.8, 4);
    const w = (a: number, l: number) => ({ x: site.counter.x + f.x * a + nx * l, z: site.counter.z + f.z * a + nz * l });
    const yaw = Math.atan2(-f.z, f.x), lat = (l: number) => l - 6.2;                                              // lateral measured from the counter's line
    const slab = mesh(new THREE.BoxGeometry(hi - lo, 0.03, 3.1), new THREE.MeshLambertMaterial({ color: o.band }));
    const sc = w((lo + hi) / 2, lat(4.9)); slab.position.set(sc.x, 0.135, sc.z); slab.rotation.y = yaw;
    const roofLen = 5.2, roofC = w(-1.5, lat(6.4));                                    // clear of the pole sign at +2.4
    const roof = mesh(new THREE.BoxGeometry(roofLen, 0.12, 2.6), new THREE.MeshLambertMaterial({ color: o.bg }));
    roof.position.set(roofC.x, 3.7, roofC.z); roof.rotation.y = yaw;
    const plain = new THREE.MeshLambertMaterial({ color: o.bg }), face = new THREE.MeshLambertMaterial({ map: sign });
    const fascia = mesh(new THREE.BoxGeometry(roofLen, roofLen / 3 * 0.62, 0.06), plain); fascia.material = [plain, plain, plain, plain, face, plain];   // the sign on the road side only; high, above the follow camera
    const fc = w(-1.5, lat(5.1)); fascia.position.set(fc.x, 3.7 + 0.06 + roofLen / 3 * 0.31, fc.z); fascia.rotation.y = Math.atan2(-nx, -nz);   // faces the road
    const post = new THREE.BoxGeometry(0.1, 3.6, 0.1), postMat = new THREE.MeshLambertMaterial({ color: 0x3b3f46 });
    // the posts stand at the back, against the buildings, clear of the cars at the kerb; solid like the desk
    for (const a of [-1.5 - roofLen / 2 + 0.15, -1.5 + roofLen / 2 - 0.15]) {
      const p = mesh(post, postMat), q = w(a, lat(7.3)); p.position.set(q.x, 0.12 + 1.8, q.z);
      hub.colliders.push({ x0: q.x - 0.12, x1: q.x + 0.12, z0: q.z - 0.12, z1: q.z + 0.12, h: 3.7 });
    }
  }

  // ---------------------------------------------------------------- the dealer corner
  private buildDealer(ctx: GameCtx, hub: HubWorld) {
    const D = this.dd!, site = D.site(hub);
    if (!site) return;
    if (site.floor) { this.buildFloorDealer(ctx, hub, site, D); return; }
    clearKerb(ctx.extra, hub.colliders, site.kerb);
    const g = new THREE.Group(); g.name = `${this.def.key}:dealer`;
    const mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = [];
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => { geos.push(geo); mats.push(mat); const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
    const drive = this.spec?.drive;
    let sale: Dealer['sale'] = null, card: THREE.CanvasTexture | null = null;
    site.displays.forEach((s, i) => {
      const b = { group: this.def.visual?.(s.seed) ?? buildVehicle(this.def.kit, { seed: s.seed, driver: false, passengers: false }).group };
      b.group.position.set(s.x, 0.12, s.z); b.group.rotation.y = s.yaw;
      const cols = drive ? footprint(drive, s.x, s.z, s.yaw, this.def.height) : [];
      if (i !== site.forSale) { g.add(b.group); hub.colliders.push(...cols); return; }
      // the one for sale (shown or not by showSale()), its price card on a stand at its nose
      const sg = new THREE.Group(); sg.name = `${this.def.key}:for-sale`; sg.add(b.group); g.add(sg);
      sale = { group: sg, cols };
      if (!site.card) return;
      card = cardTexture(this.label(), fcfa(this.price()), D.sign, D.paint?.colour, this.def.kit === 'moto' ? 'MOTO' : 'VOITURE');
      const c = site.card, white = new THREE.MeshLambertMaterial({ color: 0xf2f2ee }), chrome = new THREE.MeshLambertMaterial({ color: 0xc9cdd2 });
      const k = 1;
      const pole = mesh(new THREE.BoxGeometry(0.03, 0.92 * k, 0.03), chrome); pole.position.set(c.x, 0.12 + 0.46 * k, c.z);
      const back = mesh(new THREE.BoxGeometry(0.52 * k, 0.36 * k, 0.015), white); back.position.set(c.x, 0.12 + 1.08 * k, c.z); back.rotation.y = c.yaw;
      const face = mesh(new THREE.PlaneGeometry(0.5 * k, 0.333 * k), new THREE.MeshBasicMaterial({ map: card }));
      face.position.set(c.x + Math.sin(c.yaw) * 0.009, back.position.y, c.z + Math.cos(c.yaw) * 0.009); face.rotation.y = c.yaw;
      // the card's three meshes are drawn only within CARD_LOD of it (a 0.5 m card is unreadable farther): three draw calls saved per stand seen from afar
      const cardLod = new THREE.LOD(); cardLod.name = `${this.def.key}:card`; cardLod.position.set(c.x, 0, c.z);
      const near = new THREE.Group();
      for (const m of [pole, back, face]) { m.removeFromParent(); m.position.x -= c.x; m.position.z -= c.z; near.add(m); }
      cardLod.addLevel(near, 0); cardLod.addLevel(new THREE.Object3D(), CARD_LOD); sg.add(cardLod);
    });
    const sign = signTexture(D.sign);
    const extraTex: THREE.Texture[] = [];
    {                                                           // a stand has its pole sign, drawn within SIGN_LOD of it (farther, a 1.5 m plate is a few pixels on a phone)
      const sw = site.sign.w ?? 1.5, sh = sw / 3, top = 2.5 + sh;
      const pole = mesh(new THREE.BoxGeometry(0.08, top, 0.08), new THREE.MeshLambertMaterial({ color: 0x3b3f46 }));
      pole.position.set(0, 0.12 + top / 2, 0);
      const plate = mesh(new THREE.BoxGeometry(sw, sh, 0.05), new THREE.MeshLambertMaterial({ map: sign }));
      plate.position.set(0, 2.5 + sh / 2, 0); plate.rotation.y = site.sign.yaw;
      const signLod = new THREE.LOD(); signLod.name = `${this.def.key}:sign`; signLod.position.set(site.sign.x, 0, site.sign.z);
      const near = new THREE.Group(); for (const m of [pole, plate]) { m.removeFromParent(); near.add(m); }
      signLod.addLevel(near, 0); signLod.addLevel(new THREE.Object3D(), SIGN_LOD); g.add(signLod);
    }
    if (site.desk) this.buildForecourt(site, D.sign, sign, mesh, hub);
    if (site.desk) {
      const desk = mesh(new THREE.BoxGeometry(1.3, 0.85, 0.6), new THREE.MeshLambertMaterial({ color: 0x2e5c8a }));
      desk.position.set(site.desk.x, 0.55, site.desk.z); desk.rotation.y = site.desk.yaw;
      const c = Math.abs(Math.cos(site.desk.yaw)), s = Math.abs(Math.sin(site.desk.yaw)), hx = (c * 1.3 + s * 0.6) / 2, hz = (s * 1.3 + c * 0.6) / 2;
      hub.colliders.push({ x0: site.desk.x - hx, x1: site.desk.x + hx, z0: site.desk.z - hz, z1: site.desk.z + hz, h: 1 });
    }
    ctx.extra.add(g);
    this.dealer = { group: g, site, sign, card, mats, geos, sale, extraTex };
    ctx.places.add(shop({
      id: `${this.def.key}:dealer`, name: D.name, space: 'street', catalogue: D.catalogue,
      anchors: [{ id: 'till', kind: 'shop', x: site.counter.x, z: site.counter.z, y: 2.2, radius: 2.8, bias: -0.2 }],
    }, { browse: () => this.openCatalogue() }));
  }

  /**
   * A floor dealer (Prestige Auto): the hall is the world generator's (src/world/prestige.ts); here are its real cars on their bays with their price cards, and
   * the counter place that the phone's map and the guide find. The salesperson (src/transport/prestigeSales.ts) sells them.
   */
  private buildFloorDealer(ctx: GameCtx, hub: HubWorld, site: DealerSite, D: DealerDef) {
    clearKerb(ctx.extra, hub.colliders, site.kerb);
    const g = new THREE.Group(); g.name = `${this.def.key}:dealer`;
    const mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = [];
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => { geos.push(geo); mats.push(mat); const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
    const owns = ownsVehicle(ctx.state, this.def.asset), mine = paintSeed(ctx.state.data, this.def.asset), len = this.spec?.length ?? 4.8;
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f2ee }), gold = new THREE.MeshLambertMaterial({ color: 0xc9a227 });
    this.floor = site.floor!.slots.map((s, i) => {
      const fc: FloorCar = { slot: i, spot: { x: s.x, z: s.z, yaw: s.yaw }, seed: s.seed, colour: s.colour, vehicle: null, cols: [], state: owns && mine === s.seed ? 'sold' : 'display', card: [] };
      if (fc.state !== 'sold') this.spawnFloor(fc);
      // the price card on its stand, at the car's right-front, facing the way the car faces (the street)
      const tex = cardTexture(this.label(), fcfa(this.price()), D.sign); if (tex) this.cardTex.push(tex);
      const y = s.yaw, c = Math.cos(y), si = Math.sin(y), lx = -1.3, lz = len / 2 - 0.55, k = 1.45;
      const cx = s.x + c * lx + si * lz, cz = s.z - si * lx + c * lz;
      const pole = mesh(new THREE.BoxGeometry(0.035, 0.95 * k, 0.035), gold); pole.position.set(cx, 0.12 + 0.475 * k, cz);
      const back = mesh(new THREE.BoxGeometry(0.52 * k, 0.36 * k, 0.018), white); back.position.set(cx, 0.12 + 1.0 * k, cz); back.rotation.y = y;
      const face = mesh(new THREE.PlaneGeometry(0.5 * k, 0.333 * k), new THREE.MeshBasicMaterial({ map: tex })); face.position.set(cx + Math.sin(y) * 0.011, back.position.y, cz + Math.cos(y) * 0.011); face.rotation.y = y;
      fc.card = [pole, back, face];
      return fc;
    });
    this.syncCards();
    ctx.extra.add(g);
    this.dealer = { group: g, site, sign: null, card: null, mats, geos, sale: null, extraTex: [] };
    ctx.places.add(shop({
      id: `${this.def.key}:dealer`, name: D.name, space: 'street', catalogue: D.catalogue,
      anchors: [{ id: 'till', kind: 'shop', x: site.counter.x, z: site.counter.z, y: 2.2, radius: 2.8, bias: D.counterBias ?? 4 }],
    }, { browse: () => this.sales().openCatalogue(ctx) }));
    this.salesReg = this.sales(); this.salesReg.register(this);
  }
  /** A price card stands only by a car that is there to be bought. */
  private syncCards() { for (const fc of this.floor) for (const m of fc.card) m.visible = fc.state === 'display' || fc.state === 'unlocked'; }

  /**
   * The vehicle for sale on its lot, with its card: there until the player owns it (the one bought is the one waiting
   * outside); its solid boxes come and go with it.
   */
  private showSale() {
    const s = this.dealer?.sale, cs = this.hub?.colliders; if (!s || !cs) return;
    // a dealer of one colourway keeps its own on show when the player's is the other dealer's colour (one bike: the other dealer's listing is « already yours »)
    const paint = this.dd?.paint, on = !ownsVehicle(this.ctx.state, this.def.asset) || (!!paint && paintSeed(this.ctx.state.data, this.def.asset) !== paint.seed);
    s.group.visible = on;
    for (const c of s.cols) { const i = cs.indexOf(c); if (on && i < 0) cs.push(c); else if (!on && i >= 0) cs.splice(i, 1); }
  }

  private openCatalogue() {
    if (this.dealer?.site.floor) { this.sales().openCatalogue(this.ctx); return; }
    const ctx = this.ctx, mine = ownsVehicle(ctx.state, this.def.asset), owned = this.ownedLine(), colour = this.dd?.paint ? ` ${this.dd.paint.colour}` : '';
    // the free test drive comes first and says so: a player should meet « Essayer gratuitement » before the price
    ctx.menu(this.dd!.name, 'Essaie d’abord, c’est gratuit. Le prix est affiché avant de confirmer l’achat.', [{
      icon: '🔑', label: 'Essayer gratuitement', detail: mine ? owned : `${this.label()}${colour} · rien n’est payé · le vendeur la reprend quand tu descends`, right: 'Gratuit',
      disabled: mine || !!this.vehicle, onPick: () => this.tryOut(),
    }, {
      icon: this.def.icon, label: `Acheter · ${this.label()}${colour}`, detail: mine ? owned : this.def.detail, right: fcfa(this.price()), disabled: mine,
      onPick: () => this.confirm(),
    }]);
  }
  /**
   * Why this dealer's model cannot be bought again: « already yours ». At a dealer of one colourway (the sport motorbike), when the one owned is another
   * dealer's colour, it says which: the player has ONE of the model, in the colour of the dealer where it was bought.
   */
  private ownedLine(): string {
    const p = this.dd?.paint, seed = paintSeed(this.ctx.state.data, this.def.asset);
    if (!p || seed === null || seed === p.seed) return this.def.text.owned;
    const other = [this.def.dealer, ...(this.def.branches ?? [])].find(d => d?.paint?.seed === seed)?.paint?.colour;
    return other ? `Tu as déjà ta ${this.label()} ${other}` : this.def.text.owned;
  }

  /**
   * « Essayer »: a free test drive, separate from buying. The dealer's vehicle waits at the kerb like a delivered one, the player gets on and drives it as
   * their own; nothing is paid, owned, listed or saved, and it goes back to the dealer when the player gets off (or leaves the hub, or reloads).
   */
  private tryOut() {
    const ctx = this.ctx;
    ctx.hud.closeModal(); ctx.setMode('play');
    if (!this.dealer || !this.hub || this.vehicle || ownsVehicle(ctx.state, this.def.asset)) return;
    const d = this.dealer.site.delivery;
    this.trial = true; this.seed = this.dd?.paint?.seed ?? 0;                 // a dealer of one colourway lends that one
    this.road = { ok: true, supervised: false, line: '', saidHeld: false, saidEdge: false, t: 0, called: false };   // a kerb test ride (the Jakarta at Modou's) is a ride, never a floor trial's held car
    this.parkedTarget.name = 'Véhicule d’essai';
    this.spawn(d.x, d.z, d.yaw);
    ctx.toast('Essai gratuit : monte et roule. Le vendeur le reprend quand tu descends.');
  }

  /** The test drive is over: the vehicle goes back to the dealer (nothing was saved). */
  private endTrial() {
    this.contract=null;
    this.trial = false; this.seed = 0;
    this.parkedTarget.name = this.def.text.mine;
    this.setSolid(false);
    this.vehicle?.dispose(); this.vehicle = null;
    this.box?.dispose(); this.box = null;
  }

  private confirm() {
    const ctx = this.ctx, price = this.price(), why = cannotBuy(ctx.state, this.def.asset);
    ctx.menu(this.def.text.confirm, `Prix : ${fcfa(price)} · Ton argent : ${fcfa(ctx.state.wallet)}${this.dd?.paint ? ` · ${this.label()} ${this.dd.paint.colour}` : ''}`, [
      { icon: '🔑', label: 'Essayer gratuitement d’abord', detail: 'Rien n’est payé', right: 'Gratuit', disabled: !!this.vehicle, onPick: () => this.tryOut() },
      { icon: '✅', label: 'Confirmer l’achat', right: '−' + fcfa(price), detail: why ?? this.def.text.delivered, disabled: !!why, onPick: () => this.buy() },
      { icon: '↩️', label: 'Pas maintenant', onPick: () => { ctx.hud.closeModal(); ctx.setMode('play'); } },
    ]);
  }

  /**
   * Paid once through the asset model (`buyAsset`: the catalogue price, one wallet line « Achat : <name> », listed in
   * « Biens »), then delivered at the kerb.
   */
  private buy() {
    const ctx = this.ctx, s = ctx.state, a = this.def.asset;
    ctx.hud.closeModal(); ctx.setMode('play');
    if (!this.dealer || !this.hub) return;
    if (this.trial && !this.driving) this.endTrial();                       // bought after a test drive: the real one is delivered
    const why = cannotBuy(s, a);
    if (why) { ctx.toast(why); return; }
    park(s.data, { asset: a, hub: this.hub.id, ...this.dealer.site.delivery });   // where sync() delivers it
    if (this.dd?.paint) setPaintSeed(s.data, a, this.dd.paint.seed);              // in this dealer's colourway, kept with it in the save
    if (!buyAsset(s, a)) return;
    this.bought++;
    s.count('vehicules');
    this.sync(); this.rev = assetsRevision();
    ctx.toast(this.def.text.welcome);
    ctx.save();
  }

  // ---------------------------------------------------------------- the vehicle
  private spawn(x: number, z: number, yaw: number) {
    if (!this.spec || !this.hub) return;
    this.setSolid(false);
    this.vehicle?.dispose();
    const spec = this.contract && this.contractBody ? {...this.spec,build:this.contractBody} : this.spec;
    const m = new Vehicle(spec, `${this.hub.id}:${this.def.space}`, 1, this.seed || this.def.seed());
    m.group.name = `${this.def.key}:mine`;
    this.st = newDriveState(x, z, yaw);
    m.place(x, z, yaw, 0, 0, 0, 0);
    this.ctx.seats.add(m.driverSeat);
    this.ctx.extra.add(m.group);
    this.box?.dispose(); this.box = null;
    if (this.def.box) { this.box = buildCourierBox(); this.box.group.position.set(0, 0.8, -this.spec.length / 2 + 0.2); (m.group.children[0] ?? m.group).add(this.box.group); }
    this.vehicle = m;
    this.setSolid(true);
    this.solidCheck = true;
  }

  /** The parked vehicle is solid (the player walks around it, the other vehicles stop at it); not while driving. */
  private setSolid(on: boolean) {
    const cs = this.hub?.colliders;
    if (cs) for (const c of this.solid) { const i = cs.indexOf(c); if (i >= 0) cs.splice(i, 1); }
    this.solid = [];
    const d = this.spec?.drive;
    if (!on || !cs || !d || !this.vehicle) return;
    this.solid = footprint(d, this.st.x, this.st.z, this.st.yaw, this.def.height);
    cs.push(...this.solid);
  }

  /** « Monter »: from where the player stands the body steps to the saddle (a short glide), then takes the seat. */
  private getOn() {
    const ctx = this.ctx, m = this.vehicle; if (!m || this.driving || this.mounting || this.entry || this.exit || ctx.activities.running) return;
    if (m.hasDoor && !ctx.player.seated()) { this.beginEntry(); return; }             // a car with a door of its own: through the door
    const p = ctx.player.pos;
    if (Math.hypot(m.driverSeat.x - p.x, m.driverSeat.z - p.z) > 0.7 && !ctx.player.seated()) { this.mounting = { t: 0, fx: p.x, fz: p.z }; if (this.def.kit !== 'moto') vehicleAudio.door(true); return; }
    this.mountNow();
  }
  private mountNow(doorSound = true) {
    const ctx = this.ctx, m = this.vehicle; if (!m || this.driving || ctx.activities.running) return;
    ctx.player.standUp(true);
    m.place(this.st.x, this.st.z, this.st.yaw, 0, 0, this.st.odo, 0);
    ctx.player.sit(m.driverSeat);
    if (ctx.player.seated()?.id !== m.driverSeat.id) return;
    this.driving = true; this.leaving = false; this.contact.reset(); this.st.speed = 0; this.st.steer = 0; this.ctl.reset();
    this.setSolid(false);
    m.setRidden(true);
    this.cam.begin(ctx.camera, m.pose); this.camMs = 0;
    // the door shuts, the engine cranks and catches, the camera settles a little
    const prof = this.contract ? GT_SOUND : profileFor(this.def.sound ?? this.def.kit);
    if (this.def.kit !== 'moto' && doorSound) vehicleAudio.door(false);
    const dead = this.hp() <= 0;
    const catches = dead ? 0 : vehicleAudio.start(prof);
    if (dead) { vehicleAudio.crank(prof); ctx.toast(canMakeshift(this.hp()) ? 'Ça ne démarre pas. Descends : une réparation de fortune devant le capot, ou le Garage Modou.' : 'Ça ne démarre pas.'); }
    else vehicleAudio.run(prof, catches);
    this.fx.settle = 1; this.fx.ignite = catches > 0 ? 0.55 : 0.2;
    radio.notify = msg => ctx.toast(msg);                                     // « RFM indisponible » when a stream cannot be played
    if (this.def.kit !== 'moto' && !dead && radio.remembered >= 0) radio.set(vehicleAudio.radioBus(), radio.remembered);   // the radio comes back on where it was left (it starts after the engine)
    if (!document.body.classList.contains('touch')) ctx.toast(HINT);          // touch: the pad's own labels say it
    this.refreshCard();
  }

  /**
   * The car has crossed the border road into the next district (src/transport/hubLink.ts). The same car is saved as parked there at the same pose, and the next hub is built around
   * it at the start of the next frame (`crossHub`); `hubLoaded` then seats the player in it again with the speed, steering and camera it had. The engine, the pad and the held
   * fingers are not touched: the player keeps driving.
   */
  private cross(dest: HubId, x: number, z: number) {
    if (this.carry || !this.hub) return;
    const yaw = this.st.yaw;
    this.carry = { x, z, yaw, paint: this.seed, speed: this.st.speed, steer: this.st.steer, odo: this.st.odo };
    if (!this.contract) park(this.ctx.state.data, { asset: this.def.asset, hub: dest, x, z, yaw });
    this.ctx.crossHub(dest, { x, z, yaw });
  }
  /**
   * The player has driven past the middle of a road between districts (src/road/host.ts): the same ride as a border crossing, in the next district's frame, which is this one's moved by
   * (dx, dz). Returns true when this module has the player at the wheel and takes the ride across; main then loads the district (`hubLoaded` → `resume`).
   */
  corridorCross(_ctx: GameCtx, dest: HubId, dx: number, dz: number): boolean {
    if (!this.driving || this.carry || !this.hub || (this.trial && !this.contract)) return false;
    const x = this.st.x + dx, z = this.st.z + dz, yaw = this.st.yaw;
    this.carry = { x, z, yaw, paint: this.seed, speed: this.st.speed, steer: this.st.steer, odo: this.st.odo, leaving: this.leaving };
    if (!this.contract) park(this.ctx.state.data, { asset: this.def.asset, hub: dest, x, z, yaw });
    return true;
  }
  /** After a crossing: the car stands where it was saved, the player sits in it and drives on at the speed it had. */
  private resume() {
    const c = this.carry!, ctx = this.ctx, m = this.vehicle; this.carry = null;
    if (!m) return;
    this.st.speed = c.speed; this.st.steer = c.steer; this.st.odo = c.odo;
    m.place(this.st.x, this.st.z, this.st.yaw, Math.abs(c.speed), 0, c.odo, 0);
    ctx.player.standUp(true);
    ctx.player.sit(m.driverSeat);
    if (ctx.player.seated()?.id !== m.driverSeat.id) { vehicleAudio.stop(); ridePad.hide(this); this.setSolid(true); return; }   // could not sit: it stays parked here, nothing lost
    this.driving = true; this.leaving = !!c.leaving; this.contact.reset();
    this.setSolid(false);
    m.setRidden(true);
    this.refreshCard();                                        // the camera is kept as it was: it lives relative to the vehicle, so it does not jump with the new coordinates
  }

  /** Off the vehicle, beside it; it stays parked there. `normal`: the player chose to get off. A car with a door steps out through it (stepExit). */
  /**
   * The car's interior at the wheel (src/transport/carInterior.ts): built the first time that view is taken, from the car's own numbers, and carried by
   * the body of the car being driven (a district crossed, another car of the same model: it moves to it). Drawn only in that view.
   */
  private interior: CarInterior | null = null;
  private interiorOf(m: Vehicle): CarInterior | null {
    const k = m.kitSpec; if (!k) return null;
    const ir = this.interior ??= new CarInterior(cabinOf(k), this.def.kit === 'sedan' ? 'city' : 'premium');
    if (ir.group.parent !== m.body) m.body.add(ir.group);
    ir.fitEye(this.seatedHead());                                // the homme's eye or the femme's, held in the seat's travel (carInterior.ts driverEye)
    return ir;
  }
  private hideInterior() { if (this.interior) this.interior.group.visible = false; }
  /** The camera is (or is no longer) at the wheel of this car: its own cabin and see-through glass go (src/transport/carCabin.ts), at once, this frame. */
  private eyeIn = false; private eyeBody: THREE.Object3D | null = null;
  private eyeAt(m: Vehicle, on: boolean) {
    if (on === this.eyeIn && m.body === this.eyeBody) return;
    if (this.eyeBody && this.eyeBody !== m.body) eyeInside(this.eyeBody, false);          // another body (a new model, a district crossed)
    this.eyeIn = on; this.eyeBody = m.body; eyeInside(m.body, on); cabinView(m.body, this.spec ?? null);
  }
  /** The top of the head of the body at the wheel and its drawn scale, car frame (src/transport/cabinFit.ts), for the eye there; null without one. */
  private seatedHead(): { top: number; scale: number } | null {
    const spec = this.spec, b = this.ctx?.player.body(), fit = spec && CABINS[spec.id];
    if (!spec || !b || !fit) return null;
    const p = scaleAt(rowOf(fit, 'driver'), spec.driver.y - SIT_HIPS, SITTERS[b.body]);
    return { top: p.head, scale: p.scale };
  }
  /** At the wheel: the wheel turns with the steering, the bonnet wears the paint (a body not drawn from inside), the screens show the speed, the next turn, the radio, the time. */
  private dashboard(ctx: GameCtx, m: Vehicle, ir: CarInterior, dt: number) {
    ir.group.visible = true;
    ir.setPaint(m.shellInside ? null : m.kitSpec?.colors.body ?? 0x8a8d92);
    ir.steer(this.st.steer);
    if (!ir.due(dt)) return;
    const h = ctx.hour(), st = radio.info().station;
    ir.draw({ kmh: Math.abs(this.st.speed) * 3.6, rpm: vehicleAudio.rpm, nav: navigation.current(), radio: st ? STATIONS.find(x => x.id === st)?.name ?? null : null, clock: `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}` });
  }
  /** At the wheel the camera's near plane comes in (SEAT_NEAR: the roof lining, the pillars and the wheel are nearer than 0.3 m); given back after. */
  private nearWas = 0;
  private nearAt(cam: THREE.PerspectiveCamera, on: boolean) {
    if (on && !this.nearWas) { this.nearWas = cam.near; cam.near = SEAT_NEAR; cam.updateProjectionMatrix(); }
    else if (!on && this.nearWas) { cam.near = this.nearWas; this.nearWas = 0; cam.updateProjectionMatrix(); }
  }
  /** « 📻 »: the next station (off → RFM → Sud FM → Rewmi FM → off: live streams, src/transport/radio.ts), said in one line. */
  private radioNext() {
    radio.notify = msg => this.ctx.toast(msg);
    const st = radio.next(vehicleAudio.radioBus());
    this.ctx.toast(st ? `📻 ${st.name} · ${st.freq}` : '📻 Radio éteinte');
    document.querySelector('#ridepad .rp-radio')?.classList.toggle('on', !!st);
  }
  private getOff(normal: boolean) {
    if (this.def.kit !== 'moto') { radio.leave(); document.querySelector('#ridepad .rp-radio')?.classList.remove('on'); }   // never in the street
    const ctx = this.ctx, m = this.vehicle; if (!m || !this.driving || !this.hub) return;
    this.driving = false; this.leaving = false; ridePad.hide(this); speedo.hide(this); driveFeel.idle();
    vehicleAudio.stop();
    const door = normal && m.hasDoor && ctx.mode() === 'play';
    if (!door && this.def.kit !== 'moto') { vehicleAudio.door(true); setTimeout(() => vehicleAudio.door(false), 450); }
    this.fx.dip = 0; this.fx.hard = 0;
    if (!door && ctx.player.seated()?.id === m.driverSeat.id) ctx.player.standUp(true);
    if (!door) this.applyFit(1);
    this.st.speed = 0;
    m.place(this.st.x, this.st.z, this.st.yaw, 0, 0, this.st.odo, 0);
    m.setRidden(false);                                         // also a fresh model: upright, wheels straight
    this.upright();
    if (!this.trial) park(ctx.state.data, { asset: this.def.asset, hub: this.hub.id, x: this.st.x, z: this.st.z, yaw: this.st.yaw });
    this.setSolid(true);
    this.cam.end(ctx.camera as THREE.PerspectiveCamera);
    const p = this.beside(), floorTrial = this.trial && this.trialSlot >= 0;
    if (door) { this.exit = { t: 0, from: ctx.player.pos.clone(), to: p, stood: false, trial: floorTrial }; ctx.setMode('busy'); }
    else if (normal || !ctx.inside()) ctx.player.place(p.x, p.z, this.st.yaw);
    this.card?.show(null);
    if (this.trial && !this.contract && !floorTrial) { this.endTrial(); ctx.toast('Essai terminé : le vendeur reprend le véhicule.'); }
    else if (!door) { if (floorTrial && this.errand) this.errandParked(); else if (floorTrial) { this.parkedT = 0; this.sales().trialEnded(this, p.x, p.z); } else if (normal) ctx.toast(this.def.text.parked); }
    ctx.save();
  }

  /**
   * Where the driver stands after getting off, out of any wall and of the vehicle itself: a motorbike's rider on its
   * left (else its right); a car's driver on the pavement side (the side farther from the road's centre line).
   */
  private beside() {
    const yaw = this.st.yaw, lx = Math.cos(yaw), lz = -Math.sin(yaw);               // the vehicle's left (+x local)
    const d = this.spec?.drive, gap = (d?.halfWidth ?? 0.4) + (this.def.exit === 'pavement' ? 0.7 : 0.43);
    const zs = this.spec?.driver.z ?? 0, ox = this.st.x + Math.sin(yaw) * zs, oz = this.st.z + Math.cos(yaw) * zs;
    let sides = [1, -1];
    if (this.def.exit === 'pavement' && !this.vehicle?.hasDoor) {
      const away = (s: number) => roadDistance(ox + lx * gap * s, oz + lz * gap * s);
      sides = away(-1) >= away(1) - 0.3 ? [-1, 1] : [1, -1];                       // right (kerb side when parked on the right) unless the left is clearly off the road
    }
    for (const k of [gap, gap + 0.45]) for (const s of sides) {
      const x = ox + lx * k * s, z = oz + lz * k * s;
      if (!this.blocked(x, z, 0.3)) return { x, z };
    }
    const back = (d?.halfLength ?? 1) + 0.6;
    return { x: this.st.x - Math.sin(yaw) * back, z: this.st.z - Math.cos(yaw) * back };
  }

  /** How much traffic is around, 0…1: the vehicles of the street, of the road between districts and the car rapides within 45 m (four or more: 1). */
  private trafficAround() {
    const x = this.st.x, z = this.st.z, R2 = 45 * 45; let n = 0;
    for (const o of this.obst) if (o.hl < 6 && o.hw < 2 && (o.x - x) ** 2 + (o.z - z) ** 2 < R2) n++;
    for (const c of trafficPositions()) if ((c.x - x) ** 2 + (c.z - z) ** 2 < R2) n++;
    return Math.min(1, n / 4);
  }
  /** Within `m` metres of the district's outer streets' far side (a way out: a corridor's mouth, a border street's line). */
  private nearDistrictEdge(m: number) {
    const R = roadCentre(GRID.nb) + 3.5, x = this.st.x, z = this.st.z;
    return Math.abs(x) > R - m || Math.abs(z) > R - m;
  }
  /** Beyond the outer lane of the district's perimeter street and heading out of the district: a road test turns back there. */
  private leavingDistrict(before = 0) {
    const R = roadCentre(GRID.nb) + 3.5 - before, x = this.st.x, z = this.st.z, v = this.st.speed, vx = Math.sin(this.st.yaw) * v, vz = Math.cos(this.st.yaw) * v;
    return (x > R && vx > 0.3) || (x < -R && vx < -0.3) || (z > R && vz > 0.3) || (z < -R && vz < -0.3);
  }
  /** Solid things for the vehicle: walls and parked vehicles (colliders), stairs and terraces, the hub's edge, the car rapides. */
  private blocked = (x: number, z: number, r: number): boolean => this.solidAt(x, z, r) !== null;
  /** What stops the vehicle at (x, z): the district's edge, a collider (its index), raised ground, another system's footprint (its index); null: nothing. */
  private solidAt(x: number, z: number, r: number): string | null {
    const w = this.hub; if (!w) return null;
    const b = w.bounds;
    if (x < b.x0 + r || x > b.x1 - r || z < b.z0 + r || z > b.z1 - r) {                    // the district's edge: a wall, except where a road leaves it (src/road)
      if ((this.trial && !this.contract) || !w.corridors?.some(c => c.contains(x, z, r))) return 'edge';        // a dealer's test drive stays in its district
    }
    const cs = w.colliders;
    for (let i = 0; i < cs.length; i++) { const c = cs[i]; if (x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) return `collider:${i}`; }
    if (w.heightAt(x, z) > 0.3) return 'ground';
    for (let i = 0; i < this.obst.length; i++) {
      const o = this.obst[i], dx = x - o.x, dz = z - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < o.hw + r && Math.abs(lz) < o.hl + r) return `footprint:${i}`;
    }
    return null;
  }

  private refreshCard() {
    if (!this.card) return;
    if (!this.driving) { this.card.show(null); return; }
    // (the speed is not in the chip any more: the compact speedometer shows it, once: src/transport/speedo.ts. The chip keeps the vehicle and its condition.)
    const hp = this.hp(), tag = healthTag(hp);
    const trialSub = !this.trial || this.contract || this.errand ? null : !this.road.ok ? 'Essai à l’arrêt · frein à main du vendeur' : this.road.supervised ? (this.road.called ? 'Essai encadré · ramène-la au garage' : 'Essai encadré · un tour dans le quartier') : 'Essai sur route · reste dans le quartier';
    this.card.show({ num: this.def.icon, title: `${this.rideName()}${tag ? ' · ' + tag : ''}`, sub: this.leaving ? 'Tu t’arrêtes pour descendre' : hp <= 0 ? 'Le moteur ne tourne plus : descends' : this.fx.hard > 0 ? 'Freinage fort' : trialSub ?? (ridePad.active ? '' : HINT), req: healthAlert(hp) });   // (the keys' hint means nothing under a thumb: none with the pad)
  }

  private upright() {
    this.lean = 0;
    const body = this.ctx?.player.body();
    if (body) body.group.rotation.z = 0;
  }

  private clear() {
    const ride = this.carry !== null;                           // crossing into the next district: the ride goes on (engine, pad, camera)
    if (this.driving) { this.driving = false; if (!ride) { this.cam.end(this.ctx.camera as THREE.PerspectiveCamera); this.upright(); vehicleAudio.stop(); driveFeel.idle(); } }
    this.setSolid(false);
    this.mounting = null; this.entry = null; this.exit = null; this.doorK = this.doorGoal = 0; this.doorSound = false;
    if (!ride) this.contract=null;
    this.trial = false; this.trialSlot = -1; this.returned = false; this.seed = 0; this.parkedTarget.name = this.def.text.mine;
    this.salesReg?.unregister(this); this.salesReg = null;
    if (!ride) { this.interior?.dispose(); this.interior = null; }
    for (const fc of this.floor) { fc.vehicle?.dispose(); fc.card.forEach(m => m.removeFromParent()); }
    this.floor = []; this.floorTargets = []; for (const t of this.cardTex) t.dispose(); this.cardTex = [];
    this.vehicle?.dispose(); this.vehicle = null;
    this.box?.dispose(); this.box = null; if (!ride) { ridePad.hide(this); speedo.hide(this); }
    if (this.dealer) {
      for (const geo of this.dealer.geos) geo.dispose();
      for (const mat of this.dealer.mats) mat.dispose();
      this.dealer.group.removeFromParent(); this.dealer.sign?.dispose(); this.dealer.card?.dispose(); for (const t of this.dealer.extraTex) t.dispose(); this.dealer = null;
    }
    this.card?.show(null);
    this.hub = null;
  }

  // ---------------------------------------------------------------- targets
  private parkedAff: Affordance[] = [];
  private rideAff: Affordance[] = [];
  /** The driver's actions with another module's first (rideHooks), reused. */
  private rideAll: Affordance[] = [];

  private collectFloor(x: number, z: number, out: Target[]) {
    const d = this.spec?.drive; if (!d) return;
    for (const fc of this.floor) {
      if (!fc.vehicle || (fc.state !== 'display' && fc.state !== 'unlocked')) continue;
      const s = fc.spot, keys = fc.state === 'unlocked' && this.sales().hasKeys(this, fc.slot), reach = keys ? 1.3 : this.def.reach;
      if (Math.hypot(s.x - x, s.z - z) > d.halfLength + reach + 0.5) continue;
      const t = (this.floorTargets[fc.slot] ??= { id: `${this.def.key}:floor:${fc.slot}`, name: '', kind: 'vehicle', space: 'street', x: 0, z: 0, y: 1.6, radius: reach, bias: -0.2, affordances: () => this.floorAffordances(fc.slot) });
      if (keys) { const p = this.stepPoint(s.x, s.z, s.yaw); t.x = p.x; t.z = p.z; }
      else {
        const c = Math.cos(s.yaw), si = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z;
        const lx = Math.max(-d.halfWidth, Math.min(d.halfWidth, dx * c - dz * si)), lz = Math.max(-d.halfLength, Math.min(d.halfLength, dx * si + dz * c));
        t.x = s.x + lx * c + lz * si; t.z = s.z - lx * si + lz * c;
      }
      t.radius = reach; t.name = `${this.label()} · ${fc.colour}`;
      out.push(t);
    }
  }
  private floorAffordances(slot: number): Affordance[] {
    const fc = this.floor[slot], ctx = this.ctx, mine = ownsVehicle(ctx.state, this.def.asset); if (!fc) return [];
    if (fc.state === 'unlocked') {
      if (this.sales().hasKeys(this, slot)) return [{ id: 'ouvrir', verb: 'open', label: 'Ouvrir', icon: '🚪', detail: 'Portière conducteur', run: () => this.enterFloor(slot) }];
      return [{ id: 'attente', verb: 'wait', label: 'Le vendeur apporte les clés', icon: '🔑', disabled: 'Un instant…', run: () => {} }];
    }
    return [
      { id: 'essayer', verb: 'drive', label: 'Essayer cette voiture', icon: '🔑', detail: 'Gratuit · le vendeur t’apporte les clés', disabled: mine ? this.def.text.owned : this.vehicle ? 'Rends d’abord ta voiture d’essai' : null, run: () => this.sales().requestTrial(this, slot) },
      { id: 'acheter', verb: 'buy', label: `Acheter · ${fcfa(this.price())}`, icon: '💰', detail: 'Le prix est affiché, tu confirmes avant de payer', disabled: mine ? this.def.text.owned : this.vehicle ? 'Rends d’abord ta voiture d’essai' : null, run: () => this.askBuy(slot) },
    ];
  }

  private collect(space: string, x: number, z: number, out: Target[]) {
    if (this.floor.length && space === 'street' && !this.driving && !this.entry && !this.exit) this.collectFloor(x, z, out);
    const m = this.vehicle, d = this.spec?.drive; if (!m || !this.hub || !d || this.entry || this.exit || this.returned) return;
    if (this.driving) { if (space === this.space()) { const t = this.rideTarget; t.name = this.rideName(); t.space = space; t.x = x; t.z = z; out.push(t); } return; }
    if (space !== 'street' || Math.abs(this.st.x - x) > d.halfLength + this.def.reach || Math.abs(this.st.z - z) > d.halfLength + this.def.reach) return;
    // the target sits on the body's edge nearest to the player (a 4.5 m car is reached from its door, its boot…)
    const c = Math.cos(this.st.yaw), s = Math.sin(this.st.yaw), dx = x - this.st.x, dz = z - this.st.z;
    const lx = Math.max(-d.halfWidth, Math.min(d.halfWidth, dx * c - dz * s)), lz = Math.max(-d.halfLength, Math.min(d.halfLength, dx * s + dz * c));
    const t = this.parkedTarget; t.x = this.st.x + lx * c + lz * s; t.z = this.st.z - lx * s + lz * c;
    if (!this.trial) { const tag = healthTag(this.hp()); t.name = tag ? `${this.def.text.mine} · ${tag}` : this.def.text.mine; }   // a discreet figure once it has a scratch
    // (a dealer's car on a test drive keeps the name its trial gave it, « Véhicule d’essai » / « Voiture d’essai »: it is never « Ta … »)
    if (m.hasDoor) { const p = this.stepPoint(); t.x = p.x; t.z = p.z; }                // a car with a door: offered at the driver's door
    out.push(t);
  }

  private trialAff: Affordance[] = [];
  private parkedAffordances(): Affordance[] {
    if (this.trial && this.trialSlot >= 0) {
      if (!this.trialAff.length) this.trialAff = [
        { id: 'monter', verb: 'drive', label: 'Monter (essai)', icon: this.def.icon, run: () => this.getOn() },
        { id: 'acheter', verb: 'buy', label: '', icon: '💰', run: () => this.askBuy() },
        { id: 'rendre', verb: 'use', label: 'Rendre la voiture d’essai', icon: '🔑', run: () => this.returnTrial() },
      ];
      this.trialAff[0].disabled = this.ctx.activities.running ? 'Termine d’abord ce que tu fais' : null;
      this.trialAff[1].label = `Acheter · ${fcfa(this.price())}`;
      return this.trialAff;
    }
    if (!this.parkedAff.length) this.parkedAff = [{ id: 'monter', verb: 'drive', label: this.def.text.getOn, icon: this.def.icon, run: () => this.getOn() }];
    this.parkedAff[0].disabled = this.ctx.activities.running ? 'Termine d’abord ce que tu fais' : null;
    this.parkedAff[0].detail = healthAlert(this.hp()) ?? undefined;
    if (!this.trial && canMakeshift(this.hp())) {                                                // a car that will not run: the roadside fix, free, at the bonnet
      this.fixAff ??= { id: 'bricoler', verb: 'work', label: 'Réparation de fortune', icon: '🔧', detail: 'Gratuit · devant le capot, quelques secondes · elle repart au ralenti, sans plus', run: () => this.roadside() };
      const p = this.hoodPoint(), me = this.ctx.player.pos;
      this.fixAff.disabled = this.ctx.activities.running ? 'Termine d’abord ce que tu fais' : Math.hypot(me.x - p.x, me.z - p.z) > ROADSIDE_REACH ? 'Place-toi devant le capot' : null;
      return [this.parkedAff[0], this.fixAff];
    }
    return this.parkedAff;
  }
  private rideAffordances(): Affordance[] {
    if (!this.rideAff.length) this.rideAff = [
      { id: 'descendre', verb: 'alight', label: this.def.text.getOff, icon: '🛑', run: () => { if (Math.abs(this.st.speed) < 0.3) this.getOff(true); else { this.leaving = true; this.refreshCard(); } } },
      { id: 'vue', verb: 'use', label: 'Changer de vue', icon: '🎥', run: () => this.cam.next(this.spec?.cameras.length ?? 1) },
    ];
    this.rideAff[0].label = this.leaving ? 'Tu t’arrêtes…' : this.def.text.getOff;
    const extra = rideHooks.extra?.(this) ?? null;
    if (!extra) return this.rideAff;
    const all = this.rideAll; all.length = 0; all.push(extra); for (const a of this.rideAff) all.push(a);
    return all;
  }
}

/** What a kerb dealer's price card says, top to bottom: the kind of vehicle, its catalogue name, its price, and its colourway (when the dealer sells one) or « À VENDRE ». */
export function cardLines(name: string, price: string, colour?: string, head = 'VOITURE') {
  return { head, name, price, foot: colour ? `${colour.toUpperCase()} · PRIX FIXE` : 'À VENDRE · PRIX FIXE' };
}
/** The price card of the vehicle for sale, in the dealer's colours: its catalogue name and price (fictional names only), its colourway if it has one. */
function cardTexture(name: string, price: string, o: NonNullable<OwnedDef['dealer']>['sign'], colour?: string, head = 'VOITURE'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 240; cv.height = 160;
  const c = cv.getContext('2d'); if (!c) return null;
  const L = cardLines(name, price, colour, head);
  c.fillStyle = o.band; c.fillRect(0, 0, 240, 160);
  c.fillStyle = '#ffffff'; c.fillRect(6, 6, 228, 148);
  c.fillStyle = o.bg; c.fillRect(6, 6, 228, 36);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = o.band; c.font = '900 24px system-ui, sans-serif'; c.fillText(L.head, 120, 25, 216);
  c.fillStyle = '#1d1f24'; c.font = '700 19px system-ui, sans-serif'; c.fillText(L.name, 120, 66, 216);
  c.font = '900 34px system-ui, sans-serif'; c.fillText(L.price, 120, 106, 220);
  c.fillStyle = o.bg; c.font = '800 15px system-ui, sans-serif'; c.fillText(L.foot, 120, 140, 216);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** The dealer's sign, drawn in code (fictional names only). */
function signTexture(o: NonNullable<OwnedDef['dealer']>['sign']): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 384; cv.height = 128;
  const c = cv.getContext('2d'); if (!c) return null;
  c.fillStyle = o.bg; c.fillRect(0, 0, 384, 128);
  c.fillStyle = o.band; c.fillRect(0, 92, 384, 36);
  c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '900 40px system-ui, sans-serif'; c.fillText(o.title, 192, 48, 360);
  c.fillStyle = o.subColor; c.font = '800 22px system-ui, sans-serif'; c.fillText(o.sub, 192, 111, 360);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Drive input that brings the vehicle to a stop (analog target 0, braking) and keeps it there: a held trial car, a road test at its district's edge. */
function hold(input: { throttle: number; target?: number; braking?: boolean }, target: number) {
  input.throttle = 0; if ('target' in input) input.target = target; input.braking = true;
}
