/**
 * Universal activity primitives (docs/LIVING_DAKAR.md): enter, sit, talk, buy, sell, eat, use, work, own, ride, invite…
 * Every place in Dakar composes the same primitives differently — a Dibi is « order → wait → sit → eat », a mosque is
 * « enter → wash → pray → sit → talk », a salon is « sit → buy a service → appearance changes ». An ActivitySpec is
 * data (steps + effects); the ActivityRunner (runner.ts) plays any of them the same way.
 */
import type { Needs } from '../core/types';
import type { Clip } from '../actors/humanoid';
import type { Seat, SeatKind } from '../interact/seats';

export type Primitive =
  | 'enter' | 'exit' | 'sit' | 'stand' | 'greet' | 'talk' | 'invite'
  | 'buy' | 'sell' | 'order' | 'eat' | 'drink' | 'use' | 'work' | 'own' | 'rent'
  | 'ride' | 'alight' | 'drive' | 'pray' | 'wash' | 'sleep' | 'dance' | 'fish' | 'browse' | 'inspect' | 'wait'
  /** Interface verbs: open a place's sheet, the legacy hub-to-hub trip. */
  | 'open' | 'travel';

/** Kinds of life activity (the economy's polyvalence counts how many a player practises). */
export type ActivityCategory =
  | 'livraison' | 'service' | 'commerce' | 'combat' | 'peche' | 'artisanat' | 'social' | 'spirituel' | 'loisir' | 'transport';

/** Everything an activity can change, applied in one place (effects.ts). */
export interface Effects {
  /** Money: positive = earned, negative = spent (written to the wallet history with `label`). */
  money?: number;
  /** Wallet history line (defaults to « activity · place »). */
  label?: string;
  needs?: Partial<Needs>;
  counters?: Record<string, number>;
  /** Inventory change: item id → count (+ received, − used or sold). */
  items?: Record<string, number>;
  /** Relationship change with recurring characters: npc id → delta. */
  rel?: Record<string, number>;
  flags?: string[];
  category?: ActivityCategory;
}

/** A spoken line: fixed, or picked afresh each time the step starts (Wolof exchanges from src/i18n/lines.ts). */
export type Line = string | (() => string);

/** Which seat a step uses: a seat id, the nearest free one in the place, or the nearest of a kind (around a point). */
export type SeatPick = string | 'near' | { near?: { x: number; z: number }; r?: number; kind?: SeatKind;
  /** Order of preference among the free seats, lowest first (a congregation fills its rows from the front, behind the
   *  imam), instead of the nearest to the player; the seat the player is on counts like the free ones. */
  rank?: (s: Seat) => number };

/** An option of a « choose » gesture: a tool, an item on the stall, an ingredient. */
export interface GestureOption { id: string; label: string; icon: string; /** What the person asks for it: « Passe-moi la clé de 13 ! » */ ask?: string }

/**
 * A short hands-on game played during a step instead of waiting (the gestures of a trade). The score (0…1) scales the
 * money the step pays; needs and counters apply whatever the score.
 * - timing: press when the moving cursor is in the zone (tighten a bolt, turn the skewers, pull the net);
 * - choose: hand over what the person asks for, before they lose patience (serve a customer, pass the right tool);
 * - sequence: do the steps in the right order (change a wheel, cook a dish);
 * `stage`: the mini game that plays it, on a scene of its own (src/minigames/host.ts); without it (or where it cannot run) the card does.
 * - grill / dance: played in the world itself when the place can (src/activity/inWorld.ts), else as a timing gesture.
 */
export type Gesture =
  | { kind: 'timing'; prompt: string; rounds: number; verb?: string; icon?: string; speed?: number; zone?: number; stage?: string }
  | { kind: 'choose'; prompt: string; rounds: number; who?: string; options: GestureOption[]; patience?: number; stage?: string }
  | { kind: 'sequence'; prompt: string; steps: GestureOption[]; stage?: string }
  /** At a Dibi's grill, in the world (src/venues/grillPlay.ts): `skewers` brochettes to brown on both sides and serve; `heat` > 1 cooks faster. */
  | { kind: 'grill'; prompt: string; skewers: number; heat?: number; stage?: string }
  /** On La Vague's floor, in the world (src/venues/dancePlay.ts): `rounds` two-bar phrases on the music's beat; `speed` picks harder moves. */
  | { kind: 'dance'; prompt: string; rounds: number; speed?: number };

export interface Step {
  /** Shown in the progress bar: « Cuisson », « Tu manges », « Ablutions ». */
  label: string;
  primitive: Primitive;
  /** Real seconds (game actions are shortened). 0 or absent = instant. */
  seconds?: number;
  /** Clip the player's body holds during the step (Sit is set by the seat). */
  clip?: Clip;
  /** Take a seat for this step (and stay seated afterwards). */
  seat?: SeatPick;
  /** Prop id the place shows during the step (plate, glass, prayer mat…). */
  prop?: string;
  /** Said when the step starts (shown like a toast): « Toi : « Ñaata la ? » · Vendeuse : « 700 F. » ». */
  line?: Line;
  effects?: Effects;
  /** Hands-on gesture played instead of waiting `seconds`; its score scales `effects.money`. */
  gesture?: Gesture;
  /** Called when the step ends (after its effects): open a conversation, change the hairstyle, board… */
  then?: () => void;
  /** The step lasts until this says so (a congregation's prayer ends with the imam's salutation), not `seconds`. */
  until?: () => boolean;
  /** No progress pill while it runs (no bar, no percentage): a prayer is not a task to complete. */
  calm?: boolean;
}

export interface ActivityCtx {
  /** Place running the activity (for labels and props). */
  place?: string;
  /** Where the activity happens (the counter, the stall, the person): the player turns to it and works there. */
  at?: { x: number; z: number };
}

export interface ActivitySpec {
  id: string;
  /** The verb shown on buttons and used for the icon. */
  primitive: Primitive;
  label: string;
  icon?: string;
  detail?: string;
  /** Paid once at the start (the wallet history line names the activity and the place). */
  price?: number;
  steps: Step[];
  /** Reason it cannot be done now, or null. */
  requires?: () => string | null;
  visible?: () => boolean;
  /** No « ✓ » toast at the end (conversations and hand-overs speak for themselves). */
  quiet?: boolean;
  /** A plain content action (one timed step, src/main.ts actionSpec): played in the world even without its own pose. */
  plain?: boolean;
}
