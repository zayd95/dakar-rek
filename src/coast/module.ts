import { Street } from './street';
import { DUEL, FREE, finish } from './duel';
export { loadCoupe } from './coupe';
import { vehicleAudio } from '../transport/vehicleAudio';
import { driveFeel } from '../transport/driveFeel';
import { greetingAt } from '../i18n/wolof';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Humanoid, humanoidReady, randomLook } from '../actors/humanoid';
import { buildVehicle } from '../actors/vehicleKit';
import { rng } from '../core/rng';
import { addMissionGuide } from '../game/missionGuide';
import type { GameCtx, GameModule } from '../game/modules';
import { berline, berlineSeed, BERLINE_WHITE } from '../transport/premiumCars';
import { contact } from '../world/contact';
import { accept, atPoint, cancel, current, garage, jobs, K, paid, tick } from './contracts';

let street: Street | undefined;
let wasFree = false;
const sound = document.createElement('button');
sound.style.cssText =
  'position:fixed;z-index:14;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom) + 5px);background:#0d1722dc;color:white;border:1px solid #ffffff44;font:600 12px system-ui;padding:10px 14px;border-radius:20px;touch-action:manipulation';
const syncSound = () => {
  sound.textContent = vehicleAudio.gtMuted ? 'Moteur coupé' : 'Son moteur';
  sound.setAttribute('aria-pressed', String(vehicleAudio.gtMuted));
};
const button = document.createElement('button');
button.id = 'coast';
button.style.cssText =
  'position:fixed;top:calc(env(safe-area-inset-top) + 76px);left:50%;transform:translateX(-50%);z-index:12;border:1px solid #ffce78;border-radius:18px;color:#ffdda0;background:#102728ee;font:bold 13px system-ui;padding:9px 15px;white-space:nowrap;touch-action:manipulation';
const ring = new T.Mesh(
  new T.RingGeometry(3.1, 3.3, 48),
  new T.MeshBasicMaterial({ color: 0xffbe50, transparent: true, opacity: 0.87, depthWrite: false }),
);
ring.rotation.x = -Math.PI / 2;
let nafi: Humanoid | null = null,
  patrol: T.Group | null = null;
const trail: { x: number; z: number; yaw: number }[] = [];
const fleet = (id: number) => (id === 2 ? 'mirage:01' : 'sillage:01');
function nearby(ctx: GameCtx) {
  const p = ctx.player.pos;
  return ctx.world()?.id === 'almadies' && !ctx.inside() && Math.hypot(p.x + 55, p.z - garage.z) < 10;
}
function interact(ctx: GameCtx) {
  if (ctx.mode() !== 'play') return;
  const s = ctx.state,
    c = s.data.counters,
    run = current(s),
    car = berline.contractCar();
  if (run && car && !car.driving && berline.boardContract()) return;
  if (run?.point.pickup && car?.driving && atPoint(car, run.point)) {
    const msg = tick(s, car, Date.now(), 0, true);
    if (msg) ctx.toast(msg);
    ctx.save();
    return;
  }
  const close = () => {
    ctx.hud.closeModal();
    ctx.setMode('play');
  };
  const home = () => {
    close();
    berline.recallContract();
    ctx.travel('almadies', { x: -55, z: garage.z, yaw: 0 }, 'Atelier Sillage');
  };
  ctx.setMode('menu');
  if (run) {
    ctx.menu(run.job.name, run.point.name, [
      { label: 'Continuer', onPick: close },
      {
        label: 'Retrouver le véhicule à l’atelier',
        disabled: !!ctx.player.seated(),
        reason: 'Descends d’abord.',
        onPick: home,
      },
      {
        label: 'Abandonner',
        onPick: () => {
          cancel(s);
          berline.recallContract();
          close();
          ctx.save();
        },
      },
    ]);
    return;
  }
  if (!nearby(ctx) || ctx.player.seated()) {
    ctx.menu('Atelier Sillage', 'Almadies', [
      { label: 'Retour à l’atelier', disabled: !!ctx.player.seated(), reason: 'Descends d’abord.', onPick: home },
      { label: 'Fermer', onPick: close },
    ]);
    return;
  }
  ctx.menu(
    'Nafi · Atelier Sillage',
    c[K.trust] < 0
      ? 'Tu vas devoir regagner ma confiance.'
      : c[K.trust] > 0
        ? 'Je savais que je pouvais compter sur toi.'
        : greetingAt(ctx.hour()).wo + ' Tu prends le volant ?',
    [DUEL, FREE, 2, 0, 1].map((id) => {
      const job = jobs[id];
      return {
        label: job.name,
        detail: job.line,
        right:
          id === FREE
            ? 'Libre'
            : id === DUEL && c[K.best]
              ? (c[K.best] / 1000).toFixed(2) + ' s'
              : c[paid(id)]
                ? 'Entraînement'
                : job.fee + ' F',
        onPick: () => {
          close();
          if (!berline.lendForContract(fleet(id), garage.x, garage.z, 0, berlineSeed(BERLINE_WHITE))) {
            ctx.toast('GT occupée · termine ton essai ou libère la place.');
            return;
          }
          accept(s, id, Date.now());
          ctx.save();
          if (id === DUEL || id === FREE) berline.boardContract();
          ctx.toast(
            id === DUEL
              ? 'Sira démarre dès que tu accélères'
              : id === FREE
                ? 'Sillage GT · Freine en braquant pour glisser'
                : 'Monte dans la GT',
          );
        },
      };
    }),
  );
}

