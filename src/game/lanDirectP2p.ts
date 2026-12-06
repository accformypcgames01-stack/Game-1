import {
  type ActorObstacle,
  getMapDefinition,
  raycastArenaBoxes,
  resolvePlayerCollisions,
  resolvePlayerMovementStep,
} from './mapData';
import {
  ClientToServerMessage,
  GunWeaponId,
  KillFeedEvent,
  LoadoutConfig,
  MapId,
  MatchStatePayload,
  OperatorSkin,
  PlayerSnapshot,
  ServerToClientMessage,
  StanceState,
  TeamId,
  Vec3,
  WeaponId,
} from './types';
import { ALL_GUN_IDS, CODM_MOVEMENT, DEFAULT_ELIMINATION_EFFECTS, WEAPONS } from './weapons';

interface LanPeerPlayer extends PlayerSnapshot {
  isHostPlayer?: boolean;
  loadout: LoadoutConfig;
  lastShotAt: number;
  lastDamagedAt: number;
  respawnAt: number;
  lastSpawnAt: number;
  botTargetWay?: Vec3;
  botStrafeDir?: number;
  botNextDecisionAt?: number;
  botNextSlideAt?: number;
  botNextJumpAt?: number;
}

interface LanSignalPayload {
  v: 1;
  t: 'offer' | 'answer';
  sdp: string;
  cands: RTCIceCandidateInit[];
  hostName?: string;
  mapId?: MapId;
  scoreLimit?: number;
  fillBots?: boolean;
  guestName?: string;
}

function encodeSignalToken(payload: LanSignalPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `CWLAN1:${btoa(bin)}`;
}

