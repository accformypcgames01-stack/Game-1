import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  type ActorObstacle,
  MAPS,
  getMapDefinition,
  raycastArenaBoxes,
  resolvePlayerCollisions,
  resolvePlayerMovementStep,
} from './src/game/mapData.ts';
import {
  ALL_GUN_IDS,
  CODM_MOVEMENT,
  DEFAULT_ELIMINATION_EFFECTS,
  DEFAULT_FIRE_SOUNDS,
  DEFAULT_HUD_LAYOUT,
  DEFAULT_INSPECT_KEYFRAMES,
  DEFAULT_OPERATOR_SKIN,
  DEFAULT_SETTINGS,
  WEAPONS,
  normalizeSettings,
  resolveEliminationEffect,
} from './src/game/weapons.ts';
import type {
  AccountProfile,
  AdsModeOption,
  ClientToServerMessage,
  EliminationAudioStep,
  EliminationCrestShape,
  EliminationEffectConfig,
  EliminationEffectStyle,
  EliminationParticleShape,
  EliminationVictimReaction,
  FrameRateCap,
  FriendInfo,
  GraphicsQuality,
  GunWeaponId,
  KillFeedEvent,
  LanNetworkInfo,
  LanRoomMember,
  LanRoomState,
  LanRoomSummary,
  LoadoutConfig,
  LobbyMember,
  MapId,
  MatchStatePayload,
  MeleeWeaponId,
  OperatorSkin,
  PlayerRelation,
  PlayerSearchResult,
  PlayerSnapshot,
  RotationMode,
  ScopeSensitivitySet,
  SensitivityPreset,
  ServerToClientMessage,
  TeamId,
  UserSettings,
  Vec3,
  WeaponClassFireBehavior,
  WeaponFireAudioConfig,
  WeaponId,
  WeaponInspectSoundNote,
  WeaponSkin,
  WeaponSkinKeyframe,
} from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const ACCOUNTS_FILE = path.resolve(DATA_DIR, 'accounts.json');
const SESSIONS_FILE = path.resolve(DATA_DIR, 'sessions.json');
const SESSION_COOKIE_NAME = 'civilwar_session';
const LEGACY_SESSION_COOKIE_NAME = 'callofzero_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const INLINE_VIDEO_BYTES = 12 * 1024 * 1024;

function extractVideoUploadParams(req: Request): {
  weaponId: string;
  skinId: string;
  mimeType: string;
  fileName?: string;
  notes: string;
  videoBuf: Buffer | null;
  cleanBase64?: string;
} {
  const isRaw = Buffer.isBuffer(req.body);
  const query = req.query as Record<string, unknown>;
  const rawWeaponId = isRaw
    ? typeof query.weaponId === 'string'
      ? query.weaponId.trim()
      : ''
    : typeof req.body?.weaponId === 'string'
      ? req.body.weaponId.trim()
      : '';
  const rawSkinId = isRaw
    ? typeof query.skinId === 'string'
      ? query.skinId.trim()
      : ''
    : typeof req.body?.skinId === 'string'
      ? req.body.skinId.trim()
      : '';
  const rawMime = isRaw
    ? String(query.mimeType || req.headers['content-type'] || 'video/mp4')
        .split(';')[0]
        .trim()
        .toLowerCase()
    : typeof req.body?.mimeType === 'string'
      ? req.body.mimeType.trim().toLowerCase()
      : 'video/mp4';
  const mimeType = rawMime.startsWith('video/') ? rawMime : 'video/mp4';
  const rawFileName = isRaw ? query.fileName : req.body?.fileName;
  const fileName =
    typeof rawFileName === 'string' && rawFileName.trim() ? rawFileName.trim().slice(0, 64) : undefined;
  const rawNotes = isRaw ? query.notes : req.body?.notes;
  const notes = typeof rawNotes === 'string' ? rawNotes.trim().slice(0, 180) : '';

  if (isRaw) {
    return {
      weaponId: rawWeaponId,
      skinId: rawSkinId,
      mimeType,
      fileName,
      notes,
      videoBuf: req.body as Buffer,
    };
  }

  const rawBase64 = typeof req.body?.videoBase64 === 'string' ? req.body.videoBase64.trim() : '';
  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
  if (cleanBase64.length < 64 || cleanBase64.length > 142_000_000) {
    return { weaponId: rawWeaponId, skinId: rawSkinId, mimeType, fileName, notes, videoBuf: null };
  }
  return {
    weaponId: rawWeaponId,
    skinId: rawSkinId,
    mimeType,
    fileName,
    notes,
    videoBuf: Buffer.from(cleanBase64, 'base64'),
    cleanBase64,
  };
}

async function generateWithGeminiVideo(
  videoBuf: Buffer,
  cleanBase64: string | undefined,
  mimeType: string,
  promptText: string,
  config: Record<string, unknown>,
): Promise<string | undefined> {
  if (videoBuf.byteLength <= INLINE_VIDEO_BYTES) {
    const inlineB64 = cleanBase64 || videoBuf.toString('base64');
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          { inlineData: { mimeType, data: inlineB64 } },
          { text: promptText },
        ],
      },
      config,
    });
    return response.text;
  }

  const videoView = new Uint8Array(videoBuf.buffer as ArrayBuffer, videoBuf.byteOffset, videoBuf.byteLength);
  const uploaded = await ai.files.upload({
    file: new Blob([videoView], { type: mimeType }),
    config: { mimeType },
  });
  if (!uploaded.name || !uploaded.uri) {
    throw new Error('Failed to upload video file for analysis.');
  }

  try {
    let activeFile = uploaded;
    let attempts = 0;
    while (String(activeFile.state) === 'PROCESSING' && attempts < 150) {
      await new Promise((r) => setTimeout(r, 1200));
      activeFile = await ai.files.get({ name: uploaded.name });
      attempts += 1;
    }
    if (String(activeFile.state) === 'FAILED') {
      throw new Error('Video processing failed.');
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            fileData: {
              fileUri: activeFile.uri || uploaded.uri,
              mimeType: activeFile.mimeType || mimeType,
            },
          },
          { text: promptText },
        ],
      },
      config,
    });
    return response.text;
  } finally {
    await ai.files.delete({ name: uploaded.name }).catch(() => {});
  }
}

function sanitizeFireAudio(raw: unknown, fallback: WeaponFireAudioConfig): WeaponFireAudioConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<WeaponFireAudioConfig>;
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const waves: readonly WeaponFireAudioConfig['bodyWave'][] = ['sine', 'triangle', 'sawtooth', 'square'];
  const pickWave = (v: unknown, fb: WeaponFireAudioConfig['bodyWave']) =>
    typeof v === 'string' && (waves as readonly string[]).includes(v)
      ? (v as WeaponFireAudioConfig['bodyWave'])
      : fb;

  return {
    bodyWave: pickWave(obj.bodyWave, fallback.bodyWave),
    startFreqHz: clamp(obj.startFreqHz, 35, 2600, fallback.startFreqHz),
    endFreqHz: clamp(obj.endFreqHz, 20, 1600, fallback.endFreqHz),
    bodyDurSec: clamp(obj.bodyDurSec, 0.06, 0.55, fallback.bodyDurSec),
    bodyGain: clamp(obj.bodyGain, 0.05, 0.75, fallback.bodyGain),
    subStartHz: clamp(obj.subStartHz, 32, 220, fallback.subStartHz),
    subDurSec: clamp(obj.subDurSec, 0.06, 0.6, fallback.subDurSec),
    subGain: clamp(obj.subGain, 0, 0.75, fallback.subGain),
    crackFreqHz: clamp(obj.crackFreqHz, 240, 3200, fallback.crackFreqHz),
    crackQ: clamp(obj.crackQ, 0.35, 3.0, fallback.crackQ),
    crackDurSec: clamp(obj.crackDurSec, 0.06, 0.65, fallback.crackDurSec),
    crackGain: clamp(obj.crackGain, 0.05, 0.75, fallback.crackGain),
    harmonicWave: obj.harmonicWave
      ? pickWave(obj.harmonicWave, fallback.harmonicWave ?? 'sine')
      : fallback.harmonicWave,
    harmonicStartHz:
      obj.harmonicStartHz !== undefined || fallback.harmonicStartHz !== undefined
        ? clamp(obj.harmonicStartHz, 120, 3200, fallback.harmonicStartHz ?? 980)
        : undefined,
    harmonicEndHz:
      obj.harmonicEndHz !== undefined || fallback.harmonicEndHz !== undefined
        ? clamp(obj.harmonicEndHz, 60, 2800, fallback.harmonicEndHz ?? 360)
        : undefined,
    harmonicDurSec:
      obj.harmonicDurSec !== undefined || fallback.harmonicDurSec !== undefined
        ? clamp(obj.harmonicDurSec, 0.05, 0.45, fallback.harmonicDurSec ?? 0.16)
        : undefined,
    harmonicGain:
      obj.harmonicGain !== undefined || fallback.harmonicGain !== undefined
        ? clamp(obj.harmonicGain, 0, 0.35, fallback.harmonicGain ?? 0.14)
        : undefined,
    mechDelaySec:
      obj.mechDelaySec !== undefined || fallback.mechDelaySec !== undefined
        ? clamp(obj.mechDelaySec, 0.04, 0.7, fallback.mechDelaySec ?? 0.18)
        : undefined,
    mechStartHz:
      obj.mechStartHz !== undefined || fallback.mechStartHz !== undefined
        ? clamp(obj.mechStartHz, 120, 2400, fallback.mechStartHz ?? 640)
        : undefined,
    mechEndHz:
      obj.mechEndHz !== undefined || fallback.mechEndHz !== undefined
        ? clamp(obj.mechEndHz, 80, 1800, fallback.mechEndHz ?? 360)
        : undefined,
    mechGain:
      obj.mechGain !== undefined || fallback.mechGain !== undefined
        ? clamp(obj.mechGain, 0, 0.24, fallback.mechGain ?? 0.12)
        : undefined,
  };
}

interface StoredAccount {
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  loadout: LoadoutConfig;
  settings: UserSettings;
  equippedSkinId: string;
  customSkins: OperatorSkin[];
  weaponSkins: WeaponSkin[];
  equippedWeaponSkins: Partial<Record<WeaponId, string>>;
  weaponElimEffects: Partial<Record<WeaponId, EliminationEffectConfig>>;
  friends: string[];
  incomingRequests: string[];
  outgoingRequests: string[];
  createdAt: number;
}

interface ActiveLobby {
  id: string;
  leader: string;
  mapId: MapId;
  members: Set<string>;
  readyMembers: Set<string>;
}

interface ActiveLanRoom {
  roomId: string;
  roomName: string;
  hostLower: string;
  mapId: MapId;
  maxPlayers: number;
  scoreLimit: number;
  fillBots: boolean;
  members: Map<string, TeamId>; // usernameLower -> team
  readyMembers: Set<string>;
  activeMatchCode: string | null;
}

interface ServerPlayer extends PlayerSnapshot {
  ws?: WebSocket;
  accountLower?: string;
  loadout: LoadoutConfig;
  lastShotAt: number;
  lastDamagedAt: number;
  respawnAt: number;
  lastSpawnAt: number;
  damageContributors: Map<string, number>;
  botTargetWay?: Vec3;
  botStrafeDir?: number;
  botNextDecisionAt?: number;
  botNextSlideAt?: number;
  botNextJumpAt?: number;
}

interface GameRoom {
  code: string;
  name: string;
  mapId: MapId;
  scoreLimit: number;
  fillBots: boolean;
  lanRoomId?: string;
  blueScore: number;
  redScore: number;
  timeRemainingSec: number;
  status: 'active' | 'ended';
  winnerTeam: TeamId | 'draw' | null;
  players: Map<string, ServerPlayer>;
  createdAt: number;
  lastTickAt: number;
}

const accountsByLower = new Map<string, StoredAccount>();
const sessionsByToken = new Map<string, { usernameLower: string; expiresAt: number }>();
const onlineSockets = new Map<string, WebSocket>(); // usernameLower -> ws
const socketToUser = new Map<WebSocket, string>(); // ws -> usernameLower
const lobbies = new Map<string, ActiveLobby>(); // lobbyId -> ActiveLobby
const userToLobby = new Map<string, string>(); // usernameLower -> lobbyId
const lanRooms = new Map<string, ActiveLanRoom>(); // roomId -> ActiveLanRoom
const userToLanRoom = new Map<string, string>(); // usernameLower -> roomId
const rooms = new Map<string, GameRoom>();
const clientToRoom = new Map<WebSocket, { roomCode: string; playerId: string }>();

function loadAccounts() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(ACCOUNTS_FILE)) {
      const raw = fs.readFileSync(ACCOUNTS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StoredAccount[];
      if (Array.isArray(parsed)) {
        for (const acc of parsed) {
          if (acc && typeof acc.usernameLower === 'string') {
            if (!acc.equippedSkinId) acc.equippedSkinId = DEFAULT_OPERATOR_SKIN.id;
            if (!Array.isArray(acc.customSkins)) acc.customSkins = [];
            if (!Array.isArray(acc.weaponSkins)) acc.weaponSkins = [];
            if (!acc.equippedWeaponSkins || typeof acc.equippedWeaponSkins !== 'object') {
              acc.equippedWeaponSkins = {};
            }
            if (!acc.weaponElimEffects || typeof acc.weaponElimEffects !== 'object') {
              acc.weaponElimEffects = {};
            }
            acc.settings = normalizeSettings(acc.settings);
            accountsByLower.set(acc.usernameLower, acc);
          }
        }
      }
    }
  } catch (err) {
    console.error('Failed loading accounts store:', err);
  }
}

function saveAccounts() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const list = Array.from(accountsByLower.values());
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed saving accounts store:', err);
  }
}

function loadSessions() {
  try {
    if (!fs.existsSync(SESSIONS_FILE)) return;
    const raw = fs.readFileSync(SESSIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Array<{ token: string; usernameLower: string; expiresAt: number }>;
    if (!Array.isArray(parsed)) return;
    const now = Date.now();
    for (const s of parsed) {
      if (
        s &&
        typeof s.token === 'string' &&
        typeof s.usernameLower === 'string' &&
        typeof s.expiresAt === 'number' &&
        s.expiresAt > now &&
        accountsByLower.has(s.usernameLower)
      ) {
        sessionsByToken.set(s.token, { usernameLower: s.usernameLower, expiresAt: s.expiresAt });
      }
    }
  } catch (err) {
    console.error('Failed loading sessions store:', err);
  }
}

function saveSessions() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const now = Date.now();
    const list: Array<{ token: string; usernameLower: string; expiresAt: number }> = [];
    for (const [token, sess] of sessionsByToken) {
      if (sess.expiresAt > now) {
        list.push({ token, usernameLower: sess.usernameLower, expiresAt: sess.expiresAt });
      } else {
        sessionsByToken.delete(token);
      }
    }
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed saving sessions store:', err);
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string, salt: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function sanitizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 18) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

function sanitizeLoadout(raw: unknown): LoadoutConfig {
  const validGuns: GunWeaponId[] = ALL_GUN_IDS;
  const validMelees: MeleeWeaponId[] = ['laser_sword'];
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<LoadoutConfig>;
  return {
    primary: validGuns.includes(obj.primary as GunWeaponId) ? (obj.primary as GunWeaponId) : 'krm_glorious_blaze',
    secondary: validMelees.includes(obj.secondary as MeleeWeaponId) ? (obj.secondary as MeleeWeaponId) : 'laser_sword',
  };
}

