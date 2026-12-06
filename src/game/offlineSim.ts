import {
  ActorObstacle,
  getMapDefinition,
  raycastArenaBoxes,
  resolvePlayerCollisions,
  resolvePlayerMovementStep,
} from './mapData';
import {
  BotDifficulty,
  GunWeaponId,
  KillFeedEvent,
  LoadoutConfig,
  MapId,
  MatchStatePayload,
  OperatorSkin,
  PlayerSnapshot,
  StanceState,
  TeamId,
  Vec3,
  WeaponId,
} from './types';
import { ALL_GUN_IDS, CODM_MOVEMENT, WEAPONS } from './weapons';

interface OfflineBot extends PlayerSnapshot {
  lastShotAt: number;
  lastDamagedAt: number;
  respawnAt: number;
  waypoint: Vec3;
  strafeDir: number;
  nextDecisionAt: number;
  nextSlideAt: number;
  nextJumpAt: number;
}

export interface OfflineCallbacks {
  onShotVisual: (shooterId: string, weaponId: WeaponId, origin: Vec3, hitPoint: Vec3, hitNormal?: Vec3) => void;
  onHitConfirm: (damage: number, headshot: boolean, killed: boolean) => void;
  onPlayerDamaged: (attackerX: number, attackerZ: number, damage: number, healthRemaining: number) => void;
  onKillEvent: (event: KillFeedEvent) => void;
  onLocalRespawn: (spawn: Vec3, yaw: number) => void;
}

function getEyeHeight(stance: StanceState): number {
  switch (stance) {
    case 'crouch':
      return CODM_MOVEMENT.EYE_CROUCH;
    case 'slide':
      return CODM_MOVEMENT.EYE_SLIDE;
    case 'prone':
      return CODM_MOVEMENT.EYE_PRONE;
    default:
      return CODM_MOVEMENT.EYE_STAND;
  }
}

function getBodyHeight(stance: StanceState): number {
  switch (stance) {
    case 'crouch':
      return CODM_MOVEMENT.BODY_HEIGHT_CROUCH;
    case 'slide':
      return CODM_MOVEMENT.BODY_HEIGHT_SLIDE;
    case 'prone':
      return CODM_MOVEMENT.BODY_HEIGHT_PRONE;
    default:
      return CODM_MOVEMENT.BODY_HEIGHT_STAND;
  }
}

export class OfflineSkirmishSim {
  public botCount: number;
  public difficulty: BotDifficulty;
  public mapId: MapId;
  public scoreLimit: number;
  public timeRemainingSec = 300;
  public blueScore = 0;
  public redScore = 0;
  public status: 'active' | 'ended' = 'active';
  public winnerTeam: TeamId | 'draw' | null = null;
  public localPlayer: OfflineBot;
  public bots: OfflineBot[] = [];
  private callbacks: OfflineCallbacks;

  constructor(
    playerName: string,
    loadout: LoadoutConfig,
    botCount: number,
    difficulty: BotDifficulty,
    scoreLimit: number,
    callbacks: OfflineCallbacks,
    mapId: MapId = 'killhouse',
    localSkin?: OperatorSkin,
  ) {
    this.botCount = Math.max(1, Math.min(10, botCount));
    this.difficulty = difficulty;
    this.mapId = mapId;
    this.scoreLimit = scoreLimit;
    this.callbacks = callbacks;

    const mapDef = getMapDefinition(this.mapId);
    const blueSpawns = mapDef.spawns.filter((s) => s.team === 'blue');
    const startSpawn = blueSpawns[0] || mapDef.spawns[0];

    this.localPlayer = {
      id: 'local_player',
      name: playerName || 'Operator',
      team: 'blue',
      isBot: false,
      x: startSpawn.x,
      y: startSpawn.y,
      z: startSpawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: startSpawn.yaw,
      pitch: 0,
      stance: 'stand',
      weaponId: loadout.primary,
      skin: localSkin,
      isAds: false,
      isFiring: false,
      health: 100,
      maxHealth: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      lastShotAt: 0,
      lastDamagedAt: 0,
      respawnAt: 0,
      waypoint: { x: 0, y: 0, z: 0 },
      strafeDir: 1,
      nextDecisionAt: 0,
      nextSlideAt: 0,
      nextJumpAt: 0,
    };

    this.spawnBots();
  }

