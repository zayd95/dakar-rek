/** The mix: how loud, how important, what steps back. Every take of a pack has the same loudness, so the balance is here and nowhere else. */
export type Group = 'fx' | 'voice' | 'crowd' | 'music' | 'street' | 'ride';
/** Each group's level, dB. `ride`: what runs under everything (motor, wind, tyres, load), apart from the blows so that it can step back for them. */
export const GROUPS: Record<Group, number> = { fx: 4, voice: 2, crowd: -1, music: -3, street: 1, ride: 4 };
export interface Rule {
  group: Group; /** dB at full strength. */ gain: number; /** 1 a footstep, 9 a fall. */ prio: number;
  /** dB lost between full strength and none. */ span?: number; /** Hz a blow of no strength is dulled to. */ dull?: number;
  /** ± pitch by chance. */ pitch?: number; /** ± dB by chance. */ level?: number; /** At once, at most. */ max?: number; /** Seconds before the same one again. */ gap?: number;
  /** Metres at which it has lost half. */ reach?: number;
  /** Who steps back: [to dB, for s, comes back over s]; only from this strength up. */ duck?: Partial<Record<Group, readonly [number, number, number]>>; duckFrom?: number;
  /** From this strength up, another event in its place. */ strong?: readonly [number, string];
  /** What always comes with it. */ then?: readonly { id: string; at: number; k?: number; odds?: number }[];
}
/** What steps back for a blow: a small one is a blink, a big one a hole in the noise. A phone's speaker has one level at most, so a hit is felt by what stops around it. */
const BLINK = { ride: [-4, 0.05, 0.16], music: [-3, 0.05, 0.16] } as const, HIT = { ride: [-8, 0.09, 0.26], music: [-7, 0.12, 0.35], street: [-6, 0.1, 0.3] } as const, BIG = { ride: [-14, 0.24, 0.5], music: [-16, 0.4, 0.9], street: [-12, 0.35, 0.8], crowd: [-6, 0.1, 0.3] } as const, CALL = { ride: [-7, 0.28, 0.3], music: [-5, 0.25, 0.3] } as const;
const fx = (gain: number, prio: number, x: Partial<Rule> = {}): Rule => ({ group: 'fx', gain, prio, ...x });
/** The noise of the ride itself. */
const ride = (gain: number, prio: number): Rule => ({ group: 'ride', gain, prio });
const voice = (gain: number, prio: number, x: Partial<Rule> = {}): Rule => ({ group: 'voice', gain, prio, pitch: 0.05, max: 2, ...x });
const crowd = (gain: number, prio: number, x: Partial<Rule> = {}): Rule => ({ group: 'crowd', gain, prio, pitch: 0.03, max: 2, gap: 0.25, span: 10, ...x });

/** Not recorded yet: the library answers false and the game's own sound plays. Women's ululations wait for a real recording from Dakar. */
export const LEAVE: readonly string[] = ['lamb.crowd.fire.ululation', 'lamb.crowd.fall.ululation',
  // words, women's voices and sabar calls: to be recorded in Dakar (RECORDING-LIST.md)
  'daw.seller', 'daw.kid.run', 'daw.sit.m', 'daw.carry.f', 'daw.apprenti', 'daw.sprint.panic', 'daw.ululation', 'daw.power.teranga', 'daw.level', 'daw.yelp.femme', 'tiak.cargo.griot', 'tiak.folk.dodge.woman', 'street.ululation'];