function sanitizeSettings(raw: unknown, prevRaw: UserSettings): UserSettings {
  const prev = normalizeSettings(prevRaw);
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<UserSettings>;
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const pickEnum = <T extends string>(v: unknown, allowed: readonly T[], fb: T): T =>
    typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fb;
  const bool = (v: unknown, fb: boolean) => (typeof v === 'boolean' ? v : fb);

  const sanitizeScopeSens = (src: unknown, fb: ScopeSensitivitySet): ScopeSensitivitySet => {
    const s = (src && typeof src === 'object' ? src : {}) as Partial<ScopeSensitivitySet>;
    return {
      standard: clamp(s.standard, 10, 300, fb.standard),
      ads: clamp(s.ads, 10, 300, fb.ads),
      tactical: clamp(s.tactical, 10, 300, fb.tactical),
      tacScope: clamp(s.tacScope, 10, 300, fb.tacScope),
      sniper: clamp(s.sniper, 10, 300, fb.sniper),
      scope3x: clamp(s.scope3x, 10, 300, fb.scope3x),
      scope4x: clamp(s.scope4x, 10, 300, fb.scope4x),
      scope6x: clamp(s.scope6x, 10, 300, fb.scope6x),
      scope8x: clamp(s.scope8x, 10, 300, fb.scope8x),
    };
  };

  const hudLayout = { ...DEFAULT_HUD_LAYOUT, ...(prev.hudLayout || {}) };
  if (obj.hudLayout && typeof obj.hudLayout === 'object') {
    for (const key of Object.keys(DEFAULT_HUD_LAYOUT) as Array<keyof typeof DEFAULT_HUD_LAYOUT>) {
      const btn = obj.hudLayout[key];
      if (btn && typeof btn === 'object') {
        hudLayout[key] = {
          x: clamp(btn.x, 2, 98, hudLayout[key].x),
          y: clamp(btn.y, 4, 96, hudLayout[key].y),
          size: clamp(btn.size, 60, 150, hudLayout[key].size),
          opacity: clamp(btn.opacity, 20, 100, hudLayout[key].opacity),
        };
      }
    }
  }

  const classOpts: readonly WeaponClassFireBehavior[] = ['ads', 'hipfire', 'custom'];
  const rawClasses = (obj.weaponClassModes && typeof obj.weaponClassModes === 'object'
    ? obj.weaponClassModes
    : {}) as Partial<UserSettings['weaponClassModes']>;
  const weaponClassModes: UserSettings['weaponClassModes'] = {
    ar: pickEnum(rawClasses.ar, classOpts, prev.weaponClassModes.ar),
    smg: pickEnum(rawClasses.smg, classOpts, prev.weaponClassModes.smg),
    shotgun: pickEnum(rawClasses.shotgun, classOpts, prev.weaponClassModes.shotgun),
    lmg: pickEnum(rawClasses.lmg, classOpts, prev.weaponClassModes.lmg),
    sniper: pickEnum(rawClasses.sniper, classOpts, prev.weaponClassModes.sniper),
    pistol: pickEnum(rawClasses.pistol, classOpts, prev.weaponClassModes.pistol),
  };

  const cameraSens = sanitizeScopeSens(obj.cameraSens, prev.cameraSens);
  if (typeof obj.cameraSensitivity === 'number' && !obj.cameraSens) {
    cameraSens.standard = clamp(obj.cameraSensitivity, 10, 300, cameraSens.standard);
  }
  const firingSens = sanitizeScopeSens(obj.firingSens, prev.firingSens);
  const gyroCameraSens = sanitizeScopeSens(obj.gyroCameraSens, prev.gyroCameraSens);
  if (typeof obj.gyroSensitivity === 'number' && !obj.gyroCameraSens) {
    gyroCameraSens.standard = clamp(obj.gyroSensitivity, 10, 300, gyroCameraSens.standard);
  }
  const gyroFiringSens = sanitizeScopeSens(obj.gyroFiringSens, prev.gyroFiringSens);

  const gyroMode = pickEnum(obj.gyroMode, ['off', 'while_ads', 'always_on'] as const, prev.gyroMode);
  const gyroscope = typeof obj.gyroscope === 'boolean' ? obj.gyroscope : gyroMode !== 'off';

  const rightFireRotation =
    typeof obj.rightFireRotation === 'boolean'
      ? obj.rightFireRotation
      : typeof obj.firingMode === 'string'
        ? obj.firingMode === 'drag_to_rotate'
        : prev.rightFireRotation;

  return {
    aimAssist: bool(obj.aimAssist, prev.aimAssist),
    firingMode: rightFireRotation ? 'drag_to_rotate' : 'off',
    mpFiringMode: pickEnum(obj.mpFiringMode, ['simple', 'advanced'] as const, prev.mpFiringMode),
    weaponClassModes,
    adsMode: pickEnum<AdsModeOption>(obj.adsMode, ['tap', 'hold', 'tap_and_hold', 'hybrid', 'double_tap'], prev.adsMode),
    oneTapAim: bool(obj.oneTapAim, prev.oneTapAim),
    oneTapAdsFire: bool(obj.oneTapAdsFire, prev.oneTapAdsFire),
    oneTapAdsFireTiming: pickEnum(obj.oneTapAdsFireTiming, ['immediate', 'after_ads'] as const, prev.oneTapAdsFireTiming),
    syncAdsFov: bool(obj.syncAdsFov, prev.syncAdsFov),
    adsFovCurve: clamp(obj.adsFovCurve, 0, 100, prev.adsFovCurve),

    fixedRightFireBtn: bool(obj.fixedRightFireBtn, prev.fixedRightFireBtn),
    rightFireRotation,
    adsBtnRotation: bool(obj.adsBtnRotation, prev.adsBtnRotation),
    shotgunHipfireBehavior: pickEnum(
      obj.shotgunHipfireBehavior,
      ['release_to_fire', 'hipfire_button', 'hold_to_fire'] as const,
      prev.shotgunHipfireBehavior,
    ),
    boltActionPreInput: bool(obj.boltActionPreInput, prev.boltActionPreInput),
    fixedJoystick: bool(obj.fixedJoystick, prev.fixedJoystick),
    displayLeftFire: pickEnum(obj.displayLeftFire, ['always', 'ads_only', 'off'] as const, prev.displayLeftFire),
    mistouchPrevention: bool(obj.mistouchPrevention, prev.mistouchPrevention),

    autoSprint: bool(obj.autoSprint, prev.autoSprint),
    sprintSensitivity: clamp(obj.sprintSensitivity, 0, 100, prev.sprintSensitivity),
    quickRunFromProne: bool(obj.quickRunFromProne, prev.quickRunFromProne),
    jumpClimbCombined: bool(obj.jumpClimbCombined, prev.jumpClimbCombined),
    fastClimb: bool(obj.fastClimb, prev.fastClimb),
    quickExecution: bool(obj.quickExecution, prev.quickExecution),
    secondaryFireMode: pickEnum(obj.secondaryFireMode, ['tap', 'hold'] as const, prev.secondaryFireMode),
    fastThrow: bool(obj.fastThrow, prev.fastThrow),
    continuousThrow: bool(obj.continuousThrow, prev.continuousThrow),
    slideHint: pickEnum(obj.slideHint, ['slide', 'crouch'] as const, prev.slideHint),

    fov: clamp(obj.fov, 65, 100, prev.fov),
    weaponFovOffset: clamp(obj.weaponFovOffset, 50, 100, prev.weaponFovOffset),
    allowWeaponInspect: bool(obj.allowWeaponInspect, prev.allowWeaponInspect),
    enemyScopeFlash: bool(obj.enemyScopeFlash, prev.enemyScopeFlash),
    minimapSoundVisual: bool(obj.minimapSoundVisual, prev.minimapSoundVisual),
    teammateMarkers: bool(obj.teammateMarkers, prev.teammateMarkers),
    crosshairMode: pickEnum(obj.crosshairMode, ['dynamic', 'static', 'hidden'] as const, prev.crosshairMode),
    adsGunKick: clamp(obj.adsGunKick, 0, 100, prev.adsGunKick),
    adsViewKick: clamp(obj.adsViewKick, 0, 100, prev.adsViewKick),
    adsRecoilRotation: clamp(obj.adsRecoilRotation, 0, 100, prev.adsRecoilRotation),
    hipGunKick: clamp(obj.hipGunKick, 0, 100, prev.hipGunKick),
    hipViewKick: clamp(obj.hipViewKick, 0, 100, prev.hipViewKick),
    hipRecoilRotation: clamp(obj.hipRecoilRotation, 0, 100, prev.hipRecoilRotation),

    sensitivityPreset: pickEnum<SensitivityPreset>(obj.sensitivityPreset, ['low', 'medium', 'high', 'custom'], prev.sensitivityPreset),
    rotationMode: pickEnum<RotationMode>(obj.rotationMode, ['fixed_speed', 'distance_accel', 'speed_accel'], prev.rotationMode),
    speedAcceleration: clamp(obj.speedAcceleration, 0, 200, prev.speedAcceleration),
    sensitivitySwitch: pickEnum(
      obj.sensitivitySwitch,
      ['while_opening_ads', 'after_aiming', 'gradual'] as const,
      prev.sensitivitySwitch,
    ),
    linkWithResolution: bool(obj.linkWithResolution, prev.linkWithResolution),
    cameraSensitivity: cameraSens.standard,
    cameraSens,
    firingSens,
    gyroscope,
    gyroMode: gyroscope && gyroMode === 'off' ? 'always_on' : !gyroscope ? 'off' : gyroMode,
    gyroSensitivity: gyroCameraSens.standard,
    gyroInvertX: bool(obj.gyroInvertX, prev.gyroInvertX),
    gyroInvertY: bool(obj.gyroInvertY, prev.gyroInvertY),
    gyroCameraSens,
    gyroFiringSens,

    graphicsQuality: pickEnum<GraphicsQuality>(obj.graphicsQuality, ['low', 'medium', 'high', 'very_high'], prev.graphicsQuality),
    frameRateCap: pickEnum<FrameRateCap>(obj.frameRateCap, ['low', 'medium', 'high', 'very_high', 'max', 'ultra'], prev.frameRateCap),
    shadows: bool(obj.shadows, prev.shadows),
    depthOfField: bool(obj.depthOfField, prev.depthOfField),
    bloom: bool(obj.bloom, prev.bloom),
    ragdoll: bool(obj.ragdoll, prev.ragdoll),
    antiAliasing: bool(obj.antiAliasing, prev.antiAliasing),
    realisticScope: bool(obj.realisticScope, prev.realisticScope),
    highResRendering: bool(obj.highResRendering, prev.highResRendering),

    volume: clamp(obj.volume, 0, 1, prev.volume),
    muted: bool(obj.muted, prev.muted),
    sfxVolume: clamp(obj.sfxVolume, 0, 1, prev.sfxVolume),
    uiVolume: clamp(obj.uiVolume, 0, 1, prev.uiVolume),
    ambientVolume: clamp(obj.ambientVolume, 0, 1, prev.ambientVolume),
    voiceChat: pickEnum(obj.voiceChat, ['off', 'team', 'all'] as const, prev.voiceChat),
    micVolume: clamp(obj.micVolume, 0, 1, prev.micVolume),
    speakerVolume: clamp(obj.speakerVolume, 0, 1, prev.speakerVolume),
    hitSoundEnhance: bool(obj.hitSoundEnhance, prev.hitSoundEnhance),
    footstepBoost: bool(obj.footstepBoost, prev.footstepBoost),
    tacticalAlerts: bool(obj.tacticalAlerts, prev.tacticalAlerts),

    showTouchControls: bool(obj.showTouchControls, prev.showTouchControls),
    hudLayout,
  };
}

function sanitizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

function sanitizeMapId(raw: unknown): MapId {
  if (typeof raw === 'string' && raw in MAPS) {
    return raw as MapId;
  }
  return 'killhouse';
}

function resolveEquippedSkin(acc: StoredAccount): OperatorSkin {
  if (acc.equippedSkinId && acc.equippedSkinId !== DEFAULT_OPERATOR_SKIN.id) {
    const found = acc.customSkins.find((s) => s.id === acc.equippedSkinId);
    if (found) return found;
  }
  return DEFAULT_OPERATOR_SKIN;
}

function buildFriendsList(acc: StoredAccount): FriendInfo[] {
  return acc.friends
    .map((fLower) => accountsByLower.get(fLower))
    .filter((f): f is StoredAccount => Boolean(f))
    .map((f) => {
      const ws = onlineSockets.get(f.usernameLower);
      const online = Boolean(ws && ws.readyState === WebSocket.OPEN);
      return {
        username: f.username,
        online,
        inLobby: userToLobby.has(f.usernameLower) || Boolean(ws && clientToRoom.has(ws)),
        equippedGun: f.loadout.primary,
      };
    })
    .sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return a.username.localeCompare(b.username);
    });
}