  private randomWaypoint(): Vec3 {
    const mapDef = getMapDefinition(this.mapId);
    const maxW = Math.max(6, mapDef.halfWidth - 3.5);
    const maxL = Math.max(6, mapDef.halfLength - 3.5);
    return {
      x: (Math.random() * 2 - 1) * maxW,
      y: 0,
      z: (Math.random() * 2 - 1) * maxL,
    };
  }

  private spawnBots() {
    this.bots = [];
    const botNames = [
      'Bot-Alpha',
      'Bot-Bravo',
      'Bot-Charlie',
      'Bot-Delta',
      'Bot-Echo',
      'Bot-Foxtrot',
      'Bot-Ghost',
      'Bot-Zealot',
      'Bot-Spectre',
      'Bot-Vanguard',
    ];
    const primaries: GunWeaponId[] = ALL_GUN_IDS;
    const mapDef = getMapDefinition(this.mapId);
    const redSpawns = mapDef.spawns.filter((s) => s.team === 'red');

    for (let i = 0; i < this.botCount; i++) {
      const sp = redSpawns[i % redSpawns.length] || mapDef.spawns[mapDef.spawns.length - 1];
      const jitterX = (Math.random() - 0.5) * 2.2;
      const startPos = resolvePlayerCollisions(
        { x: sp.x + jitterX, y: sp.y, z: sp.z },
        CODM_MOVEMENT.PLAYER_RADIUS,
        CODM_MOVEMENT.BODY_HEIGHT_STAND,
        this.mapId,
      );
      this.bots.push({
        id: `bot_${i}`,
        name: botNames[i % botNames.length],
        team: 'red',
        isBot: true,
        x: startPos.x,
        y: startPos.y,
        z: startPos.z,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: sp.yaw,
        pitch: 0,
        stance: 'stand',
        weaponId: primaries[i % primaries.length],
        isAds: false,
        isFiring: false,
        health: 100,
        maxHealth: 100,
        alive: true,
        kills: 0,
        deaths: 0,
        assists: 0,
        score: 0,
        lastShotAt: 0,
        lastDamagedAt: 0,
        respawnAt: 0,
        waypoint: this.randomWaypoint(),
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        nextDecisionAt: 0,
        nextSlideAt: 0,
        nextJumpAt: 0,
      });
    }
  }

  private pickSpawn(team: TeamId): { x: number; y: number; z: number; yaw: number } {
    const mapDef = getMapDefinition(this.mapId);
    const candidates = mapDef.spawns.filter((s) => s.team === team);
    const all = [this.localPlayer, ...this.bots].filter((p) => p.alive);
    let best = candidates[0] || mapDef.spawns[0];
    let bestMinDist = -1;

    for (const sp of candidates) {
      let minD = Infinity;
      for (const other of all) {
        if (other.team === team) continue;
        const d = Math.hypot(other.x - sp.x, other.z - sp.z);
        if (d < minD) minD = d;
      }
      const jitter = Math.random() * 4;
      if (minD + jitter > bestMinDist) {
        bestMinDist = minD + jitter;
        best = sp;
      }
    }
    return { x: best.x, y: best.y, z: best.z, yaw: best.yaw };
  }

  public syncLocalPlayer(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    yaw: number,
    pitch: number,
    stance: StanceState,
    weaponId: WeaponId,
    isAds: boolean,
    isFiring: boolean,
  ) {
    this.localPlayer.x = x;
    this.localPlayer.y = y;
    this.localPlayer.z = z;
    this.localPlayer.vx = vx;
    this.localPlayer.vy = vy;
    this.localPlayer.vz = vz;
    this.localPlayer.yaw = yaw;
    this.localPlayer.pitch = pitch;
    this.localPlayer.stance = stance;
    this.localPlayer.weaponId = weaponId;
    this.localPlayer.isAds = isAds;
    this.localPlayer.isFiring = isFiring;
  }

