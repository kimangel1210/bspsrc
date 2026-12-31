// TF2's guns: when they fire, how the shots spread, clips, reloading, the sniper's scope. After the public
// Source SDK 2013 (tf_weaponbase, tf_weaponbase_gun, tf_fx_shared, tf_weapon_minigun, tf_weapon_sniperrifle, basecombatweapon) and the numbers of
// the game's own scripts (tf_weapon_*.ctx, playerclasses/*.ctx). Runs on the game's ticks. No critical hits (the user's wish). Pure JavaScript.
export const TICK = 0.015, ZOOM_FOV = 20, ZOOM_TIME = 0.1;
const shot = (o) => ({ damage: 6, pellets: 10, spread: 0.0675, delay: 0.625, clip: 6, pool: 'secondary', punch: 2, singly: true, range: 8192, fire: 'weapon_shotgun.single', dry: 'weapon_shotgun.empty', ...o });
const pistol = { damage: 15, pellets: 1, spread: 0.04, delay: 0.15, clip: 12, pool: 'secondary', range: 4096, fire: 'weapon_pistol.single', dry: 'weapon_pistol.clipempty' };
// class -> weapon key -> its script. No clip: it fires from what is carried
export const GUNS = {
  scout: { 1: shot({ pool: 'primary', punch: 3, fire: 'weapon_scatter_gun.single', dry: 'weapon_scatter_gun.empty' }), 2: pistol },
  soldier: { 1: { launch: 'rocket', damage: 90, delay: 0.8, clip: 4, pool: 'primary', singly: true, fire: 'weapon_rpg.single' }, 2: shot() }, pyro: { 1: { kind: 'flame', delay: 0.02, clip: -1, pool: 'primary', perSecond: 14, blast: 20 }, 2: shot() },
  demoman: { 1: { launch: 'grenade', damage: 100, delay: 0.6, clip: 4, pool: 'primary', singly: true, shell: 0.6, punch: 3, fire: 'weapon_grenadelauncher.single' },
    2: { kind: 'sticky', launch: 'sticky', damage: 120, delay: 0.6, clip: 8, pool: 'secondary', singly: true, punch: 3, fire: 'weapon_stickybomblauncher.single' } },
  medic: { 1: { launch: 'syringe', damage: 10, delay: 0.1, clip: 40, pool: 'primary', fire: 'weapon_syringegun.single', dry: 'weapon_syringegun.clipempty' } },
  heavy: { 1: { kind: 'minigun', damage: 9, pellets: 4, spread: 0.08, delay: 0.1, clip: -1, pool: 'primary', range: 8192 }, 2: shot() },
  engineer: { 1: shot({ pool: 'primary', punch: 3 }), 2: pistol },
  sniper: { 1: { kind: 'rifle', damage: 50, pellets: 1, spread: 0, delay: 1.5, clip: -1, pool: 'primary', range: 8192, fire: 'weapon_sniperrifle.single', dry: 'weapon_sniperrifle.clipempty' },
    2: { damage: 8, pellets: 1, spread: 0.025, delay: 0.1, clip: 25, pool: 'secondary', range: 8192, fire: 'weapon_smg.single', dry: 'weapon_smg.clipempty' } },
  spy: { 1: { damage: 40, pellets: 1, spread: 0.025, delay: 0.5, clip: 6, pool: 'secondary', range: 4096, fire: 'weapon_revolver.single', dry: 'weapon_revolver.clipempty' } },
};
// The Original (items_game.txt 513): the soldier's usual launcher with other sounds, and its rockets leave from the middle (centerfire_projectile)
export const ORIGINAL = { ...GUNS.soldier[1], fire: 'weapon_quakerpg.single', load: 'weapon_quakerpg.reload', middle: true };
export const CARRY = { scout: [32, 36], soldier: [20, 32], pyro: [200, 32], demoman: [16, 24], heavy: [200, 32], engineer: [32, 200], medic: [150, 150], sniper: [25, 75], spy: [20, 24] };
const PACK = { small: 0.2, medium: 0.5, full: 1 }; // tf_powerup.cpp PackRatios
const remap = (x, a, b, c, d) => c + (d - c) * Math.min(1, Math.max(0, (x - a) / (b - a)));

/** what a player of one class carries; it stays while weapons change */
export class Ammo {
  constructor(cls, endless = () => false) { this.cls = cls; this.endless = endless; this.fill(); }
  /** a spawn or a resupply locker: everything, the clips as well */
  fill() { const [p, s] = CARRY[this.cls] || [0, 0]; this.max = { primary: p, secondary: s }; this.primary = p; this.secondary = s; this.clips = {}; for (const [k, g] of Object.entries(GUNS[this.cls] || {})) this.clips[k] = g.clip; }
  /** an ammo box; false: nothing was missing, and the box stays */
  take(size) { let got = false; for (const k of ['primary', 'secondary']) { const n = Math.min(this.max[k], this[k] + Math.ceil(this.max[k] * PACK[size])); if (n > this[k]) { this[k] = n; got = true; } } return got; }
  use(pool, n) { if (!this.endless()) this[pool] = Math.max(0, this[pool] - n); }
}