/** The same sound under each game's own name. */
export const ALIAS: Record<string, string> = Object.fromEntries((`
tiak.horn.moto street.horn.moto|tiak.horn.rapide street.horn.rapide|tiak.near street.near|tiak.near.ultra street.near.ultra|tiak.coin street.coin|tiak.splash street.splash
tiak.smash.crate street.smash.wood|tiak.smash.table street.smash.wood|tiak.smash.pirogue street.smash.wood|tiak.smash.gas street.smash.metal|tiak.smash.goal street.smash.tin|tiak.smash.barrier street.smash.wood|tiak.smash.stall street.smash.fruit|tiak.smash.basket street.smash.fruit|tiak.smash.chair street.smash.tin
tiak.smash.cone street.smash.cloth|tiak.smash.parasol street.smash.cloth|tiak.smash.tent street.smash.cloth|tiak.smash.tyre street.smash.cloth|tiak.smash.barrel street.smash.metal|tiak.smash.melon street.smash.melon|tiak.lose.pasteques street.smash.melon
tiak.traffic.horn.taxi street.horn.taxi|tiak.traffic.horn.car street.horn.car|tiak.traffic.horn.truck street.horn.truck|tiak.traffic.horn.bus street.horn.bus|tiak.traffic.horn.rapide street.horn.rapide|tiak.traffic.horn.moto street.horn.moto
tiak.traffic.pass.car street.pass.car|tiak.traffic.pass.truck street.pass.truck|tiak.traffic.pass.moto street.pass.moto|tiak.rival.pass street.pass.moto|tiak.traffic.brake street.brake
tiak.folk.dodge.man street.dodge|tiak.folk.dodge.kid street.kids|tiak.folk.cheer.kids street.kids|tiak.sheep.herd street.sheep.herd|tiak.cargo.mouton street.sheep|tiak.hens street.hens|tiak.goat street.goat|tiak.cat street.cat|tiak.cargo.cats street.cat|tiak.police.whistle street.whistle
daw.coin street.coin|daw.near street.near|daw.near.horn street.near.horn|daw.five.kid street.kids|daw.kick.goal street.kids|daw.kid.cheer street.kids|daw.smash.stall street.smash.fruit|daw.smash.metal street.smash.metal|daw.smash.basins street.smash.tin
daw.laugh.crowd street.laugh.crowd|daw.laugh.one street.laugh|daw.ooh street.ooh|daw.crowd.joy street.joy|daw.horn.taxi street.horn.taxi|daw.horn.rapide street.horn.rapide|daw.horn.moto street.horn.moto|daw.pass.taxi street.pass.car|daw.pass.moto street.pass.moto
daw.sheep.baa street.sheep|daw.goat street.goat|daw.hen street.hens|daw.general.baa street.ram|daw.general.snort street.ram.snort|daw.general.hoofs daw.hoofs`).split(/[|\n]/).filter(Boolean).map(l => l.trim().split(' ') as [string, string]));