  public fireShot(shooter: OfflineBot, origin: Vec3, rawDir: Vec3, weaponId: WeaponId, isAdsOverride?: boolean) {
    if (!shooter.alive || this.status !== 'active') return;
    const spec = WEAPONS[weaponId];
    if (!spec) return;

    const isAds = isAdsOverride ?? shooter.isAds;
    const len = Math.hypot(rawDir.x, rawDir.y, rawDir.z) || 1;
    const baseDir: Vec3 = { x: rawDir.x / len, y: rawDir.y / len, z: rawDir.z / len };
    const pellets = spec.pellets || 1;
    const dmgByTarget = new Map<string, { target: OfflineBot; dmg: number; headshot: boolean }>();
    let primaryImpact: Vec3 | null = null;

    for (let p = 0; p < pellets; p++) {
      const spread =
        pellets > 1
          ? isAds
            ? (spec.pelletSpreadAds ?? 0.036)
            : (spec.pelletSpreadHip ?? 0.055)
          : 0;
      const dx = baseDir.x + (Math.random() - 0.5) * spread;
      const dy = baseDir.y + (Math.random() - 0.5) * spread;
      const dz = baseDir.z + (Math.random() - 0.5) * spread;
      const dLen = Math.hypot(dx, dy, dz) || 1;
      const dir: Vec3 = { x: dx / dLen, y: dy / dLen, z: dz / dLen };

      const wallHit = raycastArenaBoxes(origin, dir, spec.rangeMeters, this.mapId);
      let bestDist = wallHit ? wallHit.dist : spec.rangeMeters;
      let bestTarget: OfflineBot | null = null;
      let bestHeadshot = false;
      let bestUpperChest = false;

      const combatants = [this.localPlayer, ...this.bots];
      for (const candidate of combatants) {
        if (candidate.id === shooter.id || !candidate.alive || candidate.team === shooter.team) continue;

        const h = getBodyHeight(candidate.stance);
        const r = candidate.stance === 'prone' ? 0.56 : 0.44;
        const horizLenSq = dir.x * dir.x + dir.z * dir.z;
        const tClosest =
          horizLenSq > 1e-8
            ? ((candidate.x - origin.x) * dir.x + (candidate.z - origin.z) * dir.z) / horizLenSq
            : 0;

        if (tClosest < 0.1 || tClosest >= bestDist) continue;
        const hx = origin.x + dir.x * tClosest;
        const hy = origin.y + dir.y * tClosest;
        const hz = origin.z + dir.z * tClosest;

        if (Math.hypot(hx - candidate.x, hz - candidate.z) <= r && hy >= candidate.y - 0.05 && hy <= candidate.y + h + 0.12) {
          bestDist = tClosest;
          bestTarget = candidate;
          bestHeadshot = hy >= candidate.y + h * 0.78;
          bestUpperChest = !bestHeadshot && hy >= candidate.y + h * 0.52;
        }
      }

      const hitPoint: Vec3 = {
        x: origin.x + dir.x * bestDist,
        y: origin.y + dir.y * bestDist,
        z: origin.z + dir.z * bestDist,
      };
      if (p === 0) primaryImpact = hitPoint;

      if (p === 0 || p % 2 === 0) {
        this.callbacks.onShotVisual(shooter.id, weaponId, origin, hitPoint, bestTarget ? undefined : wallHit?.normal);
      }

      if (bestTarget) {
        const falloff =
          spec.isMelee || spec.category === 'Sniper'
            ? 1
            : Math.max(0.45, 1 - Math.max(0, bestDist - 9) / (spec.rangeMeters * 1.1));
        const baseDmg = bestHeadshot
          ? spec.damageHead
          : bestUpperChest
            ? (spec.damageChest ?? spec.damageBody)
            : spec.damageBody;
        const dmg = Math.round(baseDmg * falloff);
        const prev = dmgByTarget.get(bestTarget.id);
        if (prev) {
          prev.dmg += dmg;
          prev.headshot = prev.headshot || bestHeadshot;
        } else {
          dmgByTarget.set(bestTarget.id, { target: bestTarget, dmg, headshot: bestHeadshot });
        }
      }
    }

    if (spec.explosiveRadius && spec.explosiveDamage && primaryImpact) {
      const combatants = [this.localPlayer, ...this.bots];
      for (const candidate of combatants) {
        if (candidate.id === shooter.id || !candidate.alive || candidate.team === shooter.team) continue;
        const d = Math.hypot(
          candidate.x - primaryImpact.x,
          candidate.y + 0.85 - primaryImpact.y,
          candidate.z - primaryImpact.z,
        );
        if (d <= spec.explosiveRadius) {
          const splashDmg = Math.max(8, Math.round(spec.explosiveDamage * (1 - d / (spec.explosiveRadius * 1.15))));
          const prev = dmgByTarget.get(candidate.id);
          if (prev) {
            prev.dmg += splashDmg;
          } else {
            dmgByTarget.set(candidate.id, { target: candidate, dmg: splashDmg, headshot: false });
          }
        }
      }
    }

    const now = performance.now();
    for (const { target, dmg, headshot } of dmgByTarget.values()) {
      if (!target.alive) continue;
      // Bots deal 7 damage per hit -> 14 hits leave 2 HP, 15th hit eliminates a 100 HP player
      const effectiveDmg = shooter.isBot && !target.isBot ? Math.min(7, dmg) : dmg;
      target.health = Math.max(0, target.health - effectiveDmg);
      target.lastDamagedAt = now;
      const killed = target.health <= 0;

      if (shooter.id === 'local_player') {
        this.callbacks.onHitConfirm(effectiveDmg, headshot, killed);
      }
      if (target.id === 'local_player') {
        this.callbacks.onPlayerDamaged(shooter.x, shooter.z, effectiveDmg, target.health);
      }

      if (killed) {
        target.alive = false;
        target.deaths += 1;
        target.respawnAt = now + 2000;
        shooter.kills += 1;
        shooter.score += headshot ? 125 : 100;

        if (shooter.team === 'blue') this.blueScore += 1;
        else this.redScore += 1;

        this.callbacks.onKillEvent({
          id: `kill_${now}_${Math.random().toString(36).slice(2, 6)}`,
          killerId: shooter.id,
          killerName: shooter.name,
          killerTeam: shooter.team,
          victimId: target.id,
          victimName: target.name,
          victimTeam: target.team,
          weaponId,
          headshot,
          timestamp: Date.now(),
          victimPos: { x: target.x, y: target.y, z: target.z },
        });

        if (this.blueScore >= this.scoreLimit || this.redScore >= this.scoreLimit) {
          this.status = 'ended';
          this.winnerTeam = this.blueScore >= this.scoreLimit ? 'blue' : 'red';
        }
      }
    }
  }