// Track the driver's actual street path, so the patrol rounds corners without cutting across buildings.
function chase(ctx: GameCtx) {
  const car = berline.contractCar(),
    heat = ctx.state.data.counters[K.heat];
  if (!car?.driving || !heat) {
    if (patrol) patrol.visible = false;
    trail.length = 0;
    return;
  }
  if (!patrol) {
    patrol = buildVehicle('sedan', { color: 0x152c48, lod: 'far' }).group;
    const beacon = new T.Mesh(new T.BoxGeometry(0.92, 0.14, 0.25), new T.MeshBasicMaterial({ color: 0x56bcff }));
    beacon.position.y = 1.53;
    patrol.add(beacon, contact(2.4, 5));
    ctx.extra.add(patrol);
  }
  const last = trail.at(-1);
  if (!last || Math.hypot(last.x - car.x, last.z - car.z) > 0.7) trail.push(car);
  const gap = heat > 1 ? 11 : 19;
  while (trail.length > gap) trail.shift();
  const at = trail[0];
  patrol.visible = trail.length >= gap && Math.hypot(at.x - car.x, at.z - car.z) > 6;
  patrol.position.set(at.x, 0.08, at.z);
  patrol.rotation.y = at.yaw;
}

export const coastModule: GameModule = {
  name: 'coast',
  critical: true, // Process checkpoints on the same frame as the car during a streamed crossing.
  init(ctx) {
    document.body.append(button, sound);
    sound.hidden = button.hidden = true;
    try {
      vehicleAudio.gtMuted = localStorage.getItem('ow2.engine') === 'off';
    } catch {}
    syncSound();
    sound.onclick = () => {
      vehicleAudio.gtMuted = !vehicleAudio.gtMuted;
      syncSound();
      try {
        localStorage.setItem('ow2.engine', vehicleAudio.gtMuted ? 'off' : 'on');
      } catch {}
    };
    driveFeel.on((e) => {
      if (e.kind !== 'crash' || !berline.contractCar()?.driving) return;
      street?.flash();
      const r = current(ctx.state);
      if (r?.id === 0 && !r.stage && e.speed > 6) {
        ctx.state.count(K.damage);
        ctx.save();
        if (ctx.state.data.counters[K.damage] === 1) ctx.toast('Verre fêlé · encore un choc et tout casse');
      }
    });
    button.onclick = () => interact(ctx);
    addMissionGuide(() => {
      const run = current(ctx.state),
        car = berline.contractCar();
      if (!run || run.id === FREE) return null;
      const p = car?.driving ? run.point : car ? { ...car, name: 'Sillage GT' } : garage;
      return { ...p, hint: p.name, job: 'delivery' };
    });
  },
  hubLoaded(ctx, hub) {
    street = new Street(hub.id);
    ctx.extra.add(street.root);
    street.root.visible = false;
    ring.removeFromParent();
    ctx.extra.add(ring);
    ring.visible = false;
    nafi?.dispose();
    nafi = null;
    patrol = null;
    trail.length = 0;
    if (hub.id !== 'almadies') return;
    const run = current(ctx.state);
    if (run && !berline.contractCar())
      berline.lendForContract(fleet(run.id), garage.x, garage.z, 0, berlineSeed(BERLINE_WHITE));
    if (humanoidReady()) {
      nafi = new Humanoid({ ...randomLook(rng(502)), female: true });
      nafi.group.position.set(-54, 0.15, 81.5);
      ctx.extra.add(nafi.group);
    }
    new GLTFLoader().load('./assets/coast/atelier' + (ctx.quality() === 'low' ? 1 : 0) + '.glb', ({ scene }) => {
      if (ctx.world() !== hub) return;
      scene.position.set(-50, 0.14, 78);
      scene.rotation.y = -Math.PI / 2;
      scene.traverse((o) => {
        if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true;
      });
      const sign = document.createElement('canvas');
      sign.width = 512;
      sign.height = 64;
      const paint = sign.getContext('2d')!;
      paint.fillStyle = '#064d50';
      paint.fillRect(0, 0, 512, 64);
      paint.fillStyle = '#ffdc92';
      paint.font = 'bold 38px sans-serif';
      paint.textAlign = 'center';
      paint.fillText('ATELIER   SILLAGE', 256, 46);
      const map = new T.CanvasTexture(sign);
      map.colorSpace = T.SRGBColorSpace;
      const fascia = new T.Mesh(new T.PlaneGeometry(5.2, 0.59), new T.MeshBasicMaterial({ map }));
      fascia.position.set(0, 2.94, 1.765);
      scene.add(fascia);
      ctx.extra.add(scene);
      hub.colliders.push({ x0: -52, x1: -48, z0: 75, z1: 81, h: 3.8 });
    });
  },
  update(ctx, dt) {
    const s = ctx.state,
      c = s.data.counters,
      car = berline.contractCar(),
      now = Date.now();
    if (nafi) {
      const p = ctx.player.pos;
      nafi.group.rotation.y = nearby(ctx) ? Math.atan2(p.x + 54, p.z - 81.5) : -Math.PI / 2;
      nafi.animate(dt, 0);
    }
    const active = current(s);
    if (active?.id === FREE && wasFree && car && !car.driving) cancel(s);
    wasFree = !!car?.driving && active?.id === FREE;
    if (ctx.mode() === 'play') street?.update(ctx, car, dt);
    sound.hidden = !car?.driving || ctx.mode() !== 'play';
    const msg = ctx.mode() === 'play' ? tick(s, car?.driving ? car : null, now, dt) : undefined;
    if (msg) {
      ctx.toast(msg);
      ctx.save();
    }
    const run = current(s);
    if (!run && car && !car.driving) berline.recallContract();
    chase(ctx);
    const p = run?.id === FREE ? undefined : run?.point;
    if (run?.id === DUEL && car?.driving && p) {
      const distance = Math.round(Math.hypot(car.x - p.x, car.z - p.z));
      const cue = car.surge > 0 ? 'TURBO' : Math.abs(car.slip) > 0.1 ? 'GLISSE' : street?.cue;
      const hint =
        p.hub === car.hub
          ? p.name + ' · ' + distance + ' m'
          : p.hub === 'corniche'
            ? 'Tout droit vers Fann'
            : 'Tout droit · retour';
      const remaining = Math.max(0, Math.ceil(finish - c[K.rival]));
      button.hidden = ctx.mode() !== 'play';
      button.textContent = (cue || hint) + '  /  Sira à ' + remaining + ' m du but';
      ring.visible = p.hub === car.hub;
      ring.position.set(p.x, 0.115, p.z);
      return;
    }
    ring.visible = !!p && p.hub === ctx.world()?.id && !!car?.driving;
    if (p) ring.position.set(p.x, 0.115, p.z);
    button.hidden = ctx.mode() !== 'play' || !!ctx.inside() || (!run && !!ctx.player.seated());
    const heat = Math.ceil(c[K.heat] || 0);
    const label =
      run?.id === FREE && car?.driving
        ? 'Sillage GT · Virée libre'
        : run
          ? !car
            ? 'Retour à l’atelier'
            : !car.driving
              ? run.id === 2
                ? 'Prendre la GT · Monter'
                : 'Monter · Sillage GT'
              : p?.pickup && atPoint(car, p)
                ? 'Saisir la mallette'
                : (heat ? 'Patrouille ' + heat + ' · ' : '') +
                  (c[K.until] ? Math.ceil((c[K.until] - now) / 1000) + ' s · ' : '') +
                  (p?.stop ? 'Arrêt · ' : '') +
                  (run.stage + 1) +
                  '/' +
                  run.job.path.length
          : car?.driving
            ? 'Descendre à l’arrêt'
            : nearby(ctx)
              ? c[K.failed]
                ? 'Nafi · Réessayer'
                : 'Parler à Nafi'
              : 'Atelier Sillage';
    if (button.textContent !== label) button.textContent = label;
  },
};