function decodeSignalToken(token: string): LanSignalPayload | null {
  const trimmed = token.trim();
  const prefix = trimmed.startsWith('CWLAN1:')
    ? 'CWLAN1:'
    : trimmed.startsWith('COZLAN1:')
      ? 'COZLAN1:'
      : null;
  if (!prefix) return null;
  try {
    const b64 = trimmed.slice(prefix.length).trim();
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as LanSignalPayload;
    if (!parsed || parsed.v !== 1 || !parsed.sdp || !Array.isArray(parsed.cands)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1500): Promise<RTCIceCandidateInit[]> {
  return new Promise((resolve) => {
    const cands: RTCIceCandidateInit[] = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icecandidate', onCand);
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve(cands);
    };
    const onCand = (ev: RTCPeerConnectionIceEvent) => {
      if (ev.candidate) {
        cands.push(ev.candidate.toJSON());
      } else {
        finish();
      }
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icecandidate', onCand);
    pc.addEventListener('icegatheringstatechange', onState);
    if (pc.iceGatheringState === 'complete') {
      finish();
      return;
    }
    window.setTimeout(finish, timeoutMs);
  });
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

export interface LanP2pCallbacks {
  onStatusChange: (status: 'idle' | 'awaiting_answer' | 'connecting' | 'connected' | 'closed', info?: string) => void;
  onServerMessage: (msg: ServerToClientMessage) => void;
}

export class LanDirectP2pSession {
  public role: 'host' | 'guest' = 'host';
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private cb: LanP2pCallbacks;

  private mapId: MapId = 'killhouse';
  private scoreLimit = 25;
  private fillBots = false;
  private hostName = 'Host';
  private hostLoadout: LoadoutConfig = { primary: 'krm_glorious_blaze', secondary: 'laser_sword' };
  private hostSkin?: OperatorSkin;
  private guestName = 'Friend';
  private guestLoadout: LoadoutConfig = { primary: 'krm_glorious_blaze', secondary: 'laser_sword' };
  private guestSkin?: OperatorSkin;

  private players = new Map<string, LanPeerPlayer>();
  private blueScore = 0;
  private redScore = 0;
  private timeRemainingSec = 300;
  private status: 'active' | 'ended' = 'active';
  private winnerTeam: TeamId | 'draw' | null = null;
  private simTimer: number | null = null;
  private lastTickAt = 0;
  private matchStarted = false;

  constructor(cb: LanP2pCallbacks) {
    this.cb = cb;
  }

  public isConnected(): boolean {
    return Boolean(this.dc && this.dc.readyState === 'open');
  }

  public async createHostOffer(config: {
    hostName: string;
    loadout: LoadoutConfig;
    skin?: OperatorSkin;
    mapId: MapId;
    scoreLimit: number;
    fillBots: boolean;
  }): Promise<string> {
    this.close();
    this.role = 'host';
    this.hostName = config.hostName;
    this.hostLoadout = { ...config.loadout };
    this.hostSkin = config.skin;
    this.mapId = config.mapId;
    this.scoreLimit = config.scoreLimit;
    this.fillBots = config.fillBots;

    // Pure local Wi-Fi / Hotspot LAN ICE gathering with zero external STUN servers
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    const dc = pc.createDataChannel('civilwar_lan', { ordered: true });
    this.setupDataChannel(dc);

    const candPromise = waitForIceGathering(pc, 1400);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const cands = await candPromise;

    this.cb.onStatusChange('awaiting_answer', 'Share this code with your friend on the same Wi-Fi');
    return encodeSignalToken({
      v: 1,
      t: 'offer',
      sdp: pc.localDescription?.sdp || offer.sdp || '',
      cands,
      hostName: config.hostName,
      mapId: config.mapId,
      scoreLimit: config.scoreLimit,
      fillBots: config.fillBots,
    });
  }

  public async acceptGuestAnswer(answerToken: string): Promise<void> {
    if (!this.pc || this.role !== 'host') {
      throw new Error('Create a host offer code first.');
    }
    const decoded = decodeSignalToken(answerToken);
    if (!decoded || decoded.t !== 'answer') {
      throw new Error('Invalid friend reply code.');
    }
    this.guestName = decoded.guestName || 'Friend';
    this.cb.onStatusChange('connecting', `Connecting to ${this.guestName} over Wi-Fi...`);
    await this.pc.setRemoteDescription({ type: 'answer', sdp: decoded.sdp });
    for (const cand of decoded.cands) {
      try {
        await this.pc.addIceCandidate(cand);
      } catch {
        // ignore stale interface candidates
      }
    }
  }

  public async acceptHostOfferAndCreateAnswer(
    offerToken: string,
    guestConfig: { guestName: string; loadout: LoadoutConfig; skin?: OperatorSkin },
  ): Promise<{ answerToken: string; hostName: string; mapId: MapId }> {
    this.close();
    this.role = 'guest';
    this.guestName = guestConfig.guestName;
    this.guestLoadout = { ...guestConfig.loadout };
    this.guestSkin = guestConfig.skin;

    const decoded = decodeSignalToken(offerToken);
    if (!decoded || decoded.t !== 'offer') {
      throw new Error('Invalid host LAN code.');
    }
    this.hostName = decoded.hostName || 'Host';
    this.mapId = decoded.mapId || 'killhouse';
    this.scoreLimit = decoded.scoreLimit || 25;
    this.fillBots = Boolean(decoded.fillBots);

    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    pc.ondatachannel = (ev) => {
      this.setupDataChannel(ev.channel);
    };

    await pc.setRemoteDescription({ type: 'offer', sdp: decoded.sdp });
    for (const cand of decoded.cands) {
      try {
        await pc.addIceCandidate(cand);
      } catch {
        // ignore stale interface candidates
      }
    }

    const candPromise = waitForIceGathering(pc, 1400);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    const cands = await candPromise;

    this.cb.onStatusChange('connecting', `Send reply code to ${this.hostName}...`);
    return {
      answerToken: encodeSignalToken({
        v: 1,
        t: 'answer',
        sdp: pc.localDescription?.sdp || answer.sdp || '',
        cands,
        guestName: guestConfig.guestName,
      }),
      hostName: this.hostName,
      mapId: this.mapId,
    };
  }

  private setupDataChannel(dc: RTCDataChannel) {
    this.dc = dc;
    dc.onopen = () => {
      this.cb.onStatusChange(
        'connected',
        this.role === 'host'
          ? `Connected to ${this.guestName} on Wi-Fi Direct!`
          : `Connected to ${this.hostName} on Wi-Fi Direct!`,
      );
      if (this.role === 'guest') {
        this.sendRaw({ type: 'player:loadout', loadout: this.guestLoadout, activeSlot: 'primary' });
        if (this.guestSkin) {
          this.sendRaw({ type: 'player:skin', skin: this.guestSkin });
        }
      }
    };
    dc.onclose = () => {
      this.stopHostSim();
      this.cb.onStatusChange('closed', 'Wi-Fi Direct session ended.');
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ClientToServerMessage | ServerToClientMessage;
        if (this.role === 'host') {
          this.handleGuestClientMessage(msg as ClientToServerMessage);
        } else {
          this.cb.onServerMessage(msg as ServerToClientMessage);
        }
      } catch {
        // ignore malformed packet
      }
    };
  }

  public startHostMatch() {
    if (this.role !== 'host') return;
    this.matchStarted = true;
    this.initHostPlayers();
    const match = this.buildMatchPayload();
    const hostP = this.players.get('p_host')!;
    const guestP = this.players.get('p_guest')!;

    this.cb.onServerMessage({
      type: 'room:joined',
      playerId: hostP.id,
      roomCode: 'WIFI',
      mapId: this.mapId,
      team: hostP.team,
      spawn: { x: hostP.x, y: hostP.y, z: hostP.z },
      yaw: hostP.yaw,
      match,
    });

    this.sendToGuest({
      type: 'room:joined',
      playerId: guestP.id,
      roomCode: 'WIFI',
      mapId: this.mapId,
      team: guestP.team,
      spawn: { x: guestP.x, y: guestP.y, z: guestP.z },
      yaw: guestP.yaw,
      match,
    });

    this.startHostSim();
  }

  private pickSpawn(team: TeamId): { x: number; y: number; z: number; yaw: number } {
    const mapDef = getMapDefinition(this.mapId);
    const pool = mapDef.spawns.filter((s) => s.team === team);
    const list = pool.length > 0 ? pool : mapDef.spawns;
    const enemies = Array.from(this.players.values()).filter((p) => p.alive && p.team !== team);
    if (enemies.length === 0) {
      const sp = list[Math.floor(Math.random() * list.length)];
      return { x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw };
    }
    let best = list[0];
    let bestScore = -Infinity;
    for (const sp of list) {
      let minD = Infinity;
      for (const e of enemies) {
        const d = Math.hypot(e.x - sp.x, e.z - sp.z);
        if (d < minD) minD = d;
      }
      const score = minD + Math.random() * 2.5;
      if (score > bestScore) {
        bestScore = score;
        best = sp;
      }
    }
    return { x: best.x, y: best.y, z: best.z, yaw: best.yaw };
  }

  private initHostPlayers() {
    this.players.clear();
    this.blueScore = 0;
    this.redScore = 0;
    this.timeRemainingSec = 300;
    this.status = 'active';
    this.winnerTeam = null;

    const hostSp = this.pickSpawn('blue');
    this.players.set('p_host', {
      id: 'p_host',
      name: this.hostName,
      team: 'blue',
      isBot: false,
      isHostPlayer: true,
      x: hostSp.x,
      y: hostSp.y,
      z: hostSp.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: hostSp.yaw,
      pitch: 0,
      stance: 'stand',
      weaponId: this.hostLoadout.primary,
      skin: this.hostSkin,
      isAds: false,
      isFiring: false,
      health: 100,
      maxHealth: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      loadout: { ...this.hostLoadout },
      lastShotAt: 0,
      lastDamagedAt: 0,
      respawnAt: 0,
      lastSpawnAt: Date.now(),
    });

    const guestSp = this.pickSpawn('red');
    this.players.set('p_guest', {
      id: 'p_guest',
      name: this.guestName,
      team: 'red',
      isBot: false,
      x: guestSp.x,
      y: guestSp.y,
      z: guestSp.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: guestSp.yaw,
      pitch: 0,
      stance: 'stand',
      weaponId: this.guestLoadout.primary,
      skin: this.guestSkin,
      isAds: false,
      isFiring: false,
      health: 100,
      maxHealth: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      loadout: { ...this.guestLoadout },
      lastShotAt: 0,
      lastDamagedAt: 0,
      respawnAt: 0,
      lastSpawnAt: Date.now(),
    });

    if (this.fillBots) {
      const primaries: GunWeaponId[] = ALL_GUN_IDS;
      for (let i = 0; i < 4; i++) {
        const team: TeamId = i % 2 === 0 ? 'blue' : 'red';
        const sp = this.pickSpawn(team);
        const primary = primaries[i % primaries.length];
        const id = `bot_${i}`;
        this.players.set(id, {
          id,
          name: team === 'blue' ? `Alpha-${i + 1}` : `Red-${i + 1}`,
          team,
          isBot: true,
          x: sp.x,
          y: sp.y,
          z: sp.z,
          vx: 0,
          vy: 0,
          vz: 0,
          yaw: sp.yaw,
          pitch: 0,
          stance: 'stand',
          weaponId: primary,
          isAds: false,
          isFiring: false,
          health: 100,
          maxHealth: 100,
          alive: true,
          kills: 0,
          deaths: 0,
          assists: 0,
          score: 0,
          loadout: { primary, secondary: 'laser_sword' },
          lastShotAt: 0,
          lastDamagedAt: 0,
          respawnAt: 0,
          lastSpawnAt: Date.now(),
          botStrafeDir: i % 2 === 0 ? 1 : -1,
          botNextDecisionAt: 0,
          botNextSlideAt: 0,
          botNextJumpAt: 0,
        });
      }
    }
  }

  public sendClientMessage(msg: ClientToServerMessage) {
    if (this.role === 'host') {
      this.handleHostLocalMessage(msg);
    } else {
      this.sendRaw(msg);
    }
  }

  private sendRaw(msg: ClientToServerMessage) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
    }
  }

  private sendToGuest(msg: ServerToClientMessage) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(msg));
    }
  }

  private emitAll(msg: ServerToClientMessage) {
    this.cb.onServerMessage(msg);
    this.sendToGuest(msg);
  }

  private handleHostLocalMessage(msg: ClientToServerMessage) {
    if (!this.matchStarted) return;
    const host = this.players.get('p_host');
    if (!host) return;
    this.applyPlayerAction(host, msg);
  }

  private handleGuestClientMessage(msg: ClientToServerMessage) {
    if (msg.type === 'player:loadout') {
      this.guestLoadout = { ...msg.loadout };
    }
    if (msg.type === 'player:skin') {
      this.guestSkin = msg.skin;
    }
    if (!this.matchStarted) return;
    const guest = this.players.get('p_guest');
    if (!guest) return;
    this.applyPlayerAction(guest, msg);
  }

  private applyPlayerAction(player: LanPeerPlayer, msg: ClientToServerMessage) {
    if (msg.type === 'room:restart' && this.role === 'host') {
      this.startHostMatch();
      return;
    }
    if (msg.type === 'player:loadout') {
      if (this.status === 'active' && (!player.alive || Date.now() - player.lastSpawnAt > 5800)) {
        return;
      }
      player.loadout = { ...msg.loadout };
      player.weaponId = msg.activeSlot === 'secondary' ? player.loadout.secondary : player.loadout.primary;
      return;
    }
    if (msg.type === 'player:skin') {
      player.skin = msg.skin;
      return;
    }
    if (msg.type === 'player:state') {
      if (!player.alive) return;
      const safePos = resolvePlayerCollisions(
        { x: msg.x, y: Math.max(0, Math.min(14, msg.y)), z: msg.z },
        CODM_MOVEMENT.PLAYER_RADIUS,
        getBodyHeight(msg.stance),
        this.mapId,
      );
      player.x = safePos.x;
      player.y = safePos.y;
      player.z = safePos.z;
      player.vx = msg.vx;
      player.vy = msg.vy;
      player.vz = msg.vz;
      player.yaw = msg.yaw;
      player.pitch = msg.pitch;
      player.stance = msg.stance;
      if (msg.weaponId === player.loadout.primary || msg.weaponId === player.loadout.secondary) {
        player.weaponId = msg.weaponId;
      }
      player.isAds = msg.isAds;
      player.isFiring = msg.isFiring;
      return;
    }
    if (msg.type === 'player:shoot') {
      this.processShot(player, msg.origin, msg.dir, msg.weaponId, msg.clientShotId, msg.isAds);
    }
  }

  private processShot(
    shooter: LanPeerPlayer,
    origin: Vec3,
    rawDir: Vec3,
    weaponId: WeaponId,
    clientShotId: string,
    isAdsOverride?: boolean,
  ) {
    if (!shooter.alive || this.status !== 'active') return;
    const spec = WEAPONS[weaponId];
    if (!spec) return;

    const now = Date.now();
    const minInterval = (60_000 / (spec.burstIntervalMs ? Math.max(spec.rpm, Math.round(60_000 / spec.burstIntervalMs)) : spec.rpm)) * 0.65;
    if (now - shooter.lastShotAt < minInterval) return;
    shooter.lastShotAt = now;

    const len = Math.hypot(rawDir.x, rawDir.y, rawDir.z) || 1;
    const baseDir: Vec3 = { x: rawDir.x / len, y: rawDir.y / len, z: rawDir.z / len };
    const pelletCount = spec.pellets || 1;
    const isAds = isAdsOverride ?? shooter.isAds;
    const dmgMap = new Map<string, { target: LanPeerPlayer; dmg: number; headshot: boolean }>();
    let primaryImpact: Vec3 | null = null;

    for (let p = 0; p < pelletCount; p++) {
      const spread = pelletCount > 1 ? (isAds ? (spec.pelletSpreadAds ?? 0.036) : (spec.pelletSpreadHip ?? 0.055)) : 0;
      const dx = baseDir.x + (Math.random() - 0.5) * spread;
      const dy = baseDir.y + (Math.random() - 0.5) * spread;
      const dz = baseDir.z + (Math.random() - 0.5) * spread;
      const dLen = Math.hypot(dx, dy, dz) || 1;
      const dir: Vec3 = { x: dx / dLen, y: dy / dLen, z: dz / dLen };

      const wallHit = raycastArenaBoxes(origin, dir, spec.rangeMeters, this.mapId);
      let bestDist = wallHit ? wallHit.dist : spec.rangeMeters;
      let bestTarget: LanPeerPlayer | null = null;
      let bestHeadshot = false;
      let bestUpperChest = false;

      for (const candidate of this.players.values()) {
        if (candidate.id === shooter.id || !candidate.alive || candidate.team === shooter.team) continue;
        const h = getBodyHeight(candidate.stance);
        const r = candidate.stance === 'prone' ? 0.56 : 0.44;
        const horizLenSq = dir.x * dir.x + dir.z * dir.z;
        const tClosest = horizLenSq > 1e-8 ? ((candidate.x - origin.x) * dir.x + (candidate.z - origin.z) * dir.z) / horizLenSq : 0;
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
        this.emitAll({
          type: 'combat:shot',
          shooterId: shooter.id,
          weaponId,
          origin,
          hitPoint,
          hitNormal: bestTarget ? undefined : wallHit?.normal,
        });
      }

      if (bestTarget) {
        const falloff =
          spec.isMelee || spec.category === 'Sniper'
            ? 1
            : Math.max(0.45, 1 - Math.max(0, bestDist - 9) / (spec.rangeMeters * 1.1));
        const baseDmg = bestHeadshot ? spec.damageHead : bestUpperChest ? (spec.damageChest ?? spec.damageBody) : spec.damageBody;
        const dmg = Math.round(baseDmg * falloff);
        const prev = dmgMap.get(bestTarget.id);
        if (prev) {
          prev.dmg += dmg;
          prev.headshot = prev.headshot || bestHeadshot;
        } else {
          dmgMap.set(bestTarget.id, { target: bestTarget, dmg, headshot: bestHeadshot });
        }
      }
    }

    if (spec.explosiveRadius && spec.explosiveDamage && primaryImpact) {
      for (const candidate of this.players.values()) {
        if (candidate.id === shooter.id || !candidate.alive || candidate.team === shooter.team) continue;
        const d = Math.hypot(candidate.x - primaryImpact.x, candidate.y + 0.85 - primaryImpact.y, candidate.z - primaryImpact.z);
        if (d <= spec.explosiveRadius) {
          const splash = Math.max(8, Math.round(spec.explosiveDamage * (1 - d / (spec.explosiveRadius * 1.15))));
          const prev = dmgMap.get(candidate.id);
          if (prev) prev.dmg += splash;
          else dmgMap.set(candidate.id, { target: candidate, dmg: splash, headshot: false });
        }
      }
    }

    for (const { target, dmg, headshot } of dmgMap.values()) {
      if (!target.alive) continue;
      const effectiveDmg = shooter.isBot && !target.isBot ? Math.min(7, dmg) : dmg;
      target.health = Math.max(0, target.health - effectiveDmg);
      target.lastDamagedAt = now;
      const killed = target.health <= 0;

      const hitMsg: ServerToClientMessage = {
        type: 'combat:hit_confirm',
        targetId: target.id,
        damage: effectiveDmg,
        headshot,
        killed,
        clientShotId,
      };
      if (shooter.id === 'p_host') this.cb.onServerMessage(hitMsg);
      else if (shooter.id === 'p_guest') this.sendToGuest(hitMsg);

      const dmgMsg: ServerToClientMessage = {
        type: 'combat:damaged',
        attackerId: shooter.id,
        attackerX: shooter.x,
        attackerZ: shooter.z,
        damage: effectiveDmg,
        healthRemaining: target.health,
      };
      if (target.id === 'p_host') this.cb.onServerMessage(dmgMsg);
      else if (target.id === 'p_guest') this.sendToGuest(dmgMsg);

      if (killed) {
        target.alive = false;
        target.deaths += 1;
        target.respawnAt = now + 2200;
        shooter.kills += 1;
        shooter.score += headshot ? 125 : 100;
        if (shooter.team === 'blue') this.blueScore += 1;
        else this.redScore += 1;

        const ev: KillFeedEvent = {
          id: `kill_${now}_${Math.random().toString(36).slice(2, 6)}`,
          killerId: shooter.id,
          killerName: shooter.name,
          killerTeam: shooter.team,
          victimId: target.id,
          victimName: target.name,
          victimTeam: target.team,
          weaponId,
          headshot,
          timestamp: now,
          victimPos: { x: target.x, y: target.y, z: target.z },
          eliminationEffect: DEFAULT_ELIMINATION_EFFECTS[weaponId],
        };
        this.emitAll({ type: 'combat:kill', event: ev });

        if (this.blueScore >= this.scoreLimit || this.redScore >= this.scoreLimit) {
          this.status = 'ended';
          this.winnerTeam = this.blueScore >= this.scoreLimit ? 'blue' : 'red';
        }
      }
    }
  }

  private startHostSim() {
    this.stopHostSim();
    this.lastTickAt = Date.now();
    this.simTimer = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.1, (now - this.lastTickAt) / 1000);
      this.lastTickAt = now;

      if (this.status === 'active') {
        this.timeRemainingSec -= dt;
        if (this.timeRemainingSec <= 0) {
          this.timeRemainingSec = 0;
          this.status = 'ended';
          this.winnerTeam = this.blueScore > this.redScore ? 'blue' : this.redScore > this.blueScore ? 'red' : 'draw';
        }

        for (const p of this.players.values()) {
          if (!p.alive && now >= p.respawnAt) {
            const sp = this.pickSpawn(p.team);
            p.x = sp.x;
            p.y = sp.y;
            p.z = sp.z;
            p.vx = 0;
            p.vy = 0;
            p.vz = 0;
            p.yaw = sp.yaw;
            p.health = 100;
            p.alive = true;
            p.lastDamagedAt = now;
            p.lastSpawnAt = now;
            p.stance = 'stand';
            if (!p.isBot) {
              this.emitAll({
                type: 'player:respawn',
                playerId: p.id,
                spawn: { x: sp.x, y: sp.y, z: sp.z },
                yaw: sp.yaw,
              });
            }
          } else if (p.alive && p.health < 100 && now - p.lastDamagedAt >= 2000) {
            p.health = Math.min(100, p.health + 8 * dt);
          }
        }
        this.stepHostBots(dt, now);
      }

      this.emitAll({
        type: 'match:tick',
        match: this.buildMatchPayload(),
        serverTime: now,
      });
    }, 33);
  }

  private stepHostBots(dt: number, now: number) {
    const all = Array.from(this.players.values());
    const mapDef = getMapDefinition(this.mapId);
    const maxW = Math.max(6, mapDef.halfWidth - 3.5);
    const maxL = Math.max(6, mapDef.halfLength - 3.5);

    for (const bot of all) {
      if (!bot.isBot || !bot.alive) continue;
      const enemies = all.filter((p) => p.alive && p.team !== bot.team);
      const botEye: Vec3 = { x: bot.x, y: bot.y + CODM_MOVEMENT.EYE_STAND, z: bot.z };
      let target: LanPeerPlayer | null = null;
      let targetDist = Infinity;
      let hasLos = false;

      for (const e of enemies) {
        const dx = e.x - botEye.x;
        const dy = e.y + getEyeHeight(e.stance) * 0.85 - botEye.y;
        const dz = e.z - botEye.z;
        const dist = Math.hypot(dx, dy, dz) || 0.01;
        const wall = raycastArenaBoxes(botEye, { x: dx / dist, y: dy / dist, z: dz / dist }, dist, this.mapId);
        const vis = !wall || wall.dist >= dist - 0.35;
        if (vis && (!hasLos || dist < targetDist)) {
          hasLos = true;
          targetDist = dist;
          target = e;
        } else if (!hasLos && dist < targetDist) {
          targetDist = dist;
          target = e;
        }
      }

      if (now > (bot.botNextDecisionAt || 0)) {
        bot.botNextDecisionAt = now + 1100 + Math.random() * 1400;
        bot.botStrafeDir = Math.random() > 0.5 ? 1 : -1;
        if (!hasLos) {
          bot.botTargetWay = { x: (Math.random() * 2 - 1) * maxW, y: 0, z: (Math.random() * 2 - 1) * maxL };
        }
      }

      if (target && hasLos && targetDist < 36) {
        const dx = target.x - bot.x;
        const dz = target.z - bot.z;
        bot.yaw = Math.atan2(-dx, -dz);
        bot.pitch = Math.atan2(target.y + getEyeHeight(target.stance) * 0.82 - botEye.y, Math.max(0.5, Math.hypot(dx, dz)));
        bot.isAds = targetDist > 8;
        bot.stance = bot.isAds ? 'stand' : 'sprint';
        const spd = bot.isAds ? CODM_MOVEMENT.ADS_SPEED : CODM_MOVEMENT.WALK_SPEED;
        bot.vx = Math.cos(bot.yaw) * (bot.botStrafeDir || 1) * spd;
        bot.vz = -Math.sin(bot.yaw) * (bot.botStrafeDir || 1) * spd;
        const spec = WEAPONS[bot.weaponId];
        if (now - bot.lastShotAt > (60_000 / spec.rpm) * 1.9) {
          bot.lastShotAt = now;
          bot.isFiring = true;
          const aimDir: Vec3 = {
            x: -Math.sin(bot.yaw) * Math.cos(bot.pitch) + (Math.random() - 0.5) * 0.14,
            y: Math.sin(bot.pitch) + (Math.random() - 0.5) * 0.1,
            z: -Math.cos(bot.yaw) * Math.cos(bot.pitch) + (Math.random() - 0.5) * 0.14,
          };
          this.processShot(bot, botEye, aimDir, bot.weaponId, `bot_${now}`);
        }
      } else {
        bot.isAds = false;
        bot.isFiring = false;
        const goal = target ? { x: target.x, z: target.z } : bot.botTargetWay || { x: 0, z: 0 };
        const dx = goal.x - bot.x;
        const dz = goal.z - bot.z;
        const dist = Math.hypot(dx, dz) || 1;
        bot.yaw = Math.atan2(-dx, -dz);
        bot.pitch = 0;
        bot.stance = 'sprint';
        bot.vx = (dx / dist) * CODM_MOVEMENT.SPRINT_SPEED * 0.9;
        bot.vz = (dz / dist) * CODM_MOVEMENT.SPRINT_SPEED * 0.9;
      }

      const actors: ActorObstacle[] = all
        .filter((o) => o.id !== bot.id && o.alive)
        .map((o) => ({ id: o.id, x: o.x, y: o.y, z: o.z, radius: CODM_MOVEMENT.PLAYER_RADIUS, height: getBodyHeight(o.stance) }));

      bot.vy -= CODM_MOVEMENT.GRAVITY * dt;
      const res = resolvePlayerMovementStep(
        { x: bot.x, y: bot.y, z: bot.z },
        { x: bot.x + bot.vx * dt, y: bot.y + bot.vy * dt, z: bot.z + bot.vz * dt },
        bot.vy,
        CODM_MOVEMENT.PLAYER_RADIUS,
        getBodyHeight(bot.stance),
        this.mapId,
        actors,
      );
      bot.x = res.x;
      bot.y = res.y;
      bot.z = res.z;
      if (res.grounded && bot.vy <= 0) bot.vy = 0;
      if (!res.grounded) bot.stance = 'air';
    }
  }

  private buildMatchPayload(): MatchStatePayload {
    return {
      roomCode: 'WIFI',
      roomName: `${getMapDefinition(this.mapId).name} · Wi-Fi Direct`,
      mapId: this.mapId,
      mode: 'online_tdm',
      scoreLimit: this.scoreLimit,
      timeRemainingSec: Math.max(0, Math.ceil(this.timeRemainingSec)),
      blueScore: this.blueScore,
      redScore: this.redScore,
      status: this.status,
      winnerTeam: this.winnerTeam,
      players: Array.from(this.players.values()),
    };
  }

  private stopHostSim() {
    if (this.simTimer !== null) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }

  public close() {
    this.stopHostSim();
    this.matchStarted = false;
    if (this.dc) {
      try {
        this.dc.close();
      } catch {
        // ignore
      }
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
  }
}
