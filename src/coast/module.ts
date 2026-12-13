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
    jobs.map((job, id) => ({
      label: job.name,
      detail: job.line,
      right: c[paid(id)] ? 'Entraînement' : job.fee + ' F',
      onPick: () => {
        close();
        if (!berline.lendForContract(fleet(id), garage.x, garage.z, 0, berlineSeed(BERLINE_WHITE))) {
          ctx.toast('Berline occupée · termine ton essai ou libère la place.');
          return;
        }
        accept(s, id, Date.now());
        ctx.save();
        ctx.toast(id === 2 ? 'Monte pour prendre la berline du Mirage' : 'Monte dans la berline');
      },
    })),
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
    document.body.append(button);
    button.onclick = () => interact(ctx);
    addMissionGuide(() => {
      const run = current(ctx.state),
        car = berline.contractCar();
      if (!run) return null;
      const p = car?.driving ? run.point : car ? { ...car, name: 'Berline' } : garage;
      return { ...p, hint: p.name, job: 'delivery' };
    });
  },
  hubLoaded(ctx, hub) {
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
    const msg = tick(s, car?.driving ? car : null, now, dt);
    if (msg) {
      ctx.toast(msg);
      ctx.save();
    }
    const run = current(s);
    if (!run && car && !car.driving) berline.recallContract();
    chase(ctx);
    const p = run?.point;
    ring.visible = !!p && p.hub === ctx.world()?.id && !!car?.driving;
    if (p) ring.position.set(p.x, 0.115, p.z);
    button.hidden = ctx.mode() !== 'play' || !!ctx.inside() || (!run && !!ctx.player.seated());
    const heat = Math.ceil(c[K.heat] || 0);
    const label = run
      ? !car
        ? 'Retour à l’atelier'
        : !car.driving
          ? run.id === 2
            ? 'Voler la berline · Monter'
            : 'Monter · berline'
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
