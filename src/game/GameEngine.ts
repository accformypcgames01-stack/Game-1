import * as THREE from 'three';
import { ArenaWorld } from './arenaScene';
import { audioEngine } from './audio';
import {
  buildOperatorRig,
  disposeOperatorRig,
  getSkinKey,
  OperatorRig,
  updateOperatorRig,
} from './characterModels';
import {
  ActorObstacle,
  ClimbLedgeCandidate,
  findClimbableLedge,
  hasStandingHeadroom,
  pickRandomGroundSpot,
  raycastArenaBoxes,
  resolvePlayerMovementStep,
} from './mapData';
import { LanDirectP2pSession } from './lanDirectP2p';
import { OfflineSkirmishSim } from './offlineSim';
import {
  AccountProfile,
  BotDifficulty,
  ClientToServerMessage,
  EliminationEffectConfig,
  FriendInfo,
  GameMode,
  HudControlKey,
  KillFeedEvent,
  LanRoomState,
  LanRoomSummary,
  LoadoutConfig,
  LobbyInvitePayload,
  LobbyMember,
  MapId,
  MatchStatePayload,
  OperatorSkin,
  PlayerSnapshot,
  ScopeSensitivitySet,
  ServerToClientMessage,
  StanceState,
  TeamId,
  UserSettings,
  Vec3,
  WeaponFireAudioConfig,
  WeaponId,
  WeaponSkin,
} from './types';
import { buildWeaponViewModel, evaluateInspectAnimation, WeaponViewModel } from './weaponModels';
import {
  CODM_MOVEMENT,
  DEFAULT_ELIMINATION_EFFECTS,
  DEFAULT_OPERATOR_SKIN,
  DEFAULT_SETTINGS,
  WEAPONS,
  normalizeSettings,
  resolveEliminationEffect,
} from './weapons';

export type SceneMode = 'auth' | 'home' | 'vs_lobby' | 'playing';

export interface HudSnapshot {
  fps: number;
  health: number;
  maxHealth: number;
  alive: boolean;
  respawnSeconds: number;
  weaponId: WeaponId;
  activeSlot: 'primary' | 'secondary';
  ammoInMag: number;
  ammoReserve: number;
  isReloading: boolean;
  reloadProgress: number;
  isAds: boolean;
  adsBlend: number;
  stance: StanceState;
  autoSprintLocked: boolean;
  speedMps: number;
  tacSprintEnergy: number;
  crosshairSpreadPx: number;
  hitmarker: {
    active: boolean;
    headshot: boolean;
    killed: boolean;
    seq: number;
  };
  damageDirRad: number | null;
  damageFlashSeq: number;
  pointerLocked: boolean;
  canClimb: boolean;
  isClimbing: boolean;
  activeInputs: Record<HudControlKey, boolean>;
  moveStickVec: { x: number; y: number };
  match: MatchStatePayload | null;
  killFeed: KillFeedEvent[];
  localPlayerId: string;
  localTeam: TeamId;
  mapId: MapId;
  weaponSwitchSecondsLeft: number;
  canSwitchWeapon: boolean;
  ammoBox: Vec3 | null;
  ammoBoxDistanceM: number | null;
  ammoRefilledBanner: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onAuthSynced: (profile: AccountProfile) => void;
  onSocialUpdate: (friends: FriendInfo[], incoming: string[], outgoing: string[]) => void;
  onLobbyState: (lobbyId: string, mapId: MapId, members: LobbyMember[]) => void;
  onLobbyInvite: (invite: LobbyInvitePayload) => void;
  onLobbyKicked?: () => void;
  onLanRooms?: (rooms: LanRoomSummary[]) => void;
  onLanRoomState?: (room: LanRoomState | null) => void;
  onLanKicked?: (reason?: string) => void;
  onNotice: (message: string) => void;
  onAuthExpired?: (message: string) => void;
  onConnectionStatus: (connected: boolean) => void;
  onMatchJoined: (roomCode: string) => void;
  onOpenArmory?: () => void;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private camera: THREE.PerspectiveCamera;
  private viewModelCamera: THREE.PerspectiveCamera;
  private viewModelScene: THREE.Scene;
  private world: ArenaWorld;
  private cb: EngineCallbacks;

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private resizeObserver: ResizeObserver | null = null;

  // Scene & Network State
  public sceneMode: SceneMode = 'auth';
  public mode: GameMode = 'offline_tdm';
  public activeMatchKind: 'online' | 'lan_server' | 'lan_p2p' | 'offline' = 'offline';
  private activeMapId: MapId = 'killhouse';
  private offlineSim: OfflineSkirmishSim | null = null;
  private ws: WebSocket | null = null;
  private wsAuthed = false;
  private customWsBase: string | null = null;
  private p2pSession: LanDirectP2pSession | null = null;
  private activeLanRoomId: string | null = null;
  private pendingLobbyCreate = false;
  private sessionToken: string | null = null;
  private pingTimer = 0;
  private reconnectTimer = 0;
  private serverMatch: MatchStatePayload | null = null;
  private localPlayerId = 'local_player';
  private localTeam: TeamId = 'blue';
  private lastNetSendAt = 0;

  // Showcase Rigs (Home Hero + VS Lobby Left/Right operators)
  private homeHeroRig: OperatorRig;
  private vsLeftRig: OperatorRig;
  private vsRightRig: OperatorRig | null = null;
  private vsMembers: LobbyMember[] = [];
  private localUsername = 'Operator';
  private localSkin: OperatorSkin = DEFAULT_OPERATOR_SKIN;

  // Player CODM kinematics
  private pos = new THREE.Vector3(0, 0, 31.5);
  private vel = new THREE.Vector3(0, 0, 0);
  private yaw = 0;
  private pitch = 0;
  private grounded = true;
  private stance: StanceState = 'stand';
  private crouchHeld = false;
  private proneToggled = false;
  private slideTimer = 0;
  private slideCooldown = 0;
  private slideDir = new THREE.Vector3(0, 0, -1);
  private tacSprintEnergy = 1.0;
  private tacSprintActive = false;
  private lastShiftDownAt = 0;
  private bobPhase = 0;
  private lastStepPhase = 0;
  private cameraRoll = 0;
  private landingDip = 0;
  private slideDustTimer = 0;
  private currentEyeHeight = CODM_MOVEMENT.EYE_STAND;

  // Weapon & combat state
  private loadout: LoadoutConfig = { primary: 'krm_glorious_blaze', secondary: 'laser_sword' };
  private activeSlot: 'primary' | 'secondary' = 'primary';
  private weaponId: WeaponId = 'krm_glorious_blaze';
  private magAmmo: Record<'primary' | 'secondary', number> = { primary: 8, secondary: 1 };
  private reserveAmmo: Record<'primary' | 'secondary', number> = { primary: 32, secondary: 1 };
  private reloading = false;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private triggerDown = false;
  private semiAutoFired = false;
  private adsButtonDown = false;
  private adsAutoByFire = false;
  private adsPressDownAt = 0;
  private lastAdsTapAt = 0;
  private adsBlend = 0;
  private recoilOffsetPitch = 0;
  private recoilOffsetYaw = 0;
  private firingRollKick = 0;
  private muzzleFlashTimer = 0;
  private chamberAnimTimer = 0;
  private chamberAnimDuration = 0.45;
  private knifeSwingTimer = 0;
  private inspectTimer = 0;
  private inspectDuration = 1.85;
  public autoSprintLocked = false;
  private burstRemaining = 0;
  private burstTimer = 0;
  private queuedBoltShot = false;
  private queuedBoltShotExpires = 0;
  private fireFromLeftBtn = false;

  // Viewmodels, weapon skins & remote operator rigs
  private weaponSkins: WeaponSkin[] = [];
  private equippedWeaponSkins: Partial<Record<WeaponId, string>> = {};
  private weaponElimEffects: Partial<Record<WeaponId, EliminationEffectConfig>> = {};
  private viewModels: Partial<Record<WeaponId, WeaponViewModel>> = {};
  private activeViewModel: WeaponViewModel | null = null;
  private operatorRigs = new Map<string, OperatorRig>();

  // HUD feedback state
  private localHealth = 100;
  private localAlive = true;
  private localRespawnTimer = 0;
  private killFeed: KillFeedEvent[] = [];
  private hitmarkerSeq = 0;
  private hitmarkerTimer = 0;
  private hitmarkerHeadshot = false;
  private hitmarkerKilled = false;
  private damageFlashSeq = 0;
  private damageDirRad: number | null = null;
  private damageDirTimer = 0;
  private lastHudPush = 0;
  private pointerLocked = false;
  private lastFrameRenderAt = 0;
  private spawnWeaponSwitchTimer = 0;
  private activeAmmoBox: Vec3 | null = null;
  private ammoRefilledTimer = 0;

  // Parkour & Manual Ledge Climbing state
  private climbCandidate: ClimbLedgeCandidate | null = null;
  private climbing = false;
  private climbTimer = 0;
  private climbDuration = 0.38;
  private climbStart = new THREE.Vector3();
  private climbEnd = new THREE.Vector3();
  private lastMoveStick = { x: 0, y: 0 };
  private touchPulseTimers: Partial<Record<HudControlKey, number>> = {};

  // Input & Settings
  private keys = new Set<string>();
  public settings: UserSettings = structuredClone(DEFAULT_SETTINGS);
  public touchMove = { x: 0, y: 0 };
  public touchLookDelta = { x: 0, y: 0 };
  private lastGyroSample: { alpha: number; beta: number; gamma: number } | null = null;

  constructor(container: HTMLElement, cb: EngineCallbacks) {
    this.container = container;
    this.cb = cb;

    this.isSoftwareGl = detectSoftwareGl();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.08, 280);
    this.camera.rotation.order = 'YXZ';

    this.viewModelCamera = new THREE.PerspectiveCamera(62, aspect, 0.02, 10);
    this.viewModelScene = new THREE.Scene();
    const vmHemi = new THREE.HemisphereLight(0xe2e8f0, 0x475569, 1.05);
    const vmDir = new THREE.DirectionalLight(0xfff1d6, 1.8);
    vmDir.position.set(1.5, 2.5, 1.5);
    this.viewModelScene.add(vmHemi, vmDir);

    this.world = new ArenaWorld(this.renderer, this.isSoftwareGl);

    // Home Hero showcase character standing on the yellow center stripe
    this.homeHeroRig = buildOperatorRig('Operator', 'red', false, this.loadout.primary);
    this.homeHeroRig.root.position.set(0, 0, 26);
    this.homeHeroRig.root.rotation.y = Math.PI; // face camera (+Z)
    this.world.scene.add(this.homeHeroRig.root);

    // VS Lobby Left showcase character standing on left podium
    this.vsLeftRig = buildOperatorRig('Operator', 'red', true, this.loadout.primary, 'Gun: KRM');
    this.vsLeftRig.root.position.set(-2.3, 0.18, 28.5);
    this.vsLeftRig.root.rotation.y = Math.PI;
    this.vsLeftRig.root.visible = false;
    this.world.scene.add(this.vsLeftRig.root);