/** By name; a longer name falls back on its beginning (`lamb.fall.croc` on `lamb.fall`). */
export const MIX: Record<string, Rule> = {
  // the fight: a jab ticks, a hook bites, the big one stops the ring
  'lamb.hit.jab': fx(1, 6, { span: 7, dull: 5000 }), 'lamb.hit.hook': fx(2.5, 7, { span: 7, dull: 4500, duck: { music: [-3, 0.06, 0.2] }, duckFrom: 0.5 }), 'lamb.hit.body': fx(-1, 5, { span: 8, dull: 2500 }),
  'lamb.hit.heavy': fx(4, 8, { span: 8, dull: 4000, pitch: 0.03, duck: { music: [-9, 0.22, 0.6], crowd: [-7, 0.16, 0.5] }, duckFrom: 0.6 }),
  'lamb.hit.cut': fx(-9, 6), 'lamb.hurt.voice': voice(-3, 6, { span: 8, gap: 0.12 }),
  'lamb.block.light': fx(-1, 5, { span: 8 }), 'lamb.block.heavy': fx(0, 7, { duck: { music: [-4, 0.1, 0.3] } }), 'lamb.block.broken': fx(2, 8, { duck: { music: [-7, 0.25, 0.5], crowd: [-4, 0.15, 0.4] } }),
  'lamb.parry': fx(2, 8, { pitch: 0.02, duck: { music: [-10, 0.4, 0.5], crowd: [-9, 0.35, 0.5] } }),
  'lamb.whoosh.jab': fx(-15, 3), 'lamb.whoosh.hook': fx(-13, 3), 'lamb.whoosh.heavy': fx(-8, 5), 'lamb.whoosh.feint': fx(-10, 2, { span: 6 }), 'lamb.whoosh.grab': fx(-9, 3, { span: 6 }),
  'lamb.slip': fx(-13, 4), 'lamb.slip.perfect': fx(-5, 7, { duck: { music: [-8, 0.3, 0.5] } }),
  'lamb.effort.strike': voice(-4, 5, { span: 8 }), 'lamb.effort.cock': voice(-6, 6, { span: 8 }), 'lamb.breath.wind': voice(-9, 6, { duck: { crowd: [-5, 0.3, 0.3], music: [-3, 0.3, 0.3] } }),
  'lamb.stuffed.voice': voice(-6, 6), 'lamb.breath.gone': voice(-7, 6, { gap: 1 }), 'lamb.breath': voice(-17, 2, { gap: 0.5, max: 2, span: 8 }),
  'lamb.groggy': fx(-1, 8, { pitch: 0.01, duck: { music: [-14, 0.9, 0.9], crowd: [-12, 0.8, 0.9] } }),
  'lamb.step.sand': fx(-15, 1, { span: 14, pitch: 0.1, level: 2, max: 3, dull: 3000 }), 'lamb.step.walkin': fx(-9, 2, { pitch: 0.06, level: 1.5 }),
  // chest to chest
  'lamb.clinch.lock': fx(0, 7, { duck: { music: [-4, 0.15, 0.4] } }), 'lamb.grip.better': fx(-9, 4, { span: 6, strong: [0.85, 'lamb.grip.belt'] }), 'lamb.grip.belt': fx(-6, 5), 'lamb.heave.voice': voice(-5, 5, { gap: 0.25 }), 'lamb.heave.feet': fx(-9, 3, { gap: 0.12 }),
  'lamb.throw.try': voice(-6, 6), 'lamb.teeter.heart': fx(-3, 8, { pitch: 0.01, duck: { music: [-16, 0.65, 0.3] } }), 'lamb.wall.back': fx(-2, 6),
  // the throw: the ring holds its breath, then the ground
  'lamb.throw.voice': voice(-3, 8, { duck: { music: [-18, 0.7, 0.4], crowd: [-14, 0.45, 0.25] } }),
  'lamb.fall': fx(6, 9, { pitch: 0.03, level: 0.5, duck: { music: [-24, 0.9, 1.6], crowd: [-16, 0.13, 0.12] }, then: [{ id: 'lamb.fall.wind', at: 0.16 }] }), 'lamb.fall.wind': voice(-6, 7),
  // the evening
  'lamb.bakk.hit': fx(-1, 7, { pitch: 0.01 }), 'lamb.bakk.near': fx(-3, 6, { pitch: 0.02, span: 4 }), 'lamb.bakk.off': fx(-4, 6, { span: 4 }), 'lamb.charm': fx(-4, 8, { pitch: 0, duck: { music: [-12, 1.6, 1], crowd: [-9, 1.4, 1] } }),
  'lamb.crowd.whistle': { group: 'fx', gain: -9, prio: 7, pitch: 0.01, span: 6 },
  'lamb.crowd': crowd(-2, 5), 'lamb.crowd.clinch': crowd(-5, 4, { gap: 1.5 }), 'lamb.crowd.slip': crowd(-3, 5), 'lamb.crowd.near': crowd(-2, 6, { gap: 0.8 }), 'lamb.crowd.teeter': crowd(0, 8, { pitch: 0.01, duck: { music: [-10, 1.6, 0.6] } }),
  'lamb.crowd.saved': crowd(1, 8), 'lamb.crowd.fall': crowd(3, 9, { pitch: 0.02 }),
  // the racer: the motor under everything, the near miss and the fall above it
  'tiak.eng': ride(-10.5, 9), 'tiak.eng.shift': fx(-11, 4, { gap: 0.12 }), 'tiak.eng.taxi.shift': fx(-13, 4, { gap: 0.12 }), 'tiak.eng.rapide.shift': fx(-10, 4, { gap: 0.2 }), 'tiak.eng.rapide.rattle': ride(-18, 2), 'tiak.wind': ride(-17, 2), 'tiak.roll': ride(-22, 2), 'tiak.drift': ride(-9.5, 5), 'tiak.drift.tier1': fx(-7, 6), 'tiak.drift.tier2': fx(-5.5, 6), 'tiak.drift.tier3': fx(-4, 6, { duck: BLINK }),
  'tiak.boost1': fx(-4, 7, { duck: BLINK }), 'tiak.boost2': fx(-2, 7, { duck: HIT }), 'tiak.boost3': fx(0, 8, { duck: HIT }), 'tiak.turbo': fx(1.5, 9, { duck: { ride: [-10, 0.16, 0.5], music: [-12, 0.5, 0.9], street: [-12, 0.7, 0.9] } }), 'tiak.turbo.on': ride(-12, 8), 'tiak.hop': fx(-9, 3), 'tiak.land': fx(-3, 6, { span: 10, dull: 3500, duck: HIT, duckFrom: 0.6 }),
  'tiak.crash': fx(3, 9, { span: 6, pitch: 0.03, duck: { ...BIG, music: [-24, 0.8, 1.3], street: [-18, 0.6, 1] }, then: [{ id: 'street.ooh', at: 0.35, k: 0.9 }] }), 'tiak.side': fx(-1.5, 6, { span: 10, gap: 0.12, dull: 4000, duck: HIT, duckFrom: 0.5 }), 'tiak.wall': fx(-7, 4, { gap: 0.18 }), 'tiak.punt': fx(2.5, 9, { duck: BIG }),
  'tiak.load': fx(-8, 3), 'tiak.load.oeufs': ride(-20, 2), 'tiak.load.pain': ride(-20, 2), 'tiak.load.gateau': ride(-19, 2), 'tiak.load.thiebou': ride(-18, 2), 'tiak.load.matelas': ride(-16, 2), 'tiak.load.ballons': ride(-20, 2), 'tiak.load.thiof': ride(-18, 2), 'tiak.load.frigo': ride(-16, 2), 'tiak.load.pasteques': ride(-16, 2), 'tiak.load.passagers': ride(-18, 2), 'tiak.lose': fx(-3, 6, { duck: BLINK }), 'tiak.lose.frigo': fx(1, 8, { duck: HIT }), 'tiak.lose.passagers': voice(-3, 6), 'tiak.cargo.whoa': voice(-4, 5, { gap: 0.8 }), 'tiak.deliver': crowd(1, 7), 'tiak.deliver.perfect': crowd(3, 8, { duck: { music: [-5, 0.8, 0.8], ride: [-5, 0.8, 0.8] } }), 'tiak.siren': { group: 'street', gain: -10, prio: 6 }, 'tiak.gust': fx(-5, 5), 'tiak.count': fx(-4, 7, { pitch: 0 }), 'tiak.go': fx(0, 8, { duck: BLINK }),
  'street': { group: 'street', gain: -1, prio: 4, max: 2 }, 'street.bed': { group: 'street', gain: -4, prio: 1 }, 'street.horn': fx(-4, 5, { max: 2, gap: 0.2, span: 8, duck: CALL, duckFrom: 0.6 }), 'tiak.horn': fx(-1.5, 7, { gap: 0.1, duck: CALL }), 'street.pass': { group: 'street', gain: 1, prio: 4, max: 3, span: 10 }, 'street.near': fx(-4, 6, { span: 8, gap: 0.08, duck: BLINK }), 'street.near.ultra': fx(1, 8, { duck: { ...CALL, ride: [-10, 0.18, 0.3] } }), 'street.near.horn': fx(-2, 6, { gap: 0.4, duck: CALL }),
  'street.smash': fx(-0.5, 7, { span: 8, max: 3, duck: HIT, duckFrom: 0.4 }), 'street.coin': fx(-14, 3, { pitch: 0, max: 5 }), 'street.splash': fx(-3, 5, { duck: BLINK }), 'street.dodge': voice(0, 5, { gap: 0.15, duck: BLINK }), 'street.kids': voice(-4.5, 4, { gap: 0.3 }), 'street.laugh': voice(-6, 4), 'street.laugh.crowd': crowd(0, 7), 'street.ooh': crowd(-1, 7, { gap: 0.5 }), 'street.joy': crowd(0, 7),
  'street.ram': voice(0, 8, { duck: { music: [-5, 0.5, 0.6] } }), 'street.ram.snort': voice(-5, 6), 'street.whistle': fx(-5, 7, { pitch: 0.01, duck: CALL }),
  // inside the taxi: a tired car and the people in it, always under the street, the voices above
  'taxi': fx(-8, 4), 'taxi.door.shut': fx(-2, 6, { duck: BLINK }), 'taxi.trunk': fx(-3, 5), 'taxi.seat': fx(-13, 2, { gap: 0.35, span: 8, level: 2 }), 'taxi.dash': fx(-11, 3, { gap: 0.2, span: 10 }), 'taxi.dash.rattle': ride(-24, 2), 'taxi.radio': { group: 'music', gain: -13, prio: 3, pitch: 0 }, 'taxi.radio.tune': fx(-10, 4, { pitch: 0 }),
  'taxi.pax': voice(-4, 6, { gap: 0.4 }), 'taxi.pax.thrown': voice(-3, 7, { gap: 0.4 }),
  // the car rapide: the hand on the sheet is its horn, the crowd its music
  'rapide': fx(-6, 4), 'rapide.bang': fx(-1, 7, { span: 6, duck: BLINK }), 'rapide.door': fx(-1, 6, { duck: BLINK }), 'rapide.panel': fx(-5, 4, { gap: 0.18, span: 10 }), 'rapide.step.on': fx(-6, 4), 'rapide.brake': fx(-6, 6), 'rapide.crowd': ride(-19, 3), 'rapide.crowd.laugh': voice(-5, 5), 'rapide.crowd.ooh': voice(-2, 7, { gap: 0.5 }), 'rapide.crowd.cheer': voice(-3, 7, { gap: 0.5 }),
  // the runner: soft quick feet, then what stops him
  'daw.step': fx(-15, 1, { pitch: 0.06, level: 1.5, max: 3 }), 'daw.jump': fx(-9, 3), 'daw.land': fx(-6, 4), 'daw.land.hard': fx(-2, 6), 'daw.slide': fx(-7, 4), 'daw.lane': fx(-14, 2), 'daw.breath': voice(-8, 4), 'daw.yelp': voice(1, 8), 'daw.five': fx(-1, 6), 'daw.kick': fx(0, 6), 'daw.bounce': fx(-3, 5), 'daw.item': fx(-6, 4), 'daw.power': fx(-3, 7), 'daw.parasol.wind': fx(-9, 3), 'daw.saved': crowd(0, 8),
  'daw.stumble': fx(0, 7, { duck: { music: [-5, 0.15, 0.4] } }), 'daw.crash': fx(4, 9, { pitch: 0.03, duck: { music: [-22, 0.8, 1.4], street: [-14, 0.5, 1] } }), 'daw.butt': fx(5, 9, { duck: { music: [-22, 0.9, 1.4], street: [-14, 0.6, 1] } }), 'daw.fall.seat': fx(0, 8), 'daw.hoofs': fx(-3, 6),
  // the small games
  'peche': fx(-3, 5), 'peche.bed': { group: 'street', gain: -4, prio: 1 }, 'peche.net.snap': fx(2, 8), 'peche.wave.coming': fx(1, 8), 'sandaga': fx(-4, 5), 'sandaga.bed': { group: 'street', gain: -4, prio: 1 }, 'garage': fx(-3, 5), 'garage.bed': { group: 'street', gain: -4, prio: 1 }, 'dibi': fx(-3, 5), 'dibi.bed': { group: 'street', gain: -4, prio: 1 }, 'dibi.heat': fx(-14, 2), 'dibi.sizzle': fx(-9, 2, { max: 3, pitch: 0.08, level: 2 }), 'dibi.lay': fx(0, 7), 'dibi.gold': fx(-7, 6, { pitch: 0 }), 'dibi.chop': fx(2, 7, { span: 9, max: 3 }), 'dibi.chop.empty': fx(-3, 5), 'dibi.flip.perfect': fx(-1, 7), 'dibi.burn': fx(1, 8), 'dibi.cat': voice(-3, 6), 'dibi.rush': fx(0, 8),
};
