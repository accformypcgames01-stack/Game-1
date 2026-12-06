export type GameMode = 'offline_tdm' | 'offline_ffa' | 'online_tdm';
export type TeamId = 'blue' | 'red';
export type BotDifficulty = 'recruit' | 'veteran' | 'pro';
export type GunWeaponId =
  | 'krm_glorious_blaze'
  | 'krm_262'
  | 'by15'
  | 'argus'
  | 'hs2126'
  | 'dl_q33'
  | 'dl_q33_zealot'
  | 'three_line_rifle'
  | 'lw3_tundra'
  | 'locus'
  | 'hdr'
  | 'koshka'
  | 'outlaw'
  | 'rytec_amr';
export type MeleeWeaponId = 'laser_sword';
export type WeaponId = GunWeaponId | MeleeWeaponId;
export type StanceState = 'stand' | 'sprint' | 'tac_sprint' | 'crouch' | 'slide' | 'prone' | 'air';
export type MapId = 'killhouse' | 'shipment' | 'saloon' | 'nuketown' | 'rust';

export interface OperatorSkin {
  id: string;
  name: string;
  prompt: string;
  primaryColor: string;
  secondaryColor: string;
  trimColor: string;
  capeColor: string;
  visorColor: string;
  skinColor: string;
  emissiveColor: string;
  emissiveIntensity: number;
  metalness: number;
  roughness: number;
  hasCape: boolean;
  hasPauldrons: boolean;
  helmetStyle: 'tactical_visor' | 'full_helmet' | 'hood' | 'cyber_crown';
  pattern: 'solid' | 'camo' | 'neon_trim' | 'carbon';
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  description?: string;
  category: 'Melee' | 'Shotgun' | 'Sniper';
  slot: 'primary' | 'secondary';
  damageBody: number;
  damageChest?: number;
  damageHead: number;
  pellets?: number;
  pelletSpreadHip?: number;
  pelletSpreadAds?: number;
  burstCount?: number;
  burstIntervalMs?: number;
  explosiveRadius?: number;
  explosiveDamage?: number;
  rpm: number;
  magSize: number;
  reserveMax: number;
  reloadTimeMs: number;
  adsTimeMs: number;
  adsFov: number;
  mobilityMultiplier: number;
  hipSpreadDeg: number;
  adsSpreadDeg: number;
  recoilPitch: number;
  recoilYaw: number;
  rangeMeters: number;
  auto: boolean;
  isMelee?: boolean;
  muzzleColor: number;
}

export interface LoadoutConfig {
  primary: GunWeaponId;
  secondary: MeleeWeaponId;
}

export interface HudButtonTransform {
  x: number; // percentage 0-100 of viewport width
  y: number; // percentage 0-100 of viewport height
  size: number; // scale percent 60-150
  opacity: number; // 20-100
}

export type HudControlKey =
  | 'fire'
  | 'leftFire'
  | 'ads'
  | 'jump'
  | 'climb'
  | 'slide'
  | 'crouch'
  | 'prone'
  | 'reload'
  | 'swap'
  | 'joystick'
  | 'autoSprint'
  | 'inspect'
  | 'settingsBtn'
  | 'exitBtn';

export type HudLayoutConfig = Record<HudControlKey, HudButtonTransform>;