/**
 * One gun in hand. host: { play(motion) -> its length, sound(name), loop(name or null), shoot({ dirs: [[x, y]...] to the right and up, damage, range }),
 * flame(what: 'fire', 'pilot' or null), burn(): one more flame, blast(), blocked(), under(): for the flamethrower;
 * launch(what, damage, speed), detonate(), punch(degrees), zoom(on), jumping() }. Motions: fire, pull, reload, reload_start, reload_loop, reload_end, idle, spool_up, spool_idle, spool_down.
 */
export class Gun {
  constructor(spec, key, ammo, host, random = Math.random) {
    Object.assign(this, { spec, key, ammo, host, random }); this.next = this.next2 = this.idle = this.prior = 0; this.lastFire = -10; this.mode = 'start'; this.reloading = false;
    this.state = 'idle'; this.emptyAt = 0; this.dried = false; this.spun = -1; this.firing = -1; this.charge = 0; this.zoomed = false; this.unzoomAt = this.rezoomAt = -1; this.rezoom = false; this.rang = false; this.slowing = this.now = 0; this.held = 0; this.denied = 0;
  }
  get clip() { return this.ammo.clips[this.key]; } set clip(n) { this.ammo.clips[this.key] = n; }
  get left() { return this.ammo[this.spec.pool]; }
  /** aiming slows one down (TeamFortress_CalculateMaxSpeed); 0: it does not */
  get slow() { return this.spec.kind === 'minigun' ? (this.state !== 'idle' ? 110 : 0) : this.zoomed ? 80 : 0; }
  /** no jumping with a spinning minigun (the user's word: not in the public code) */
  get heavy() { return this.spec.kind === 'minigun' && this.state !== 'idle'; }
  /** a spinning minigun is not put away */
  get stuck() { return this.spec.kind === 'minigun' && (this.state !== 'idle' || this.now < this.slowing); }
  /** drawn: ready at `ready` */
  draw(now, ready, len) { this.next = Math.max(this.next, ready); this.next2 = Math.max(this.next2, ready); this.idle = now + len; this.mode = 'start'; this.reloading = false; this.dried = false; this.held = 0; }
  holster() { this.held = 0; this.mode = 'start'; this.reloading = false; this.state = 'idle'; this.spun = this.firing = -1; this.zoomOut(); this.host.loop(null); if (this.spec.kind === 'flame') { this.min = 0; this.light(null); } }
  /** b: { attack, attack2, reload } held */
  tick(now, b) {
    this.now = now;
    if (this.spec.kind === 'rifle') this.rifle(now, b); else if (this.spec.kind === 'flame') this.flames(now, b); else if (this.spec.kind === 'minigun') this.minigun(now, b); else this.plain(now, b);
  }
  // ---------------------------------------------------------------- guns with clips (CTFWeaponBase::ItemPostFrame, ItemBusyFrame)
  plain(now, b) {
    const g = this.spec; let reload = b.reload; if (g.kind === 'sticky' && b.attack2) this.press(now);
    // a trigger pulled while reloading ends that, but not before the gun would have been ready anyway
    if (now < this.next && b.attack && this.clip > 0 && (this.mode !== 'start' || (this.reloading && now >= this.prior))) { this.mode = 'start'; this.reloading = false; this.next = Math.max(now, this.prior); this.idle = this.next; }
    if (!b.attack && !b.attack2 && this.clip < g.clip && this.left > 0) reload = true; // cl_autoreload
    if (now < this.next) return;
    if (this.reloading) { const n = Math.min(g.clip - this.clip, this.left); this.clip += n; this.ammo.use(g.pool, n); this.reloading = false; this.next = now; }
    let shotNow = false;
    if (b.attack) { if (this.clip > 0) { this.mode = 'start'; if (g.kind === 'sticky') this.hold(now); else this.shoot(now); shotNow = true; } else this.dry(now); }
    if (this.held && !b.attack) { this.throw(now); shotNow = true; }
    if (reload && !shotNow && !this.reloading) this.load(now);
    if (g.singly && now >= this.idle && ((this.clip === 0 && this.left > 0) || this.mode !== 'start')) this.load(now);
    if (!b.attack && !this.reloading && this.mode === 'start' && now >= this.idle) this.idle = now + this.host.play('idle');
  }
  load(now) {
    const g = this.spec; if (this.mode === 'start' && (this.left <= 0 || this.clip >= g.clip)) return;
    const timer = (t) => { this.prior = this.next; this.next = Math.max(this.next, now + t); this.idle = now + t; };
    if (!g.singly) { timer(this.host.play('reload') - 0.2); this.reloading = true; return; } // done a little before the motion is
    if (now < this.next) return;
    if (this.mode === 'start') { timer(this.host.play('reload_start')); this.mode = 'shell'; return; }
    if (now < this.idle) return;
    if (this.mode === 'shell') { { const t = this.host.play('reload_loop'); timer(g.shell || t); if (g.load) this.host.sound(g.load); } this.mode = 'in'; }
    else if (this.mode === 'in') { if (this.left > 0 && this.clip < g.clip) { this.clip++; this.ammo.use(g.pool, 1); } this.mode = this.clip >= g.clip || this.left <= 0 ? 'end' : 'shell'; }
    else { this.idle = now + this.host.play('reload_end'); this.mode = 'start'; }
  }
  // the stickybomb launcher: held up to four seconds it throws further (CTFPipebombLauncher)
  hold(now) { if (!this.held) { this.held = now; this.host.play('pull'); this.host.sound('weapon_stickybomblauncher.chargeup'); } else if (now - this.held >= 4) this.throw(now); }
  throw(now) { const t = now - this.held; this.held = 0; this.shoot(now, this.spec.damage, 0, remap(t, 0, 4, 900, 2400)); this.denied = now; }
  press(now) { const r = this.host.detonate(); if (r === 'done') this.host.sound('weapon_stickybomblauncher.modeswitch'); else if (r === 'early' && this.denied <= now) { this.denied = now + 1; this.host.sound('player.usedeny'); } }
  dry(now) { if (this.dried) { if (this.left > 0) this.load(now); return; } if (now >= this.emptyAt) { if (this.spec.dry) this.host.sound(this.spec.dry); this.emptyAt = now + 0.5; } this.dried = true; }
  // ---------------------------------------------------------------- a shot (CTFWeaponBaseGun::PrimaryAttack, FX_FireBullets)
  shoot(now, damage = this.spec.damage, spread = this.spec.spread, speed = 0) {
    const g = this.spec, since = now - this.lastFire, dirs = [], r = () => this.random() - 0.5;
    // the first pellet goes where one aims after a rest: a quarter of a second for shotguns, a second and a quarter for the others
    for (let i = 0; i < (g.pellets || 0); i++) dirs.push(i === 0 && since > (g.pellets > 1 ? 0.25 : 1.25) ? [0, 0] : [(r() + r()) * spread, (r() + r()) * spread]);
    if (g.fire) this.host.sound(g.fire);
    if (g.launch) this.host.launch(g.launch, damage, speed, !!g.middle); else this.host.shoot({ dirs, damage, range: g.range });
    if (g.clip > 0) this.clip--; else this.ammo.use(g.pool, 1);
    this.lastFire = now; this.dried = false; if (this.host.fired) this.host.fired();
    if (g.punch) this.host.punch(-(g.punch - 1 + Math.floor(this.random() * 3))); // up by one less to one more than the script says
    const len = this.host.play('fire'); this.next = now + g.delay; this.idle = now + len; return len;
  }
  // ---------------------------------------------------------------- the minigun
  set(state) { this.state = state; this.host.loop({ start: 'weapon_minigun.windup', fire: 'weapon_minigun.fire', spin: 'weapon_minigun.spin', dry: 'weapon_minigun.clipempty', idle: 'weapon_minigun.winddown' }[state]); }
  minigun(now, b) {
    const want = b.attack ? 'fire' : b.attack2 ? 'spin' : null;
    if (!want) {
      if (now < this.idle) return;
      if (this.state !== 'idle') { this.slowing = now + this.host.play('spool_down'); this.set('idle'); this.spun = this.firing = -1; this.idle = now + 2; } else this.idle = now + this.host.play('idle');
      return;
    }
    if (now < this.next) return;
    if (this.state === 'idle') { this.host.play('spool_up'); this.set('start'); this.spun = now; this.firing = -1; this.next = this.idle = now + 0.75; return; }
    if (this.state === 'start') { this.set(want); if (want === 'spin') this.host.play('spool_idle'); this.next = this.idle = now + 0.1; return; }
    if (want === 'spin') { this.firing = -1; if (this.state !== 'spin') { this.set('spin'); this.host.play('spool_idle'); this.next = now + 0.1; } this.idle = now + 0.1; return; }
    if (this.left <= 0) { this.firing = -1; if (this.state !== 'dry') { this.set('dry'); this.host.play('spool_idle'); } this.idle = now + 0.1; return; }
    if (this.state !== 'fire') { this.set('fire'); return; }
    if (this.firing < 0) this.firing = now;
    // less sure and weaker in its first second of spinning
    const t = Math.max(now - this.spun - 0.75, now - this.firing), g = this.spec;
    this.shoot(now, t < 1 ? g.damage * remap(t, 0.2, 1, 0.5, 1) : g.damage, t < 1 ? g.spread * remap(t, 0, 1, 1.5, 1) : g.spread); this.idle = now + 0.2;
  }
  // ---------------------------------------------------------------- the flamethrower (CTFFlameThrower::ItemPostFrame, PrimaryAttack, SecondaryAttack, FireAirBlast)
  light(what) { if (what !== (this.lit || null)) { this.lit = what; this.host.flame(what); } }
  flames(now, b) {
    const g = this.spec; let attack = b.attack, blown = false;
    if (this.state === 'blast' && now >= this.calm) this.state = 'idle'; // the server's word, 0.05 s after
    if (b.attack2 && now >= this.next2 - 1e-6 && !this.host.under() && this.left >= g.blast) { // compressed air
      blown = true; this.light(null); this.state = 'blast'; this.min = 0; this.idle = now + this.host.play('alt_fire'); this.next2 = now + 0.75; this.next = now + 1; this.calm = now + 0.05;
      this.ammo.use(g.pool, g.blast); this.host.blast(); this.host.sound('weapon_flamethrower.airburstattack');
    }
    if (this.both && attack && !b.attack2) attack = false; this.both = b.attack && b.attack2; // no air again and again while the trigger is held
    const forced = this.min > 0 && now < this.min; // a tap burns for a fifth of a second
    if (!blown) {
      if ((attack || forced) && this.left > 0) this.burn(now); else if (this.state === 'start' || this.state === 'fire') this.douse(now);
    }
    if (this.state === 'idle') this.light(this.left > 0 ? 'pilot' : null);
    if (!attack && !b.attack2 && !forced && now >= this.idle) this.idle = now + this.host.play('idle');
  }
  douse(now) { this.state = 'idle'; this.min = 0; this.idle = now; }
  burn(now) {
    const g = this.spec; if (now < this.next - 1e-6) return;
    if (this.host.blocked()) { if (this.state !== 'idle') this.douse(now); return; } // the muzzle is in a wall
    if (this.state === 'idle') { this.host.play('fire'); this.state = 'start'; this.calm = now + 0.16; if (!this.min) this.min = now + 0.2; } else if (this.state === 'start' && now > this.calm) this.state = 'fire';
    this.light('fire'); if (!this.host.under()) this.host.burn();
    this.rest = (this.rest || 0) + g.perSecond * g.delay; const n = Math.floor(this.rest); if (n > 0) { this.ammo.use(g.pool, n); this.rest = Math.floor((this.rest - n) * 100 + 1e-6) / 100; }
    this.next = now + g.delay; this.idle = now + g.delay;
  }
  // ---------------------------------------------------------------- the sniper rifle
  zoomIn() { if (this.left <= 0) return; this.zoomed = true; this.host.zoom(true); }
  zoomOut() { if (this.zoomed) this.host.zoom(false); this.zoomed = false; this.unzoomAt = this.rezoomAt = -1; this.rezoom = false; this.charge = 0; this.rang = false; }
  rifle(now, b) {
    if (this.unzoomAt > 0 && now > this.unzoomAt) { const again = this.rezoom; this.zoomOut(); if (again) this.rezoomAt = now + 0.9; }
    if (this.rezoomAt > 0 && now > this.rezoomAt) { this.zoomIn(); this.rezoomAt = -1; }
    const up = this.host.jumping();
    if (b.attack2 && now >= this.next2) {
      if (this.rezoomAt > 0 || this.unzoomAt > 0) { this.next2 = this.rezoomAt + 0.3; this.rezoomAt = -1; }
      else if (!up || this.zoomed) { if (this.zoomed) this.zoomOut(); else this.zoomIn(); this.next = Math.max(this.next, now + 0.1); this.next2 = now + 0.3; }
    }
    if (up) { if (this.zoomed) this.zoomOut(); this.charge = 0; this.rezoom = false; this.rezoomAt = -1; }
    else if (now >= this.next2) {
      if (this.zoomed && !this.rezoom) { this.charge = Math.min(150, this.charge + 50 * TICK); if (this.charge >= 150 && !this.rang) { this.rang = true; this.host.sound('tfplayer.recharged'); } }
      else this.charge = Math.max(0, this.charge - 75 * TICK);
    }
    if (b.attack) {
      if (this.left <= 0) this.dry(now);
      else if (now >= this.next) {
        const len = this.shoot(now, Math.max(50, this.charge));
        if (this.zoomed) { this.unzoomAt = now + 0.5; this.rezoom = this.left > 0; } else this.next2 = now + len; // the bolt first
        this.charge = 0;
      }
    } else if (!b.attack2 && now >= this.idle) this.idle = now + this.host.play('idle');
  }
}