    this.initViewModels();
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.world.scene, this.camera);
    }

    this.bindEvents();
    this.clock.start();
    this.tick();
  }

  private getActiveWeaponSkin(weaponId: WeaponId = this.weaponId): WeaponSkin | null {
    const skinId = this.equippedWeaponSkins[weaponId];
    if (!skinId || skinId === 'default') return null;
    return this.weaponSkins.find((s) => s.id === skinId && s.weaponId === weaponId) || null;
  }

  private disposeSingleViewModel(vm: WeaponViewModel) {
    this.viewModelScene.remove(vm.group);
    vm.group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else if (mesh.material) {
          mesh.material.dispose();
        }
      }
    });
  }

  private disposeViewModels() {
    for (const vm of Object.values(this.viewModels)) {
      if (!vm) continue;
      this.disposeSingleViewModel(vm);
    }
    this.viewModels = {};
    this.activeViewModel = null;
  }

  private rebuildWeaponViewModel(id: WeaponId) {
    const existing = this.viewModels[id];
    if (existing) {
      this.disposeSingleViewModel(existing);
    }
    const vm = buildWeaponViewModel(id, this.getActiveWeaponSkin(id));
    vm.group.visible = this.sceneMode === 'playing' && id === this.weaponId;
    this.viewModelScene.add(vm.group);
    this.viewModels[id] = vm;
    if (id === this.weaponId) {
      this.activeViewModel = vm;
    }
  }

  private initViewModels() {
    this.disposeViewModels();
    const ids = Object.keys(WEAPONS) as WeaponId[];
    for (const id of ids) {
      const skin = this.getActiveWeaponSkin(id);
      const vm = buildWeaponViewModel(id, skin);
      vm.group.visible = false;
      this.viewModelScene.add(vm.group);
      this.viewModels[id] = vm;
    }
    this.switchSlot(this.activeSlot, true);
  }

  public setWeaponSkins(skins: WeaponSkin[], equipped: Partial<Record<WeaponId, string>>) {
    this.weaponSkins = skins || [];
    this.equippedWeaponSkins = equipped || {};
    this.initViewModels();
  }

  public setWeaponElimEffects(effects: Partial<Record<WeaponId, EliminationEffectConfig>>) {
    this.weaponElimEffects = effects || {};
  }

  private pulseInput(key: HudControlKey, durationSec = 0.16) {
    this.touchPulseTimers[key] = Math.max(this.touchPulseTimers[key] ?? 0, durationSec);
  }

  public toggleAutoSprint(): boolean {
    this.autoSprintLocked = !this.autoSprintLocked;
    this.pulseInput('autoSprint', 0.22);
    this.pushHud(true);
    return this.autoSprintLocked;
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('deviceorientation', this.handleDeviceOrientation);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    }
  }

  private unbindEvents() {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewModelCamera.aspect = w / h;
    this.viewModelCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked) {
      this.keys.clear();
      this.triggerDown = false;
      this.adsButtonDown = false;
    }
    this.pushHud(true);
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.sceneMode === 'playing') e.preventDefault();
  };

  public requestPointerLock() {
    if (this.sceneMode === 'playing' && !this.settings.showTouchControls && document.pointerLockElement !== this.renderer.domElement) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public exitPointerLock() {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  public setActiveMap(mapId: MapId) {
    this.activeMapId = mapId;
    if (this.world.currentMapId !== mapId) {
      this.world.loadMap(mapId);
    }
  }

  public setSceneMode(mode: SceneMode) {
    this.sceneMode = mode;
    if (mode !== 'playing' && this.world.currentMapId !== 'killhouse') {
      this.world.loadMap('killhouse');
    }
    this.homeHeroRig.root.visible = mode === 'home';
    this.world.vsGroup.visible = mode === 'vs_lobby';
    this.vsLeftRig.root.visible = mode === 'vs_lobby';
    if (this.vsRightRig) {
      this.vsRightRig.root.visible = mode === 'vs_lobby';
    }
    if (mode !== 'playing') {
      this.lastGyroSample = null;
      this.exitPointerLock();
    }
  }

  public updateShowcaseProfile(username: string, loadout: LoadoutConfig, skin?: OperatorSkin) {
    this.localUsername = username;
    if (skin) {
      this.localSkin = skin;
    }
    this.setLoadout(loadout);

    this.world.scene.remove(this.homeHeroRig.root);
    disposeOperatorRig(this.homeHeroRig);
    this.homeHeroRig = buildOperatorRig(username, 'red', false, loadout.primary, '', this.localSkin);
    this.homeHeroRig.root.position.set(0, 0, 26);
    this.homeHeroRig.root.rotation.y = Math.PI;
    this.homeHeroRig.root.visible = this.sceneMode === 'home';
    this.world.scene.add(this.homeHeroRig.root);

    this.world.scene.remove(this.vsLeftRig.root);
    disposeOperatorRig(this.vsLeftRig);
    this.vsLeftRig = buildOperatorRig(
      username,
      'red',
      true,
      loadout.primary,
      `Gun: ${WEAPONS[loadout.primary].shortName}`,
      this.localSkin,
    );
    this.vsLeftRig.root.position.set(-2.3, 0.18, 28.5);
    this.vsLeftRig.root.rotation.y = Math.PI;
    this.vsLeftRig.root.visible = this.sceneMode === 'vs_lobby';
    this.world.scene.add(this.vsLeftRig.root);
  }

  private updateVsStageMembers(members: LobbyMember[]) {
    this.vsMembers = members;
    const other = members.find((m) => m.username.toLowerCase() !== this.localUsername.toLowerCase());
    if (this.vsRightRig) {
      this.world.scene.remove(this.vsRightRig.root);
      disposeOperatorRig(this.vsRightRig);
      this.vsRightRig = null;
    }
    if (other) {
      this.vsRightRig = buildOperatorRig(
        other.username,
        'blue',
        true,
        other.equippedGun,
        `Gun: ${WEAPONS[other.equippedGun].shortName}`,
        other.equippedSkin,
      );
      this.vsRightRig.root.position.set(2.3, 0.18, 28.5);
      this.vsRightRig.root.rotation.y = Math.PI;
      this.vsRightRig.root.visible = this.sceneMode === 'vs_lobby';
      this.world.scene.add(this.vsRightRig.root);
    }
  }

  // Persistent Authenticated WebSocket Connection with Heartbeat & Auto-Reconnect
  public connectAuthenticatedSession(token: string, customWsBase?: string | null) {
    if (customWsBase !== undefined) {
      this.customWsBase = customWsBase;
    }
    this.sessionToken = token;
    if (token === 'offline_local') {
      this.wsAuthed = false;
      this.cb.onConnectionStatus(false);
      return;
    }
    this.openSocket();
  }

  public connectCustomLanServer(wsBase: string, token: string) {
    this.closeSocketOnly();
    this.customWsBase = wsBase.replace(/\/+$/, '');
    this.sessionToken = token;
    if (token !== 'offline_local') {
      this.openSocket();
    }
  }

  public resetToDefaultServer(token: string) {
    this.closeSocketOnly();
    this.customWsBase = null;
    this.sessionToken = token;
    if (token && token !== 'offline_local') {
      this.openSocket();
    }
  }

  public isWsConnected(): boolean {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed);
  }

  public attachLanP2pSession(session: LanDirectP2pSession) {
    if (this.p2pSession && this.p2pSession !== session) {
      this.p2pSession.close();
    }
    this.p2pSession = session;
  }

  public detachLanP2pSession() {
    if (this.p2pSession) {
      this.p2pSession.close();
      this.p2pSession = null;
    }
  }

  private closeSocketOnly() {
    this.wsAuthed = false;
    clearInterval(this.pingTimer);
    clearTimeout(this.reconnectTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.cb.onConnectionStatus(false);
  }

  public disconnectSession() {
    this.sessionToken = null;
    this.customWsBase = null;
    this.activeLanRoomId = null;
    this.pendingLobbyCreate = false;
    this.detachLanP2pSession();
    this.cleanupActiveMatch();
    this.closeSocketOnly();
  }

  private openSocket() {
    if (!this.sessionToken || this.sessionToken === 'offline_local' || this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;

    this.wsAuthed = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = this.customWsBase ? `${this.customWsBase}/ws` : `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (!this.sessionToken || this.sessionToken === 'offline_local') return;
      this.cb.onConnectionStatus(true);
      if (this.ws === ws) {
        ws.send(JSON.stringify({ type: 'auth:session', token: this.sessionToken }));
      }
      clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
        }
      }, 10_000);
    };

    ws.onmessage = (ev) => {
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(ev.data as string) as ServerToClientMessage;
      } catch {
        return;
      }
      this.handleServerMessage(msg);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.wsAuthed = false;
      clearInterval(this.pingTimer);
      this.cb.onConnectionStatus(false);
      if (this.sessionToken && this.sessionToken !== 'offline_local' && !this.disposed) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 1500);
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.wsAuthed = false;
      this.cb.onConnectionStatus(false);
    };
  }

  public handleServerMessage(msg: ServerToClientMessage) {
    if (msg.type === 'pong') return;
    if (msg.type === 'auth:ok') {
      this.wsAuthed = true;
      this.cb.onConnectionStatus(true);
      this.cb.onAuthSynced(msg.profile);
      if (this.pendingLobbyCreate) {
        this.pendingLobbyCreate = false;
        this.sendWs({ type: 'lobby:create' });
      }
      return;
    }
    if (msg.type === 'auth:error') {
      this.sessionToken = null;
      this.pendingLobbyCreate = false;
      this.closeSocketOnly();
      this.cb.onNotice(msg.message);
      this.cb.onAuthExpired?.(msg.message);
      return;
    }
    if (msg.type === 'social:update') {
      this.cb.onSocialUpdate(msg.friends, msg.incomingRequests, msg.outgoingRequests);
      return;
    }
    if (msg.type === 'lobby:state') {
      this.updateVsStageMembers(msg.members);
      this.cb.onLobbyState(msg.lobbyId, msg.mapId, msg.members);
      return;
    }
    if (msg.type === 'lobby:invite_received') {
      this.cb.onLobbyInvite(msg.invite);
      return;
    }
    if (msg.type === 'lobby:notice') {
      this.cb.onNotice(msg.message);
      return;
    }
    if (msg.type === 'lobby:kicked') {
      this.updateVsStageMembers([]);
      this.cb.onNotice(msg.reason || 'You were removed from the lobby.');
      this.cb.onLobbyKicked?.();
      return;
    }
    if (msg.type === 'lan:rooms') {
      this.cb.onLanRooms?.(msg.rooms);
      return;
    }
    if (msg.type === 'lan:room_state') {
      this.activeLanRoomId = msg.room ? msg.room.roomId : null;
      this.cb.onLanRoomState?.(msg.room);
      return;
    }
    if (msg.type === 'lan:kicked') {
      this.activeLanRoomId = null;
      this.cb.onNotice(msg.reason || 'You were removed from the LAN room.');
      this.cb.onLanKicked?.(msg.reason);
      return;
    }
    if (msg.type === 'room:error') {
      this.cb.onNotice(msg.message);
      this.leaveMatchToLobby();
      return;
    }
    if (msg.type === 'room:joined') {
      this.mode = 'online_tdm';
      if (this.p2pSession && (this.p2pSession.isConnected() || msg.roomCode === 'WIFI')) {
        this.activeMatchKind = 'lan_p2p';
      } else if (msg.roomCode.startsWith('LAN-') || this.activeLanRoomId) {
        this.activeMatchKind = 'lan_server';
      } else {
        this.activeMatchKind = 'online';
      }
      this.offlineSim = null;
      this.localPlayerId = msg.playerId;
      this.localTeam = msg.team;
      this.serverMatch = msg.match;
      this.killFeed = [];
      this.activeAmmoBox = null;
      this.ammoRefilledTimer = 0;
      this.world.setAmmoBox(null);
      this.world.clearEffects();
      for (const rig of this.operatorRigs.values()) {
        this.world.scene.remove(rig.root);
        disposeOperatorRig(rig);
      }
      this.operatorRigs.clear();
      this.setActiveMap(msg.mapId);
      this.respawnLocal(msg.spawn, msg.yaw);
      this.setSceneMode('playing');
      this.cb.onMatchJoined(msg.roomCode);
      this.requestPointerLock();
      return;
    }
    if (msg.type === 'match:tick') {
      this.serverMatch = msg.match;
      const me = msg.match.players.find((p) => p.id === this.localPlayerId);
      if (me) {
        this.localHealth = me.health;
        this.localAlive = me.alive;
      }
      return;
    }
    if (msg.type === 'combat:shot') {
      if (msg.shooterId !== this.localPlayerId) {
        this.handleRemoteShotVisual(
          msg.shooterId,
          msg.weaponId,
          msg.origin,
          msg.hitPoint,
          msg.hitNormal,
          msg.fireSound,
          msg.firePitchMult,
          msg.fireBassBoost,
        );
      }
      return;
    }
    if (msg.type === 'combat:hit_confirm') {
      this.triggerHitmarker(msg.headshot, msg.killed);
      return;
    }
    if (msg.type === 'combat:damaged') {
      this.handleLocalDamaged(msg.attackerX, msg.attackerZ, msg.healthRemaining);
      return;
    }
    if (msg.type === 'combat:kill') {
      this.killFeed = [msg.event, ...this.killFeed].slice(0, 5);
      this.triggerEliminationVisual(msg.event);
      if (msg.event.victimId === this.localPlayerId) {
        this.localAlive = false;
        this.localRespawnTimer = 2.2;
        this.triggerDown = false;
        this.adsButtonDown = false;
      }
      return;
    }
    if (msg.type === 'player:respawn') {
      if (msg.playerId === this.localPlayerId) {
        this.respawnLocal(msg.spawn, msg.yaw);
      }
    }
  }

  public sendWs(msg: ClientToServerMessage) {
    if (
      this.activeMatchKind === 'lan_p2p' &&
      this.p2pSession &&
      (msg.type === 'player:state' ||
        msg.type === 'player:shoot' ||
        msg.type === 'player:loadout' ||
        msg.type === 'player:skin' ||
        msg.type === 'room:restart')
    ) {
      this.p2pSession.sendClientMessage(msg);
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public createOnlineLobby() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
      this.pendingLobbyCreate = false;
      this.sendWs({ type: 'lobby:create' });
    } else {
      this.pendingLobbyCreate = true;
      if (this.sessionToken && this.sessionToken !== 'offline_local') this.openSocket();
    }
  }

  public leaveOnlineLobby() {
    this.pendingLobbyCreate = false;
    this.sendWs({ type: 'lobby:leave' });
    this.updateVsStageMembers([]);
  }

  public inviteFriendToLobby(targetUsername: string) {
    this.sendWs({ type: 'lobby:invite', targetUsername });
  }

  public respondLobbyInvite(lobbyId: string, accept: boolean) {
    this.pendingLobbyCreate = false;
    this.sendWs({ type: 'lobby:respond_invite', lobbyId, accept });
  }

  public setLobbyMap(mapId: MapId) {
    this.sendWs({ type: 'lobby:set_map', mapId });
  }

  public setLobbyReady(ready: boolean) {
    this.sendWs({ type: 'lobby:set_ready', ready });
  }

  public kickLobbyMember(targetUsername: string) {
    this.sendWs({ type: 'lobby:kick', targetUsername });
  }

  public requestLanRooms() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthed) {
      this.sendWs({ type: 'lan:list_rooms' });
    } else if (this.sessionToken && this.sessionToken !== 'offline_local') {
      this.openSocket();
    }
  }

  public createLanRoom(opts: {
    roomName?: string;
    mapId?: MapId;
    maxPlayers?: number;
    scoreLimit?: number;
    fillBots?: boolean;
  }) {
    this.sendWs({ type: 'lan:create_room', ...opts });
  }

  public joinLanRoom(roomId: string) {
    this.sendWs({ type: 'lan:join_room', roomId });
  }

  public leaveLanRoom() {
    this.activeLanRoomId = null;
    this.sendWs({ type: 'lan:leave_room' });
  }

  public setLanTeam(team: TeamId) {
    this.sendWs({ type: 'lan:set_team', team });
  }

  public setLanReady(ready: boolean) {
    this.sendWs({ type: 'lan:set_ready', ready });
  }

  public updateLanConfig(opts: {
    mapId?: MapId;
    maxPlayers?: number;
    scoreLimit?: number;
    fillBots?: boolean;
  }) {
    this.sendWs({ type: 'lan:update_config', ...opts });
  }

  public kickLanMember(targetUsername: string) {
    this.sendWs({ type: 'lan:kick', targetUsername });
  }

  public startLanMatch() {
    this.sendWs({ type: 'lan:start_match' });
  }

  public sendSkinUpdate(skin: OperatorSkin) {
    this.localSkin = skin;
    this.sendWs({ type: 'player:skin', skin });
  }

  public startOnlineLobbyMatch() {
    this.sendWs({ type: 'lobby:start_match' });
  }

  public startOfflineMatch(
    playerName: string,
    loadout: LoadoutConfig,
    botCount: number,
    difficulty: BotDifficulty,
    mapId: MapId = 'killhouse',
    skin: OperatorSkin = this.localSkin,
  ) {
    this.cleanupActiveMatch();
    this.mode = 'offline_tdm';
    this.activeMatchKind = 'offline';
    this.localPlayerId = 'local_player';
    this.localTeam = 'blue';
    this.localSkin = skin;
    this.setLoadout(loadout);
    this.setActiveMap(mapId);
    this.killFeed = [];

    const scoreLimit = Math.max(10, botCount * 5);
    this.offlineSim = new OfflineSkirmishSim(
      playerName,
      loadout,
      botCount,
      difficulty,
      scoreLimit,
      {
        onShotVisual: (shooterId, wId, origin, hitPoint, hitNormal) => {
          this.handleRemoteShotVisual(shooterId, wId, origin, hitPoint, hitNormal);
        },
        onHitConfirm: (_dmg, headshot, killed) => {
          this.triggerHitmarker(headshot, killed);
        },
        onPlayerDamaged: (ax, az, _dmg, hp) => {
          this.handleLocalDamaged(ax, az, hp);
        },
        onKillEvent: (ev) => {
          this.killFeed = [ev, ...this.killFeed].slice(0, 5);
          this.triggerEliminationVisual(ev);
          if (ev.victimId === this.localPlayerId) {
            this.localAlive = false;
            this.localRespawnTimer = 2.0;
            this.triggerDown = false;
            this.adsButtonDown = false;
          }
        },
        onLocalRespawn: (spawn, yaw) => {
          this.respawnLocal(spawn, yaw);
        },
      },
      mapId,
      skin,
    );

    const sp = this.offlineSim.localPlayer;
    this.respawnLocal({ x: sp.x, y: sp.y, z: sp.z }, sp.yaw);
    this.setSceneMode('playing');
    this.cb.onMatchJoined('OFFLINE');
    this.requestPointerLock();
  }

  public leaveMatchToLobby() {
    const kind = this.activeMatchKind;
    this.cleanupActiveMatch();
    if (kind === 'lan_p2p') {
      this.detachLanP2pSession();
    }
    this.setSceneMode(kind === 'online' ? 'vs_lobby' : 'home');
    this.pushHud(true);
  }

  public restartOnlineMatch() {
    this.sendWs({ type: 'room:restart' });
  }

  private cleanupActiveMatch() {
    if (this.activeMatchKind !== 'lan_p2p' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'room:leave' }));
    }
    this.offlineSim = null;
    this.serverMatch = null;
    this.activeAmmoBox = null;
    this.spawnWeaponSwitchTimer = 0;
    this.ammoRefilledTimer = 0;
    this.world.setAmmoBox(null);
    this.world.clearEffects();
    for (const rig of this.operatorRigs.values()) {
      this.world.scene.remove(rig.root);
      disposeOperatorRig(rig);
    }
    this.operatorRigs.clear();
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.sceneMode !== 'playing') return;
    if (e.code === 'Tab') e.preventDefault();

    const wasDown = this.keys.has(e.code);
    this.keys.add(e.code);

    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !wasDown) {
      const now = performance.now();
      if (now - this.lastShiftDownAt < 320 && this.tacSprintEnergy > 0.22) {
        this.tacSprintActive = true;
      }
      this.lastShiftDownAt = now;
    }

    if ((e.code === 'KeyC' || e.code === 'ControlLeft') && !wasDown) {
      this.triggerCrouchOrSlide();
    }
    if (e.code === 'KeyZ' && !wasDown) {
      this.triggerProne();
    }
    if (e.code === 'Space' && !wasDown) {
      e.preventDefault();
      this.triggerJumpOrSlideCancel();
    }
    if (e.code === 'KeyV' && !wasDown) {
      this.triggerManualClimb();
    }
    if (e.code === 'KeyR' && !wasDown) {
      this.startReload();
    }
    if (e.code === 'Digit1') this.switchSlot('primary');
    if (e.code === 'Digit2') this.switchSlot('secondary');
    if (e.code === 'KeyQ' && !wasDown) {
      this.switchSlot(this.activeSlot === 'primary' ? 'secondary' : 'primary');
    }
    if (e.code === 'KeyF' && !wasDown) {
      this.triggerWeaponInspect();
    }
    if (e.code === 'KeyG' && !wasDown) {
      if (!this.canOpenArmory()) {
        this.cb.onNotice('Weapon switching is only available for 5s after respawning.');
        return;
      }
      this.triggerDown = false;
      this.adsButtonDown = false;
      this.exitPointerLock();
      this.cb.onOpenArmory?.();
    }
    if (e.code === 'KeyE' && !wasDown) {
      this.toggleOrHoldAds(true);
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyC' || e.code === 'ControlLeft') {
      this.crouchHeld = false;
    }
    if (e.code === 'KeyE') {
      this.toggleOrHoldAds(false);
    }
  };

  private getScopeSensitivityScale(isGyro: boolean, isFiring: boolean): number {
    const set: ScopeSensitivitySet = isGyro
      ? isFiring
        ? this.settings.gyroFiringSens
        : this.settings.gyroCameraSens
      : isFiring
        ? this.settings.firingSens
        : this.settings.cameraSens;

    const spec = WEAPONS[this.weaponId];
    const targetSens =
      spec.category === 'Sniper' ? set.sniper : spec.category === 'Shotgun' ? set.tactical : set.ads;

    let blend = this.adsBlend;
    if (this.settings.sensitivitySwitch === 'after_aiming') {
      blend = this.adsBlend >= 0.88 ? 1 : 0;
    } else if (this.settings.sensitivitySwitch === 'while_opening_ads') {
      blend = this.adsButtonDown || this.adsBlend > 0.12 ? Math.max(this.adsBlend, 0.7) : 0;
    }
    const effective = THREE.MathUtils.lerp(set.standard, targetSens, blend);
    return effective / 90;
  }

  private applyRotationAccel(delta: number): number {
    if (this.settings.rotationMode === 'fixed_speed' || this.settings.speedAcceleration <= 0) {
      return delta;
    }
    const accelFactor = this.settings.speedAcceleration / 100;
    const boostCap = this.settings.rotationMode === 'speed_accel' ? 0.9 : 0.55;
    const boost = Math.min(boostCap, Math.abs(delta) * 0.022 * accelFactor);
    return delta * (1 + boost);
  }

  private handleMouseMove = (e: MouseEvent) => {
    if (this.sceneMode !== 'playing' || !this.pointerLocked || !this.localAlive) return;
    const isFiring = this.triggerDown || this.muzzleFlashTimer > 0;
    const sensScale = this.getScopeSensitivityScale(false, isFiring);
    const sens = 0.0021 * sensScale;
    const dx = this.applyRotationAccel(e.movementX);
    const dy = this.applyRotationAccel(e.movementY);
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.48, 1.48);
  };

  private handleDeviceOrientation = (e: DeviceOrientationEvent) => {
    const gyroEnabled =
      this.settings.gyroMode === 'always_on' ||
      (this.settings.gyroMode === 'while_ads' && (this.adsButtonDown || this.adsBlend > 0.2)) ||
      (this.settings.gyroscope && this.settings.gyroMode !== 'off');

    if (this.sceneMode !== 'playing' || !this.localAlive || !gyroEnabled) {
      this.lastGyroSample = null;
      return;
    }
    if (e.alpha === null || e.beta === null || e.gamma === null) return;

    if (!this.lastGyroSample) {
      this.lastGyroSample = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
      return;
    }

    let dAlpha = e.alpha - this.lastGyroSample.alpha;
    if (dAlpha > 180) dAlpha -= 360;
    if (dAlpha < -180) dAlpha += 360;
    const dBeta = e.beta - this.lastGyroSample.beta;
    const dGamma = e.gamma - this.lastGyroSample.gamma;
    this.lastGyroSample = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };

    if (Math.abs(dAlpha) > 45 || Math.abs(dBeta) > 45 || Math.abs(dGamma) > 45) return;

    const screenAngle = window.screen?.orientation?.angle ?? 90;
    const isFiring = this.triggerDown || this.muzzleFlashTimer > 0;
    const sensScale = this.getScopeSensitivityScale(true, isFiring);
    const sensRad = THREE.MathUtils.degToRad(1) * sensScale;

    let rawYawDelta = dAlpha;
    let rawPitchDelta = -dGamma;
    if (screenAngle === 270 || screenAngle === -90) {
      rawPitchDelta = dGamma;
    } else if (screenAngle === 0) {
      rawPitchDelta = dBeta;
    } else if (screenAngle === 180) {
      rawPitchDelta = -dBeta;
    }

    const invX = this.settings.gyroInvertX ? -1 : 1;
    const invY = this.settings.gyroInvertY ? -1 : 1;
    this.yaw += rawYawDelta * sensRad * invX;
    this.pitch = THREE.MathUtils.clamp(this.pitch + rawPitchDelta * sensRad * invY, -1.48, 1.48);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.sceneMode !== 'playing' || !this.pointerLocked) return;
    if (e.button === 0) {
      this.setTouchFire(true);
    } else if (e.button === 2) {
      this.toggleOrHoldAds(true);
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.setTouchFire(false);
    } else if (e.button === 2) {
      this.toggleOrHoldAds(false);
    }
  };

  public triggerWeaponInspect() {
    if (!this.settings.allowWeaponInspect || !this.localAlive || this.reloading) return;
    const spec = WEAPONS[this.weaponId];
    const activeSkin = this.getActiveWeaponSkin(this.weaponId);
    this.chamberAnimTimer = 0;
    this.inspectDuration = activeSkin?.inspectAnim?.durationSec ?? (spec.isMelee ? 1.85 : 2.15);
    this.inspectTimer = this.inspectDuration;
    this.pulseInput('inspect', 0.25);
    audioEngine.playWeaponInspect(this.weaponId, activeSkin);
    this.pushHud(true);
  }

  public toggleOrHoldAds(pressed: boolean) {
    const mode = this.settings.adsMode;
    const now = performance.now();

    if (mode === 'tap') {
      if (pressed) {
        this.adsAutoByFire = false;
        this.adsButtonDown = !this.adsButtonDown;
        if (this.adsButtonDown && this.slideTimer > 0) this.slideTimer = 0;
      }
    } else if (mode === 'double_tap') {
      if (pressed) {
        if (now - this.lastAdsTapAt < 340) {
          this.adsAutoByFire = false;
          this.adsButtonDown = !this.adsButtonDown;
          if (this.adsButtonDown && this.slideTimer > 0) this.slideTimer = 0;
          this.lastAdsTapAt = 0;
        } else {
          this.lastAdsTapAt = now;
        }
      }
    } else if (mode === 'tap_and_hold' || mode === 'hybrid') {
      if (pressed) {
        this.adsPressDownAt = now;
        this.adsAutoByFire = false;
        this.adsButtonDown = !this.adsButtonDown;
        if (this.adsButtonDown && this.slideTimer > 0) this.slideTimer = 0;
      } else if (now - this.adsPressDownAt > 240) {
        this.adsButtonDown = false;
      }
    } else {
      this.adsAutoByFire = false;
      this.adsButtonDown = pressed;
      if (pressed && this.slideTimer > 0) this.slideTimer = 0;
    }
    if (this.sceneMode === 'playing') this.pushHud(true);
  }

  public setTouchFire(down: boolean, fromLeftFire = false) {
    const spec = WEAPONS[this.weaponId];
    const classBehavior =
      spec.category === 'Sniper'
        ? this.settings.weaponClassModes.sniper
        : spec.category === 'Shotgun'
          ? this.settings.weaponClassModes.shotgun
          : 'hipfire';

    const autoAdsOnFire =
      !spec.isMelee &&
      !fromLeftFire &&
      this.settings.mpFiringMode === 'advanced' &&
      this.settings.oneTapAdsFire &&
      classBehavior !== 'hipfire';

    const isBoltAction = spec.category === 'Sniper' && spec.id !== 'rytec_amr';

    if (down) {
      this.inspectTimer = 0;
      this.fireFromLeftBtn = fromLeftFire;

      if (isBoltAction && this.fireCooldown > 0 && !this.reloading) {
        if (this.settings.boltActionPreInput) {
          this.queuedBoltShot = true;
          this.queuedBoltShotExpires = performance.now() + 720;
        } else {
          this.queuedBoltShot = false;
        }
      }

      if (autoAdsOnFire && !this.adsButtonDown) {
        this.adsButtonDown = true;
        this.adsAutoByFire = true;
      }
      this.triggerDown = true;
      this.semiAutoFired = false;
    } else {
      this.triggerDown = false;
      this.semiAutoFired = false;
      this.fireFromLeftBtn = false;
      if (this.adsAutoByFire) {
        this.adsButtonDown = false;
        this.adsAutoByFire = false;
      }
    }
    if (this.sceneMode === 'playing') this.pushHud(true);
  }

  public triggerCrouchOrSlide() {
    if (!this.localAlive) return;
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);

    if (
      this.settings.slideHint !== 'crouch' &&
      this.grounded &&
      horizSpeed >= CODM_MOVEMENT.SLIDE_MIN_SPEED &&
      this.slideCooldown <= 0 &&
      this.slideTimer <= 0
    ) {
      this.proneToggled = false;
      this.crouchHeld = false;
      this.slideTimer = CODM_MOVEMENT.SLIDE_DURATION;
      this.slideCooldown = CODM_MOVEMENT.SLIDE_COOLDOWN;

      if (horizSpeed > 0.1) {
        this.slideDir.set(this.vel.x / horizSpeed, 0, this.vel.z / horizSpeed);
      } else {
        this.slideDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      }
      const mob = WEAPONS[this.weaponId].mobilityMultiplier;
      this.vel.x = this.slideDir.x * CODM_MOVEMENT.SLIDE_INITIAL_SPEED * mob;
      this.vel.z = this.slideDir.z * CODM_MOVEMENT.SLIDE_INITIAL_SPEED * mob;
      this.pulseInput('slide', 0.22);
      audioEngine.playSlide();
    } else {
      if (this.crouchHeld) {
        const canStand = hasStandingHeadroom(
          this.pos.x,
          this.pos.y,
          this.pos.z,
          CODM_MOVEMENT.PLAYER_RADIUS,
          CODM_MOVEMENT.BODY_HEIGHT_STAND,
          this.activeMapId,
        );
        if (canStand) {
          this.crouchHeld = false;
        }
      } else {
        this.proneToggled = false;
        this.crouchHeld = true;
      }
      this.pulseInput('crouch', 0.18);
    }
    this.pushHud(true);
  }

  public triggerProne() {
    if (!this.localAlive) return;
    if (this.proneToggled) {
      const canStand = hasStandingHeadroom(
        this.pos.x,
        this.pos.y,
        this.pos.z,
        CODM_MOVEMENT.PLAYER_RADIUS,
        CODM_MOVEMENT.BODY_HEIGHT_STAND,
        this.activeMapId,
      );
      if (canStand) {
        this.proneToggled = false;
      } else {
        this.proneToggled = false;
        this.crouchHeld = true;
      }
    } else {
      this.proneToggled = true;
      this.slideTimer = 0;
      this.crouchHeld = false;
    }
    this.pulseInput('prone', 0.18);
    this.pushHud(true);
  }

  public triggerManualClimb(): boolean {
    if (!this.localAlive || this.climbing) return false;
    const cand =
      this.climbCandidate ||
      findClimbableLedge(
        this.pos,
        this.yaw,
        CODM_MOVEMENT.PLAYER_RADIUS,
        CODM_MOVEMENT.BODY_HEIGHT_STAND,
        this.activeMapId,
      );
    if (!cand) return false;

    this.proneToggled = false;
    this.crouchHeld = false;
    this.slideTimer = 0;
    this.adsButtonDown = false;
    this.adsAutoByFire = false;
    this.inspectTimer = 0;

    this.climbing = true;
    this.grounded = false;
    this.queuedBoltShot = false;
    this.vel.set(0, 0, 0);
    this.climbStart.copy(this.pos);
    this.climbEnd.set(cand.landX, cand.topY, cand.landZ);

    const baseDur = 0.26 + Math.min(0.32, cand.deltaY * 0.11);
    this.climbDuration = this.settings.fastClimb ? baseDur / 1.42 : baseDur;
    this.climbTimer = this.climbDuration;
    this.climbCandidate = null;
    this.pulseInput('climb', this.climbDuration);
    audioEngine.playClimb(cand.deltaY > 1.75);
    this.pushHud(true);
    return true;
  }

  public triggerJumpOrSlideCancel() {
    if (!this.localAlive || this.climbing) return;
    this.pulseInput('jump', 0.18);
    if (this.proneToggled || this.crouchHeld) {
      const canStand = hasStandingHeadroom(
        this.pos.x,
        this.pos.y,
        this.pos.z,
        CODM_MOVEMENT.PLAYER_RADIUS,
        CODM_MOVEMENT.BODY_HEIGHT_STAND,
        this.activeMapId,
      );
      if (canStand) {
        this.proneToggled = false;
        this.crouchHeld = false;
      } else {
        this.proneToggled = false;
        this.crouchHeld = true;
      }
      this.pushHud(true);
      return;
    }

    const movingBackward = this.keys.has('KeyS') || this.touchMove.y > 0.25;
    if (this.settings.jumpClimbCombined && !movingBackward && this.slideTimer <= 0) {
      if (this.triggerManualClimb()) {
        return;
      }
    }

    const climbMult = this.settings.fastClimb ? 1.12 : 1.0;
    if (this.slideTimer > 0) {
      const canJumpHeadroom = hasStandingHeadroom(
        this.pos.x,
        this.pos.y + 0.35,
        this.pos.z,
        CODM_MOVEMENT.PLAYER_RADIUS,
        CODM_MOVEMENT.BODY_HEIGHT_STAND,
        this.activeMapId,
      );
      this.slideTimer = 0;
      if (!canJumpHeadroom) {
        this.crouchHeld = true;
      } else if (this.grounded) {
        this.vel.y = CODM_MOVEMENT.JUMP_VELOCITY * climbMult;
        this.grounded = false;
      }
      this.pushHud(true);
      return;
    }
    if (this.grounded) {
      this.vel.y = CODM_MOVEMENT.JUMP_VELOCITY * climbMult;
      this.grounded = false;
    }
    this.pushHud(true);
  }

  public startReload() {
    const spec = WEAPONS[this.weaponId];
    if (spec.isMelee || this.reloading) return;
    if (this.magAmmo[this.activeSlot] >= spec.magSize || this.reserveAmmo[this.activeSlot] <= 0) return;

    this.reloading = true;
    this.reloadTimer = spec.reloadTimeMs / 1000;
    this.chamberAnimTimer = 0;
    this.burstRemaining = 0;
    this.burstTimer = 0;
    this.queuedBoltShot = false;
    this.adsButtonDown = false;
    this.pulseInput('reload', 0.2);
    audioEngine.playReload();
    this.pushHud(true);
  }

  public switchSlot(slot: 'primary' | 'secondary', instant = false) {
    this.activeSlot = slot;
    const nextId = slot === 'primary' ? this.loadout.primary : this.loadout.secondary;
    this.weaponId = nextId;
    this.reloading = false;
    this.reloadTimer = 0;
    this.chamberAnimTimer = 0;
    this.burstRemaining = 0;
    this.burstTimer = 0;
    this.queuedBoltShot = false;
    if (!instant) {
      this.fireCooldown = 0.16;
      this.pulseInput('swap', 0.2);
    }

    Object.entries(this.viewModels).forEach(([id, vm]) => {
      if (vm) vm.group.visible = id === nextId;
    });
    this.activeViewModel = this.viewModels[nextId] || null;
    if (!instant) this.pushHud(true);
  }

  public setLoadout(loadout: LoadoutConfig) {
    this.loadout = { ...loadout };
    const pSpec = WEAPONS[loadout.primary];
    const sSpec = WEAPONS[loadout.secondary];
    this.magAmmo = { primary: pSpec.magSize, secondary: sSpec.magSize };
    this.reserveAmmo = { primary: pSpec.reserveMax, secondary: sSpec.reserveMax };
    this.switchSlot('primary', true);

    if (this.mode === 'online_tdm') {
      this.sendWs({ type: 'player:loadout', loadout, activeSlot: 'primary' });
    }
  }

  public canOpenArmory(): boolean {
    return this.sceneMode === 'playing' && this.localAlive && this.spawnWeaponSwitchTimer > 0;
  }

  public changeWeaponInMatch(
    nextLoadout: LoadoutConfig,
    targetSlot: 'primary' | 'secondary',
    equippedWeaponSkins?: Partial<Record<WeaponId, string>>,
  ): boolean {
    if (!this.localAlive || this.spawnWeaponSwitchTimer <= 0) {
      this.cb.onNotice('Weapon switching is locked. Wait until your next respawn (5s window).');
      return false;
    }

    const changedPrimary = nextLoadout.primary !== this.loadout.primary;
    const changedSecondary = nextLoadout.secondary !== this.loadout.secondary;

    if (equippedWeaponSkins) {
      const affectedIds = new Set<WeaponId>([
        nextLoadout.primary,
        nextLoadout.secondary,
        this.loadout.primary,
        this.loadout.secondary,
      ]);
      const prevEquipped = { ...this.equippedWeaponSkins };
      this.equippedWeaponSkins = { ...equippedWeaponSkins };
      for (const wid of affectedIds) {
        if ((prevEquipped[wid] || 'default') !== (this.equippedWeaponSkins[wid] || 'default')) {
          this.rebuildWeaponViewModel(wid);
        }
      }
    }

    this.loadout = { ...nextLoadout };
    if (changedPrimary) {
      const pSpec = WEAPONS[nextLoadout.primary];
      this.magAmmo.primary = pSpec.magSize;
      this.reserveAmmo.primary = pSpec.reserveMax;
      if (this.activeAmmoBox) {
        this.activeAmmoBox = null;
        this.world.setAmmoBox(null);
      }
    }
    if (changedSecondary) {
      const sSpec = WEAPONS[nextLoadout.secondary];
      this.magAmmo.secondary = sSpec.magSize;
      this.reserveAmmo.secondary = sSpec.reserveMax;
    }

    this.inspectTimer = 0;
    this.adsButtonDown = false;
    this.adsAutoByFire = false;
    this.triggerDown = false;
    this.switchSlot(targetSlot, false);

    if (this.mode === 'online_tdm') {
      this.sendWs({ type: 'player:loadout', loadout: this.loadout, activeSlot: targetSlot });
    } else if (this.offlineSim) {
      this.offlineSim.localPlayer.weaponId = this.weaponId;
    }
    this.pushHud(true);
    return true;
  }

  public applySettings(s: UserSettings) {
    this.settings = normalizeSettings(s);
    if (!this.settings.gyroscope && this.settings.gyroMode === 'off') {
      this.lastGyroSample = null;
    }
    audioEngine.masterVolume = this.settings.volume;
    audioEngine.sfxVolume = this.settings.sfxVolume;
    audioEngine.uiVolume = this.settings.uiVolume;
    audioEngine.muted = this.settings.muted;
    audioEngine.hitSoundEnhance = this.settings.hitSoundEnhance;
    audioEngine.footstepBoost = this.settings.footstepBoost;
    audioEngine.tacticalAlerts = this.settings.tacticalAlerts;

    const wantShadow = !this.isSoftwareGl && this.settings.shadows;
    if (this.renderer.shadowMap.enabled !== wantShadow) {
      this.renderer.shadowMap.enabled = wantShadow;
      this.world.sunLight.castShadow = wantShadow;
    }

    if (!this.isSoftwareGl) {
      const dpr = window.devicePixelRatio || 1;
      const qualRatio =
        this.settings.graphicsQuality === 'low'
          ? 0.85
          : this.settings.graphicsQuality === 'medium'
            ? Math.min(dpr, 1.15)
            : this.settings.graphicsQuality === 'high'
              ? Math.min(dpr, 1.65)
              : Math.min(dpr, 2);
      this.renderer.setPixelRatio(this.settings.highResRendering ? qualRatio : Math.min(qualRatio, 1));
    }
    this.renderer.toneMappingExposure = this.settings.bloom ? 1.12 : 1.0;

    const targetVmFov = 50 + ((this.settings.weaponFovOffset - 50) / 50) * 24;
    if (Math.abs(this.viewModelCamera.fov - targetVmFov) > 0.2) {
      this.viewModelCamera.fov = targetVmFov;
      this.viewModelCamera.updateProjectionMatrix();
    }
  }

  private respawnLocal(spawn: Vec3, yaw: number) {
    this.pos.set(spawn.x, spawn.y, spawn.z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.localHealth = 100;
    this.localAlive = true;
    this.localRespawnTimer = 0;
    this.stance = 'stand';
    this.crouchHeld = false;
    this.proneToggled = false;
    this.slideTimer = 0;
    this.climbing = false;
    this.climbTimer = 0;
    this.climbCandidate = null;
    this.touchPulseTimers = {};
    this.tacSprintEnergy = 1;
    this.reloading = false;
    this.reloadTimer = 0;
    this.burstRemaining = 0;
    this.burstTimer = 0;
    this.queuedBoltShot = false;
    this.firingRollKick = 0;
    this.chamberAnimTimer = 0;
    const pSpec = WEAPONS[this.loadout.primary];
    const sSpec = WEAPONS[this.loadout.secondary];
    this.magAmmo = { primary: pSpec.magSize, secondary: sSpec.magSize };
    this.reserveAmmo = { primary: pSpec.reserveMax, secondary: sSpec.reserveMax };
    this.spawnWeaponSwitchTimer = 5.0;
    this.activeAmmoBox = null;
    this.ammoRefilledTimer = 0;
    this.world.setAmmoBox(null);
  }

  private triggerHitmarker(headshot: boolean, killed: boolean) {
    this.hitmarkerSeq += 1;
    this.hitmarkerTimer = 0.22;
    this.hitmarkerHeadshot = headshot;
    this.hitmarkerKilled = killed;
    audioEngine.playHitmarker(headshot, killed);
  }

  private handleLocalDamaged(attackerX: number, attackerZ: number, healthRemaining: number) {
    this.localHealth = healthRemaining;
    this.damageFlashSeq += 1;
    const worldAngle = Math.atan2(attackerX - this.pos.x, attackerZ - this.pos.z);
    this.damageDirRad = worldAngle + this.yaw;
    this.damageDirTimer = 1.1;
    audioEngine.playDamageTaken();
  }

  private handleRemoteShotVisual(
    shooterId: string,
    weaponId: WeaponId,
    origin: Vec3,
    hitPoint: Vec3,
    _hitNormal?: Vec3,
    fireSound?: WeaponFireAudioConfig,
    firePitchMult?: number,
    fireBassBoost?: number,
  ) {
    const spec = WEAPONS[weaponId];
    const dist = Math.hypot(origin.x - this.pos.x, origin.z - this.pos.z);
    const rig = this.operatorRigs.get(shooterId);
    if (!spec.isMelee) {
      const muzzleOrigin = rig?.muzzleFlash ? rig.muzzleFlash.getWorldPosition(_vec3B) : origin;
      const dir = {
        x: hitPoint.x - muzzleOrigin.x,
        y: hitPoint.y - muzzleOrigin.y,
        z: hitPoint.z - muzzleOrigin.z,
      };
      this.world.spawnMuzzleFire(
        { x: muzzleOrigin.x, y: muzzleOrigin.y, z: muzzleOrigin.z },
        dir,
        spec.muzzleColor,
        Boolean(spec.pellets),
      );
    }
    audioEngine.playGunshot(weaponId, dist, null, fireSound, firePitchMult, fireBassBoost);
    if (rig) rig.flashTimer = 0.065;
  }

  private triggerEliminationVisual(ev: KillFeedEvent) {
    const effect =
      ev.eliminationEffect ||
      (ev.killerId === this.localPlayerId
        ? resolveEliminationEffect(ev.weaponId, this.getActiveWeaponSkin(ev.weaponId), this.weaponElimEffects)
        : DEFAULT_ELIMINATION_EFFECTS[ev.weaponId]);
    if (!effect) return;

    const rig = this.operatorRigs.get(ev.victimId);
    if (rig) {
      rig.deadReaction = effect.victimReaction;
    }

    const pos: Vec3 =
      ev.victimPos ||
      (rig
        ? { x: rig.root.position.x, y: rig.root.position.y, z: rig.root.position.z }
        : ev.victimId === this.localPlayerId
          ? { x: this.pos.x, y: this.pos.y, z: this.pos.z }
          : { x: 0, y: 0, z: 0 });

    this.world.spawnEliminationEffect(pos, effect);
    const dist = Math.hypot(pos.x - this.pos.x, pos.y - this.pos.y, pos.z - this.pos.z);
    audioEngine.playEliminationEffect(effect, dist);
  }

  private applyAimAssist(dt: number) {
    if (!this.settings.aimAssist || !this.localAlive || this.climbing) return;
    const isAimingOrFiring =
      this.adsButtonDown || this.adsBlend > 0.25 || this.triggerDown || this.muzzleFlashTimer > 0;
    if (!isAimingOrFiring) return;

    const match = this.mode === 'online_tdm' ? this.serverMatch : this.offlineSim?.getSnapshot();
    if (!match) return;

    const eyeY = this.pos.y + this.currentEyeHeight;
    const fwdX = -Math.sin(this.yaw) * Math.cos(this.pitch);
    const fwdY = Math.sin(this.pitch);
    const fwdZ = -Math.cos(this.yaw) * Math.cos(this.pitch);

    let bestDot = 0.9945; // tight ~6 deg assist cone near crosshair
    let bestYaw = this.yaw;
    let bestPitch = this.pitch;
    let found = false;

    for (const p of match.players) {
      if (p.id === this.localPlayerId || !p.alive || p.team === this.localTeam) continue;
      const dx = p.x - this.pos.x;
      const dy = p.y + 1.15 - eyeY;
      const dz = p.z - this.pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1.2 || dist > 34) continue;

      const dot = (dx * fwdX + dy * fwdY + dz * fwdZ) / dist;
      if (dot > bestDot) {
        bestDot = dot;
        bestYaw = Math.atan2(-dx, -dz);
        bestPitch = Math.atan2(dy, Math.hypot(dx, dz));
        found = true;
      }
    }

    if (found && bestDot < 0.9997) {
      const pull = this.adsBlend > 0.3 ? 1.05 : 0.48;
      let diffY = bestYaw - this.yaw;
      while (diffY > Math.PI) diffY -= Math.PI * 2;
      while (diffY < -Math.PI) diffY += Math.PI * 2;
      const blend = Math.min(0.18, dt * pull);
      this.yaw += diffY * blend;
      this.pitch = THREE.MathUtils.lerp(this.pitch, bestPitch, blend * 0.75);
    }
  }

  private updateMovement(dt: number) {
    for (const k of Object.keys(this.touchPulseTimers) as HudControlKey[]) {
      const rem = (this.touchPulseTimers[k] ?? 0) - dt;
      if (rem <= 0) delete this.touchPulseTimers[k];
      else this.touchPulseTimers[k] = rem;
    }

    if (!this.localAlive) {
      this.climbing = false;
      this.climbCandidate = null;
      this.localRespawnTimer = Math.max(0, this.localRespawnTimer - dt);
      return;
    }

    if (Math.abs(this.touchLookDelta.x) > 0 || Math.abs(this.touchLookDelta.y) > 0) {
      const isFiring = this.triggerDown || this.muzzleFlashTimer > 0;
      const sensScale = this.getScopeSensitivityScale(false, isFiring);
      const sens = 0.004 * sensScale;
      const dx = this.applyRotationAccel(this.touchLookDelta.x);
      const dy = this.applyRotationAccel(this.touchLookDelta.y);
      this.yaw -= dx * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.48, 1.48);
      this.touchLookDelta.x = 0;
      this.touchLookDelta.y = 0;
    }

    const rawStickX =
      Math.abs(this.touchMove.x) > 0.04
        ? this.touchMove.x
        : (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const rawStickY =
      Math.abs(this.touchMove.y) > 0.04
        ? this.touchMove.y
        : (this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('KeyW') || this.autoSprintLocked ? 1 : 0);
    const stickLen = Math.hypot(rawStickX, rawStickY);
    this.lastMoveStick =
      stickLen > 1 ? { x: rawStickX / stickLen, y: rawStickY / stickLen } : { x: rawStickX, y: rawStickY };

    if (this.climbing) {
      this.climbTimer -= dt;
      const p = Math.min(1, Math.max(0, 1 - this.climbTimer / Math.max(0.15, this.climbDuration)));
      const upPhase = Math.min(1, p / 0.72);
      const easeUp = 1 - Math.pow(1 - upPhase, 2.2);
      const easeHoriz =
        p < 0.25 ? p * 0.6 : 0.15 + 0.85 * Math.pow((p - 0.25) / 0.75, 1.35);

      this.pos.x = THREE.MathUtils.lerp(this.climbStart.x, this.climbEnd.x, easeHoriz);
      this.pos.z = THREE.MathUtils.lerp(this.climbStart.z, this.climbEnd.z, easeHoriz);
      this.pos.y = THREE.MathUtils.lerp(this.climbStart.y, this.climbEnd.y, easeUp);

      const targetEye = CODM_MOVEMENT.EYE_STAND - Math.sin(p * Math.PI) * 0.14;
      this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, 18, dt);
      this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, Math.sin(p * Math.PI) * 0.045, 16, dt);
      this.stance = 'air';
      this.climbCandidate = null;

      if (this.climbTimer <= 0) {
        this.climbing = false;
        this.pos.copy(this.climbEnd);
        this.vel.set(0, 0, 0);
        this.grounded = true;
        this.stance = 'stand';
      }
      return;
    }

    this.applyAimAssist(dt);
    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);

    let inputFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    let inputRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    if (Math.abs(this.touchMove.x) > 0.05 || Math.abs(this.touchMove.y) > 0.05) {
      inputRight = this.touchMove.x;
      inputFwd = -this.touchMove.y;
    }

    if (this.keys.has('KeyS') || this.touchMove.y > 0.35 || this.crouchHeld || this.proneToggled) {
      this.autoSprintLocked = false;
    }
    if (this.autoSprintLocked && !this.adsButtonDown && Math.abs(inputFwd) < 0.05) {
      inputFwd = 1;
    }

    const inputLen = Math.hypot(inputFwd, inputRight);
    const moveFwdNorm = inputLen > 1 ? inputFwd / inputLen : inputFwd;
    const moveRightNorm = inputLen > 1 ? inputRight / inputLen : inputRight;

    const joySprintThreshold = 0.9 - (this.settings.sprintSensitivity / 100) * 0.5;
    const shiftDown = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const sprintStickTrigger = -this.touchMove.y > joySprintThreshold;
    if (this.proneToggled && this.settings.quickRunFromProne && (shiftDown || sprintStickTrigger) && moveFwdNorm > 0.5) {
      this.proneToggled = false;
    }

    const wantsSprint =
      (shiftDown || this.autoSprintLocked || (this.settings.autoSprint && moveFwdNorm > 0.45) || sprintStickTrigger) &&
      moveFwdNorm > 0.35 &&
      !this.adsButtonDown &&
      !this.crouchHeld &&
      !this.proneToggled &&
      !this.reloading;

    if (!wantsSprint) {
      this.tacSprintActive = false;
      this.tacSprintEnergy = Math.min(1, this.tacSprintEnergy + dt / CODM_MOVEMENT.TAC_SPRINT_COOLDOWN);
    } else if (this.tacSprintActive) {
      this.tacSprintEnergy -= dt / CODM_MOVEMENT.TAC_SPRINT_DURATION;
      if (this.tacSprintEnergy <= 0) {
        this.tacSprintEnergy = 0;
        this.tacSprintActive = false;
      }
    } else {
      this.tacSprintEnergy = Math.min(1, this.tacSprintEnergy + (dt * 0.4) / CODM_MOVEMENT.TAC_SPRINT_COOLDOWN);
    }

    const weaponSpec = WEAPONS[this.weaponId];
    const mob = weaponSpec.mobilityMultiplier;

    const wasSlide = this.slideTimer > 0;
    if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      this.stance = 'slide';
      const t = 1 - Math.max(0, this.slideTimer) / CODM_MOVEMENT.SLIDE_DURATION;
      const slideSpd = THREE.MathUtils.lerp(CODM_MOVEMENT.SLIDE_INITIAL_SPEED, CODM_MOVEMENT.SLIDE_END_SPEED, t * t) * mob;
      this.vel.x = this.slideDir.x * slideSpd;
      this.vel.z = this.slideDir.z * slideSpd;

      this.slideDustTimer -= dt;
      if (this.slideDustTimer <= 0 && this.grounded) {
        this.slideDustTimer = 0.075;
        this.world.spawnDustPuff({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, 2, 1.3);
      }

      if (this.slideTimer <= 0 && wasSlide) {
        const canStand = hasStandingHeadroom(
          this.pos.x,
          this.pos.y,
          this.pos.z,
          CODM_MOVEMENT.PLAYER_RADIUS,
          CODM_MOVEMENT.BODY_HEIGHT_STAND,
          this.activeMapId,
        );
        if (!canStand) {
          this.crouchHeld = true;
        }
      }
    } else {
      let maxSpeed = CODM_MOVEMENT.WALK_SPEED;
      if (this.proneToggled) {
        this.stance = 'prone';
        maxSpeed = CODM_MOVEMENT.PRONE_SPEED;
      } else if (this.crouchHeld) {
        this.stance = 'crouch';
        maxSpeed = CODM_MOVEMENT.CROUCH_SPEED;
      } else if (this.adsButtonDown && !weaponSpec.isMelee) {
        this.stance = 'stand';
        maxSpeed = CODM_MOVEMENT.ADS_SPEED;
      } else if (wantsSprint) {
        if (this.tacSprintActive) {
          this.stance = 'tac_sprint';
          maxSpeed = CODM_MOVEMENT.TAC_SPRINT_SPEED;
        } else {
          this.stance = 'sprint';
          maxSpeed = CODM_MOVEMENT.SPRINT_SPEED;
        }
      } else {
        this.stance = 'stand';
        if (moveFwdNorm < 0) maxSpeed *= CODM_MOVEMENT.BACKWARD_SCALE;
        else if (Math.abs(moveRightNorm) > Math.abs(moveFwdNorm)) maxSpeed *= CODM_MOVEMENT.STRAFE_SCALE;
      }

      if (!this.grounded) this.stance = 'air';
      maxSpeed *= mob;

      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      const rightX = Math.cos(this.yaw);
      const rightZ = -Math.sin(this.yaw);

      const wishX = fwdX * moveFwdNorm + rightX * moveRightNorm;
      const wishZ = fwdZ * moveFwdNorm + rightZ * moveRightNorm;
      const wishLen = Math.hypot(wishX, wishZ);

      const targetVx = wishLen > 0.01 ? (wishX / wishLen) * maxSpeed * Math.min(1, wishLen) : 0;
      const targetVz = wishLen > 0.01 ? (wishZ / wishLen) * maxSpeed * Math.min(1, wishLen) : 0;

      const rate = this.grounded
        ? wishLen > 0.01
          ? CODM_MOVEMENT.GROUND_ACCEL
          : CODM_MOVEMENT.GROUND_DECEL
        : CODM_MOVEMENT.AIR_ACCEL;

      const alpha = 1 - Math.exp(-rate * dt);
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVx, alpha);
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVz, alpha);
    }

    const wasGrounded = this.grounded;
    const preLandVelY = this.vel.y;
    this.vel.y -= CODM_MOVEMENT.GRAVITY * dt;
    const nextX = this.pos.x + this.vel.x * dt;
    const nextY = this.pos.y + this.vel.y * dt;
    const nextZ = this.pos.z + this.vel.z * dt;

    const bodyH =
      this.stance === 'crouch'
        ? CODM_MOVEMENT.BODY_HEIGHT_CROUCH
        : this.stance === 'slide'
          ? CODM_MOVEMENT.BODY_HEIGHT_SLIDE
          : this.stance === 'prone'
            ? CODM_MOVEMENT.BODY_HEIGHT_PRONE
            : CODM_MOVEMENT.BODY_HEIGHT_STAND;

    const activeMatch = this.mode === 'online_tdm' ? this.serverMatch : this.offlineSim?.getSnapshot();
    const otherActors: ActorObstacle[] | undefined = activeMatch
      ? activeMatch.players
          .filter((p) => p.id !== this.localPlayerId && p.alive)
          .map((p) => ({
            id: p.id,
            x: p.x,
            y: p.y,
            z: p.z,
            radius: CODM_MOVEMENT.PLAYER_RADIUS,
            height:
              p.stance === 'crouch'
                ? CODM_MOVEMENT.BODY_HEIGHT_CROUCH
                : p.stance === 'slide'
                  ? CODM_MOVEMENT.BODY_HEIGHT_SLIDE
                  : p.stance === 'prone'
                    ? CODM_MOVEMENT.BODY_HEIGHT_PRONE
                    : CODM_MOVEMENT.BODY_HEIGHT_STAND,
          }))
      : undefined;

    const resolved = resolvePlayerMovementStep(
      { x: this.pos.x, y: this.pos.y, z: this.pos.z },
      { x: nextX, y: nextY, z: nextZ },
      this.vel.y,
      CODM_MOVEMENT.PLAYER_RADIUS,
      bodyH,
      this.activeMapId,
      otherActors,
    );

    this.pos.set(resolved.x, resolved.y, resolved.z);
    if (resolved.hitCeiling && this.vel.y > 0) {
      this.vel.y = 0;
    }

    if (resolved.grounded && this.vel.y <= 0) {
      this.vel.y = 0;
      this.grounded = true;
      if (!wasGrounded && preLandVelY < -3.2) {
        this.landingDip = Math.min(0.16, Math.abs(preLandVelY) * 0.015);
        this.world.spawnDustPuff({ x: this.pos.x, y: this.pos.y, z: this.pos.z }, 3, 1.8);
        audioEngine.playFootstep(true);
      }
    } else {
      this.grounded = false;
    }

    this.landingDip = THREE.MathUtils.damp(this.landingDip, 0, 14, dt);

    const horizSpd = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && horizSpd > 1.2 && this.stance !== 'slide') {
      this.bobPhase += dt * horizSpd * 1.85;
      const stepIdx = Math.floor(this.bobPhase / Math.PI);
      if (stepIdx !== this.lastStepPhase) {
        this.lastStepPhase = stepIdx;
        audioEngine.playFootstep(this.stance === 'sprint' || this.stance === 'tac_sprint');
      }
    }

    const slideProgress =
      this.stance === 'slide' ? 1 - Math.max(0, this.slideTimer) / CODM_MOVEMENT.SLIDE_DURATION : 0;
    const slideCurve = this.stance === 'slide' ? Math.sin(slideProgress * Math.PI) : 0;

    const targetEye =
      (this.stance === 'slide'
        ? CODM_MOVEMENT.EYE_SLIDE
        : this.stance === 'crouch'
          ? CODM_MOVEMENT.EYE_CROUCH
          : this.stance === 'prone'
            ? CODM_MOVEMENT.EYE_PRONE
            : CODM_MOVEMENT.EYE_STAND) - this.landingDip;
    this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, this.stance === 'slide' ? 22 : 16, dt);

    const targetRoll = this.stance === 'slide' ? 0.155 * slideCurve : -moveRightNorm * 0.014;
    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, targetRoll, this.stance === 'slide' ? 16 : 12, dt);

    this.climbCandidate = !this.proneToggled
      ? findClimbableLedge(
          this.pos,
          this.yaw,
          CODM_MOVEMENT.PLAYER_RADIUS,
          CODM_MOVEMENT.BODY_HEIGHT_STAND,
          this.activeMapId,
        )
      : null;
  }

  private updateAmmoBoxAndSwitchTimer(dt: number) {
    if (this.localAlive && this.spawnWeaponSwitchTimer > 0) {
      this.spawnWeaponSwitchTimer = Math.max(0, this.spawnWeaponSwitchTimer - dt);
    }
    if (this.ammoRefilledTimer > 0) {
      this.ammoRefilledTimer = Math.max(0, this.ammoRefilledTimer - dt);
    }

    const pSpec = WEAPONS[this.loadout.primary];
    const outOfPrimaryAmmo = !pSpec.isMelee && this.magAmmo.primary <= 0 && this.reserveAmmo.primary <= 0;
    if (this.localAlive && outOfPrimaryAmmo && !this.activeAmmoBox) {
      const spot = pickRandomGroundSpot(this.activeMapId, { x: this.pos.x, y: this.pos.y, z: this.pos.z }, 7);
      this.activeAmmoBox = spot;
      this.world.setAmmoBox(spot);
      this.pushHud(true);
    }

    if (this.localAlive && this.activeAmmoBox) {
      const horizDist = Math.hypot(this.pos.x - this.activeAmmoBox.x, this.pos.z - this.activeAmmoBox.z);
      const vertDist = Math.abs(this.pos.y - this.activeAmmoBox.y);
      if (horizDist <= 1.85 && vertDist <= 1.55) {
        const sSpec = WEAPONS[this.loadout.secondary];
        this.magAmmo.primary = pSpec.magSize;
        this.reserveAmmo.primary = pSpec.reserveMax;
        this.magAmmo.secondary = sSpec.magSize;
        this.reserveAmmo.secondary = sSpec.reserveMax;
        this.reloading = false;
        this.reloadTimer = 0;
        this.activeAmmoBox = null;
        this.world.setAmmoBox(null);
        this.ammoRefilledTimer = 2.4;
        audioEngine.playAmmoPickup();
        this.pushHud(true);
      }
    }
  }

  private updateWeapons(dt: number) {
    this.updateAmmoBoxAndSwitchTimer(dt);
    const spec = WEAPONS[this.weaponId];

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        const needed = spec.magSize - this.magAmmo[this.activeSlot];
        const take = Math.min(needed, this.reserveAmmo[this.activeSlot]);
        this.magAmmo[this.activeSlot] += take;
        this.reserveAmmo[this.activeSlot] -= take;
      }
    }

    const wantsAds = this.adsButtonDown && !this.reloading && this.stance !== 'sprint' && this.stance !== 'tac_sprint' && !spec.isMelee && this.localAlive;
    const adsRate = 1000 / Math.max(80, spec.adsTimeMs);
    this.adsBlend = THREE.MathUtils.clamp(this.adsBlend + (wantsAds ? 1 : -1) * adsRate * dt, 0, 1);

    const slideProgress =
      this.stance === 'slide' ? 1 - Math.max(0, this.slideTimer) / CODM_MOVEMENT.SLIDE_DURATION : 0;
    const slideCurve = this.stance === 'slide' ? Math.sin(slideProgress * Math.PI) : 0;
    const sprintBoost =
      this.stance === 'slide'
        ? 8.5 * slideCurve
        : this.stance === 'tac_sprint'
          ? 6
          : this.stance === 'sprint'
            ? 2.5
            : 0;
    const baseFov = this.settings.fov + sprintBoost;
    const curveExp = THREE.MathUtils.lerp(1.55, 0.55, this.settings.adsFovCurve / 100);
    const curvedAds = Math.pow(this.adsBlend, curveExp);
    const fovScaleOffset = this.settings.syncAdsFov
      ? (this.settings.fov - 65) * (spec.category === 'Sniper' ? 0.24 : 0.48)
      : 0;
    const resolvedAdsFov = Math.min(baseFov - 2, spec.adsFov + fovScaleOffset);
    const targetFov = THREE.MathUtils.lerp(baseFov, resolvedAdsFov, curvedAds);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 18, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;
    if (this.chamberAnimTimer > 0) this.chamberAnimTimer = Math.max(0, this.chamberAnimTimer - dt);
    if (this.knifeSwingTimer > 0) this.knifeSwingTimer -= dt;
    if (this.inspectTimer > 0) this.inspectTimer = Math.max(0, this.inspectTimer - dt);

    if (this.burstRemaining > 0) {
      if (!this.localAlive || this.reloading || spec.isMelee || this.magAmmo[this.activeSlot] <= 0) {
        this.burstRemaining = 0;
        this.burstTimer = 0;
      } else {
        this.burstTimer -= dt;
        if (this.burstTimer <= 0) {
          this.burstRemaining -= 1;
          this.burstTimer = (spec.burstIntervalMs || 75) / 1000;
          this.fireWeapon(true);
        }
      }
    }

    if (
      this.queuedBoltShot &&
      (!this.settings.boltActionPreInput || performance.now() > this.queuedBoltShotExpires || !this.localAlive || this.reloading)
    ) {
      this.queuedBoltShot = false;
    }

    const canFire = this.localAlive && !this.reloading && this.fireCooldown <= 0 && this.burstRemaining === 0;
    const simpleTargetLock = this.settings.mpFiringMode === 'simple' && this.hasSimpleModeTarget();
    const continuousShotgun =
      spec.category === 'Shotgun' && this.settings.shotgunHipfireBehavior === 'hold_to_fire';
    const waitingForAdsFinish =
      this.adsAutoByFire &&
      this.settings.oneTapAdsFireTiming === 'after_ads' &&
      !this.fireFromLeftBtn &&
      this.adsBlend < 0.92;
    const queuedReady =
      this.queuedBoltShot &&
      this.settings.boltActionPreInput &&
      performance.now() <= this.queuedBoltShotExpires;
    const wantsFire =
      queuedReady ||
      (this.triggerDown && !waitingForAdsFinish && (spec.auto || continuousShotgun || !this.semiAutoFired)) ||
      simpleTargetLock;

    if (canFire && wantsFire) {
      this.queuedBoltShot = false;
      if (!spec.isMelee && this.magAmmo[this.activeSlot] <= 0) {
        this.startReload();
      } else {
        this.fireWeapon(false);
      }
    }

    this.recoilOffsetPitch = THREE.MathUtils.damp(this.recoilOffsetPitch, 0, 12, dt);
    this.recoilOffsetYaw = THREE.MathUtils.damp(this.recoilOffsetYaw, 0, 12, dt);
    this.firingRollKick = THREE.MathUtils.damp(this.firingRollKick, 0, 14, dt);

    const gunKickScale =
      THREE.MathUtils.lerp(this.settings.hipGunKick, this.settings.adsGunKick, this.adsBlend) / 100;
    const recoilRotScale =
      THREE.MathUtils.lerp(this.settings.hipRecoilRotation, this.settings.adsRecoilRotation, this.adsBlend) / 100;

    if (this.activeViewModel) {
      const vm = this.activeViewModel;
      const isSniperScoped = spec.category === 'Sniper' && this.adsBlend >= 0.55;
      vm.group.visible = this.localAlive && !isSniperScoped;

      _vec3A.copy(vm.hipPosition).lerp(vm.adsPosition, this.adsBlend);

      const horizSpd = Math.hypot(this.vel.x, this.vel.z);
      const bobScale = (1 - this.adsBlend * 0.85) * Math.min(1, horizSpd / 6);
      _vec3A.x += Math.cos(this.bobPhase) * 0.012 * bobScale;
      _vec3A.y -= Math.abs(Math.sin(this.bobPhase)) * 0.014 * bobScale;

      const kick = Math.min(1, this.muzzleFlashTimer * 20);
      const adsKickDamp = 1 - this.adsBlend * 0.72;
      _vec3A.z += kick * 0.048 * gunKickScale;
      _vec3A.y += kick * 0.008 * (1 - this.adsBlend) * gunKickScale;
      _vec3A.y -= kick * 0.01 * this.adsBlend * gunKickScale;
      if (this.reloading) _vec3A.y -= 0.14;

      let targetRotX = this.reloading ? -0.45 : spec.isMelee ? -0.35 : 0;
      let targetRotY = spec.isMelee ? 0.2 : 0;
      let targetRotZ = 0;
      let pumpCycle = 0;

      if (this.knifeSwingTimer > 0) {
        const p = this.knifeSwingTimer / 0.22;
        _vec3A.z -= Math.sin(p * Math.PI) * 0.24;
        targetRotX -= Math.sin(p * Math.PI) * 0.95;
        targetRotY += Math.sin(p * Math.PI) * 0.72;
      } else if (this.inspectTimer > 0) {
        const ip = 1 - this.inspectTimer / Math.max(0.4, this.inspectDuration);
        const pose = evaluateInspectAnimation(this.getActiveWeaponSkin(this.weaponId), spec, ip);
        _vec3A.x += pose.posX;
        _vec3A.y += pose.posY;
        _vec3A.z += pose.posZ;
        targetRotX += pose.rotX;
        targetRotY += pose.rotY;
        targetRotZ += pose.rotZ;
      } else if (this.stance === 'tac_sprint') {
        targetRotX = 0.38;
        targetRotY = 0.55;
        targetRotZ = -0.22;
        _vec3A.y += 0.03;
      } else if (this.stance === 'sprint') {
        targetRotX = -0.14;
        targetRotY = 0.62;
        targetRotZ = 0.18;
      } else if (this.climbing) {
        const cp = Math.min(1, Math.max(0, 1 - this.climbTimer / Math.max(0.15, this.climbDuration)));
        const dip = Math.sin(cp * Math.PI);
        _vec3A.y -= 0.14 * dip;
        _vec3A.z += 0.06 * dip;
        targetRotX = -0.34 * dip;
        targetRotZ = 0.22 * dip;
      } else if (this.stance === 'slide') {
        const hipWeight = 1 - this.adsBlend;
        targetRotZ = 0.56 * hipWeight;
        targetRotY = (spec.isMelee ? 0.55 : 0.36) * hipWeight;
        targetRotX = (spec.isMelee ? -0.58 : -0.16 + 0.28 * slideProgress) * hipWeight;
        _vec3A.x -= 0.048 * slideCurve * hipWeight;
        _vec3A.y -= 0.024 * slideCurve * hipWeight;
        _vec3A.z -= 0.055 * slideCurve * hipWeight;
      } else if (this.chamberAnimTimer > 0 && !spec.isMelee) {
        const cp = 1 - this.chamberAnimTimer / Math.max(0.15, this.chamberAnimDuration);
        const hipWeight = 1 - this.adsBlend * 0.88;
        if (cp < 0.22) {
          const punch = Math.sin((cp / 0.22) * Math.PI);
          _vec3A.z += 0.042 * punch * gunKickScale;
          targetRotX += 0.12 * punch * adsKickDamp * gunKickScale;
        } else if (spec.category === 'Shotgun' && spec.id !== 'hs2126') {
          const t = Math.min(1, Math.max(0, (cp - 0.22) / 0.74));
          pumpCycle = Math.sin(t * Math.PI);
          _vec3A.z += 0.032 * pumpCycle * hipWeight;
          _vec3A.y += 0.012 * pumpCycle * hipWeight;
          targetRotX += 0.15 * pumpCycle * hipWeight;
          targetRotY -= 0.07 * pumpCycle * hipWeight;
          targetRotZ += 0.14 * pumpCycle * hipWeight;
        } else if (spec.category === 'Sniper' && spec.id !== 'rytec_amr') {
          const t = Math.min(1, Math.max(0, (cp - 0.22) / 0.74));
          const boltCycle = Math.sin(t * Math.PI);
          _vec3A.x -= 0.018 * boltCycle * hipWeight;
          _vec3A.z += 0.028 * boltCycle * hipWeight;
          targetRotX += 0.08 * boltCycle * hipWeight;
          targetRotY += 0.16 * boltCycle * hipWeight;
          targetRotZ -= 0.24 * boltCycle * hipWeight;
        }
      }

      vm.group.traverse((child) => {
        if (child.userData?.isFloatingCore) {
          child.rotation.y += dt * 1.9;
          child.rotation.x += dt * 0.75;
        }
        if (child.userData?.hideOnAds) {
          child.visible = this.adsBlend < 0.25 && this.inspectTimer <= 0 ? true : this.inspectTimer > 0;
        }
        if (child.userData?.isPumpGrip && typeof child.userData.baseZ === 'number') {
          child.position.z = child.userData.baseZ + 0.078 * pumpCycle;
        }
        if (child.userData?.isLeverLoop) {
          child.rotation.x = -0.65 * pumpCycle;
        }
      });

      vm.group.position.lerp(_vec3A, Math.min(1, dt * 22));
      vm.group.rotation.x = THREE.MathUtils.damp(
        vm.group.rotation.x,
        targetRotX + kick * 0.11 * adsKickDamp * gunKickScale,
        18,
        dt,
      );
      vm.group.rotation.y = THREE.MathUtils.damp(
        vm.group.rotation.y,
        targetRotY + this.firingRollKick * 0.45 * recoilRotScale,
        18,
        dt,
      );
      vm.group.rotation.z = THREE.MathUtils.damp(
        vm.group.rotation.z,
        targetRotZ + this.firingRollKick * 1.15 * recoilRotScale,
        18,
        dt,
      );
      const flashActive = this.muzzleFlashTimer > 0 && !spec.isMelee && this.adsBlend < 0.16;
      vm.muzzleFlash.visible = flashActive;
      const flashFrac = flashActive ? Math.max(0, Math.min(1, this.muzzleFlashTimer / 0.055)) : 0;
      if (flashActive) {
        vm.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
        const hipFade = 1 - this.adsBlend / 0.16;
        const flicker = (0.72 + Math.random() * 0.28) * hipFade * (0.45 + flashFrac * 0.55);
        vm.muzzleFlash.scale.set(flicker, flicker, flicker);
      }
      for (const child of vm.muzzleFlash.children) {
        if (child.userData?.isMuzzleLight) {
          (child as THREE.PointLight).intensity = 0;
        }
      }
    }
  }

  private hasSimpleModeTarget(): boolean {
    const match = this.mode === 'online_tdm' ? this.serverMatch : this.offlineSim?.getSnapshot();
    if (!match) return false;
    const spec = WEAPONS[this.weaponId];
    const origin: Vec3 = { x: this.pos.x, y: this.pos.y + this.currentEyeHeight, z: this.pos.z };
    const fwdX = -Math.sin(this.yaw) * Math.cos(this.pitch);
    const fwdY = Math.sin(this.pitch);
    const fwdZ = -Math.cos(this.yaw) * Math.cos(this.pitch);

    for (const p of match.players) {
      if (p.id === this.localPlayerId || !p.alive || p.team === this.localTeam) continue;
      const dx = p.x - origin.x;
      const dy = p.y + 1.0 - origin.y;
      const dz = p.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > spec.rangeMeters || dist < 0.4) continue;
      const dot = (dx * fwdX + dy * fwdY + dz * fwdZ) / dist;
      if (dot > 0.9965) {
        const wall = raycastArenaBoxes(origin, { x: dx / dist, y: dy / dist, z: dz / dist }, dist, this.activeMapId);
        if (!wall || wall.dist >= dist - 0.35) return true;
      }
    }
    return false;
  }

  private fireWeapon(isBurstFollowup = false) {
    const spec = WEAPONS[this.weaponId];
    this.semiAutoFired = true;
    if (!isBurstFollowup) {
      this.fireCooldown = 60 / spec.rpm;
      if ((spec.burstCount || 1) > 1 && !spec.isMelee) {
        this.burstRemaining = (spec.burstCount || 1) - 1;
        this.burstTimer = (spec.burstIntervalMs || 75) / 1000;
      }
    }
    this.muzzleFlashTimer = 0.055;

    if (spec.isMelee) {
      this.knifeSwingTimer = 0.22;
    } else {
      this.magAmmo[this.activeSlot] = Math.max(0, this.magAmmo[this.activeSlot] - 1);
      if (spec.category === 'Shotgun' && spec.id !== 'hs2126') {
        this.chamberAnimDuration = 0.48;
        this.chamberAnimTimer = 0.48;
      } else if (spec.category === 'Sniper' && spec.id !== 'rytec_amr') {
        this.chamberAnimDuration = 0.52;
        this.chamberAnimTimer = 0.52;
      } else {
        this.chamberAnimDuration = 0.2;
        this.chamberAnimTimer = 0.2;
      }
    }

    const horizSpd = Math.hypot(this.vel.x, this.vel.z);
    const moveSpread = !this.grounded ? 1.8 : horizSpd > 5.5 ? 0.9 : horizSpd > 0.5 ? 0.4 : 0;
    const spreadDeg = THREE.MathUtils.lerp(spec.hipSpreadDeg + moveSpread, spec.adsSpreadDeg, this.adsBlend);
    const spreadRad = THREE.MathUtils.degToRad(spreadDeg);

    const origin: Vec3 = {
      x: this.pos.x,
      y: this.pos.y + this.currentEyeHeight,
      z: this.pos.z,
    };

    const totalPitch = this.pitch + this.recoilOffsetPitch;
    const totalYaw = this.yaw + this.recoilOffsetYaw;

    _vec3B.set(
      -Math.sin(totalYaw) * Math.cos(totalPitch),
      Math.sin(totalPitch),
      -Math.cos(totalYaw) * Math.cos(totalPitch),
    ).normalize();

    if (spreadRad > 0 && !spec.pellets) {
      _vec3B.x += (Math.random() - 0.5) * spreadRad;
      _vec3B.y += (Math.random() - 0.5) * spreadRad;
      _vec3B.z += (Math.random() - 0.5) * spreadRad;
      _vec3B.normalize();
    }

    const dir: Vec3 = { x: _vec3B.x, y: _vec3B.y, z: _vec3B.z };

    const viewKickScale =
      THREE.MathUtils.lerp(this.settings.hipViewKick, this.settings.adsViewKick, this.adsBlend) / 100;
    const recoilRotScale =
      THREE.MathUtils.lerp(this.settings.hipRecoilRotation, this.settings.adsRecoilRotation, this.adsBlend) / 100;

    this.recoilOffsetPitch = Math.min(
      0.18,
      this.recoilOffsetPitch + spec.recoilPitch * (1 - this.adsBlend * 0.35) * viewKickScale,
    );
    this.recoilOffsetYaw += (Math.random() - 0.5) * spec.recoilYaw * 2 * recoilRotScale;
    this.firingRollKick = (Math.random() - 0.5) * 0.045 * recoilRotScale;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + spec.recoilPitch * 0.42 * (0.2 + 0.8 * viewKickScale),
      -1.48,
      1.48,
    );

    const activeSkin = this.getActiveWeaponSkin(this.weaponId);
    audioEngine.playGunshot(this.weaponId, 0, activeSkin);

    if (this.mode === 'online_tdm') {
      this.sendWs({
        type: 'player:shoot',
        origin,
        dir,
        weaponId: this.weaponId,
        isAds: this.adsBlend > 0.5,
        clientShotId: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      });
    } else if (this.offlineSim) {
      this.offlineSim.fireShot(this.offlineSim.localPlayer, origin, dir, this.weaponId, this.adsBlend > 0.5);
    }

    if (!spec.isMelee && this.magAmmo[this.activeSlot] === 0 && this.reserveAmmo[this.activeSlot] > 0) {
      this.startReload();
    }
  }

  private syncOperatorRigs(players: PlayerSnapshot[], dt: number) {
    const seen = new Set<string>();
    for (const p of players) {
      if (p.id === this.localPlayerId) continue;
      seen.add(p.id);

      let rig = this.operatorRigs.get(p.id);
      const wantedSkinKey = getSkinKey(p.skin);
      if (!rig || rig.currentSkinKey !== wantedSkinKey) {
        if (rig) {
          this.world.scene.remove(rig.root);
          disposeOperatorRig(rig);
        }
        const isFriendly = p.team === this.localTeam;
        rig = buildOperatorRig(p.name, p.team, isFriendly, p.weaponId, '', p.skin);
        this.world.scene.add(rig.root);
        this.operatorRigs.set(p.id, rig);
      }
      const wasAir = rig.wasAirborne;
      updateOperatorRig(rig, p, dt, {
        isFriendly: p.team === this.localTeam,
        teammateMarkers: this.settings.teammateMarkers,
        enemyScopeFlash: this.settings.enemyScopeFlash,
        ragdoll: this.settings.ragdoll,
      });
      if (p.alive && ((p.stance === 'slide' && Math.random() < dt * 12) || (wasAir && !rig.wasAirborne))) {
        this.world.spawnDustPuff({ x: p.x, y: p.y, z: p.z }, p.stance === 'slide' ? 1 : 3, 1.4);
      }
    }

    for (const [id, rig] of this.operatorRigs) {
      if (!seen.has(id)) {
        this.world.scene.remove(rig.root);
        disposeOperatorRig(rig);
        this.operatorRigs.delete(id);
      }
    }
  }

  private pushHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 50) return;
    this.lastHudPush = now;

    const spec = WEAPONS[this.weaponId];
    const horizSpd = Math.hypot(this.vel.x, this.vel.z);
    const moveSpread = !this.grounded ? 18 : horizSpd > 5.5 ? 10 : horizSpd > 0.5 ? 5 : 0;
    const spreadPx = Math.round((spec.hipSpreadDeg * 5.2 + moveSpread) * (1 - this.adsBlend * 0.82));
    const match = this.mode === 'online_tdm' ? this.serverMatch : this.offlineSim?.getSnapshot() || null;

    const activeInputs: Record<HudControlKey, boolean> = {
      fire: this.triggerDown || this.muzzleFlashTimer > 0,
      leftFire: this.triggerDown || this.muzzleFlashTimer > 0,
      ads: this.adsButtonDown || this.keys.has('KeyE') || this.adsBlend > 0.35,
      jump: this.keys.has('Space') || (this.touchPulseTimers.jump ?? 0) > 0,
      climb: this.climbing || this.keys.has('KeyV') || (this.touchPulseTimers.climb ?? 0) > 0,
      slide: this.stance === 'slide' || (this.touchPulseTimers.slide ?? 0) > 0,
      crouch: this.crouchHeld || this.stance === 'crouch' || (this.touchPulseTimers.crouch ?? 0) > 0,
      prone:
        this.proneToggled ||
        this.stance === 'prone' ||
        this.keys.has('KeyZ') ||
        (this.touchPulseTimers.prone ?? 0) > 0,
      reload: this.reloading || this.keys.has('KeyR') || (this.touchPulseTimers.reload ?? 0) > 0,
      swap:
        this.keys.has('KeyQ') ||
        this.keys.has('Digit1') ||
        this.keys.has('Digit2') ||
        (this.touchPulseTimers.swap ?? 0) > 0,
      joystick: Math.hypot(this.lastMoveStick.x, this.lastMoveStick.y) > 0.08,
      autoSprint: this.autoSprintLocked || (this.touchPulseTimers.autoSprint ?? 0) > 0,
      inspect: this.inspectTimer > 0 || this.keys.has('KeyF') || (this.touchPulseTimers.inspect ?? 0) > 0,
      settingsBtn: (this.touchPulseTimers.settingsBtn ?? 0) > 0,
      exitBtn: (this.touchPulseTimers.exitBtn ?? 0) > 0,
    };

    this.cb.onHudUpdate({
      fps: this.currentFps,
      health: Math.round(this.localHealth),
      maxHealth: 100,
      alive: this.localAlive,
      respawnSeconds: Math.ceil(this.localRespawnTimer),
      weaponId: this.weaponId,
      activeSlot: this.activeSlot,
      ammoInMag: this.magAmmo[this.activeSlot],
      ammoReserve: this.reserveAmmo[this.activeSlot],
      isReloading: this.reloading,
      reloadProgress: this.reloading && spec.reloadTimeMs > 0 ? 1 - this.reloadTimer / (spec.reloadTimeMs / 1000) : 0,
      isAds: this.adsBlend > 0.5,
      adsBlend: this.adsBlend,
      stance: this.stance,
      autoSprintLocked: this.autoSprintLocked,
      speedMps: Number(horizSpd.toFixed(1)),
      tacSprintEnergy: this.tacSprintEnergy,
      crosshairSpreadPx: spreadPx,
      hitmarker: {
        active: this.hitmarkerTimer > 0,
        headshot: this.hitmarkerHeadshot,
        killed: this.hitmarkerKilled,
        seq: this.hitmarkerSeq,
      },
      damageDirRad: this.damageDirTimer > 0 ? this.damageDirRad : null,
      damageFlashSeq: this.damageFlashSeq,
      pointerLocked: this.pointerLocked,
      canClimb: Boolean(this.climbCandidate) && !this.climbing,
      isClimbing: this.climbing,
      activeInputs,
      moveStickVec: this.lastMoveStick,
      match,
      killFeed: this.killFeed,
      localPlayerId: this.localPlayerId,
      localTeam: this.localTeam,
      mapId: this.activeMapId,
      weaponSwitchSecondsLeft: Number(Math.max(0, this.spawnWeaponSwitchTimer).toFixed(1)),
      canSwitchWeapon: this.localAlive && this.spawnWeaponSwitchTimer > 0,
      ammoBox: this.activeAmmoBox,
      ammoBoxDistanceM: this.activeAmmoBox
        ? Math.round(Math.hypot(this.activeAmmoBox.x - this.pos.x, this.activeAmmoBox.z - this.pos.z))
        : null,
      ammoRefilledBanner: this.ammoRefilledTimer > 0,
    });
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;

    const fpsLimits: Record<UserSettings['frameRateCap'], number> = {
      low: 30,
      medium: 45,
      high: 60,
      very_high: 90,
      max: 120,
      ultra: 0,
    };
    const cap = fpsLimits[this.settings.frameRateCap] ?? 0;
    if (cap > 0 && !this.isSoftwareGl) {
      const minIntervalMs = 1000 / cap;
      const nowMs = performance.now();
      if (nowMs - this.lastFrameRenderAt < minIntervalMs * 0.92) {
        this.scheduleNextFrame();
        return;
      }
      this.lastFrameRenderAt = nowMs;
    }

    const dt = Math.min(0.05, this.clock.getDelta() || 0.016);
    const elapsed = this.clock.getElapsedTime();

    if (dt > 0) {
      this.fpsSamples.push(1 / dt);
      if (this.fpsSamples.length > 20) this.fpsSamples.shift();
      this.currentFps = Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
    }

    if (this.sceneMode === 'auth') {
      // Overhead angled view of the container compound matching screenshots 5 & 7
      this.camera.position.set(10, 26, 40);
      this.camera.lookAt(0, 1.5, 4);
      if (this.camera.fov !== 55) {
        this.camera.fov = 55;
        this.camera.updateProjectionMatrix();
      }
      if (this.activeViewModel) this.activeViewModel.group.visible = false;
    } else if (this.sceneMode === 'home') {
      // Eye-level behind-hero camera matching screenshot 10
      this.camera.position.set(0, 1.55, 31.2);
      this.camera.lookAt(0, 1.18, 25);
      if (this.camera.fov !== 56) {
        this.camera.fov = 56;
        this.camera.updateProjectionMatrix();
      }
      this.homeHeroRig.bodyPivot.position.y = Math.sin(elapsed * 2.2) * 0.018;
      if (this.activeViewModel) this.activeViewModel.group.visible = false;
    } else if (this.sceneMode === 'vs_lobby') {
      // Front-facing VS Podium camera matching screenshot 15
      this.camera.position.set(0, 1.75, 34.4);
      this.camera.lookAt(0, 1.25, 28.5);
      if (this.camera.fov !== 55) {
        this.camera.fov = 55;
        this.camera.updateProjectionMatrix();
      }
      this.vsLeftRig.bodyPivot.position.y = Math.sin(elapsed * 2.2) * 0.015;
      if (this.vsRightRig) {
        this.vsRightRig.bodyPivot.position.y = Math.sin(elapsed * 2.2 + 1.1) * 0.015;
      }
      if (this.activeViewModel) this.activeViewModel.group.visible = false;
    } else {
      this.updateMovement(dt);
      this.updateWeapons(dt);

      const recoilRotScale =
        THREE.MathUtils.lerp(this.settings.hipRecoilRotation, this.settings.adsRecoilRotation, this.adsBlend) / 100;
      this.camera.position.set(this.pos.x, this.pos.y + this.currentEyeHeight, this.pos.z);
      this.camera.rotation.set(
        THREE.MathUtils.clamp(this.pitch + this.recoilOffsetPitch, -1.52, 1.52),
        this.yaw + this.recoilOffsetYaw,
        this.cameraRoll + this.firingRollKick * recoilRotScale,
      );

      if (this.hitmarkerTimer > 0) this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
      if (this.damageDirTimer > 0) this.damageDirTimer = Math.max(0, this.damageDirTimer - dt);

      if (this.mode === 'online_tdm') {
        const now = performance.now();
        if (now - this.lastNetSendAt >= 33) {
          this.lastNetSendAt = now;
          this.sendWs({
            type: 'player:state',
            x: this.pos.x,
            y: this.pos.y,
            z: this.pos.z,
            vx: this.vel.x,
            vy: this.vel.y,
            vz: this.vel.z,
            yaw: this.yaw,
            pitch: this.pitch,
            stance: this.stance,
            weaponId: this.weaponId,
            isAds: this.adsBlend > 0.5,
            isFiring: this.muzzleFlashTimer > 0,
          });
        }
        if (this.serverMatch) {
          this.syncOperatorRigs(this.serverMatch.players, dt);
        }
      } else if (this.offlineSim) {
        this.offlineSim.syncLocalPlayer(
          this.pos.x,
          this.pos.y,
          this.pos.z,
          this.vel.x,
          this.vel.y,
          this.vel.z,
          this.yaw,
          this.pitch,
          this.stance,
          this.weaponId,
          this.adsBlend > 0.5,
          this.muzzleFlashTimer > 0,
        );
        this.offlineSim.update(dt);
        this.localHealth = this.offlineSim.localPlayer.health;
        this.localAlive = this.offlineSim.localPlayer.alive;
        this.syncOperatorRigs(this.offlineSim.bots, dt);
      }

      this.pushHud(false);
    }

    this.world.updateEffects(dt);

    this.renderer.clear();
    this.renderer.render(this.world.scene, this.camera);
    if (this.sceneMode === 'playing') {
      this.renderer.clearDepth();
      this.renderer.render(this.viewModelScene, this.viewModelCamera);
    }

    this.scheduleNextFrame();
  };

  public getHasVsTeammate(): boolean {
    return this.vsMembers.length >= 2;
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    clearInterval(this.pingTimer);
    clearTimeout(this.reconnectTimer);
    this.unbindEvents();
    this.cleanupActiveMatch();
    this.world.dispose();
    this.renderer.dispose();
  }
}