export interface WeaponSkinKeyframe {
  t: number; // 0..1 normalized timeline
  posX: number;
  posY: number;
  posZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export interface WeaponInspectSoundNote {
  delaySec: number;
  freqHz: number;
  wave: 'sine' | 'triangle' | 'sawtooth' | 'square';
  durationSec: number;
  gain: number;
}

export type EliminationEffectStyle =
  | 'blaze_vortex'
  | 'soul_harvest'
  | 'void_singularity'
  | 'frost_shatter'
  | 'lightning_strike'
  | 'plasma_beam'
  | 'pixel_dissolve'
  | 'crimson_slash'
  | 'golden_ascension'
  | 'thermite_eruption'
  | 'sakura_storm'
  | 'toxic_meltdown';

export type EliminationCrestShape = 'none' | 'skull' | 'crown' | 'crosshair' | 'blade' | 'orb' | 'star';
export type EliminationParticleShape = 'shard' | 'orb' | 'cube' | 'spark' | 'petal' | 'bolt';
export type EliminationVictimReaction = 'ragdoll' | 'vaporize' | 'shatter' | 'ascend' | 'sink';

export interface EliminationAudioStep {
  delaySec: number;
  freqHz: number;
  endFreqHz: number;
  wave: 'sine' | 'triangle' | 'sawtooth' | 'square';
  durationSec: number;
  gain: number;
  noiseBurst?: boolean;
}

export interface EliminationEffectConfig {
  id: string;
  name: string;
  description: string;
  videoSourceName?: string;
  style: EliminationEffectStyle;
  primaryColor: string;
  secondaryColor: string;
  glowColor: string;
  particleColor: string;
  durationSec: number;
  scale: number;
  intensity: number;
  beamHeight: number;
  hasGroundRing: boolean;
  hasFloatingCrest: EliminationCrestShape;
  hasSpiralParticles: boolean;
  particleShape: EliminationParticleShape;
  particleCount: number;
  riseSpeed: number;
  spreadSpeed: number;
  spinSpeed: number;
  gravity: number;
  flashBurst: boolean;
  victimReaction: EliminationVictimReaction;
  soundEffect: {
    steps: EliminationAudioStep[];
  };
}

export interface WeaponFireAudioConfig {
  bodyWave: 'sine' | 'triangle' | 'sawtooth' | 'square';
  startFreqHz: number;
  endFreqHz: number;
  bodyDurSec: number;
  bodyGain: number;
  subStartHz: number;
  subDurSec: number;
  subGain: number;
  crackFreqHz: number;
  crackQ: number;
  crackDurSec: number;
  crackGain: number;
  harmonicWave?: 'sine' | 'triangle' | 'sawtooth' | 'square';
  harmonicStartHz?: number;
  harmonicEndHz?: number;
  harmonicDurSec?: number;
  harmonicGain?: number;
  mechDelaySec?: number;
  mechStartHz?: number;
  mechEndHz?: number;
  mechGain?: number;
}

export interface WeaponSkin {
  id: string;
  weaponId: WeaponId;
  name: string;
  description: string;
  videoSourceName?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  emissiveColor: string;
  emissiveIntensity: number;
  metalness: number;
  roughness: number;
  finish: 'solid' | 'metallic' | 'carbon' | 'cyber_glow' | 'damascus' | 'lava' | 'bone';
  tracerColor: string;
  shapeMod: {
    style: 'standard' | 'mythic_wings' | 'bone_spines' | 'cyber_rails' | 'crystal_shards' | 'sleek_blade';
    extraBarrelShroud: boolean;
    floatingCore: boolean;
    glowingTrim: boolean;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
  };
  inspectAnim: {
    durationSec: number;
    style: 'codm_tilt' | 'mythic_spin' | 'blade_flourish' | 'tactical_check' | 'reactor_showcase' | 'custom_keyframes';
    keyframes: WeaponSkinKeyframe[];
  };
  soundProfile: {
    inspectToneType: 'mechanical' | 'cyber_chime' | 'dark_rumble' | 'crystal_bell' | 'plasma_hum';
    inspectNotes: WeaponInspectSoundNote[];
    firePitchMult: number;
    fireBassBoost: number;
    fireSound?: WeaponFireAudioConfig;
  };
  eliminationEffect?: EliminationEffectConfig;
  createdAt: number;
}

export type WeaponClassFireBehavior = 'ads' | 'hipfire' | 'custom';
export type AdsModeOption = 'tap' | 'hold' | 'tap_and_hold' | 'hybrid' | 'double_tap';
export type SensitivityPreset = 'low' | 'medium' | 'high' | 'custom';
export type RotationMode = 'fixed_speed' | 'distance_accel' | 'speed_accel';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'very_high';
export type FrameRateCap = 'low' | 'medium' | 'high' | 'very_high' | 'max' | 'ultra';

export interface ScopeSensitivitySet {
  standard: number;
  ads: number;
  tactical: number;
  tacScope: number;
  sniper: number;
  scope3x: number;
  scope4x: number;
  scope6x: number;
  scope8x: number;
}

export interface UserSettings {
  // Core & Legacy-compatible fields
  aimAssist: boolean;
  firingMode: 'off' | 'drag_to_rotate';
  mpFiringMode: 'simple' | 'advanced';
  weaponClassModes: {
    ar: WeaponClassFireBehavior;
    smg: WeaponClassFireBehavior;
    shotgun: WeaponClassFireBehavior;
    lmg: WeaponClassFireBehavior;
    sniper: WeaponClassFireBehavior;
    pistol: WeaponClassFireBehavior;
  };
  adsMode: AdsModeOption;
  oneTapAim: boolean;
  oneTapAdsFire: boolean;
  oneTapAdsFireTiming: 'immediate' | 'after_ads';
  syncAdsFov: boolean;
  adsFovCurve: number; // 0 - 100