function sanitizeEliminationEffect(
  raw: unknown,
  fallback: EliminationEffectConfig,
  fileName?: string,
): EliminationEffectConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<EliminationEffectConfig> & {
    soundSteps?: Array<Partial<EliminationAudioStep>>;
  };
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fb: T): T =>
    typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fb;

  const styles: readonly EliminationEffectStyle[] = [
    'blaze_vortex',
    'soul_harvest',
    'void_singularity',
    'frost_shatter',
    'lightning_strike',
    'plasma_beam',
    'pixel_dissolve',
    'crimson_slash',
    'golden_ascension',
    'thermite_eruption',
    'sakura_storm',
    'toxic_meltdown',
  ];
  const crests: readonly EliminationCrestShape[] = ['none', 'skull', 'crown', 'crosshair', 'blade', 'orb', 'star'];
  const particleShapes: readonly EliminationParticleShape[] = ['shard', 'orb', 'cube', 'spark', 'petal', 'bolt'];
  const reactions: readonly EliminationVictimReaction[] = ['ragdoll', 'vaporize', 'shatter', 'ascend', 'sink'];
  const waves: readonly EliminationAudioStep['wave'][] = ['sine', 'triangle', 'sawtooth', 'square'];

  const rawSteps = Array.isArray(obj.soundEffect?.steps)
    ? obj.soundEffect!.steps
    : Array.isArray(obj.soundSteps)
      ? obj.soundSteps
      : fallback.soundEffect.steps;

  const steps: EliminationAudioStep[] = rawSteps.slice(0, 10).map((st) => ({
    delaySec: clamp(st?.delaySec, 0, 2.8, 0),
    freqHz: clamp(st?.freqHz, 40, 3600, 480),
    endFreqHz: clamp(st?.endFreqHz, 28, 3600, 180),
    wave: pick(st?.wave, waves, 'triangle'),
    durationSec: clamp(st?.durationSec, 0.05, 1.2, 0.25),
    gain: clamp(st?.gain, 0.05, 0.45, 0.24),
    noiseBurst: Boolean(st?.noiseBurst),
  }));

  return {
    id: `elim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name:
      typeof obj.name === 'string' && obj.name.trim().length > 0
        ? obj.name.trim().slice(0, 34)
        : fallback.name,
    description:
      typeof obj.description === 'string' && obj.description.trim().length > 0
        ? obj.description.trim().slice(0, 150)
        : fallback.description,
    videoSourceName: fileName,
    style: pick(obj.style, styles, fallback.style),
    primaryColor: sanitizeHexColor(obj.primaryColor, fallback.primaryColor),
    secondaryColor: sanitizeHexColor(obj.secondaryColor, fallback.secondaryColor),
    glowColor: sanitizeHexColor(obj.glowColor, fallback.glowColor),
    particleColor: sanitizeHexColor(obj.particleColor, fallback.particleColor),
    durationSec: clamp(obj.durationSec, 0.8, 3.2, fallback.durationSec),
    scale: clamp(obj.scale, 0.6, 2.0, fallback.scale),
    intensity: clamp(obj.intensity, 0.5, 2.0, fallback.intensity),
    beamHeight: clamp(obj.beamHeight, 0, 7.5, fallback.beamHeight),
    hasGroundRing: typeof obj.hasGroundRing === 'boolean' ? obj.hasGroundRing : fallback.hasGroundRing,
    hasFloatingCrest: pick(obj.hasFloatingCrest, crests, fallback.hasFloatingCrest),
    hasSpiralParticles:
      typeof obj.hasSpiralParticles === 'boolean' ? obj.hasSpiralParticles : fallback.hasSpiralParticles,
    particleShape: pick(obj.particleShape, particleShapes, fallback.particleShape),
    particleCount: Math.round(clamp(obj.particleCount, 12, 48, fallback.particleCount)),
    riseSpeed: clamp(obj.riseSpeed, -3, 8, fallback.riseSpeed),
    spreadSpeed: clamp(obj.spreadSpeed, 1, 10, fallback.spreadSpeed),
    spinSpeed: clamp(obj.spinSpeed, -10, 10, fallback.spinSpeed),
    gravity: clamp(obj.gravity, -6, 12, fallback.gravity),
    flashBurst: typeof obj.flashBurst === 'boolean' ? obj.flashBurst : fallback.flashBurst,
    victimReaction: pick(obj.victimReaction, reactions, fallback.victimReaction),
    soundEffect: {
      steps: steps.length > 0 ? steps : fallback.soundEffect.steps,
    },
  };
}

function resolvePlayerEliminationEffect(player: ServerPlayer, weaponId: WeaponId): EliminationEffectConfig {
  if (!player.accountLower) {
    return DEFAULT_ELIMINATION_EFFECTS[weaponId];
  }
  const acc = accountsByLower.get(player.accountLower);
  if (!acc) {
    return DEFAULT_ELIMINATION_EFFECTS[weaponId];
  }
  const eqSkinId = acc.equippedWeaponSkins?.[weaponId];
  const equippedSkin =
    eqSkinId && eqSkinId !== 'default'
      ? (acc.weaponSkins || []).find((ws) => ws.id === eqSkinId && ws.weaponId === weaponId) || null
      : null;
  return resolveEliminationEffect(weaponId, equippedSkin, acc.weaponElimEffects);
}

function buildProfile(acc: StoredAccount): AccountProfile {
  return {
    username: acc.username,
    loadout: acc.loadout,
    settings: acc.settings,
    equippedSkinId: acc.equippedSkinId || DEFAULT_OPERATOR_SKIN.id,
    customSkins: acc.customSkins || [],
    weaponSkins: acc.weaponSkins || [],
    equippedWeaponSkins: acc.equippedWeaponSkins || {},
    weaponElimEffects: acc.weaponElimEffects || {},
    friends: buildFriendsList(acc),
    incomingRequests: acc.incomingRequests
      .map((u) => accountsByLower.get(u)?.username)
      .filter((n): n is string => Boolean(n)),
    outgoingRequests: acc.outgoingRequests
      .map((u) => accountsByLower.get(u)?.username)
      .filter((n): n is string => Boolean(n)),
  };
}

function sendTo(ws: WebSocket | undefined, msg: ServerToClientMessage) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function pushSocialUpdate(usernameLower: string) {
  const acc = accountsByLower.get(usernameLower);
  const ws = onlineSockets.get(usernameLower);
  if (!acc || !ws) return;
  sendTo(ws, {
    type: 'social:update',
    friends: buildFriendsList(acc),
    incomingRequests: acc.incomingRequests
      .map((u) => accountsByLower.get(u)?.username)
      .filter((n): n is string => Boolean(n)),
    outgoingRequests: acc.outgoingRequests
      .map((u) => accountsByLower.get(u)?.username)
      .filter((n): n is string => Boolean(n)),
  });
}

function notifyFriendsSocial(usernameLower: string) {
  const acc = accountsByLower.get(usernameLower);
  if (!acc) return;
  for (const fLower of acc.friends) {
    pushSocialUpdate(fLower);
  }
}

function broadcastLobbyState(lobbyId: string) {
  const lobby = lobbies.get(lobbyId);
  if (!lobby) return;
  const members: LobbyMember[] = [];
  for (const uLower of lobby.members) {
    const acc = accountsByLower.get(uLower);
    if (!acc) continue;
    members.push({
      username: acc.username,
      equippedGun: acc.loadout.primary,
      equippedMelee: acc.loadout.secondary,
      equippedSkin: resolveEquippedSkin(acc),
      isLeader: uLower === lobby.leader,
      ready: uLower === lobby.leader || lobby.readyMembers.has(uLower),
    });
  }
  for (const uLower of lobby.members) {
    const ws = onlineSockets.get(uLower);
    sendTo(ws, { type: 'lobby:state', lobbyId, mapId: lobby.mapId, members });
  }
}

function leaveUserLobby(usernameLower: string) {
  const lobbyId = userToLobby.get(usernameLower);
  if (!lobbyId) return;
  userToLobby.delete(usernameLower);
  const lobby = lobbies.get(lobbyId);
  if (!lobby) return;
  lobby.members.delete(usernameLower);
  lobby.readyMembers.delete(usernameLower);
  if (lobby.members.size === 0) {
    lobbies.delete(lobbyId);
  } else {
    if (lobby.leader === usernameLower) {
      lobby.leader = Array.from(lobby.members)[0];
      lobby.readyMembers.add(lobby.leader);
    }
    broadcastLobbyState(lobbyId);
  }
  notifyFriendsSocial(usernameLower);
}

function buildLanRoomSummary(lan: ActiveLanRoom): LanRoomSummary {
  const hostAcc = accountsByLower.get(lan.hostLower);
  const activeMatch = lan.activeMatchCode ? rooms.get(lan.activeMatchCode) : undefined;
  if (lan.activeMatchCode && !activeMatch) {
    lan.activeMatchCode = null;
  }
  return {
    roomId: lan.roomId,
    roomName: lan.roomName,
    hostName: hostAcc?.username || lan.hostLower,
    mapId: lan.mapId,
    maxPlayers: lan.maxPlayers,
    scoreLimit: lan.scoreLimit,
    fillBots: lan.fillBots,
    playerCount: lan.members.size,
    status: activeMatch ? 'in_match' : 'waiting',
  };
}

function buildLanRoomState(lan: ActiveLanRoom): LanRoomState {
  const members: LanRoomMember[] = [];
  for (const [uLower, team] of lan.members.entries()) {
    const acc = accountsByLower.get(uLower);
    if (!acc) continue;
    members.push({
      username: acc.username,
      team,
      equippedGun: acc.loadout.primary,
      equippedMelee: acc.loadout.secondary,
      equippedSkin: resolveEquippedSkin(acc),
      isHost: uLower === lan.hostLower,
      ready: uLower === lan.hostLower || lan.readyMembers.has(uLower),
    });
  }
  return {
    ...buildLanRoomSummary(lan),
    members,
  };
}

function broadcastLanRoomsList(targetWs?: WebSocket) {
  const list: LanRoomSummary[] = Array.from(lanRooms.values()).map((lan) => buildLanRoomSummary(lan));
  const payload: ServerToClientMessage = { type: 'lan:rooms', rooms: list };
  if (targetWs) {
    sendTo(targetWs, payload);
    return;
  }
  for (const ws of onlineSockets.values()) {
    sendTo(ws, payload);
  }
}

function broadcastLanRoomState(roomId: string) {
  const lan = lanRooms.get(roomId);
  if (!lan) return;
  const state = buildLanRoomState(lan);
  for (const uLower of lan.members.keys()) {
    sendTo(onlineSockets.get(uLower), { type: 'lan:room_state', room: state });
  }
  broadcastLanRoomsList();
}

function leaveUserLanRoom(usernameLower: string) {
  const roomId = userToLanRoom.get(usernameLower);
  if (!roomId) return;
  userToLanRoom.delete(usernameLower);
  sendTo(onlineSockets.get(usernameLower), { type: 'lan:room_state', room: null });

  const lan = lanRooms.get(roomId);
  if (!lan) return;
  lan.members.delete(usernameLower);
  lan.readyMembers.delete(usernameLower);

  if (lan.members.size === 0) {
    lanRooms.delete(roomId);
    broadcastLanRoomsList();
    return;
  }
  if (lan.hostLower === usernameLower) {
    const nextHost = Array.from(lan.members.keys())[0];
    lan.hostLower = nextHost;
    lan.readyMembers.add(nextHost);
  }
  broadcastLanRoomState(roomId);
}

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'string') return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return true;
  if (req.secure) return true;
  const fwd = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return fwd === 'https';
}

function setSessionCookie(res: Response, token: string, req?: Request) {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = isHttpsRequest(req)
    ? 'Path=/; Max-Age=' + maxAgeSec + '; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=' + maxAgeSec + '; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; ${attrs}`);
}

function clearSessionCookie(res: Response, req?: Request) {
  const attrs = isHttpsRequest(req)
    ? 'Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned'
    : 'Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
  res.setHeader('Set-Cookie', [
    `${SESSION_COOKIE_NAME}=; ${attrs}`,
    `${LEGACY_SESSION_COOKIE_NAME}=; ${attrs}`,
  ]);
}

function extractAuthToken(req: Request): { token: string; viaCookie: boolean } | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || cookies[LEGACY_SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return null;
}