  public update(dt: number) {
    if (this.status !== 'active') return;

    const now = performance.now();
    this.timeRemainingSec -= dt;
    if (this.timeRemainingSec <= 0) {
      this.timeRemainingSec = 0;
      this.status = 'ended';
      this.winnerTeam = this.blueScore > this.redScore ? 'blue' : this.redScore > this.blueScore ? 'red' : 'draw';
      return;
    }

    if (!this.localPlayer.alive && now >= this.localPlayer.respawnAt) {
      const sp = this.pickSpawn('blue');
      this.localPlayer.x = sp.x;
      this.localPlayer.y = sp.y;
      this.localPlayer.z = sp.z;
      this.localPlayer.health = 100;
      this.localPlayer.alive = true;
      this.localPlayer.lastDamagedAt = now;
      this.callbacks.onLocalRespawn({ x: sp.x, y: sp.y, z: sp.z }, sp.yaw);
    } else if (this.localPlayer.alive && this.localPlayer.health < 100 && now - this.localPlayer.lastDamagedAt >= 2000) {
      // Slow HP recovery after 2 seconds without taking damage
      this.localPlayer.health = Math.min(100, this.localPlayer.health + 8 * dt);
    }

    // Bot accuracy is chance-based so players can evade and bots don't land every shot
    const diffBaseHitChance = this.difficulty === 'pro' ? 0.42 : this.difficulty === 'veteran' ? 0.30 : 0.20;
    const diffSpread = this.difficulty === 'pro' ? 0.095 : this.difficulty === 'veteran' ? 0.14 : 0.20;
    const diffFireMul = this.difficulty === 'pro' ? 1.45 : this.difficulty === 'veteran' ? 1.95 : 2.6;

    for (const bot of this.bots) {
      if (!bot.alive) {
        if (now >= bot.respawnAt) {
          const sp = this.pickSpawn('red');
          bot.x = sp.x;
          bot.y = sp.y;
          bot.z = sp.z;
          bot.yaw = sp.yaw;
          bot.health = 100;
          bot.alive = true;
          bot.lastDamagedAt = now;
          bot.stance = 'stand';
        }
        continue;
      }

      if (bot.health < 100 && now - bot.lastDamagedAt >= 2000) {
        bot.health = Math.min(100, bot.health + 8 * dt);
      }

      const botEye: Vec3 = { x: bot.x, y: bot.y + CODM_MOVEMENT.EYE_STAND, z: bot.z };
      const target = this.localPlayer.alive ? this.localPlayer : null;
      let targetDist = Infinity;
      let hasLos = false;

      if (target) {
        const targetCenter: Vec3 = { x: target.x, y: target.y + getEyeHeight(target.stance) * 0.85, z: target.z };
        const dx = targetCenter.x - botEye.x;
        const dy = targetCenter.y - botEye.y;
        const dz = targetCenter.z - botEye.z;
        targetDist = Math.hypot(dx, dy, dz) || 0.01;
        const wall = raycastArenaBoxes(
          botEye,
          { x: dx / targetDist, y: dy / targetDist, z: dz / targetDist },
          targetDist,
          this.mapId,
        );
        hasLos = !wall || wall.dist >= targetDist - 0.35;
      }

      if (now > bot.nextDecisionAt) {
        bot.nextDecisionAt = now + 950 + Math.random() * 1300;
        bot.strafeDir = Math.random() > 0.5 ? 1 : -1;
        if (!hasLos) {
          bot.waypoint = this.randomWaypoint();
        }
      }

      if (target && hasLos && targetDist < 38) {
        const dx = target.x - bot.x;
        const dz = target.z - bot.z;
        bot.yaw = Math.atan2(-dx, -dz);
        const targetEyeY = target.y + getEyeHeight(target.stance) * 0.82;
        bot.pitch = Math.atan2(targetEyeY - botEye.y, Math.max(0.5, Math.hypot(dx, dz)));

        bot.isAds = targetDist > 8;
        bot.stance = bot.isAds ? 'stand' : 'sprint';

        const rightX = Math.cos(bot.yaw);
        const rightZ = -Math.sin(bot.yaw);
        const fwdX = -Math.sin(bot.yaw);
        const fwdZ = -Math.cos(bot.yaw);

        const approach = targetDist > 14 ? 0.5 : targetDist < 6 ? -0.45 : 0;
        const mx = rightX * bot.strafeDir * 0.88 + fwdX * approach;
        const mz = rightZ * bot.strafeDir * 0.88 + fwdZ * approach;
        const mag = Math.hypot(mx, mz) || 1;
        const spd = bot.isAds ? CODM_MOVEMENT.ADS_SPEED : CODM_MOVEMENT.WALK_SPEED;
        bot.vx = (mx / mag) * spd;
        bot.vz = (mz / mag) * spd;

        const spec = WEAPONS[bot.weaponId];
        const interval = (60_000 / spec.rpm) * diffFireMul;
        if (now - bot.lastShotAt > interval) {
          bot.lastShotAt = now;
          bot.isFiring = true;
          const hitChance = Math.max(0.12, diffBaseHitChance - targetDist * 0.004);
          const landsOnTarget = Math.random() < hitChance;
          const missSignX = Math.random() > 0.5 ? 1 : -1;
          const missSignY = Math.random() > 0.5 ? 1 : -1;
          const missDeflectX = landsOnTarget ? 0 : missSignX * (0.16 + Math.random() * 0.10);
          const missDeflectY = landsOnTarget ? 0 : missSignY * (0.06 + Math.random() * 0.08);
          const aimDir: Vec3 = {
            x: -Math.sin(bot.yaw) * Math.cos(bot.pitch) + (Math.random() - 0.5) * diffSpread + missDeflectX,
            y: Math.sin(bot.pitch) + (Math.random() - 0.5) * diffSpread * 0.8 + missDeflectY,
            z: -Math.cos(bot.yaw) * Math.cos(bot.pitch) + (Math.random() - 0.5) * diffSpread + missDeflectX * 0.5,
          };
          this.fireShot(bot, botEye, aimDir, bot.weaponId);
        }
      } else {
        bot.isAds = false;
        bot.isFiring = false;
        const goal = target ? { x: target.x, z: target.z } : bot.waypoint;
        const dx = goal.x - bot.x;
        const dz = goal.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        bot.yaw = Math.atan2(-dx, -dz);
        bot.pitch = 0;

        let spd = CODM_MOVEMENT.SPRINT_SPEED * 0.92;
        if (now > bot.nextSlideAt && dist > 11 && Math.random() < 0.03) {
          bot.nextSlideAt = now + 3000;
        }
        if (now < bot.nextSlideAt - 2450) {
          bot.stance = 'slide';
          spd = CODM_MOVEMENT.SLIDE_INITIAL_SPEED * 0.86;
        } else {
          bot.stance = 'sprint';
        }

        bot.vx = (dx / dist) * spd;
        bot.vz = (dz / dist) * spd;
      }

      const otherActors: ActorObstacle[] = [this.localPlayer, ...this.bots]
        .filter((other) => other.id !== bot.id && other.alive)
        .map((other) => ({
          id: other.id,
          x: other.x,
          y: other.y,
          z: other.z,
          radius: CODM_MOVEMENT.PLAYER_RADIUS,
          height: getBodyHeight(other.stance),
        }));

      let grounded = bot.y <= 0.02 && bot.vy <= 0.05;
      if (target && hasLos && targetDist < 16 && grounded && now > bot.nextJumpAt && Math.random() < 0.015) {
        bot.vy = CODM_MOVEMENT.JUMP_VELOCITY * 0.92;
        bot.nextJumpAt = now + 2600 + Math.random() * 2000;
        grounded = false;
      }

      bot.vy -= CODM_MOVEMENT.GRAVITY * dt;
      const resolved = resolvePlayerMovementStep(
        { x: bot.x, y: bot.y, z: bot.z },
        { x: bot.x + bot.vx * dt, y: bot.y + bot.vy * dt, z: bot.z + bot.vz * dt },
        bot.vy,
        CODM_MOVEMENT.PLAYER_RADIUS,
        getBodyHeight(bot.stance),
        this.mapId,
        otherActors,
      );
      bot.x = resolved.x;
      bot.y = resolved.y;
      bot.z = resolved.z;
      if (resolved.hitCeiling && bot.vy > 0) {
        bot.vy = 0;
      } else if (resolved.grounded && bot.vy <= 0) {
        bot.vy = 0;
      }
      if (!resolved.grounded) {
        bot.stance = 'air';
      }
    }
  }

  public getSnapshot(): MatchStatePayload {
    return {
      roomCode: 'OFFLINE',
      roomName: `${getMapDefinition(this.mapId).name} (${this.botCount} Bots)`,
      mapId: this.mapId,
      mode: 'offline_tdm',
      scoreLimit: this.scoreLimit,
      timeRemainingSec: Math.ceil(this.timeRemainingSec),
      blueScore: this.blueScore,
      redScore: this.redScore,
      status: this.status,
      winnerTeam: this.winnerTeam,
      players: [this.localPlayer, ...this.bots],
    };
  }
}