  // Fire & Joystick behavior
  fixedRightFireBtn: boolean;
  rightFireRotation: boolean;
  adsBtnRotation: boolean;
  shotgunHipfireBehavior: 'release_to_fire' | 'hipfire_button' | 'hold_to_fire';
  boltActionPreInput: boolean;
  fixedJoystick: boolean;
  displayLeftFire: 'always' | 'ads_only' | 'off';
  mistouchPrevention: boolean;

  // Movement & Actions
  autoSprint: boolean;
  sprintSensitivity: number; // 0 - 100
  quickRunFromProne: boolean;
  jumpClimbCombined: boolean;
  fastClimb: boolean;
  quickExecution: boolean;
  secondaryFireMode: 'tap' | 'hold';
  fastThrow: boolean;
  continuousThrow: boolean;
  slideHint: 'slide' | 'crouch';

  // View, Visual Cues & Weapon Performance While Firing
  fov: number; // 65 - 100
  weaponFovOffset: number; // 50 - 100
  allowWeaponInspect: boolean;
  enemyScopeFlash: boolean;
  minimapSoundVisual: boolean;
  teammateMarkers: boolean;
  crosshairMode: 'dynamic' | 'static' | 'hidden';
  adsGunKick: number; // 0 - 100
  adsViewKick: number; // 0 - 100
  adsRecoilRotation: number; // 0 - 100
  hipGunKick: number; // 0 - 100
  hipViewKick: number; // 0 - 100
  hipRecoilRotation: number; // 0 - 100

  // Sensitivity & Gyroscope
  sensitivityPreset: SensitivityPreset;
  rotationMode: RotationMode;
  speedAcceleration: number; // 0 - 200
  sensitivitySwitch: 'while_opening_ads' | 'after_aiming' | 'gradual';
  linkWithResolution: boolean;
  cameraSensitivity: number; // 10 - 300 (synced with cameraSens.standard)
  cameraSens: ScopeSensitivitySet;
  firingSens: ScopeSensitivitySet;
  gyroscope: boolean;
  gyroMode: 'off' | 'while_ads' | 'always_on';
  gyroSensitivity: number; // 10 - 300 (synced with gyroCameraSens.standard)
  gyroInvertX: boolean;
  gyroInvertY: boolean;
  gyroCameraSens: ScopeSensitivitySet;
  gyroFiringSens: ScopeSensitivitySet;

  // Graphics
  graphicsQuality: GraphicsQuality;
  frameRateCap: FrameRateCap;
  shadows: boolean;
  depthOfField: boolean;
  bloom: boolean;
  ragdoll: boolean;
  antiAliasing: boolean;
  realisticScope: boolean;
  highResRendering: boolean;