function isCookieMutationAllowed(req: Request): boolean {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return true;
  if (String(req.headers['x-requested-with'] || '') !== 'XMLHttpRequest') return false;
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const expectedHost = hostHeader.split(':')[0].toLowerCase();
  const originHeader =
    typeof req.headers.origin === 'string'
      ? req.headers.origin
      : typeof req.headers.referer === 'string'
        ? req.headers.referer
        : '';
  if (originHeader && expectedHost) {
    try {
      const parsedHost = new URL(originHeader).hostname.toLowerCase();
      if (parsedHost !== expectedHost) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function getAuthenticatedAccount(req: Request): StoredAccount | null {
  const extracted = extractAuthToken(req);
  if (!extracted) return null;
  const sess = sessionsByToken.get(extracted.token);
  if (!sess || sess.expiresAt < Date.now()) {
    sessionsByToken.delete(extracted.token);
    saveSessions();
    return null;
  }
  return accountsByLower.get(sess.usernameLower) || null;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function getBodyHeight(stance: PlayerSnapshot['stance']): number {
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

function getEyeHeight(stance: PlayerSnapshot['stance']): number {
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

function pickBestSpawn(room: GameRoom, team: TeamId): { x: number; y: number; z: number; yaw: number } {
  const mapDef = getMapDefinition(room.mapId);
  const teamSpawns = mapDef.spawns.filter((sp) => sp.team === team);
  const pool = teamSpawns.length > 0 ? teamSpawns : mapDef.spawns;
  const enemies = Array.from(room.players.values()).filter((p) => p.alive && p.team !== team);
  if (enemies.length === 0) {
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return { x: pick.x, y: pick.y, z: pick.z, yaw: pick.yaw };
  }
  let best = pool[0];
  let bestScore = -Infinity;
  for (const sp of pool) {
    let minEnemyDist = Infinity;
    for (const enemy of enemies) {
      const d = Math.hypot(enemy.x - sp.x, enemy.z - sp.z);
      if (d < minEnemyDist) minEnemyDist = d;
    }
    const jitter = Math.random() * 2.5;
    if (minEnemyDist + jitter > bestScore) {
      bestScore = minEnemyDist + jitter;
      best = sp;
    }
  }
  return { x: best.x, y: best.y, z: best.z, yaw: best.yaw };
}

function createBot(room: GameRoom, team: TeamId, index: number): ServerPlayer {
  const id = `bot_${team}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const spawn = pickBestSpawn(room, team);
  const botNamesBlue = ['Zero-Alpha', 'Vanguard-02', 'Ghost-03', 'Spectre-04'];
  const botNamesRed = ['Krueger-01', 'Zealot-02', 'Mace-03', 'Templar-04'];
  const name = team === 'blue' ? botNamesBlue[index % botNamesBlue.length] : botNamesRed[index % botNamesRed.length];
  const primaries: GunWeaponId[] = ALL_GUN_IDS;
  const primary = primaries[index % primaries.length];

  return {
    id,
    name,
    team,
    isBot: true,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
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
    damageContributors: new Map(),
    botStrafeDir: Math.random() > 0.5 ? 1 : -1,
    botNextDecisionAt: 0,
    botNextSlideAt: 0,
    botNextJumpAt: 0,
  };
}

function rebalanceBots(room: GameRoom) {
  if (!room.fillBots) {
    for (const [id, p] of room.players) {
      if (p.isBot) room.players.delete(id);
    }
    return;
  }
  const targetPerTeam = 3;
  const humansBlue = Array.from(room.players.values()).filter((p) => !p.isBot && p.team === 'blue').length;
  const humansRed = Array.from(room.players.values()).filter((p) => !p.isBot && p.team === 'red').length;
  const botsBlue = Array.from(room.players.values()).filter((p) => p.isBot && p.team === 'blue');
  const botsRed = Array.from(room.players.values()).filter((p) => p.isBot && p.team === 'red');

  const neededBlue = Math.max(0, targetPerTeam - humansBlue);
  const neededRed = Math.max(0, targetPerTeam - humansRed);

  while (botsBlue.length > neededBlue) room.players.delete(botsBlue.pop()!.id);
  while (botsRed.length > neededRed) room.players.delete(botsRed.pop()!.id);
  while (botsBlue.length < neededBlue) {
    const b = createBot(room, 'blue', botsBlue.length);
    room.players.set(b.id, b);
    botsBlue.push(b);
  }
  while (botsRed.length < neededRed) {
    const b = createBot(room, 'red', botsRed.length);
    room.players.set(b.id, b);
    botsRed.push(b);
  }
}

function buildMatchPayload(room: GameRoom): MatchStatePayload {
  const players: PlayerSnapshot[] = Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    isBot: p.isBot,
    x: p.x,
    y: p.y,
    z: p.z,
    vx: p.vx,
    vy: p.vy,
    vz: p.vz,
    yaw: p.yaw,
    pitch: p.pitch,
    stance: p.stance,
    weaponId: p.weaponId,
    skin: p.skin,
    isAds: p.isAds,
    isFiring: p.isFiring,
    health: p.health,
    maxHealth: p.maxHealth,
    alive: p.alive,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    score: p.score,
    lastHitTime: p.lastHitTime,
  }));

  return {
    roomCode: room.code,
    roomName: room.name,
    mapId: room.mapId,
    mode: 'online_tdm',
    scoreLimit: room.scoreLimit,
    timeRemainingSec: Math.max(0, Math.ceil(room.timeRemainingSec)),
    blueScore: room.blueScore,
    redScore: room.redScore,
    status: room.status,
    winnerTeam: room.winnerTeam,
    players,
  };
}

function broadcastRoom(room: GameRoom, msg: ServerToClientMessage) {
  const raw = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (!p.isBot && p.ws && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(raw);
    }
  }
}

function intersectShotAgainstPlayer(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  target: PlayerSnapshot,
): { dist: number; headshot: boolean; upperChest: boolean } | null {
  const height = getBodyHeight(target.stance);
  const radius = target.stance === 'prone' ? 0.56 : 0.44;
  const minY = target.y;
  const maxY = target.y + height;

  const horizLenSq = dir.x * dir.x + dir.z * dir.z;
  let tClosest = 0;
  if (horizLenSq > 1e-8) {
    tClosest = ((target.x - origin.x) * dir.x + (target.z - origin.z) * dir.z) / horizLenSq;
  }
  if (tClosest < 0.1 || tClosest > maxDist) return null;

  const hitX = origin.x + dir.x * tClosest;
  const hitY = origin.y + dir.y * tClosest;
  const hitZ = origin.z + dir.z * tClosest;

  if (Math.hypot(hitX - target.x, hitZ - target.z) > radius) return null;
  if (hitY < minY - 0.05 || hitY > maxY + 0.12) return null;

  const headshot = hitY >= target.y + height * 0.78;
  const upperChest = !headshot && hitY >= target.y + height * 0.52;
  return { dist: tClosest, headshot, upperChest };
}

function processShot(
  room: GameRoom,
  shooter: ServerPlayer,
  origin: Vec3,
  rawDir: Vec3,
  weaponId: WeaponId,
  clientShotId: string,
  isAdsOverride?: boolean,
) {
  if (!shooter.alive || room.status !== 'active') return;
  const spec = WEAPONS[weaponId];
  if (!spec) return;

  const now = Date.now();
  const effectiveRpm = spec.burstIntervalMs
    ? Math.max(spec.rpm, Math.round(60_000 / spec.burstIntervalMs))
    : spec.rpm;
  const minInterval = (60_000 / effectiveRpm) * 0.65;
  if (now - shooter.lastShotAt < minInterval) return;
  shooter.lastShotAt = now;

  const isAds = isAdsOverride ?? shooter.isAds;
  const len = Math.hypot(rawDir.x, rawDir.y, rawDir.z);
  if (len < 1e-6) return;
  const baseDir: Vec3 = { x: rawDir.x / len, y: rawDir.y / len, z: rawDir.z / len };

  const pelletCount = spec.pellets || 1;
  const damageByTarget = new Map<
    string,
    { target: ServerPlayer; damage: number; headshot: boolean }
  >();
  let primaryImpact: Vec3 | null = null;

  for (let p = 0; p < pelletCount; p++) {
    const spread =
      pelletCount > 1
        ? isAds
          ? (spec.pelletSpreadAds ?? 0.036)
          : (spec.pelletSpreadHip ?? 0.055)
        : 0;
    const dx = baseDir.x + (Math.random() - 0.5) * spread;
    const dy = baseDir.y + (Math.random() - 0.5) * spread;
    const dz = baseDir.z + (Math.random() - 0.5) * spread;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    const dir: Vec3 = { x: dx / dLen, y: dy / dLen, z: dz / dLen };

    const wallHit = raycastArenaBoxes(origin, dir, spec.rangeMeters, room.mapId);
    let bestDist = wallHit ? wallHit.dist : spec.rangeMeters;
    let bestTarget: ServerPlayer | null = null;
    let bestHeadshot = false;
    let bestUpperChest = false;

    for (const candidate of room.players.values()) {
      if (candidate.id === shooter.id || !candidate.alive || candidate.team === shooter.team) continue;
      const hit = intersectShotAgainstPlayer(origin, dir, bestDist, candidate);
      if (hit && hit.dist < bestDist) {
        bestDist = hit.dist;
        bestTarget = candidate;
        bestHeadshot = hit.headshot;
        bestUpperChest = hit.upperChest;
      }
    }

    const finalHitPoint: Vec3 = {
      x: origin.x + dir.x * bestDist,
      y: origin.y + dir.y * bestDist,
      z: origin.z + dir.z * bestDist,
    };
    if (p === 0) primaryImpact = finalHitPoint;

    const shooterAcc = shooter.accountLower ? accountsByLower.get(shooter.accountLower) : undefined;
    const shooterSkinId = shooterAcc?.equippedWeaponSkins?.[weaponId];
    const shooterWeaponSkin = shooterSkinId
      ? (shooterAcc?.weaponSkins || []).find((ws) => ws.id === shooterSkinId && ws.weaponId === weaponId)
      : undefined;

    if (p === 0 || p % 2 === 0) {
      broadcastRoom(room, {
        type: 'combat:shot',
        shooterId: shooter.id,
        weaponId,
        origin,
        hitPoint: finalHitPoint,
        hitNormal: bestTarget ? undefined : wallHit?.normal,
        fireSound: shooterWeaponSkin?.soundProfile?.fireSound,
        firePitchMult: shooterWeaponSkin?.soundProfile?.firePitchMult,
        fireBassBoost: shooterWeaponSkin?.soundProfile?.fireBassBoost,
      });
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
      const prev = damageByTarget.get(bestTarget.id);
      if (prev) {
        prev.damage += dmg;
        prev.headshot = prev.headshot || bestHeadshot;
      } else {
        damageByTarget.set(bestTarget.id, { target: bestTarget, damage: dmg, headshot: bestHeadshot });
      }
    }
  }

  if (spec.explosiveRadius && spec.explosiveDamage && primaryImpact) {
    for (const candidate of room.players.values()) {
      if (candidate.id === shooter.id || !candidate.alive || candidate.team === shooter.team) continue;
      const d = Math.hypot(
        candidate.x - primaryImpact.x,
        candidate.y + 0.85 - primaryImpact.y,
        candidate.z - primaryImpact.z,
      );
      if (d <= spec.explosiveRadius) {
        const splashDmg = Math.max(8, Math.round(spec.explosiveDamage * (1 - d / (spec.explosiveRadius * 1.15))));
        const prev = damageByTarget.get(candidate.id);
        if (prev) {
          prev.damage += splashDmg;
        } else {
          damageByTarget.set(candidate.id, { target: candidate, damage: splashDmg, headshot: false });
        }
      }
    }
  }

  for (const { target, damage, headshot } of damageByTarget.values()) {
    if (!target.alive) continue;
    // Bots deal 7 damage per hit -> 14 hits leave 2 HP, 15th hit eliminates a 100 HP player
    const effectiveDmg = shooter.isBot && !target.isBot ? Math.min(7, damage) : damage;
    target.health = Math.max(0, target.health - effectiveDmg);
    target.lastDamagedAt = now;
    target.lastHitTime = now;
    target.damageContributors.set(shooter.id, now);

    const killed = target.health <= 0;

    sendTo(shooter.ws, {
      type: 'combat:hit_confirm',
      targetId: target.id,
      damage: effectiveDmg,
      headshot,
      killed,
      clientShotId,
    });

    sendTo(target.ws, {
      type: 'combat:damaged',
      attackerId: shooter.id,
      attackerX: shooter.x,
      attackerZ: shooter.z,
      damage: effectiveDmg,
      healthRemaining: target.health,
    });

    if (killed) {
      target.alive = false;
      target.deaths += 1;
      target.respawnAt = now + 2200;
      shooter.kills += 1;
      shooter.score += headshot ? 125 : 100;

      for (const [contribId, contribTime] of target.damageContributors) {
        if (contribId !== shooter.id && now - contribTime < 6000) {
          const assister = room.players.get(contribId);
          if (assister && assister.team === shooter.team) {
            assister.assists += 1;
            assister.score += 50;
          }
        }
      }
      target.damageContributors.clear();

      if (shooter.team === 'blue') room.blueScore += 1;
      else room.redScore += 1;

      const killEvent: KillFeedEvent = {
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
        eliminationEffect: resolvePlayerEliminationEffect(shooter, weaponId),
      };
      broadcastRoom(room, { type: 'combat:kill', event: killEvent });

      if (room.blueScore >= room.scoreLimit || room.redScore >= room.scoreLimit) {
        room.status = 'ended';
        room.winnerTeam = room.blueScore >= room.scoreLimit ? 'blue' : 'red';
      }
    }
  }
}

function stepServerBots(room: GameRoom, dt: number, now: number) {
  const players = Array.from(room.players.values());
  const mapDef = getMapDefinition(room.mapId);
  const maxW = Math.max(6, mapDef.halfWidth - 3.5);
  const maxL = Math.max(6, mapDef.halfLength - 3.5);

  for (const bot of players) {
    if (!bot.isBot) continue;
    if (!bot.alive) {
      if (now >= bot.respawnAt) {
        const spawn = pickBestSpawn(room, bot.team);
        bot.x = spawn.x;
        bot.y = spawn.y;
        bot.z = spawn.z;
        bot.yaw = spawn.yaw;
        bot.health = 100;
        bot.alive = true;
        bot.lastDamagedAt = now;
        bot.stance = 'stand';
      }
      continue;
    }

    if (bot.health < bot.maxHealth && now - bot.lastDamagedAt >= 2000) {
      bot.health = Math.min(bot.maxHealth, bot.health + 8 * dt);
    }

    const enemies = players.filter((p) => p.alive && p.team !== bot.team);
    let target: ServerPlayer | null = null;
    let targetDist = Infinity;
    let hasLos = false;
    const botEye: Vec3 = { x: bot.x, y: bot.y + CODM_MOVEMENT.EYE_STAND, z: bot.z };

    for (const enemy of enemies) {
      const ec: Vec3 = { x: enemy.x, y: enemy.y + getEyeHeight(enemy.stance) * 0.85, z: enemy.z };
      const dx = ec.x - botEye.x;
      const dy = ec.y - botEye.y;
      const dz = ec.z - botEye.z;
      const dist = Math.hypot(dx, dy, dz) || 0.01;
      const hit = raycastArenaBoxes(botEye, { x: dx / dist, y: dy / dist, z: dz / dist }, dist, room.mapId);
      const vis = !hit || hit.dist >= dist - 0.35;
      if (vis && (!hasLos || dist < targetDist)) {
        hasLos = true;
        targetDist = dist;
        target = enemy;
      } else if (!hasLos && dist < targetDist) {
        targetDist = dist;
        target = enemy;
      }
    }

    if (now > (bot.botNextDecisionAt || 0)) {
      bot.botNextDecisionAt = now + 1100 + Math.random() * 1400;
      bot.botStrafeDir = Math.random() > 0.5 ? 1 : -1;
      if (!hasLos) {
        bot.botTargetWay = {
          x: (Math.random() * 2 - 1) * maxW,
          y: 0,
          z: (Math.random() * 2 - 1) * maxL,
        };
      }
    }

    if (target && hasLos && targetDist < 36) {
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
      const approach = targetDist > 14 ? 0.55 : targetDist < 6 ? -0.4 : 0;
      const mx = rightX * (bot.botStrafeDir || 1) * 0.85 + fwdX * approach;
      const mz = rightZ * (bot.botStrafeDir || 1) * 0.85 + fwdZ * approach;
      const mag = Math.hypot(mx, mz) || 1;
      const spd = bot.isAds ? CODM_MOVEMENT.ADS_SPEED : CODM_MOVEMENT.WALK_SPEED;
      bot.vx = (mx / mag) * spd;
      bot.vz = (mz / mag) * spd;

      const spec = WEAPONS[bot.weaponId];
      const interval = (60_000 / spec.rpm) * 1.85;
      if (now - bot.lastShotAt > interval) {
        bot.lastShotAt = now;
        bot.isFiring = true;
        // Bot hits are chance-based (~14%-30% depending on distance) with natural spread
        const hitChance = Math.max(0.14, 0.30 - targetDist * 0.004);
        const landsOnTarget = Math.random() < hitChance;
        const spread = 0.13;
        const missSignX = Math.random() > 0.5 ? 1 : -1;
        const missSignY = Math.random() > 0.5 ? 1 : -1;
        const missDeflectX = landsOnTarget ? 0 : missSignX * (0.16 + Math.random() * 0.09);
        const missDeflectY = landsOnTarget ? 0 : missSignY * (0.06 + Math.random() * 0.07);
        const aimDir: Vec3 = {
          x: -Math.sin(bot.yaw) * Math.cos(bot.pitch) + (Math.random() - 0.5) * spread + missDeflectX,
          y: Math.sin(bot.pitch) + (Math.random() - 0.5) * spread * 0.8 + missDeflectY,
          z: -Math.cos(bot.yaw) * Math.cos(bot.pitch) + (Math.random() - 0.5) * spread + missDeflectX * 0.5,
        };
        processShot(room, bot, botEye, aimDir, bot.weaponId, `bot_${now}`);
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

      let spd = CODM_MOVEMENT.SPRINT_SPEED * 0.92;
      if (now > (bot.botNextSlideAt || 0) && dist > 10 && Math.random() < 0.04) {
        bot.botNextSlideAt = now + 3200;
      }
      if (now < (bot.botNextSlideAt || 0) - 2600) {
        bot.stance = 'slide';
        spd = CODM_MOVEMENT.SLIDE_INITIAL_SPEED * 0.85;
      } else {
        bot.stance = 'sprint';
      }
      bot.vx = (dx / dist) * spd;
      bot.vz = (dz / dist) * spd;
    }

    const otherActors: ActorObstacle[] = players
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
    if (target && hasLos && targetDist < 16 && grounded && now > (bot.botNextJumpAt || 0) && Math.random() < 0.015) {
      bot.vy = CODM_MOVEMENT.JUMP_VELOCITY * 0.92;
      bot.botNextJumpAt = now + 2600 + Math.random() * 2000;
      grounded = false;
    }

    bot.vy -= CODM_MOVEMENT.GRAVITY * dt;
    const resolved = resolvePlayerMovementStep(
      { x: bot.x, y: bot.y, z: bot.z },
      { x: bot.x + bot.vx * dt, y: bot.y + bot.vy * dt, z: bot.z + bot.vz * dt },
      bot.vy,
      CODM_MOVEMENT.PLAYER_RADIUS,
      getBodyHeight(bot.stance),
      room.mapId,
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

async function startServer() {
  loadAccounts();
  loadSessions();

  const app = express();
  const server = http.createServer(app);
  server.requestTimeout = 300_000;
  const wss = new WebSocketServer({ server, path: '/ws' });

  // Allow cross-origin LAN IP requests (e.g. another device on Wi-Fi connecting via Host IP)
  app.use('/api', (req: Request, res: Response, next: (e?: unknown) => void) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const videoRawParser = express.raw({
    type: (req) => {
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      return ct.startsWith('video/') || ct.startsWith('application/octet-stream');
    },
    limit: '105mb',
  });
  const largeVideoJsonParser = express.json({ limit: '145mb' });
  app.use('/api/weapon-skins/generate-from-video', videoRawParser, largeVideoJsonParser);
  app.use('/api/elimination-effects/generate-from-video', videoRawParser, largeVideoJsonParser);
  app.use(express.json({ limit: '64mb' }));
  app.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (err && typeof err === 'object' && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Upload a video clip 100 MB or smaller.' });
      return;
    }
    next(err);
  });

  // Auto-Sync Persistent Session Restore
  app.get('/api/auth/session', (req: Request, res: Response) => {
    const extracted = extractAuthToken(req);
    if (!extracted) {
      res.json({ authenticated: false });
      return;
    }
    const sess = sessionsByToken.get(extracted.token);
    if (!sess || sess.expiresAt < Date.now()) {
      sessionsByToken.delete(extracted.token);
      saveSessions();
      if (extracted.viaCookie) clearSessionCookie(res, req);
      res.json({ authenticated: false });
      return;
    }
    const acc = accountsByLower.get(sess.usernameLower);
    if (!acc) {
      sessionsByToken.delete(extracted.token);
      saveSessions();
      if (extracted.viaCookie) clearSessionCookie(res, req);
      res.json({ authenticated: false });
      return;
    }
    if (sess.expiresAt - Date.now() < SESSION_TTL_MS / 2) {
      sess.expiresAt = Date.now() + SESSION_TTL_MS;
      saveSessions();
      setSessionCookie(res, extracted.token, req);
    }
    res.json({ authenticated: true, token: extracted.token, profile: buildProfile(acc) });
  });

  // Explicit Logout & Session Invalidation
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!isCookieMutationAllowed(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const cookies = parseCookies(req);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || cookies[LEGACY_SESSION_COOKIE_NAME];
    if (cookieToken) {
      sessionsByToken.delete(cookieToken);
    }
    const auth = req.headers.authorization;
    if (auth && auth.startsWith('Bearer ')) {
      sessionsByToken.delete(auth.slice(7).trim());
    }
    saveSessions();
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  // Account Registration
  app.post('/api/auth/register', (req: Request, res: Response) => {
    const username = sanitizeUsername(req.body?.username);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username) {
      res.status(400).json({ error: 'Username must be 3-18 characters (letters, numbers, _ or -).' });
      return;
    }
    if (password.length < 4 || password.length > 72) {
      res.status(400).json({ error: 'Password must be at least 4 characters.' });
      return;
    }

    const lower = username.toLowerCase();
    if (accountsByLower.has(lower)) {
      res.status(409).json({ error: 'Account already exists. Please login instead.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const acc: StoredAccount = {
      username,
      usernameLower: lower,
      passwordSalt: salt,
      passwordHash: hashPassword(password, salt),
      loadout: { primary: 'krm_glorious_blaze', secondary: 'laser_sword' },
      settings: structuredClone(DEFAULT_SETTINGS),
      equippedSkinId: DEFAULT_OPERATOR_SKIN.id,
      customSkins: [],
      weaponSkins: [],
      equippedWeaponSkins: {},
      weaponElimEffects: {},
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      createdAt: Date.now(),
    };

    accountsByLower.set(lower, acc);
    saveAccounts();

    const token = crypto.randomBytes(32).toString('hex');
    sessionsByToken.set(token, { usernameLower: lower, expiresAt: Date.now() + SESSION_TTL_MS });
    saveSessions();
    setSessionCookie(res, token, req);
    res.json({ token, profile: buildProfile(acc) });
  });

  // Account Login & Auto-Sync
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const username = sanitizeUsername(req.body?.username);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Enter a valid username and password.' });
      return;
    }

    const acc = accountsByLower.get(username.toLowerCase());
    if (!acc || !verifyPassword(password, acc.passwordSalt, acc.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    sessionsByToken.set(token, { usernameLower: acc.usernameLower, expiresAt: Date.now() + SESSION_TTL_MS });
    saveSessions();
    setSessionCookie(res, token, req);
    res.json({ token, profile: buildProfile(acc) });
  });

  // Instant Local / LAN Guest Sign-In (works offline on Wi-Fi / Hotspot without password)
  app.post('/api/auth/guest', (req: Request, res: Response) => {
    const rawInput =
      typeof req.body?.callsign === 'string'
        ? req.body.callsign
        : typeof req.body?.username === 'string'
          ? req.body.username
          : '';
    const rawName = rawInput.trim();
    const cleaned = rawName.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 14);
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const baseName = cleaned.length >= 3 ? cleaned : `LAN_${suffix}`;
    let candidate = baseName;
    let attempt = 0;
    while (accountsByLower.has(candidate.toLowerCase()) && attempt < 10) {
      attempt += 1;
      candidate = `${baseName.slice(0, 13)}_${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
    }
    const username = sanitizeUsername(candidate) || `LAN_${suffix}`;
    const lower = username.toLowerCase();

    let acc = accountsByLower.get(lower);
    if (!acc) {
      const salt = crypto.randomBytes(16).toString('hex');
      acc = {
        username,
        usernameLower: lower,
        passwordSalt: salt,
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex'), salt),
        loadout: { primary: 'krm_glorious_blaze', secondary: 'laser_sword' },
        settings: structuredClone(DEFAULT_SETTINGS),
        equippedSkinId: DEFAULT_OPERATOR_SKIN.id,
        customSkins: [],
        weaponSkins: [],
        equippedWeaponSkins: {},
        weaponElimEffects: {},
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        createdAt: Date.now(),
      };
      accountsByLower.set(lower, acc);
      saveAccounts();
    }

    const token = crypto.randomBytes(32).toString('hex');
    sessionsByToken.set(token, { usernameLower: acc.usernameLower, expiresAt: Date.now() + SESSION_TTL_MS });
    saveSessions();
    setSessionCookie(res, token, req);
    res.json({ token, profile: buildProfile(acc) });
  });

  // Local Wi-Fi / LAN Host Address Info (no internet needed)
  app.get('/api/lan/info', (_req: Request, res: Response) => {
    const port = Number(process.env.PORT) || 3000;
    const addresses: string[] = [];
    try {
      const nets = os.networkInterfaces();
      for (const ifaceList of Object.values(nets)) {
        if (!ifaceList) continue;
        for (const net of ifaceList) {
          if (net.family === 'IPv4' && !net.internal && net.address) {
            addresses.push(net.address);
          }
        }
      }
    } catch {
      // ignore interface enumeration error
    }
    const lanScore = (ip: string) => {
      if (ip.startsWith('192.168.')) return 0;
      if (ip.startsWith('10.')) return 1;
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
      if (ip.startsWith('169.254.')) return 4;
      return 3;
    };
    addresses.sort((a, b) => lanScore(a) - lanScore(b));
    const info: LanNetworkInfo = {
      port,
      addresses,
      hostname: os.hostname(),
    };
    res.json(info);
  });

  // Sync Loadout, Settings & Equipped Skin to Account
  app.post('/api/account/sync', (req: Request, res: Response) => {
    if (!isCookieMutationAllowed(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const acc = getAuthenticatedAccount(req);
    if (!acc) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.body?.loadout) {
      acc.loadout = sanitizeLoadout(req.body.loadout);
    }
    if (req.body?.settings) {
      acc.settings = sanitizeSettings(req.body.settings, acc.settings);
    }
    if (typeof req.body?.deleteSkinId === 'string') {
      const delId = req.body.deleteSkinId;
      acc.customSkins = acc.customSkins.filter((s) => s.id !== delId);
      if (acc.equippedSkinId === delId) {
        acc.equippedSkinId = DEFAULT_OPERATOR_SKIN.id;
      }
    }
    if (typeof req.body?.equippedSkinId === 'string') {
      const wanted = req.body.equippedSkinId;
      if (wanted === DEFAULT_OPERATOR_SKIN.id || acc.customSkins.some((s) => s.id === wanted)) {
        acc.equippedSkinId = wanted;
      }
    }
    if (typeof req.body?.deleteWeaponSkinId === 'string') {
      const delId = req.body.deleteWeaponSkinId;
      acc.weaponSkins = (acc.weaponSkins || []).filter((ws) => ws.id !== delId);
      for (const wid of Object.keys(acc.equippedWeaponSkins || {}) as WeaponId[]) {
        if (acc.equippedWeaponSkins[wid] === delId) {
          delete acc.equippedWeaponSkins[wid];
        }
      }
    }
    if (req.body?.equippedWeaponSkins && typeof req.body.equippedWeaponSkins === 'object') {
      const incoming = req.body.equippedWeaponSkins as Record<string, unknown>;
      for (const [wid, skinId] of Object.entries(incoming)) {
        if (!(wid in WEAPONS) || typeof skinId !== 'string') continue;
        const wKey = wid as WeaponId;
        if (skinId === 'default' || skinId === '') {
          delete acc.equippedWeaponSkins[wKey];
        } else if ((acc.weaponSkins || []).some((ws) => ws.id === skinId && ws.weaponId === wKey)) {
          acc.equippedWeaponSkins[wKey] = skinId;
        }
      }
    }
    if (typeof req.body?.clearWeaponElimEffectId === 'string') {
      const wid = req.body.clearWeaponElimEffectId;
      if (wid in WEAPONS && acc.weaponElimEffects) {
        delete acc.weaponElimEffects[wid as WeaponId];
      }
    }
    if (typeof req.body?.clearSkinElimEffectId === 'string') {
      const sid = req.body.clearSkinElimEffectId;
      const targetSkin = (acc.weaponSkins || []).find((ws) => ws.id === sid);
      if (targetSkin) {
        delete targetSkin.eliminationEffect;
      }
    }
    saveAccounts();

    const lobbyId = userToLobby.get(acc.usernameLower);
    if (lobbyId) broadcastLobbyState(lobbyId);
    const activeWs = onlineSockets.get(acc.usernameLower);
    const activeRoomInfo = activeWs ? clientToRoom.get(activeWs) : undefined;
    if (activeRoomInfo) {
      const r = rooms.get(activeRoomInfo.roomCode);
      const p = r?.players.get(activeRoomInfo.playerId);
      if (p) {
        p.loadout = { ...acc.loadout };
        p.skin = resolveEquippedSkin(acc);
      }
    }
    notifyFriendsSocial(acc.usernameLower);

    res.json({ profile: buildProfile(acc) });
  });

  // Prompt-Based AI Custom Operator Skin Generator (server-side Gemini)
  app.post('/api/skins/generate', async (req: Request, res: Response) => {
    if (!isCookieMutationAllowed(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const acc = getAuthenticatedAccount(req);
    if (!acc) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (prompt.length < 2 || prompt.length > 220) {
      res.status(400).json({ error: 'Enter a skin design prompt between 2 and 220 characters.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Design a stylized tactical 3D shooter character skin based on this player description: "${prompt}". Choose harmonious hex colors (#rrggbb), armor finish, helmet style, pattern, cape, and pauldrons that closely match the user's description.`,
        config: {
          systemInstruction:
            'You are a 3D game character skin designer. Output clean JSON matching the requested schema. All colors must be 6-digit hex strings starting with #.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Short 2-3 word skin title' },
              primaryColor: { type: Type.STRING, description: 'Main armor hex color e.g. #0ea5e9' },
              secondaryColor: { type: Type.STRING, description: 'Under-suit & limbs hex color e.g. #111827' },
              trimColor: { type: Type.STRING, description: 'Chest crest, belt & accent trim hex color' },
              capeColor: { type: Type.STRING, description: 'Cape or hood cloth hex color' },
              visorColor: { type: Type.STRING, description: 'Visor or glowing eyes hex color' },
              skinColor: { type: Type.STRING, description: 'Face/skin tone hex color' },
              emissiveColor: { type: Type.STRING, description: 'Glow accent hex color' },
              emissiveIntensity: { type: Type.NUMBER, description: 'Glow strength 0.0 to 1.4' },
              metalness: { type: Type.NUMBER, description: 'Armor metalness 0.05 to 0.9' },
              roughness: { type: Type.NUMBER, description: 'Armor roughness 0.15 to 0.9' },
              hasCape: { type: Type.BOOLEAN, description: 'Whether the character wears a cape' },
              hasPauldrons: { type: Type.BOOLEAN, description: 'Whether shoulder armor pauldrons are equipped' },
              helmetStyle: {
                type: Type.STRING,
                description: 'Must be one of: tactical_visor, full_helmet, hood, cyber_crown',
              },
              pattern: {
                type: Type.STRING,
                description: 'Must be one of: solid, camo, neon_trim, carbon',
              },
            },
            required: [
              'name',
              'primaryColor',
              'secondaryColor',
              'trimColor',
              'capeColor',
              'visorColor',
              'skinColor',
              'emissiveColor',
              'emissiveIntensity',
              'metalness',
              'roughness',
              'hasCape',
              'hasPauldrons',
              'helmetStyle',
              'pattern',
            ],
          },
        },
      });

      const rawText = response.text;
      if (!rawText) {
        res.status(502).json({ error: 'Skin generator returned an empty response. Please try again.' });
        return;
      }
      const parsed = JSON.parse(rawText) as Partial<OperatorSkin>;
      const validHelmets: OperatorSkin['helmetStyle'][] = ['tactical_visor', 'full_helmet', 'hood', 'cyber_crown'];
      const validPatterns: OperatorSkin['pattern'][] = ['solid', 'camo', 'neon_trim', 'carbon'];
      const clampNum = (v: unknown, min: number, max: number, fb: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;

      const skin: OperatorSkin = {
        id: `skin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name:
          typeof parsed.name === 'string' && parsed.name.trim().length > 0
            ? parsed.name.trim().slice(0, 28)
            : prompt.slice(0, 24),
        prompt,
        primaryColor: sanitizeHexColor(parsed.primaryColor, '#0ea5e9'),
        secondaryColor: sanitizeHexColor(parsed.secondaryColor, '#14171d'),
        trimColor: sanitizeHexColor(parsed.trimColor, '#facc15'),
        capeColor: sanitizeHexColor(parsed.capeColor, '#0369a1'),
        visorColor: sanitizeHexColor(parsed.visorColor, '#22d3ee'),
        skinColor: sanitizeHexColor(parsed.skinColor, '#c59b76'),
        emissiveColor: sanitizeHexColor(parsed.emissiveColor, '#38bdf8'),
        emissiveIntensity: clampNum(parsed.emissiveIntensity, 0, 1.4, 0.35),
        metalness: clampNum(parsed.metalness, 0.05, 0.9, 0.35),
        roughness: clampNum(parsed.roughness, 0.15, 0.92, 0.42),
        hasCape: typeof parsed.hasCape === 'boolean' ? parsed.hasCape : true,
        hasPauldrons: typeof parsed.hasPauldrons === 'boolean' ? parsed.hasPauldrons : true,
        helmetStyle: validHelmets.includes(parsed.helmetStyle as OperatorSkin['helmetStyle'])
          ? (parsed.helmetStyle as OperatorSkin['helmetStyle'])
          : 'full_helmet',
        pattern: validPatterns.includes(parsed.pattern as OperatorSkin['pattern'])
          ? (parsed.pattern as OperatorSkin['pattern'])
          : 'solid',
      };

      acc.customSkins = [skin, ...(acc.customSkins || [])].slice(0, 12);
      acc.equippedSkinId = skin.id;
      saveAccounts();

      const lobbyId = userToLobby.get(acc.usernameLower);
      if (lobbyId) broadcastLobbyState(lobbyId);

      res.json({ skin, profile: buildProfile(acc) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate custom skin.';
      res.status(502).json({ error: msg });
    }
  });

  // Multimodal Video-to-Weapon-Skin & Inspection Replicator (server-side Gemini)
  app.post('/api/weapon-skins/generate-from-video', async (req: Request, res: Response) => {
    if (!isCookieMutationAllowed(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const acc = getAuthenticatedAccount(req);
    if (!acc) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const upload = extractVideoUploadParams(req);
    const rawWeaponId = upload.weaponId;
    if (!(rawWeaponId in WEAPONS)) {
      res.status(400).json({ error: 'Invalid weapon selected.' });
      return;
    }
    const weaponId = rawWeaponId as WeaponId;
    const spec = WEAPONS[weaponId];

    const videoBuf = upload.videoBuf;
    const cleanBase64 = upload.cleanBase64;
    if (!videoBuf || videoBuf.byteLength < 64 || videoBuf.byteLength > MAX_VIDEO_BYTES) {
      res.status(400).json({ error: 'Upload a video clip 100 MB or smaller.' });
      return;
    }

    const mimeType = upload.mimeType;
    const fileName = upload.fileName;
    const notes = upload.notes;

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    try {
      const promptText = `Analyze this showcase video of a custom weapon skin, its weapon inspection animation, and its unique gunshot/firing/slash sound for "${spec.name}" (${spec.category}).${
        notes ? ` Additional player notes: "${notes}".` : ''
      }
Examine BOTH visuals and audio in the video carefully and replicate every aspect:
1) Visual palette & surface finish (primary chassis color, secondary dark/grip color, accent trim/blade color, emissive glow color & intensity, metalness, roughness, finish, and muzzle/bullet tracer color).
2) 3D silhouette/shape modifications visible on the skin (shapeStyle, extraBarrelShroud, floatingCore orb/halo, glowingTrim strips, and subtle scaleX/scaleY/scaleZ).
3) Timed 3D weapon inspection animation keyframes (durationSec 1.4-4.0, inspectStyle, and 5-7 normalized keyframes from t=0 to t=1 matching the weapon tilt, flip, barrel spin, and flourish angles shown in the video).
4) Sound design:
   - inspectToneType & 3-8 timed Web Audio inspectNotes for the inspection chimes/clicks/rumbles.
   - Exact gunshot / swing fireSound synth parameters (bodyWave, startFreqHz, endFreqHz, bodyDurSec, bodyGain, subStartHz, subDurSec, subGain, crackFreqHz, crackQ, crackDurSec, crackGain, harmonicWave/StartHz/EndHz/DurSec/Gain, mechDelaySec/StartHz/EndHz/Gain) plus firePitchMult & fireBassBoost so shots sound just like the video!`;

      const rawText = await generateWithGeminiVideo(videoBuf, cleanBase64, mimeType, promptText, {
          systemInstruction:
            'You are a 3D FPS weapon skin, animation, VFX, and audio technical director. Inspect the uploaded video closely and output accurate JSON replicating the skin visuals, 3D shape attachments, inspect animation keyframes (start at t=0 rest pose, end at t=1 rest pose), synthesized sound effects, and if an elimination/kill effect is shown in the video, its exact 3D kill effect parameters too.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Short 2-4 word skin title inspired by the video' },
              description: { type: Type.STRING, description: '1 short sentence describing the replicated look and inspect motion' },
              primaryColor: { type: Type.STRING, description: '6-digit hex color #rrggbb' },
              secondaryColor: { type: Type.STRING, description: '6-digit hex color #rrggbb' },
              accentColor: { type: Type.STRING, description: '6-digit hex color #rrggbb' },
              emissiveColor: { type: Type.STRING, description: '6-digit hex color #rrggbb' },
              emissiveIntensity: { type: Type.NUMBER, description: '0.0 to 1.8' },
              metalness: { type: Type.NUMBER, description: '0.05 to 0.95' },
              roughness: { type: Type.NUMBER, description: '0.1 to 0.95' },
              finish: { type: Type.STRING, description: 'solid | metallic | carbon | cyber_glow | damascus | lava | bone' },
              tracerColor: { type: Type.STRING, description: '6-digit hex color #rrggbb for tracers and muzzle flash' },
              shapeStyle: { type: Type.STRING, description: 'standard | mythic_wings | bone_spines | cyber_rails | crystal_shards | sleek_blade' },
              extraBarrelShroud: { type: Type.BOOLEAN },
              floatingCore: { type: Type.BOOLEAN },
              glowingTrim: { type: Type.BOOLEAN },
              scaleX: { type: Type.NUMBER, description: '0.85 to 1.25' },
              scaleY: { type: Type.NUMBER, description: '0.85 to 1.25' },
              scaleZ: { type: Type.NUMBER, description: '0.85 to 1.25' },
              durationSec: { type: Type.NUMBER, description: '1.4 to 4.0 seconds' },
              inspectStyle: { type: Type.STRING, description: 'codm_tilt | mythic_spin | blade_flourish | tactical_check | reactor_showcase | custom_keyframes' },
              keyframes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    t: { type: Type.NUMBER, description: 'Normalized 0..1 timestamp' },
                    posX: { type: Type.NUMBER, description: 'Viewmodel X offset -0.22 to 0.22' },
                    posY: { type: Type.NUMBER, description: 'Viewmodel Y offset -0.14 to 0.16' },
                    posZ: { type: Type.NUMBER, description: 'Viewmodel Z offset -0.14 to 0.16' },
                    rotX: { type: Type.NUMBER, description: 'Pitch radians -1.8 to 1.8' },
                    rotY: { type: Type.NUMBER, description: 'Yaw radians -3.14 to 3.14' },
                    rotZ: { type: Type.NUMBER, description: 'Roll radians -3.14 to 3.14' },
                  },
                  required: ['t', 'posX', 'posY', 'posZ', 'rotX', 'rotY', 'rotZ'],
                },
              },
              inspectToneType: { type: Type.STRING, description: 'mechanical | cyber_chime | dark_rumble | crystal_bell | plasma_hum' },
              inspectNotes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    delaySec: { type: Type.NUMBER, description: '0 to 3.5' },
                    freqHz: { type: Type.NUMBER, description: '80 to 3200' },
                    wave: { type: Type.STRING, description: 'sine | triangle | sawtooth | square' },
                    durationSec: { type: Type.NUMBER, description: '0.05 to 1.0' },
                    gain: { type: Type.NUMBER, description: '0.05 to 0.4' },
                  },
                  required: ['delaySec', 'freqHz', 'wave', 'durationSec', 'gain'],
                },
              },
              firePitchMult: { type: Type.NUMBER, description: '0.6 to 1.65' },
              fireBassBoost: { type: Type.NUMBER, description: '0.7 to 1.6' },
              fireSound: {
                type: Type.OBJECT,
                description: 'Custom gunshot/firing synth parameters matching the weapon audio in the video',
                properties: {
                  bodyWave: { type: Type.STRING, description: 'sine | triangle | sawtooth | square' },
                  startFreqHz: { type: Type.NUMBER, description: '35 to 2600' },
                  endFreqHz: { type: Type.NUMBER, description: '20 to 1600' },
                  bodyDurSec: { type: Type.NUMBER, description: '0.06 to 0.55' },
                  bodyGain: { type: Type.NUMBER, description: '0.05 to 0.75' },
                  subStartHz: { type: Type.NUMBER, description: '32 to 220' },
                  subDurSec: { type: Type.NUMBER, description: '0.06 to 0.6' },
                  subGain: { type: Type.NUMBER, description: '0 to 0.75' },
                  crackFreqHz: { type: Type.NUMBER, description: '240 to 3200' },
                  crackQ: { type: Type.NUMBER, description: '0.35 to 3.0' },
                  crackDurSec: { type: Type.NUMBER, description: '0.06 to 0.65' },
                  crackGain: { type: Type.NUMBER, description: '0.05 to 0.75' },
                  harmonicWave: { type: Type.STRING, description: 'sine | triangle | sawtooth | square' },
                  harmonicStartHz: { type: Type.NUMBER, description: '120 to 3200' },
                  harmonicEndHz: { type: Type.NUMBER, description: '60 to 2800' },
                  harmonicDurSec: { type: Type.NUMBER, description: '0.05 to 0.45' },
                  harmonicGain: { type: Type.NUMBER, description: '0 to 0.35' },
                  mechDelaySec: { type: Type.NUMBER, description: '0.04 to 0.7' },
                  mechStartHz: { type: Type.NUMBER, description: '120 to 2400' },
                  mechEndHz: { type: Type.NUMBER, description: '80 to 1800' },
                  mechGain: { type: Type.NUMBER, description: '0 to 0.24' },
                },
                required: [
                  'bodyWave',
                  'startFreqHz',
                  'endFreqHz',
                  'bodyDurSec',
                  'bodyGain',
                  'subStartHz',
                  'subDurSec',
                  'subGain',
                  'crackFreqHz',
                  'crackQ',
                  'crackDurSec',
                  'crackGain',
                ],
              },
              hasEliminationEffect: {
                type: Type.BOOLEAN,
                description: 'True only if the video visibly showcases a kill/elimination VFX',
              },
              eliminationEffect: {
                type: Type.OBJECT,
                description: 'Replicated kill/elimination effect if shown in the video',
                properties: {
                  name: { type: Type.STRING },
                  description: { type: Type.STRING },
                  style: { type: Type.STRING },
                  primaryColor: { type: Type.STRING },
                  secondaryColor: { type: Type.STRING },
                  glowColor: { type: Type.STRING },
                  particleColor: { type: Type.STRING },
                  durationSec: { type: Type.NUMBER },
                  scale: { type: Type.NUMBER },
                  intensity: { type: Type.NUMBER },
                  beamHeight: { type: Type.NUMBER },
                  hasGroundRing: { type: Type.BOOLEAN },
                  hasFloatingCrest: { type: Type.STRING },
                  hasSpiralParticles: { type: Type.BOOLEAN },
                  particleShape: { type: Type.STRING },
                  particleCount: { type: Type.NUMBER },
                  riseSpeed: { type: Type.NUMBER },
                  spreadSpeed: { type: Type.NUMBER },
                  spinSpeed: { type: Type.NUMBER },
                  gravity: { type: Type.NUMBER },
                  flashBurst: { type: Type.BOOLEAN },
                  victimReaction: { type: Type.STRING },
                },
              },
            },
            required: [
              'name',
              'description',
              'primaryColor',
              'secondaryColor',
              'accentColor',
              'emissiveColor',
              'emissiveIntensity',
              'metalness',
              'roughness',
              'finish',
              'tracerColor',
              'shapeStyle',
              'extraBarrelShroud',
              'floatingCore',
              'glowingTrim',
              'scaleX',
              'scaleY',
              'scaleZ',
              'durationSec',
              'inspectStyle',
              'keyframes',
              'inspectToneType',
              'inspectNotes',
              'firePitchMult',
              'fireBassBoost',
              'fireSound',
            ],
          },
        });
      if (!rawText) {
        res.status(502).json({ error: 'Video skin analyzer returned an empty response. Please try again.' });
        return;
      }

      interface GeminiWeaponSkinPayload {
        name?: string;
        description?: string;
        primaryColor?: string;
        secondaryColor?: string;
        accentColor?: string;
        emissiveColor?: string;
        emissiveIntensity?: number;
        metalness?: number;
        roughness?: number;
        finish?: string;
        tracerColor?: string;
        shapeStyle?: string;
        extraBarrelShroud?: boolean;
        floatingCore?: boolean;
        glowingTrim?: boolean;
        scaleX?: number;
        scaleY?: number;
        scaleZ?: number;
        durationSec?: number;
        inspectStyle?: string;
        keyframes?: Array<Partial<WeaponSkinKeyframe>>;
        inspectToneType?: string;
        inspectNotes?: Array<Partial<WeaponInspectSoundNote>>;
        firePitchMult?: number;
        fireBassBoost?: number;
        fireSound?: Partial<WeaponFireAudioConfig>;
        hasEliminationEffect?: boolean;
        eliminationEffect?: Partial<EliminationEffectConfig>;
      }

      const parsed = JSON.parse(rawText) as GeminiWeaponSkinPayload;
      const clampNum = (v: unknown, min: number, max: number, fb: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
      const pick = <T extends string>(v: unknown, allowed: readonly T[], fb: T): T =>
        typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fb;

      const finishes: readonly WeaponSkin['finish'][] = ['solid', 'metallic', 'carbon', 'cyber_glow', 'damascus', 'lava', 'bone'];
      const shapeStyles: readonly WeaponSkin['shapeMod']['style'][] = [
        'standard',
        'mythic_wings',
        'bone_spines',
        'cyber_rails',
        'crystal_shards',
        'sleek_blade',
      ];
      const inspectStyles: readonly WeaponSkin['inspectAnim']['style'][] = [
        'codm_tilt',
        'mythic_spin',
        'blade_flourish',
        'tactical_check',
        'reactor_showcase',
        'custom_keyframes',
      ];
      const toneTypes: readonly WeaponSkin['soundProfile']['inspectToneType'][] = [
        'mechanical',
        'cyber_chime',
        'dark_rumble',
        'crystal_bell',
        'plasma_hum',
      ];
      const waves: readonly WeaponInspectSoundNote['wave'][] = ['sine', 'triangle', 'sawtooth', 'square'];

      const inspectStyle = pick(parsed.inspectStyle, inspectStyles, spec.isMelee ? 'blade_flourish' : 'codm_tilt');
      const rawKfs = Array.isArray(parsed.keyframes) ? parsed.keyframes : [];
      let keyframes: WeaponSkinKeyframe[] = rawKfs
        .map((k) => ({
          t: clampNum(k?.t, 0, 1, 0.5),
          posX: clampNum(k?.posX, -0.22, 0.22, 0),
          posY: clampNum(k?.posY, -0.14, 0.16, 0),
          posZ: clampNum(k?.posZ, -0.14, 0.16, 0),
          rotX: clampNum(k?.rotX, -1.8, 1.8, 0),
          rotY: clampNum(k?.rotY, -3.14, 3.14, 0),
          rotZ: clampNum(k?.rotZ, -3.14, 3.14, 0),
        }))
        .sort((a, b) => a.t - b.t)
        .slice(0, 10);

      if (keyframes.length < 3) {
        const presetKey = inspectStyle !== 'custom_keyframes' ? inspectStyle : 'codm_tilt';
        keyframes = DEFAULT_INSPECT_KEYFRAMES[presetKey];
      } else {
        if (keyframes[0].t > 0.02) {
          keyframes.unshift({ t: 0, posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 });
        } else {
          keyframes[0] = { t: 0, posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 };
        }
        if (keyframes[keyframes.length - 1].t < 0.98) {
          keyframes.push({ t: 1, posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 });
        } else {
          keyframes[keyframes.length - 1] = { t: 1, posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 };
        }
      }

      const rawNotes = Array.isArray(parsed.inspectNotes) ? parsed.inspectNotes : [];
      const inspectNotes: WeaponInspectSoundNote[] = rawNotes.slice(0, 10).map((n) => ({
        delaySec: clampNum(n?.delaySec, 0, 3.5, 0.2),
        freqHz: clampNum(n?.freqHz, 80, 3200, 620),
        wave: pick(n?.wave, waves, 'sine'),
        durationSec: clampNum(n?.durationSec, 0.05, 1.0, 0.18),
        gain: clampNum(n?.gain, 0.05, 0.4, 0.18),
      }));

      const weaponSkin: WeaponSkin = {
        id: `wskin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        weaponId,
        name:
          typeof parsed.name === 'string' && parsed.name.trim().length > 0
            ? parsed.name.trim().slice(0, 30)
            : `${spec.shortName} Video Edition`,
        description:
          typeof parsed.description === 'string' && parsed.description.trim().length > 0
            ? parsed.description.trim().slice(0, 140)
            : 'Replicated directly from uploaded showcase video.',
        videoSourceName: fileName,
        primaryColor: sanitizeHexColor(parsed.primaryColor, '#1e293b'),
        secondaryColor: sanitizeHexColor(parsed.secondaryColor, '#0f172a'),
        accentColor: sanitizeHexColor(parsed.accentColor, '#38bdf8'),
        emissiveColor: sanitizeHexColor(parsed.emissiveColor, '#22d3ee'),
        emissiveIntensity: clampNum(parsed.emissiveIntensity, 0, 1.8, 0.6),
        metalness: clampNum(parsed.metalness, 0.05, 0.95, 0.65),
        roughness: clampNum(parsed.roughness, 0.1, 0.95, 0.3),
        finish: pick(parsed.finish, finishes, 'cyber_glow'),
        tracerColor: sanitizeHexColor(parsed.tracerColor, '#38bdf8'),
        shapeMod: {
          style: pick(parsed.shapeStyle, shapeStyles, 'standard'),
          extraBarrelShroud: Boolean(parsed.extraBarrelShroud),
          floatingCore: Boolean(parsed.floatingCore),
          glowingTrim: Boolean(parsed.glowingTrim),
          scaleX: clampNum(parsed.scaleX, 0.85, 1.25, 1),
          scaleY: clampNum(parsed.scaleY, 0.85, 1.25, 1),
          scaleZ: clampNum(parsed.scaleZ, 0.85, 1.25, 1),
        },
        inspectAnim: {
          durationSec: clampNum(parsed.durationSec, 1.4, 4.0, 2.2),
          style: inspectStyle,
          keyframes,
        },
        soundProfile: {
          inspectToneType: pick(parsed.inspectToneType, toneTypes, 'cyber_chime'),
          inspectNotes,
          firePitchMult: clampNum(parsed.firePitchMult, 0.6, 1.65, 1),
          fireBassBoost: clampNum(parsed.fireBassBoost, 0.7, 1.6, 1),
          fireSound: sanitizeFireAudio(parsed.fireSound, DEFAULT_FIRE_SOUNDS[weaponId]),
        },
        eliminationEffect:
          parsed.hasEliminationEffect && parsed.eliminationEffect
            ? sanitizeEliminationEffect(
                parsed.eliminationEffect,
                DEFAULT_ELIMINATION_EFFECTS[weaponId],
                fileName,
              )
            : undefined,
        createdAt: Date.now(),
      };

      acc.weaponSkins = [weaponSkin, ...(acc.weaponSkins || [])].slice(0, 30);
      if (!acc.equippedWeaponSkins) acc.equippedWeaponSkins = {};
      acc.equippedWeaponSkins[weaponId] = weaponSkin.id;
      saveAccounts();

      res.json({ skin: weaponSkin, profile: buildProfile(acc) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to replicate weapon skin from video.';
      res.status(502).json({ error: msg });
    }
  });

  // Multimodal Video-to-Elimination-Effect Replicator (for Gun OR Weapon Skin)
  app.post('/api/elimination-effects/generate-from-video', async (req: Request, res: Response) => {
    if (!isCookieMutationAllowed(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const acc = getAuthenticatedAccount(req);
    if (!acc) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const upload = extractVideoUploadParams(req);
    const rawWeaponId = upload.weaponId;
    if (!(rawWeaponId in WEAPONS)) {
      res.status(400).json({ error: 'Invalid weapon selected.' });
      return;
    }
    const weaponId = rawWeaponId as WeaponId;
    const spec = WEAPONS[weaponId];

    const rawSkinId = upload.skinId;
    let targetSkin: WeaponSkin | null = null;
    if (rawSkinId && rawSkinId !== 'default') {
      targetSkin = (acc.weaponSkins || []).find((ws) => ws.id === rawSkinId && ws.weaponId === weaponId) || null;
      if (!targetSkin) {
        res.status(404).json({ error: 'Selected weapon skin was not found on your account.' });
        return;
      }
    }

    const videoBuf = upload.videoBuf;
    const cleanBase64 = upload.cleanBase64;
    if (!videoBuf || videoBuf.byteLength < 64 || videoBuf.byteLength > MAX_VIDEO_BYTES) {
      res.status(400).json({ error: 'Upload a video clip 100 MB or smaller.' });
      return;
    }

    const mimeType = upload.mimeType;
    const fileName = upload.fileName;
    const notes = upload.notes;

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
      return;
    }

    try {
      const targetLabel = targetSkin ? `${spec.name} — Skin "${targetSkin.name}"` : spec.name;
      const promptText = `Analyze this video of a Call of Duty style elimination / kill animation effect intended for "${targetLabel}".${
        notes ? ` Player instructions: "${notes}".` : ''
      }
Examine BOTH the visual frames and the audio track in the video with 100% precision so our 3D engine reproduces what happens on screen when an enemy is eliminated:
1) Motion & visual choreography style (blaze_vortex | soul_harvest | void_singularity | frost_shatter | lightning_strike | plasma_beam | pixel_dissolve | crimson_slash | golden_ascension | thermite_eruption | sakura_storm | toxic_meltdown).
2) Exact color palette (#rrggbb primaryColor, secondaryColor, glowColor, particleColor).
3) Geometry & staging: vertical beamHeight (0 to 7.5 meters), hasGroundRing (shockwave ring), hasFloatingCrest (none | skull | crown | crosshair | blade | orb | star), flashBurst (bright initial flash), scale (0.6-2.0), intensity (0.5-2.0), durationSec (0.8-3.2).
4) Particle physics: hasSpiralParticles (vortex swirl vs radial blast), particleShape (shard | orb | cube | spark | petal | bolt), particleCount (12-48), riseSpeed (-3 to 8), spreadSpeed (1 to 10), spinSpeed (-10 to 10), gravity (-6 to 12).
5) Victim body elimination reaction: victimReaction (ragdoll | vaporize | shatter | ascend | sink).
6) Synchronized sound effects (soundSteps): 2-8 Web Audio synth/noise steps matching booms, shatters, electrical snaps, slashes, or chimes heard in the video.`;

      const rawText = await generateWithGeminiVideo(videoBuf, cleanBase64, mimeType, promptText, {
          systemInstruction:
            'You are a 3D FPS VFX and audio technical director. Inspect the uploaded elimination effect video closely and output accurate JSON reproducing every visual element, particle physics parameter, victim disintegration style, and timed audio step shown in the video.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Short 2-4 word elimination effect title' },
              description: { type: Type.STRING, description: '1 concise sentence describing the exact replicated kill animation' },
              style: {
                type: Type.STRING,
                description:
                  'blaze_vortex | soul_harvest | void_singularity | frost_shatter | lightning_strike | plasma_beam | pixel_dissolve | crimson_slash | golden_ascension | thermite_eruption | sakura_storm | toxic_meltdown',
              },
              primaryColor: { type: Type.STRING, description: '6-digit hex #rrggbb' },
              secondaryColor: { type: Type.STRING, description: '6-digit hex #rrggbb' },
              glowColor: { type: Type.STRING, description: '6-digit hex #rrggbb' },
              particleColor: { type: Type.STRING, description: '6-digit hex #rrggbb' },
              durationSec: { type: Type.NUMBER, description: '0.8 to 3.2' },
              scale: { type: Type.NUMBER, description: '0.6 to 2.0' },
              intensity: { type: Type.NUMBER, description: '0.5 to 2.0' },
              beamHeight: { type: Type.NUMBER, description: '0 to 7.5 meters' },
              hasGroundRing: { type: Type.BOOLEAN },
              hasFloatingCrest: { type: Type.STRING, description: 'none | skull | crown | crosshair | blade | orb | star' },
              hasSpiralParticles: { type: Type.BOOLEAN },
              particleShape: { type: Type.STRING, description: 'shard | orb | cube | spark | petal | bolt' },
              particleCount: { type: Type.NUMBER, description: '12 to 48' },
              riseSpeed: { type: Type.NUMBER, description: '-3 to 8' },
              spreadSpeed: { type: Type.NUMBER, description: '1 to 10' },
              spinSpeed: { type: Type.NUMBER, description: '-10 to 10' },
              gravity: { type: Type.NUMBER, description: '-6 to 12' },
              flashBurst: { type: Type.BOOLEAN },
              victimReaction: { type: Type.STRING, description: 'ragdoll | vaporize | shatter | ascend | sink' },
              soundSteps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    delaySec: { type: Type.NUMBER, description: '0 to 2.8' },
                    freqHz: { type: Type.NUMBER, description: '40 to 3600' },
                    endFreqHz: { type: Type.NUMBER, description: '28 to 3600' },
                    wave: { type: Type.STRING, description: 'sine | triangle | sawtooth | square' },
                    durationSec: { type: Type.NUMBER, description: '0.05 to 1.2' },
                    gain: { type: Type.NUMBER, description: '0.05 to 0.45' },
                    noiseBurst: { type: Type.BOOLEAN },
                  },
                  required: ['delaySec', 'freqHz', 'endFreqHz', 'wave', 'durationSec', 'gain'],
                },
              },
            },
            required: [
              'name',
              'description',
              'style',
              'primaryColor',
              'secondaryColor',
              'glowColor',
              'particleColor',
              'durationSec',
              'scale',
              'intensity',
              'beamHeight',
              'hasGroundRing',
              'hasFloatingCrest',
              'hasSpiralParticles',
              'particleShape',
              'particleCount',
              'riseSpeed',
              'spreadSpeed',
              'spinSpeed',
              'gravity',
              'flashBurst',
              'victimReaction',
              'soundSteps',
            ],
          },
        });
      if (!rawText) {
        res.status(502).json({ error: 'Elimination effect analyzer returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const effect = sanitizeEliminationEffect(parsed, DEFAULT_ELIMINATION_EFFECTS[weaponId], fileName);

      if (targetSkin) {
        targetSkin.eliminationEffect = effect;
      } else {
        if (!acc.weaponElimEffects) acc.weaponElimEffects = {};
        acc.weaponElimEffects[weaponId] = effect;
      }
      saveAccounts();

      res.json({ eliminationEffect: effect, profile: buildProfile(acc) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to replicate elimination effect from video.';
      res.status(502).json({ error: msg });
    }
  });

  // Search Registered Player Accounts by username (partial or exact)
  app.get('/api/players/search', (req: Request, res: Response) => {
    const acc = getAuthenticatedAccount(req);
    if (!acc) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 24) : '';
    const qLower = rawQ.toLowerCase();
    if (!qLower) {
      res.json({ players: [] });
      return;
    }

    const matches: Array<{ rank: number; item: PlayerSearchResult }> = [];
    for (const candidate of accountsByLower.values()) {
      if (candidate.usernameLower === acc.usernameLower) continue;
      if (!candidate.usernameLower.includes(qLower)) continue;

      const ws = onlineSockets.get(candidate.usernameLower);
      const online = Boolean(ws && ws.readyState === WebSocket.OPEN);
      const relation: PlayerRelation = acc.friends.includes(candidate.usernameLower)
        ? 'friend'
        : acc.incomingRequests.includes(candidate.usernameLower)
          ? 'incoming'
          : acc.outgoingRequests.includes(candidate.usernameLower)
            ? 'outgoing'
            : 'none';
      const rank = candidate.usernameLower === qLower ? 0 : candidate.usernameLower.startsWith(qLower) ? 1 : 2;
      matches.push({
        rank,
        item: {
          username: candidate.username,
          online,
          inLobby: userToLobby.has(candidate.usernameLower) || Boolean(ws && clientToRoom.has(ws)),
          equippedGun: candidate.loadout.primary,
          relation,
        },
      });
    }

    matches.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.item.online !== b.item.online) return a.item.online ? -1 : 1;
      return a.item.username.localeCompare(b.item.username);
    });

    res.json({ players: matches.slice(0, 15).map((m) => m.item) });
  });

  // Send Friend Request by exact username
  app.post('/api/friends/request', (req: Request, res: Response) => {
    if (!isCookieMutationAllowed(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const acc = getAuthenticatedAccount(req);
    if (!acc) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const targetName = sanitizeUsername(req.body?.username);
    if (!targetName) {
      res.status(400).json({ error: 'Type an exact valid username.' });
      return;
    }
    const targetLower = targetName.toLowerCase();
    if (targetLower === acc.usernameLower) {
      res.status(400).json({ error: 'You cannot add yourself.' });
      return;
    }
    const targetAcc = accountsByLower.get(targetLower);
    if (!targetAcc) {
      res.status(404).json({ error: `Account "${targetName}" was not found.` });
      return;
    }
    if (acc.friends.includes(targetLower)) {
      res.status(400).json({ error: `${targetAcc.username} is already your friend.` });
      return;
    }

    // Auto-accept if target already sent us a request
    if (acc.incomingRequests.includes(targetLower)) {
      acc.incomingRequests = acc.incomingRequests.filter((u) => u !== targetLower);
      targetAcc.outgoingRequests = targetAcc.outgoingRequests.filter((u) => u !== acc.usernameLower);
      acc.friends.push(targetLower);
      targetAcc.friends.push(acc.usernameLower);
    } else if (!targetAcc.incomingRequests.includes(acc.usernameLower)) {
      targetAcc.incomingRequests.push(acc.usernameLower);
      if (!acc.outgoingRequests.includes(targetLower)) {
        acc.outgoingRequests.push(targetLower);
      }
    }

    saveAccounts();
    pushSocialUpdate(acc.usernameLower);
    pushSocialUpdate(targetLower);
    res.json({ ok: true, profile: buildProfile(acc) });
  });

  // Accept / Decline Friend Request
  app.post('/api/friends/respond', (req: Request, res: Response) => {
    if (!isCookieMutationAllowed(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const acc = getAuthenticatedAccount(req);
    if (!acc) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const fromName = sanitizeUsername(req.body?.username);
    const accept = Boolean(req.body?.accept);
    if (!fromName) {
      res.status(400).json({ error: 'Invalid username' });
      return;
    }
    const fromLower = fromName.toLowerCase();
    const fromAcc = accountsByLower.get(fromLower);

    acc.incomingRequests = acc.incomingRequests.filter((u) => u !== fromLower);
    if (fromAcc) {
      fromAcc.outgoingRequests = fromAcc.outgoingRequests.filter((u) => u !== acc.usernameLower);
      if (accept && !acc.friends.includes(fromLower)) {
        acc.friends.push(fromLower);
        fromAcc.friends.push(acc.usernameLower);
      }
    }

    saveAccounts();
    pushSocialUpdate(acc.usernameLower);
    if (fromAcc) pushSocialUpdate(fromLower);
    res.json({ ok: true, profile: buildProfile(acc) });
  });

  function removeClientFromRoom(ws: WebSocket) {
    const info = clientToRoom.get(ws);
    if (!info) return;
    clientToRoom.delete(ws);

    const room = rooms.get(info.roomCode);
    if (!room) return;
    const removed = room.players.get(info.playerId);
    room.players.delete(info.playerId);

    if (removed?.accountLower) {
      notifyFriendsSocial(removed.accountLower);
    }

    const remainingHumans = Array.from(room.players.values()).filter((p) => !p.isBot).length;
    if (remainingHumans === 0) {
      rooms.delete(info.roomCode);
      if (room.lanRoomId) {
        const lan = lanRooms.get(room.lanRoomId);
        if (lan && lan.activeMatchCode === room.code) {
          lan.activeMatchCode = null;
          broadcastLanRoomState(lan.roomId);
        }
      }
    } else {
      rebalanceBots(room);
    }
  }

  function joinPlayerToRoom(
    ws: WebSocket,
    room: GameRoom,
    playerName: string,
    loadout: LoadoutConfig,
    requestedTeam?: TeamId,
    skin?: OperatorSkin,
    accountLower?: string,
  ) {
    removeClientFromRoom(ws);
    const blueHumans = Array.from(room.players.values()).filter((p) => !p.isBot && p.team === 'blue').length;
    const redHumans = Array.from(room.players.values()).filter((p) => !p.isBot && p.team === 'red').length;
    const team: TeamId = requestedTeam || (blueHumans <= redHumans ? 'blue' : 'red');

    const playerId = `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const spawn = pickBestSpawn(room, team);

    const player: ServerPlayer = {
      id: playerId,
      name: playerName,
      team,
      isBot: false,
      ws,
      accountLower,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: spawn.yaw,
      pitch: 0,
      stance: 'stand',
      weaponId: loadout.primary,
      skin: skin || DEFAULT_OPERATOR_SKIN,
      isAds: false,
      isFiring: false,
      health: 100,
      maxHealth: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      assists: 0,
      score: 0,
      loadout,
      lastShotAt: 0,
      lastDamagedAt: 0,
      respawnAt: 0,
      lastSpawnAt: Date.now(),
      damageContributors: new Map(),
    };

    room.players.set(playerId, player);
    clientToRoom.set(ws, { roomCode: room.code, playerId });
    rebalanceBots(room);
    if (accountLower) {
      notifyFriendsSocial(accountLower);
    }

    sendTo(ws, {
      type: 'room:joined',
      playerId,
      roomCode: room.code,
      mapId: room.mapId,
      team,
      spawn: { x: spawn.x, y: spawn.y, z: spawn.z },
      yaw: spawn.yaw,
      match: buildMatchPayload(room),
    });
  }

  // WebSocket Server with Server Heartbeat for rock-solid Online Stability
  const aliveSockets = new WeakSet<WebSocket>();

  wss.on('connection', (ws) => {
    aliveSockets.add(ws);
    ws.on('pong', () => aliveSockets.add(ws));

    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        aliveSockets.add(ws);
        sendTo(ws, { type: 'pong', t: msg.t });
        return;
      }

      if (msg.type === 'auth:session') {
        const sess = sessionsByToken.get(msg.token);
        if (!sess || sess.expiresAt < Date.now()) {
          sendTo(ws, { type: 'auth:error', message: 'Session expired. Please login again.' });
          return;
        }
        const acc = accountsByLower.get(sess.usernameLower);
        if (!acc) return;

        // Replace old socket if user reconnected from same tab/network
        const oldWs = onlineSockets.get(acc.usernameLower);
        if (oldWs && oldWs !== ws) {
          socketToUser.delete(oldWs);
          removeClientFromRoom(oldWs);
        }
        onlineSockets.set(acc.usernameLower, ws);
        socketToUser.set(ws, acc.usernameLower);
        sendTo(ws, { type: 'auth:ok', profile: buildProfile(acc) });
        notifyFriendsSocial(acc.usernameLower);

        const existingLobbyId = userToLobby.get(acc.usernameLower);
        if (existingLobbyId) broadcastLobbyState(existingLobbyId);
        const existingLanId = userToLanRoom.get(acc.usernameLower);
        if (existingLanId) broadcastLanRoomState(existingLanId);
        broadcastLanRoomsList(ws);
        return;
      }

      const uLower = socketToUser.get(ws);
      const acc = uLower ? accountsByLower.get(uLower) : undefined;
      if (!uLower || !acc) return;

      if (msg.type === 'lobby:create') {
        removeClientFromRoom(ws);
        leaveUserLobby(uLower);
        const lobbyId = generateRoomCode();
        lobbies.set(lobbyId, {
          id: lobbyId,
          leader: uLower,
          mapId: 'killhouse',
          members: new Set([uLower]),
          readyMembers: new Set([uLower]),
        });
        userToLobby.set(uLower, lobbyId);
        broadcastLobbyState(lobbyId);
        notifyFriendsSocial(uLower);
        return;
      }

      if (msg.type === 'lobby:leave') {
        removeClientFromRoom(ws);
        leaveUserLobby(uLower);
        return;
      }

      if (msg.type === 'lobby:set_map') {
        const lobbyId = userToLobby.get(uLower);
        const lobby = lobbyId ? lobbies.get(lobbyId) : undefined;
        if (!lobby || lobby.leader !== uLower) return;
        lobby.mapId = sanitizeMapId(msg.mapId);
        broadcastLobbyState(lobby.id);
        return;
      }

      if (msg.type === 'lobby:set_ready') {
        const lobbyId = userToLobby.get(uLower);
        const lobby = lobbyId ? lobbies.get(lobbyId) : undefined;
        if (!lobby) return;
        if (uLower === lobby.leader || msg.ready) {
          lobby.readyMembers.add(uLower);
        } else {
          lobby.readyMembers.delete(uLower);
        }
        broadcastLobbyState(lobby.id);
        return;
      }

      if (msg.type === 'lobby:kick') {
        const lobbyId = userToLobby.get(uLower);
        const lobby = lobbyId ? lobbies.get(lobbyId) : undefined;
        if (!lobby || lobby.leader !== uLower) return;
        const targetLower = (msg.targetUsername || '').trim().toLowerCase();
        if (!targetLower || targetLower === uLower || !lobby.members.has(targetLower)) return;
        lobby.members.delete(targetLower);
        lobby.readyMembers.delete(targetLower);
        userToLobby.delete(targetLower);
        const targetWs = onlineSockets.get(targetLower);
        sendTo(targetWs, {
          type: 'lobby:kicked',
          reason: `${acc.username} removed you from the VS lobby.`,
        });
        broadcastLobbyState(lobby.id);
        notifyFriendsSocial(targetLower);
        return;
      }

      if (msg.type === 'lobby:invite') {
        const targetLower = (msg.targetUsername || '').trim().toLowerCase();
        if (!targetLower || targetLower === uLower) return;
        let lobbyId = userToLobby.get(uLower);
        if (!lobbyId || !lobbies.has(lobbyId)) {
          lobbyId = generateRoomCode();
          lobbies.set(lobbyId, {
            id: lobbyId,
            leader: uLower,
            mapId: 'killhouse',
            members: new Set([uLower]),
            readyMembers: new Set([uLower]),
          });
          userToLobby.set(uLower, lobbyId);
          broadcastLobbyState(lobbyId);
        }
        const lobby = lobbies.get(lobbyId);
        if (lobby && lobby.members.has(targetLower)) {
          sendTo(ws, { type: 'lobby:notice', message: `${msg.targetUsername} is already in your lobby.` });
          return;
        }
        const targetWs = onlineSockets.get(targetLower);
        if (!targetWs || targetWs.readyState !== WebSocket.OPEN) {
          sendTo(ws, { type: 'lobby:notice', message: `${msg.targetUsername} is currently offline.` });
          return;
        }
        sendTo(targetWs, {
          type: 'lobby:invite_received',
          invite: { lobbyId, fromUsername: acc.username },
        });
        sendTo(ws, { type: 'lobby:notice', message: `Lobby invite sent to ${msg.targetUsername}.` });
        return;
      }

      if (msg.type === 'lobby:respond_invite') {
        const lobby = lobbies.get(msg.lobbyId);
        if (!msg.accept) {
          if (lobby) {
            const leaderWs = onlineSockets.get(lobby.leader);
            sendTo(leaderWs, { type: 'lobby:notice', message: `${acc.username} declined your lobby invite.` });
          }
          return;
        }
        if (!lobby) {
          sendTo(ws, { type: 'lobby:notice', message: 'Lobby no longer exists.' });
          return;
        }
        if (lobby.members.size >= 2) {
          sendTo(ws, { type: 'lobby:notice', message: 'Lobby is already full.' });
          return;
        }
        removeClientFromRoom(ws);
        leaveUserLobby(uLower);
        lobby.members.add(uLower);
        lobby.readyMembers.delete(uLower);
        userToLobby.set(uLower, lobby.id);
        broadcastLobbyState(lobby.id);
        notifyFriendsSocial(uLower);
        return;
      }

      if (msg.type === 'lobby:start_match') {
        const lobbyId = userToLobby.get(uLower);
        const lobby = lobbyId ? lobbies.get(lobbyId) : undefined;
        if (lobby && lobby.leader !== uLower) {
          sendTo(ws, { type: 'lobby:notice', message: 'Only the lobby leader can start the match.' });
          return;
        }
        const members = lobby ? Array.from(lobby.members) : [uLower];
        const mapId = lobby?.mapId || 'killhouse';
        const isTwoPlayerVs = members.length >= 2;

        if (lobby && isTwoPlayerVs) {
          const allReady = members.every((m) => m === lobby.leader || lobby.readyMembers.has(m));
          if (!allReady) {
            sendTo(ws, { type: 'lobby:notice', message: 'Waiting for opponent to ready up.' });
            return;
          }
        }

        // If starting solo, join an existing open public room on the same map when available
        if (!isTwoPlayerVs) {
          let openPublicRoom: GameRoom | undefined;
          for (const r of rooms.values()) {
            if (!r.lanRoomId && r.status === 'active' && r.fillBots && r.mapId === mapId && r.players.size < 10) {
              openPublicRoom = r;
              break;
            }
          }
          if (openPublicRoom) {
            joinPlayerToRoom(
              ws,
              openPublicRoom,
              acc.username,
              acc.loadout,
              undefined,
              resolveEquippedSkin(acc),
              uLower,
            );
            return;
          }
        }

        const code = generateRoomCode();
        const room: GameRoom = {
          code,
          name: isTwoPlayerVs ? `${getMapDefinition(mapId).name} VS ${code}` : getMapDefinition(mapId).name,
          mapId,
          scoreLimit: isTwoPlayerVs ? 15 : 25,
          fillBots: !isTwoPlayerVs,
          blueScore: 0,
          redScore: 0,
          timeRemainingSec: 300,
          status: 'active',
          winnerTeam: null,
          players: new Map(),
          createdAt: Date.now(),
          lastTickAt: Date.now(),
        };
        rooms.set(code, room);

        members.forEach((mLower, idx) => {
          const mAcc = accountsByLower.get(mLower);
          const mWs = onlineSockets.get(mLower);
          if (mAcc && mWs && mWs.readyState === WebSocket.OPEN) {
            const team: TeamId = idx % 2 === 0 ? 'blue' : 'red';
            joinPlayerToRoom(mWs, room, mAcc.username, mAcc.loadout, team, resolveEquippedSkin(mAcc), mLower);
          }
        });
        return;
      }

      if (msg.type === 'room:quick_match') {
        let targetRoom: GameRoom | undefined;
        for (const r of rooms.values()) {
          if (!r.lanRoomId && r.status === 'active' && r.players.size < 10) {
            targetRoom = r;
            break;
          }
        }
        if (!targetRoom) {
          const code = generateRoomCode();
          targetRoom = {
            code,
            name: 'Public Arena',
            mapId: 'killhouse',
            scoreLimit: 25,
            fillBots: true,
            blueScore: 0,
            redScore: 0,
            timeRemainingSec: 300,
            status: 'active',
            winnerTeam: null,
            players: new Map(),
            createdAt: Date.now(),
            lastTickAt: Date.now(),
          };
          rooms.set(code, targetRoom);
        }
        joinPlayerToRoom(ws, targetRoom, acc.username, acc.loadout, undefined, resolveEquippedSkin(acc), uLower);
        return;
      }

      if (msg.type === 'lan:list_rooms') {
        broadcastLanRoomsList(ws);
        return;
      }

      if (msg.type === 'lan:create_room') {
        removeClientFromRoom(ws);
        leaveUserLobby(uLower);
        leaveUserLanRoom(uLower);

        const roomId = generateRoomCode();
        const rawRoomName = typeof msg.roomName === 'string' ? msg.roomName.trim().slice(0, 26) : '';
        const maxPlayers =
          typeof msg.maxPlayers === 'number' && Number.isFinite(msg.maxPlayers)
            ? Math.max(2, Math.min(8, Math.round(msg.maxPlayers)))
            : 8;
        const scoreLimit =
          typeof msg.scoreLimit === 'number' && Number.isFinite(msg.scoreLimit)
            ? Math.max(5, Math.min(50, Math.round(msg.scoreLimit)))
            : 25;

        const lan: ActiveLanRoom = {
          roomId,
          roomName: rawRoomName || `${acc.username}'s LAN`,
          hostLower: uLower,
          mapId: sanitizeMapId(msg.mapId),
          maxPlayers,
          scoreLimit,
          fillBots: typeof msg.fillBots === 'boolean' ? msg.fillBots : false,
          members: new Map([[uLower, 'blue']]),
          readyMembers: new Set([uLower]),
          activeMatchCode: null,
        };
        lanRooms.set(roomId, lan);
        userToLanRoom.set(uLower, roomId);
        broadcastLanRoomState(roomId);
        return;
      }

      if (msg.type === 'lan:join_room') {
        const cleanId = (msg.roomId || '').trim().toUpperCase();
        const lan = lanRooms.get(cleanId);
        if (!lan) {
          sendTo(ws, { type: 'lobby:notice', message: `LAN room "${cleanId}" was not found.` });
          return;
        }
        if (lan.members.size >= lan.maxPlayers && !lan.members.has(uLower)) {
          sendTo(ws, { type: 'lobby:notice', message: `LAN room "${lan.roomName}" is full.` });
          return;
        }

        removeClientFromRoom(ws);
        leaveUserLobby(uLower);
        if (userToLanRoom.get(uLower) !== lan.roomId) {
          leaveUserLanRoom(uLower);
          let blueCount = 0;
          let redCount = 0;
          for (const t of lan.members.values()) {
            if (t === 'blue') blueCount += 1;
            else redCount += 1;
          }
          const assignedTeam: TeamId = blueCount <= redCount ? 'blue' : 'red';
          lan.members.set(uLower, assignedTeam);
          lan.readyMembers.delete(uLower);
          userToLanRoom.set(uLower, lan.roomId);
        }

        broadcastLanRoomState(lan.roomId);

        // Mini Militia / Special Force drop-in join when match is already running
        const activeMatch = lan.activeMatchCode ? rooms.get(lan.activeMatchCode) : undefined;
        if (activeMatch && activeMatch.status === 'active') {
          const team = lan.members.get(uLower) || 'red';
          joinPlayerToRoom(ws, activeMatch, acc.username, acc.loadout, team, resolveEquippedSkin(acc), uLower);
        }
        return;
      }

      if (msg.type === 'lan:leave_room') {
        removeClientFromRoom(ws);
        leaveUserLanRoom(uLower);
        return;
      }

      if (msg.type === 'lan:set_team') {
        const roomId = userToLanRoom.get(uLower);
        const lan = roomId ? lanRooms.get(roomId) : undefined;
        if (!lan || !lan.members.has(uLower)) return;
        const targetTeam: TeamId = msg.team === 'red' ? 'red' : 'blue';
        const teamCount = Array.from(lan.members.values()).filter((t) => t === targetTeam).length;
        if (teamCount >= Math.ceil(lan.maxPlayers / 2)) {
          sendTo(ws, { type: 'lobby:notice', message: `${targetTeam.toUpperCase()} team is full.` });
          return;
        }
        lan.members.set(uLower, targetTeam);
        broadcastLanRoomState(lan.roomId);
        return;
      }

      if (msg.type === 'lan:set_ready') {
        const roomId = userToLanRoom.get(uLower);
        const lan = roomId ? lanRooms.get(roomId) : undefined;
        if (!lan) return;
        if (uLower === lan.hostLower || msg.ready) {
          lan.readyMembers.add(uLower);
        } else {
          lan.readyMembers.delete(uLower);
        }
        broadcastLanRoomState(lan.roomId);
        return;
      }

      if (msg.type === 'lan:update_config') {
        const roomId = userToLanRoom.get(uLower);
        const lan = roomId ? lanRooms.get(roomId) : undefined;
        if (!lan || lan.hostLower !== uLower) return;
        if (msg.mapId) lan.mapId = sanitizeMapId(msg.mapId);
        if (typeof msg.maxPlayers === 'number' && Number.isFinite(msg.maxPlayers)) {
          lan.maxPlayers = Math.max(Math.max(2, lan.members.size), Math.min(8, Math.round(msg.maxPlayers)));
        }
        if (typeof msg.scoreLimit === 'number' && Number.isFinite(msg.scoreLimit)) {
          lan.scoreLimit = Math.max(5, Math.min(50, Math.round(msg.scoreLimit)));
        }
        if (typeof msg.fillBots === 'boolean') {
          lan.fillBots = msg.fillBots;
        }
        broadcastLanRoomState(lan.roomId);
        return;
      }

      if (msg.type === 'lan:kick') {
        const roomId = userToLanRoom.get(uLower);
        const lan = roomId ? lanRooms.get(roomId) : undefined;
        if (!lan || lan.hostLower !== uLower) return;
        const targetLower = (msg.targetUsername || '').trim().toLowerCase();
        if (!targetLower || targetLower === uLower || !lan.members.has(targetLower)) return;
        lan.members.delete(targetLower);
        lan.readyMembers.delete(targetLower);
        userToLanRoom.delete(targetLower);
        const targetWs = onlineSockets.get(targetLower);
        sendTo(targetWs, { type: 'lan:room_state', room: null });
        sendTo(targetWs, { type: 'lan:kicked', reason: `${acc.username} removed you from the LAN room.` });
        broadcastLanRoomState(lan.roomId);
        return;
      }

      if (msg.type === 'lan:start_match') {
        const roomId = userToLanRoom.get(uLower);
        const lan = roomId ? lanRooms.get(roomId) : undefined;
        if (!lan) return;
        if (lan.hostLower !== uLower) {
          sendTo(ws, { type: 'lobby:notice', message: 'Only the LAN room host can start the match.' });
          return;
        }
        const memberEntries = Array.from(lan.members.entries());
        if (memberEntries.length > 1) {
          const allReady = memberEntries.every(([m]) => m === lan.hostLower || lan.readyMembers.has(m));
          if (!allReady) {
            sendTo(ws, { type: 'lobby:notice', message: 'Waiting for all LAN players to press READY.' });
            return;
          }
        }
        if (memberEntries.length === 1 && !lan.fillBots) {
          // Ensure solo LAN host test still has bots or opponent unless toggled intentionally
          const hasRed = memberEntries.some(([, team]) => team === 'red');
          if (!hasRed && lan.fillBots === false) {
            lan.fillBots = true;
          }
        }

        const code = generateRoomCode();
        const room: GameRoom = {
          code,
          name: `${lan.roomName} · ${getMapDefinition(lan.mapId).name}`,
          mapId: lan.mapId,
          scoreLimit: lan.scoreLimit,
          fillBots: lan.fillBots,
          lanRoomId: lan.roomId,
          blueScore: 0,
          redScore: 0,
          timeRemainingSec: 300,
          status: 'active',
          winnerTeam: null,
          players: new Map(),
          createdAt: Date.now(),
          lastTickAt: Date.now(),
        };
        rooms.set(code, room);
        lan.activeMatchCode = code;

        for (const [mLower, team] of memberEntries) {
          const mAcc = accountsByLower.get(mLower);
          const mWs = onlineSockets.get(mLower);
          if (mAcc && mWs && mWs.readyState === WebSocket.OPEN) {
            joinPlayerToRoom(mWs, room, mAcc.username, mAcc.loadout, team, resolveEquippedSkin(mAcc), mLower);
          }
        }
        broadcastLanRoomState(lan.roomId);
        return;
      }

      const session = clientToRoom.get(ws);
      if (!session) return;
      const room = rooms.get(session.roomCode);
      if (!room) return;
      const player = room.players.get(session.playerId);
      if (!player) return;

      if (msg.type === 'room:leave') {
        removeClientFromRoom(ws);
        return;
      }

      if (msg.type === 'room:restart') {
        room.blueScore = 0;
        room.redScore = 0;
        room.timeRemainingSec = 300;
        room.status = 'active';
        room.winnerTeam = null;
        const now = Date.now();
        for (const p of room.players.values()) {
          const sp = pickBestSpawn(room, p.team);
          p.x = sp.x;
          p.y = sp.y;
          p.z = sp.z;
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
          p.yaw = sp.yaw;
          p.stance = 'stand';
          p.health = 100;
          p.alive = true;
          p.lastDamagedAt = now;
          p.lastSpawnAt = now;
          p.kills = 0;
          p.deaths = 0;
          p.assists = 0;
          p.score = 0;
          p.damageContributors.clear();
          if (!p.isBot && p.ws) {
            sendTo(p.ws, {
              type: 'player:respawn',
              playerId: p.id,
              spawn: { x: sp.x, y: sp.y, z: sp.z },
              yaw: sp.yaw,
            });
          }
        }
        return;
      }

      if (msg.type === 'player:loadout') {
        if (room.status === 'active' && (!player.alive || Date.now() - player.lastSpawnAt > 5800)) {
          sendTo(ws, {
            type: 'lobby:notice',
            message: 'Weapon switching is only allowed for 5s after respawning.',
          });
          return;
        }
        player.loadout = sanitizeLoadout(msg.loadout);
        player.weaponId = msg.activeSlot === 'secondary' ? player.loadout.secondary : player.loadout.primary;
        return;
      }

      if (msg.type === 'player:skin') {
        if (msg.skin && typeof msg.skin === 'object') {
          player.skin = msg.skin;
        }
        return;
      }

      if (msg.type === 'player:state') {
        if (!player.alive) return;
        const bodyH = getBodyHeight(msg.stance);
        const safePos = resolvePlayerCollisions(
          {
            x: Number.isFinite(msg.x) ? msg.x : player.x,
            y: Number.isFinite(msg.y) ? Math.max(0, Math.min(14, msg.y)) : player.y,
            z: Number.isFinite(msg.z) ? msg.z : player.z,
          },
          CODM_MOVEMENT.PLAYER_RADIUS,
          bodyH,
          room.mapId,
        );
        player.x = safePos.x;
        player.y = safePos.y;
        player.z = safePos.z;
        player.vx = Number.isFinite(msg.vx) ? msg.vx : 0;
        player.vy = Number.isFinite(msg.vy) ? msg.vy : 0;
        player.vz = Number.isFinite(msg.vz) ? msg.vz : 0;
        player.yaw = Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;
        player.pitch = Number.isFinite(msg.pitch) ? Math.max(-1.55, Math.min(1.55, msg.pitch)) : player.pitch;
        player.stance = msg.stance;
        if (msg.weaponId === player.loadout.primary || msg.weaponId === player.loadout.secondary) {
          player.weaponId = msg.weaponId;
        }
        player.isAds = Boolean(msg.isAds);
        player.isFiring = Boolean(msg.isFiring);
        return;
      }

      if (msg.type === 'player:shoot') {
        processShot(room, player, msg.origin, msg.dir, msg.weaponId, msg.clientShotId, msg.isAds);
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(ws);
      const uLower = socketToUser.get(ws);
      if (uLower) {
        socketToUser.delete(ws);
        if (onlineSockets.get(uLower) === ws) {
          onlineSockets.delete(uLower);
          leaveUserLobby(uLower);
          leaveUserLanRoom(uLower);
          notifyFriendsSocial(uLower);
        }
      }
    });
  });

  // WebSocket keepalive ping every 15s to prevent idle connection drops
  setInterval(() => {
    for (const ws of wss.clients) {
      if (!aliveSockets.has(ws)) {
        ws.terminate();
        continue;
      }
      aliveSockets.delete(ws);
      ws.ping();
    }
  }, 15_000);

  // 30Hz Authoritative Match Simulation Loop
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      const dt = Math.min(0.1, (now - room.lastTickAt) / 1000);
      room.lastTickAt = now;

      if (room.status === 'active') {
        room.timeRemainingSec -= dt;
        if (room.timeRemainingSec <= 0) {
          room.timeRemainingSec = 0;
          room.status = 'ended';
          room.winnerTeam = room.blueScore > room.redScore ? 'blue' : room.redScore > room.blueScore ? 'red' : 'draw';
        }

        for (const p of room.players.values()) {
          if (p.isBot) continue;
          if (!p.alive && now >= p.respawnAt) {
            const sp = pickBestSpawn(room, p.team);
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
            broadcastRoom(room, {
              type: 'player:respawn',
              playerId: p.id,
              spawn: { x: sp.x, y: sp.y, z: sp.z },
              yaw: sp.yaw,
            });
          } else if (p.alive && p.health < p.maxHealth && now - p.lastDamagedAt >= 2000) {
            // Slow HP recovery after 2 seconds without taking damage
            p.health = Math.min(p.maxHealth, p.health + 8 * dt);
          }
        }

        stepServerBots(room, dt, now);
      }

      broadcastRoom(room, {
        type: 'match:tick',
        match: buildMatchPayload(room),
        serverTime: now,
      });
    }
  }, 33);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`CIVIL WAR server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
