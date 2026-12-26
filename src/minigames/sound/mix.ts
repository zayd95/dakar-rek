/** The mix: how loud, how important, what steps back. Every take of a pack has the same loudness, so the balance is here and nowhere else. */
export type Group = 'fx' | 'voice' | 'crowd' | 'music' | 'street';
/** Each group's level, dB. */
export const GROUPS: Record<Group, number> = { fx: 4, voice: 2, crowd: -1, music: -3, street: -3 };
export interface Rule {
  group: Group; /** dB at full strength. */ gain: number; /** 1 a footstep, 9 a fall. */ prio: number;
  /** dB lost between full strength and none. */ span?: number; /** Hz a blow of no strength is dulled to. */ dull?: number;
  /** ± pitch by chance. */ pitch?: number; /** ± dB by chance. */ level?: number; /** At once, at most. */ max?: number; /** Seconds before the same one again. */ gap?: number;
  /** Metres at which it has lost half. */ reach?: number;
  /** Who steps back: [to dB, for s, comes back over s]; only from this strength up. */ duck?: Partial<Record<Group, readonly [number, number, number]>>; duckFrom?: number;
  /** From this strength up, another event in its place. */ strong?: readonly [number, string];
  /** What always comes with it. */ then?: readonly { id: string; at: number; k?: number; odds?: number }[];
}
const fx = (gain: number, prio: number, x: Partial<Rule> = {}): Rule => ({ group: 'fx', gain, prio, ...x });
const voice = (gain: number, prio: number, x: Partial<Rule> = {}): Rule => ({ group: 'voice', gain, prio, pitch: 0.05, max: 2, ...x });
const crowd = (gain: number, prio: number, x: Partial<Rule> = {}): Rule => ({ group: 'crowd', gain, prio, pitch: 0.03, max: 2, gap: 0.25, span: 10, ...x });

/** Not recorded yet: the library answers false and the game's own sound plays. Women's ululations wait for a real recording from Dakar. */
export const LEAVE: readonly string[] = ['lamb.crowd.fire.ululation', 'lamb.crowd.fall.ululation'];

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
};
