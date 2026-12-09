/** Petit Camp touch skill intents, independent of the movement stick.
 * Reserved exact values in the existing dribble action's otherwise unused power field.
 * Legacy keyboard/controller/AI values keep their original stick-based behavior.
 */
export const TOUCH_SKILL = { tap: 0.01, up: 0.02, left: 0.03, right: 0.04, down: 0.05 } as const;
export type TouchSkill = keyof typeof TOUCH_SKILL;
export function touchSkill(dx: number, dy: number, threshold = 14): TouchSkill {
  if (Math.hypot(dx, dy) < threshold) return 'tap';
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
}
export function decodeTouchSkill(power: number): TouchSkill | null {
  for (const key of Object.keys(TOUCH_SKILL) as TouchSkill[]) {
    if (Math.abs(TOUCH_SKILL[key] - power) < 0.00001) return key;
  }
  return null;
}