  // Audio
  volume: number; // 0 - 1
  muted: boolean;
  sfxVolume: number; // 0 - 1
  uiVolume: number; // 0 - 1
  ambientVolume: number; // 0 - 1
  voiceChat: 'off' | 'team' | 'all';
  micVolume: number; // 0 - 1
  speakerVolume: number; // 0 - 1
  hitSoundEnhance: boolean;
  footstepBoost: boolean;
  tacticalAlerts: boolean;

  // Touch Controls & HUD Layout
  showTouchControls: boolean;
  hudLayout: HudLayoutConfig;
}

export type PlayerRelation = 'friend' | 'incoming' | 'outgoing' | 'none';

export interface PlayerSearchResult {
  username: string;
  online: boolean;
  inLobby: boolean;
  equippedGun: GunWeaponId;
  relation: PlayerRelation;
}

export interface FriendInfo {
  username: string;
  online: boolean;
  inLobby: boolean;
  equippedGun: GunWeaponId;
}

export interface AccountProfile {
  username: string;
  loadout: LoadoutConfig;
  settings: UserSettings;
  equippedSkinId: string;
  customSkins: OperatorSkin[];
  weaponSkins: WeaponSkin[];
  equippedWeaponSkins: Partial<Record<WeaponId, string>>;
  weaponElimEffects?: Partial<Record<WeaponId, EliminationEffectConfig>>;
  friends: FriendInfo[];
  incomingRequests: string[];
  outgoingRequests: string[];
}

export interface LobbyMember {
  username: string;
  equippedGun: GunWeaponId;
  equippedMelee: MeleeWeaponId;
  equippedSkin?: OperatorSkin;
  isLeader: boolean;
  ready: boolean;
}

export interface LobbyInvitePayload {
  lobbyId: string;
  fromUsername: string;
}

export interface LanRoomMember {
  username: string;
  team: TeamId;
  equippedGun: GunWeaponId;
  equippedMelee: MeleeWeaponId;
  equippedSkin?: OperatorSkin;
  isHost: boolean;
  ready: boolean;
}

export interface LanRoomSummary {
  roomId: string;
  roomName: string;
  hostName: string;
  mapId: MapId;
  maxPlayers: number;
  scoreLimit: number;
  fillBots: boolean;
  playerCount: number;
  status: 'waiting' | 'in_match';
}

export interface LanRoomState extends LanRoomSummary {
  members: LanRoomMember[];
}

export interface LanNetworkInfo {
  port: number;
  addresses: string[];
  hostname: string;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  team: TeamId;
  isBot: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  stance: StanceState;
  weaponId: WeaponId;
  skin?: OperatorSkin;
  isAds: boolean;
  isFiring: boolean;
  health: number;
  maxHealth: number;
  alive: boolean;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  lastHitTime?: number;
}

export interface KillFeedEvent {
  id: string;
  killerId: string;
  killerName: string;
  killerTeam: TeamId;
  victimId: string;
  victimName: string;
  victimTeam: TeamId;
  weaponId: WeaponId;
  headshot: boolean;
  timestamp: number;
  victimPos?: Vec3;
  eliminationEffect?: EliminationEffectConfig;
}

export interface MatchStatePayload {
  roomCode: string;
  roomName: string;
  mapId: MapId;
  mode: GameMode;
  scoreLimit: number;
  timeRemainingSec: number;
  blueScore: number;
  redScore: number;
  status: 'active' | 'ended';
  winnerTeam: TeamId | 'draw' | null;
  players: PlayerSnapshot[];
}

export type ClientToServerMessage =
  | {
      type: 'auth:session';
      token: string;
    }
  | {
      type: 'ping';
      t: number;
    }
  | {
      type: 'lobby:create';
    }
  | {
      type: 'lobby:leave';
    }
  | {
      type: 'lobby:set_map';
      mapId: MapId;
    }
  | {
      type: 'lobby:invite';
      targetUsername: string;
    }
  | {
      type: 'lobby:respond_invite';
      lobbyId: string;
      accept: boolean;
    }
  | {
      type: 'lobby:set_ready';
      ready: boolean;
    }
  | {
      type: 'lobby:kick';
      targetUsername: string;
    }
  | {
      type: 'lobby:start_match';
    }
  | {
      type: 'room:quick_match';
    }
  | {
      type: 'player:state';
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      yaw: number;
      pitch: number;
      stance: StanceState;
      weaponId: WeaponId;
      isAds: boolean;
      isFiring: boolean;
    }
  | {
      type: 'player:shoot';
      origin: Vec3;
      dir: Vec3;
      weaponId: WeaponId;
      isAds: boolean;
      clientShotId: string;
    }
  | {
      type: 'player:loadout';
      loadout: LoadoutConfig;
      activeSlot?: 'primary' | 'secondary';
    }
  | {
      type: 'player:skin';
      skin: OperatorSkin;
    }
  | {
      type: 'room:restart';
    }
  | {
      type: 'room:leave';
    }
  | {
      type: 'lan:list_rooms';
    }
  | {
      type: 'lan:create_room';
      roomName?: string;
      mapId?: MapId;
      maxPlayers?: number;
      scoreLimit?: number;
      fillBots?: boolean;
    }
  | {
      type: 'lan:join_room';
      roomId: string;
    }
  | {
      type: 'lan:leave_room';
    }
  | {
      type: 'lan:set_team';
      team: TeamId;
    }
  | {
      type: 'lan:set_ready';
      ready: boolean;
    }
  | {
      type: 'lan:update_config';
      mapId?: MapId;
      maxPlayers?: number;
      scoreLimit?: number;
      fillBots?: boolean;
    }
  | {
      type: 'lan:kick';
      targetUsername: string;
    }
  | {
      type: 'lan:start_match';
    };

export type ServerToClientMessage =
  | {
      type: 'pong';
      t: number;
    }
  | {
      type: 'auth:ok';
      profile: AccountProfile;
    }
  | {
      type: 'auth:error';
      message: string;
    }
  | {
      type: 'social:update';
      friends: FriendInfo[];
      incomingRequests: string[];
      outgoingRequests: string[];
    }
  | {
      type: 'lobby:state';
      lobbyId: string;
      mapId: MapId;
      members: LobbyMember[];
    }
  | {
      type: 'lobby:invite_received';
      invite: LobbyInvitePayload;
    }
  | {
      type: 'lobby:notice';
      message: string;
    }
  | {
      type: 'lobby:kicked';
      reason?: string;
    }
  | {
      type: 'lan:rooms';
      rooms: LanRoomSummary[];
    }
  | {
      type: 'lan:room_state';
      room: LanRoomState | null;
    }
  | {
      type: 'lan:kicked';
      reason?: string;
    }
  | {
      type: 'room:joined';
      playerId: string;
      roomCode: string;
      mapId: MapId;
      team: TeamId;
      spawn: Vec3;
      yaw: number;
      match: MatchStatePayload;
    }
  | {
      type: 'room:error';
      message: string;
    }
  | {
      type: 'match:tick';
      match: MatchStatePayload;
      serverTime: number;
    }
  | {
      type: 'combat:shot';
      shooterId: string;
      weaponId: WeaponId;
      origin: Vec3;
      hitPoint: Vec3;
      hitNormal?: Vec3;
      fireSound?: WeaponFireAudioConfig;
      firePitchMult?: number;
      fireBassBoost?: number;
    }
  | {
      type: 'combat:hit_confirm';
      targetId: string;
      damage: number;
      headshot: boolean;
      killed: boolean;
      clientShotId: string;
    }
  | {
      type: 'combat:damaged';
      attackerId: string;
      attackerX: number;
      attackerZ: number;
      damage: number;
      healthRemaining: number;
    }
  | {
      type: 'combat:kill';
      event: KillFeedEvent;
    }
  | {
      type: 'player:respawn';
      playerId: string;
      spawn: Vec3;
      yaw: number;
    };
