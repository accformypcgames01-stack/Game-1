import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ControlsCustomizer } from './components/ControlsCustomizer';
import { GameHud } from './components/GameHud';
import { HomeOverlay } from './components/HomeOverlay';
import { LanLobbyScreen } from './components/LanLobbyScreen';
import { LoadoutCategoryTab, LoadoutScreen } from './components/LoadoutScreen';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { SettingsModal } from './components/SettingsModal';
import { GameEngine, HudSnapshot } from './game/GameEngine';
import { LanDirectP2pSession } from './game/lanDirectP2p';
import { useDisplayControls } from './game/useDisplayControls';
import {
  AccountProfile,
  BotDifficulty,
  FriendInfo,
  HudLayoutConfig,
  LanRoomState,
  LanRoomSummary,
  LoadoutConfig,
  LobbyInvitePayload,
  LobbyMember,
  MapId,
  OperatorSkin,
  ServerToClientMessage,
  UserSettings,
  WeaponId,
} from './game/types';
import { DEFAULT_OPERATOR_SKIN, DEFAULT_SETTINGS, normalizeSettings } from './game/weapons';

type AppScreen = 'auth' | 'home' | 'loadout' | 'vs_lobby' | 'lan_lobby' | 'playing';

function resolveProfileSkin(profile: AccountProfile): OperatorSkin {
  if (profile.equippedSkinId && profile.equippedSkinId !== DEFAULT_OPERATOR_SKIN.id) {
    const found = (profile.customSkins || []).find((s) => s.id === profile.equippedSkinId);
    if (found) return found;
  }
  return DEFAULT_OPERATOR_SKIN;
}

export default function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const lastOfflineRef = useRef<{ botCount: number; difficulty: BotDifficulty; mapId: MapId }>({
    botCount: 5,
    difficulty: 'veteran',
    mapId: 'killhouse',
  });

  // Bearer session token stays in React state only (never localStorage);
  // persistent login across reloads is backed by HttpOnly session cookie via /api/auth/session
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [screen, setScreen] = useState<AppScreen>('auth');
  const [loadoutTab, setLoadoutTab] = useState<LoadoutCategoryTab>('Melee');
  const [showSettings, setShowSettings] = useState(false);
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [showArmory, setShowArmory] = useState(false);

  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;
  const syncSeqRef = useRef(0);
  const syncTimerRef = useRef<number | null>(null);
  const pendingSyncRef = useRef<{
    loadout?: LoadoutConfig;
    settings?: UserSettings;
    equippedSkinId?: string;
    equippedWeaponSkins?: Partial<Record<WeaponId, string>>;
  } | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [lobbyMapId, setLobbyMapId] = useState<MapId>('killhouse');
  const [lobbyMembers, setLobbyMembers] = useState<LobbyMember[]>([]);
  const [lanRooms, setLanRooms] = useState<LanRoomSummary[]>([]);
  const [lanRoomState, setLanRoomState] = useState<LanRoomState | null>(null);
  const [customHostUrl, setCustomHostUrl] = useState<string | null>(null);
  const customHostUrlRef = useRef<string | null>(null);
  customHostUrlRef.current = customHostUrl;
  const [pendingInvite, setPendingInvite] = useState<LobbyInvitePayload | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const {
    isFullscreen,
    isPortrait,
    fullscreenError,
    enterFullscreenAndLock,
    toggleFullscreen,
    clearFullscreenError,
  } = useDisplayControls();

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new GameEngine(host, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onAuthSynced: (syncedProfile) => {
        const normalized: AccountProfile = {
          ...syncedProfile,
          settings: normalizeSettings(syncedProfile.settings),
        };
        setProfile(normalized);
        engine.updateShowcaseProfile(
          normalized.username,
          normalized.loadout,
          resolveProfileSkin(normalized),
        );
        engine.setWeaponSkins(normalized.weaponSkins || [], normalized.equippedWeaponSkins || {});
        engine.setWeaponElimEffects(normalized.weaponElimEffects || {});
        engine.applySettings(normalized.settings);
      },
      onSocialUpdate: (friends: FriendInfo[], incoming: string[], outgoing: string[]) => {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                friends,
                incomingRequests: incoming,
                outgoingRequests: outgoing,
              }
            : prev,
        );
      },
      onLobbyState: (_lobbyId, mapId, members) => {
        setLobbyMapId(mapId);
        setLobbyMembers(members);
      },
      onLobbyInvite: (invite) => {
        setPendingInvite(invite);
      },
      onLobbyKicked: () => {
        setLobbyMembers([]);
        setLobbyMapId('killhouse');
        setScreen('home');
      },
      onLanRooms: (rooms) => {
        setLanRooms(rooms);
      },
      onLanRoomState: (room) => {
        setLanRoomState(room);
      },
      onLanKicked: (reason) => {
        setLanRoomState(null);
        setNotice(reason || 'Removed from LAN room.');
        setScreen('lan_lobby');
      },
      onNotice: (msg) => {
        setNotice(msg);
      },
      onAuthExpired: (msg) => {
        if (customHostUrlRef.current) {
          setCustomHostUrl(null);
          setLanRoomState(null);
          setNotice(msg || 'LAN host session ended.');
          return;
        }
        setToken(null);
        setProfile(null);
        setLobbyMembers([]);
        setLanRooms([]);
        setLanRoomState(null);
        setScreen('auth');
        setNotice(msg || 'Session expired. Please login again.');
      },
      onConnectionStatus: (connected) => {
        setWsConnected(connected);
      },
      onMatchJoined: () => {
        setNotice(null);
        setShowSettings(false);
        setShowCustomizer(false);
        setShowArmory(false);
        setScreen('playing');
      },
      onOpenArmory: () => {
        if (engineRef.current?.canOpenArmory()) {
          setShowArmory(true);
        } else {
          setNotice('Weapon switching is only allowed for 5s after respawning.');
        }
      },
    });
    engine.setSceneMode('auth');
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keep Three.js camera mode synced with active UI screen
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (screen === 'auth') engine.setSceneMode('auth');
    else if (screen === 'vs_lobby') engine.setSceneMode('vs_lobby');
    else if (screen === 'playing') engine.setSceneMode('playing');
    else engine.setSceneMode('home');
  }, [screen]);

  // Auto-close in-match Armory if the 5-second post-spawn weapon switch window expires
  useEffect(() => {
    if (screen === 'playing' && showArmory && hud && !hud.canSwitchWeapon) {
      setShowArmory(false);
      setNotice('5s weapon switch window expired. Respawn to switch weapons.');
      if (!profile?.settings?.showTouchControls) {
        engineRef.current?.requestPointerLock();
      }
    }
  }, [screen, showArmory, hud, profile?.settings?.showTouchControls]);

  useEffect(() => {
    if (screen !== 'playing' || !notice) return;
    const t = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [screen, notice]);

  const flushAccountSync = useCallback(async (keepalive = false) => {
    if (syncTimerRef.current !== null) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const patch = pendingSyncRef.current;
    pendingSyncRef.current = null;
    const activeToken = tokenRef.current;
    if (!patch || !activeToken || activeToken === 'offline_local') return;

    const reqSeq = syncSeqRef.current;
    try {
      const apiBase = customHostUrlRef.current || '';
      const res = await fetch(`${apiBase}/api/account/sync`, {
        method: 'POST',
        credentials: apiBase ? 'omit' : 'include',
        keepalive,
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = (await res.json()) as { profile?: AccountProfile };
        if (data.profile && reqSeq === syncSeqRef.current && tokenRef.current === activeToken) {
          setProfile({
            ...data.profile,
            settings: normalizeSettings(data.profile.settings),
          });
        }
      }
    } catch {
      if (!keepalive && tokenRef.current === activeToken) {
        const currentPending: {
          loadout?: LoadoutConfig;
          settings?: UserSettings;
          equippedSkinId?: string;
          equippedWeaponSkins?: Partial<Record<WeaponId, string>>;
        } = pendingSyncRef.current || {};
        pendingSyncRef.current = {
          ...patch,
          ...currentPending,
          ...(patch.equippedWeaponSkins || currentPending.equippedWeaponSkins
            ? {
                equippedWeaponSkins: {
                  ...(patch.equippedWeaponSkins || {}),
                  ...(currentPending.equippedWeaponSkins || {}),
                },
              }
            : {}),
        };
      }
    }
  }, []);

  const queueAccountSync = useCallback(
    (
      patch: {
        loadout?: LoadoutConfig;
        settings?: UserSettings;
        equippedSkinId?: string;
        equippedWeaponSkins?: Partial<Record<WeaponId, string>>;
      },
      immediate = false,
    ) => {
      if (!tokenRef.current || tokenRef.current === 'offline_local') return;
      syncSeqRef.current += 1;
      const cur = pendingSyncRef.current || {};
      pendingSyncRef.current = {
        ...cur,
        ...patch,
        ...(cur.equippedWeaponSkins || patch.equippedWeaponSkins
          ? {
              equippedWeaponSkins: {
                ...(cur.equippedWeaponSkins || {}),
                ...(patch.equippedWeaponSkins || {}),
              },
            }
          : {}),
      };
      if (syncTimerRef.current !== null) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (immediate) {
        void flushAccountSync(false);
      } else {
        syncTimerRef.current = window.setTimeout(() => {
          syncTimerRef.current = null;
          void flushAccountSync(false);
        }, 220);
      }
    },
    [flushAccountSync],
  );

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushAccountSync(true);
      }
    };
    const onPageHide = () => {
      void flushAccountSync(true);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      if (syncTimerRef.current !== null) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [flushAccountSync]);

  const handleAuthenticated = useCallback((authToken: string, syncedProfile: AccountProfile) => {
    if (syncTimerRef.current !== null) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    pendingSyncRef.current = null;
    syncSeqRef.current += 1;

    const normalized: AccountProfile = {
      ...syncedProfile,
      settings: normalizeSettings(syncedProfile.settings),
    };
    setToken(authToken);
    setProfile(normalized);
    setCheckingSession(false);
    setShowArmory(false);
    setNotice(null);
    setScreen('home');

    const engine = engineRef.current;
    if (engine) {
      engine.updateShowcaseProfile(
        normalized.username,
        normalized.loadout,
        resolveProfileSkin(normalized),
      );
      engine.setWeaponSkins(normalized.weaponSkins || [], normalized.equippedWeaponSkins || {});
      engine.setWeaponElimEffects(normalized.weaponElimEffects || {});
      engine.applySettings(normalized.settings);
      engine.setSceneMode('home');
      engine.connectAuthenticatedSession(authToken);
    }
  }, []);

  const handleOfflineGuest = useCallback(
    (callsign?: string) => {
      const cleanName = (callsign || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18) || `Player_${Math.floor(100 + Math.random() * 900)}`;
      const guestProfile: AccountProfile = {
        username: cleanName,
        loadout: { primary: 'krm_glorious_blaze', secondary: 'laser_sword' },
        settings: normalizeSettings(DEFAULT_SETTINGS),
        equippedSkinId: DEFAULT_OPERATOR_SKIN.id,
        customSkins: [DEFAULT_OPERATOR_SKIN],
        weaponSkins: [],
        equippedWeaponSkins: {},
        weaponElimEffects: {},
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
      };
      handleAuthenticated('offline_local', guestProfile);
    },
    [handleAuthenticated],
  );

  // Auto-sync persistent login on page load unless user logged out
  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          authenticated?: boolean;
          token?: string;
          profile?: AccountProfile;
        };
        if (!cancelled && data.authenticated && data.token && data.profile) {
          handleAuthenticated(data.token, data.profile);
        }
      } catch {
        // fallback to login screen
      } finally {
        if (!cancelled) {
          setCheckingSession(false);
        }
      }
    };
    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [handleAuthenticated]);

  const handleEquipLoadout = useCallback(
    (nextLoadout: LoadoutConfig) => {
      if (!profile) return;
      const updated: AccountProfile = { ...profile, loadout: nextLoadout };
      setProfile(updated);
      engineRef.current?.updateShowcaseProfile(updated.username, nextLoadout, resolveProfileSkin(updated));
      queueAccountSync({ loadout: nextLoadout }, true);
    },
    [profile, queueAccountSync],
  );

  const handleChangeWeaponInMatch = useCallback(
    (
      nextLoadout: LoadoutConfig,
      targetSlot: 'primary' | 'secondary',
      nextEquippedWeaponSkins?: Partial<Record<WeaponId, string>>,
    ) => {
      if (!profile) return;
      const switched = engineRef.current?.changeWeaponInMatch(nextLoadout, targetSlot, nextEquippedWeaponSkins);
      if (!switched) {
        setShowArmory(false);
        return;
      }
      const cleanedWeaponSkins: Partial<Record<WeaponId, string>> = {};
      if (nextEquippedWeaponSkins) {
        for (const [wid, sid] of Object.entries(nextEquippedWeaponSkins)) {
          if (sid && sid !== 'default') {
            cleanedWeaponSkins[wid as WeaponId] = sid;
          }
        }
      }
      const updated: AccountProfile = {
        ...profile,
        loadout: nextLoadout,
        ...(nextEquippedWeaponSkins ? { equippedWeaponSkins: cleanedWeaponSkins } : {}),
      };
      setProfile(updated);
      queueAccountSync(
        {
          loadout: nextLoadout,
          ...(nextEquippedWeaponSkins ? { equippedWeaponSkins: nextEquippedWeaponSkins } : {}),
        },
        true,
      );
    },
    [profile, queueAccountSync],
  );

  const handleProfileUpdated = useCallback((updated: AccountProfile) => {
    const normalized: AccountProfile = {
      ...updated,
      settings: normalizeSettings(updated.settings),
    };
    setProfile(normalized);
    const skin = resolveProfileSkin(normalized);
    engineRef.current?.updateShowcaseProfile(normalized.username, normalized.loadout, skin);
    engineRef.current?.setWeaponSkins(normalized.weaponSkins || [], normalized.equippedWeaponSkins || {});
    engineRef.current?.setWeaponElimEffects(normalized.weaponElimEffects || {});
    engineRef.current?.sendSkinUpdate(skin);
  }, []);

  const handleUpdateSettings = useCallback(
    (nextSettings: UserSettings) => {
      if (!profile) return;
      const updated: AccountProfile = { ...profile, settings: nextSettings };
      setProfile(updated);
      engineRef.current?.applySettings(nextSettings);
      queueAccountSync({ settings: nextSettings }, false);
    },
    [profile, queueAccountSync],
  );

  const handleSaveHudLayout = useCallback(
    (nextLayout: HudLayoutConfig) => {
      if (!profile) return;
      const nextSettings: UserSettings = { ...profile.settings, hudLayout: nextLayout };
      const updated: AccountProfile = { ...profile, settings: nextSettings };
      setProfile(updated);
      engineRef.current?.applySettings(nextSettings);
      queueAccountSync({ settings: nextSettings }, true);
      setShowCustomizer(false);
    },
    [profile, queueAccountSync],
  );

  const handleLogout = useCallback(() => {
    if (syncTimerRef.current !== null) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    pendingSyncRef.current = null;
    syncSeqRef.current += 1;

    const activeToken = tokenRef.current;
    const apiBase = customHostUrlRef.current || '';
    if (activeToken && activeToken !== 'offline_local') {
      void fetch(`${apiBase}/api/auth/logout`, {
        method: 'POST',
        credentials: apiBase ? 'omit' : 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${activeToken}`,
        },
      }).catch(() => {});
    }
    engineRef.current?.disconnectSession();
    engineRef.current?.setSceneMode('auth');
    setToken(null);
    setProfile(null);
    setCustomHostUrl(null);
    setLanRooms([]);
    setLanRoomState(null);
    setCheckingSession(false);
    setLobbyMembers([]);
    setLobbyMapId('killhouse');
    setPendingInvite(null);
    setHud(null);
    setShowSettings(false);
    setShowCustomizer(false);
    setShowArmory(false);
    setNotice(null);
    setScreen('auth');
  }, []);

  const handleEnterMultiplayer = useCallback(() => {
    setNotice(null);
    if (tokenRef.current === 'offline_local') {
      setNotice('Online Multiplayer requires an account & internet. Use LAN / WI-FI for offline play!');
      return;
    }
    setScreen('vs_lobby');
    engineRef.current?.createOnlineLobby();
  }, []);

  const handleBackFromMultiplayer = useCallback(() => {
    engineRef.current?.leaveOnlineLobby();
    setLobbyMembers([]);
    setLobbyMapId('killhouse');
    setNotice(null);
    setScreen('home');
  }, []);

  const handleEnterLanMultiplayer = useCallback(() => {
    setNotice(null);
    setScreen('lan_lobby');
    engineRef.current?.requestLanRooms();
  }, []);

  const handleBackFromLanMultiplayer = useCallback(() => {
    engineRef.current?.leaveLanRoom();
    setLanRoomState(null);
    setNotice(null);
    setScreen('home');
  }, []);

  const handleConnectCustomLanHost = useCallback(async (hostInput: string, callsign: string): Promise<string | null> => {
    const clean = hostInput.trim().replace(/\/+$/, '');
    if (!clean) return 'Enter a Host IP address.';
    let httpOrigin = /^https?:\/\//i.test(clean) ? clean : `http://${clean}`;
    try {
      const parsed = new URL(httpOrigin);
      if (!parsed.port) parsed.port = '3000';
      httpOrigin = `${parsed.protocol}//${parsed.hostname}:${parsed.port}`;
    } catch {
      return 'Invalid host IP or address.';
    }

    if (window.location.protocol === 'https:' && httpOrigin.startsWith('http://')) {
      return `Browser blocks HTTPS -> HTTP LAN requests. Open ${httpOrigin} directly in your browser, or use WI-FI DIRECT (P2P).`;
    }

    try {
      const res = await fetch(`${httpOrigin}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: callsign }),
      });
      const data = (await res.json()) as { token?: string; profile?: AccountProfile; error?: string };
      if (!res.ok || !data.token || !data.profile) {
        return data.error || 'Could not authenticate with LAN host.';
      }
      const wsProto = httpOrigin.startsWith('https://') ? 'wss://' : 'ws://';
      const wsBase = httpOrigin.replace(/^https?:\/\//, wsProto);
      setCustomHostUrl(httpOrigin);
      setLanRooms([]);
      setLanRoomState(null);
      setToken(data.token);
      setProfile((prev) => ({
        ...data.profile!,
        settings: prev ? prev.settings : normalizeSettings(data.profile!.settings),
      }));
      engineRef.current?.connectCustomLanServer(wsBase, data.token);
      return null;
    } catch {
      return `Could not reach ${httpOrigin}. Check Wi-Fi/Hotspot connection or use WI-FI DIRECT (P2P).`;
    }
  }, []);

  const handleResetLanHost = useCallback(async () => {
    setCustomHostUrl(null);
    setLanRooms([]);
    setLanRoomState(null);
    try {
      const sessRes = await fetch('/api/auth/session', { credentials: 'include' });
      if (sessRes.ok) {
        const sessData = (await sessRes.json()) as {
          authenticated?: boolean;
          token?: string;
          profile?: AccountProfile;
        };
        if (sessData.authenticated && sessData.token) {
          setToken(sessData.token);
          engineRef.current?.resetToDefaultServer(sessData.token);
          return;
        }
      }
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: profile?.username }),
      });
      const data = (await res.json()) as { token?: string; profile?: AccountProfile };
      if (res.ok && data.token) {
        setToken(data.token);
        engineRef.current?.resetToDefaultServer(data.token);
        return;
      }
    } catch {
      // ignore if offline
    }
    setToken('offline_local');
    engineRef.current?.resetToDefaultServer('offline_local');
  }, [profile]);

  const handleAttachP2pSession = useCallback((session: LanDirectP2pSession) => {
    engineRef.current?.attachLanP2pSession(session);
  }, []);

  const handleP2pServerMessage = useCallback((msg: ServerToClientMessage) => {
    engineRef.current?.handleServerMessage(msg);
  }, []);

  const handleRequestLanRooms = useCallback(() => {
    engineRef.current?.requestLanRooms();
  }, []);

  const handleStartOffline = useCallback(
    (botCount: number, difficulty: BotDifficulty, mapId: MapId) => {
      if (!profile) return;
      lastOfflineRef.current = { botCount, difficulty, mapId };
      engineRef.current?.startOfflineMatch(
        profile.username,
        profile.loadout,
        botCount,
        difficulty,
        mapId,
        resolveProfileSkin(profile),
      );
    },
    [profile],
  );

  const handleLeaveMatch = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const kind = engine.activeMatchKind;
    engine.leaveMatchToLobby();
    if (profile) {
      engine.updateShowcaseProfile(profile.username, profile.loadout, resolveProfileSkin(profile));
    }
    setShowArmory(false);
    setShowSettings(false);
    if (kind === 'lan_server' || kind === 'lan_p2p') {
      setScreen('lan_lobby');
    } else if (kind === 'online') {
      setScreen('vs_lobby');
    } else {
      setScreen('home');
    }
  }, [profile]);

  const handleRestartMatch = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !profile) return;
    if (engine.mode === 'online_tdm') {
      engine.restartOnlineMatch();
    } else {
      engine.startOfflineMatch(
        profile.username,
        profile.loadout,
        lastOfflineRef.current.botCount,
        lastOfflineRef.current.difficulty,
        lastOfflineRef.current.mapId,
        resolveProfileSkin(profile),
      );
    }
  }, [profile]);

  const handleRespondLobbyInvite = useCallback((lobbyId: string, accept: boolean) => {
    engineRef.current?.respondLobbyInvite(lobbyId, accept);
    setPendingInvite(null);
    if (accept) {
      setScreen('vs_lobby');
    }
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#090c12]">
      {/* Isolated WebGL Canvas Mount Container */}
      <div
        ref={canvasHostRef}
        onClick={() => {
          if (screen === 'playing' && !showSettings && !showCustomizer && !showArmory) {
            engineRef.current?.requestPointerLock();
          }
        }}
        className="w-full h-full cursor-crosshair"
      />

      {/* Auto-sync check or Initial Auth Modal (Login / Create Account) */}
      {screen === 'auth' && checkingSession && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/45 p-4">
          <div className="bg-[#12161e]/95 border border-cyan-400/35 rounded-2xl px-8 py-6 shadow-2xl text-center">
            <div className="font-display text-lg font-bold tracking-wider text-white">CIVIL WAR</div>
            <div className="text-xs text-cyan-300 mt-2 tracking-wide">Syncing account session...</div>
          </div>
        </div>
      )}
      {screen === 'auth' && !checkingSession && (
        <AuthModal onAuthenticated={handleAuthenticated} onOfflineGuest={handleOfflineGuest} />
      )}

      {/* Home Screen */}
      {screen === 'home' && profile && (
        <HomeOverlay
          profile={profile}
          onOpenLoadout={() => {
            setLoadoutTab('Melee');
            setScreen('loadout');
          }}
          onOpenSkinStudio={() => {
            setLoadoutTab('Character');
            setScreen('loadout');
          }}
          onOpenSettings={() => setShowSettings(true)}
          onEnterMultiplayer={handleEnterMultiplayer}
          onEnterLanMultiplayer={handleEnterLanMultiplayer}
          onStartOffline={handleStartOffline}
        />
      )}

      {/* Loadout & Character Skin Studio Screen */}
      {screen === 'loadout' && profile && token && (
        <LoadoutScreen
          token={token}
          profile={profile}
          initialTab={loadoutTab}
          onEquip={handleEquipLoadout}
          onProfileUpdated={handleProfileUpdated}
          onBack={() => setScreen('home')}
        />
      )}

      {/* Online Multiplayer VS Lobby */}
      {screen === 'vs_lobby' && profile && token && (
        <MultiplayerLobby
          token={token}
          profile={profile}
          lobbyMapId={lobbyMapId}
          lobbyMembers={lobbyMembers}
          wsConnected={wsConnected}
          notice={notice}
          pendingInvite={pendingInvite}
          onSelectMap={(mapId) => engineRef.current?.setLobbyMap(mapId)}
          onClearNotice={() => setNotice(null)}
          onOpenSettings={() => setShowSettings(true)}
          onBack={handleBackFromMultiplayer}
          onStartMatch={() => engineRef.current?.startOnlineLobbyMatch()}
          onToggleReady={(ready) => engineRef.current?.setLobbyReady(ready)}
          onKickMember={(targetUsername) => engineRef.current?.kickLobbyMember(targetUsername)}
          onInviteFriend={(targetUsername) => engineRef.current?.inviteFriendToLobby(targetUsername)}
          onRespondLobbyInvite={handleRespondLobbyInvite}
          onRefreshSocial={(friends, incomingRequests, outgoingRequests) =>
            setProfile((prev) => (prev ? { ...prev, friends, incomingRequests, outgoingRequests } : prev))
          }
        />
      )}

      {/* LAN / Wi-Fi Multiplayer Lobby */}
      {screen === 'lan_lobby' && profile && token && (
        <LanLobbyScreen
          token={token}
          profile={profile}
          wsConnected={wsConnected}
          lanRooms={lanRooms}
          lanRoomState={lanRoomState}
          notice={notice}
          customHostUrl={customHostUrl}
          onClearNotice={() => setNotice(null)}
          onBack={handleBackFromLanMultiplayer}
          onOpenSettings={() => setShowSettings(true)}
          onRefreshRooms={handleRequestLanRooms}
          onCreateLanRoom={(opts) => engineRef.current?.createLanRoom(opts)}
          onJoinLanRoom={(roomId) => engineRef.current?.joinLanRoom(roomId)}
          onLeaveLanRoom={() => {
            engineRef.current?.leaveLanRoom();
            setLanRoomState(null);
          }}
          onSetLanTeam={(team) => engineRef.current?.setLanTeam(team)}
          onSetLanReady={(ready) => engineRef.current?.setLanReady(ready)}
          onUpdateLanConfig={(opts) => engineRef.current?.updateLanConfig(opts)}
          onKickLanMember={(username) => engineRef.current?.kickLanMember(username)}
          onStartLanMatch={() => engineRef.current?.startLanMatch()}
          onConnectCustomLanHost={handleConnectCustomLanHost}
          onResetLanHost={handleResetLanHost}
          onAttachP2pSession={handleAttachP2pSession}
          onP2pServerMessage={handleP2pServerMessage}
        />
      )}

      {/* Home Notice Banner (e.g. removed from lobby) */}
      {screen === 'home' && notice && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 bg-[#141a24]/95 border border-cyan-400/50 rounded-xl px-4 py-2 text-xs text-cyan-200 flex items-center gap-3 shadow-lg">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-slate-400 hover:text-white cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Incoming Lobby Invite Notification on Home Screen */}
      {screen === 'home' && pendingInvite && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 bg-[#161e29]/95 border border-emerald-400/60 rounded-xl px-5 py-3 shadow-2xl flex items-center gap-4">
          <div className="text-xs sm:text-sm text-white">
            <span className="font-semibold text-emerald-300">{pendingInvite.fromUsername}</span> invited you to Multiplayer VS
          </div>
          <button
            type="button"
            onClick={() => handleRespondLobbyInvite(pendingInvite.lobbyId, true)}
            className="px-3 py-1.5 rounded-lg bg-[#198249] hover:bg-[#1e9b57] text-white text-xs font-semibold cursor-pointer"
          >
            Join
          </button>
          <button
            type="button"
            onClick={() => handleRespondLobbyInvite(pendingInvite.lobbyId, false)}
            className="px-3 py-1.5 rounded-lg bg-[#3c434f] hover:bg-[#4b5362] text-slate-200 text-xs cursor-pointer"
          >
            Decline
          </button>
        </div>
      )}

      {/* Active Match HUD */}
      {screen === 'playing' && profile && hud && (
        <GameHud
          hud={hud}
          loadout={profile.loadout}
          settings={profile.settings}
          activeWeaponSkin={
            profile.weaponSkins?.find((ws) => ws.id === profile.equippedWeaponSkins?.[hud.weaponId]) ?? null
          }
          weaponSkins={profile.weaponSkins}
          equippedWeaponSkins={profile.equippedWeaponSkins}
          showArmory={showArmory}
          onOpenArmory={() => {
            if (!engineRef.current?.canOpenArmory()) {
              setNotice('Weapon switching is only allowed for 5s after respawning.');
              return;
            }
            engineRef.current?.exitPointerLock();
            setShowArmory(true);
          }}
          onCloseArmory={() => setShowArmory(false)}
          onChangeWeaponInMatch={handleChangeWeaponInMatch}
          onResumeClick={() => engineRef.current?.requestPointerLock()}
          onOpenSettings={() => {
            engineRef.current?.exitPointerLock();
            setShowSettings(true);
          }}
          onLeaveMatch={handleLeaveMatch}
          onRestartMatch={handleRestartMatch}
          onSwitchSlot={(slot) => engineRef.current?.switchSlot(slot)}
          onReload={() => engineRef.current?.startReload()}
          onInspect={() => engineRef.current?.triggerWeaponInspect()}
          onToggleAutoSprint={() => engineRef.current?.toggleAutoSprint()}
          onTouchMove={(x, y) => {
            if (engineRef.current) {
              engineRef.current.touchMove.x = x;
              engineRef.current.touchMove.y = y;
            }
          }}
          onTouchLookDelta={(dx, dy) => {
            if (engineRef.current) {
              engineRef.current.touchLookDelta.x += dx;
              engineRef.current.touchLookDelta.y += dy;
            }
          }}
          onTouchFire={(down) => engineRef.current?.setTouchFire(down, false)}
          onTouchLeftFire={(down) => engineRef.current?.setTouchFire(down, true)}
          onTouchAds={(down) => engineRef.current?.toggleOrHoldAds(down)}
          onTouchJump={() => engineRef.current?.triggerJumpOrSlideCancel()}
          onTouchClimb={() => engineRef.current?.triggerManualClimb()}
          onTouchSlideOrCrouch={() => engineRef.current?.triggerCrouchOrSlide()}
          onTouchProne={() => engineRef.current?.triggerProne()}
        />
      )}

      {/* In-Match Notice Toast */}
      {screen === 'playing' && notice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 bg-[#141a24]/95 border border-amber-400/60 rounded-xl px-4 py-2 text-xs text-amber-200 shadow-xl pointer-events-none">
          {notice}
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && profile && !showCustomizer && (
        <SettingsModal
          settings={profile.settings}
          isFullscreen={isFullscreen}
          inMatch={screen === 'playing'}
          onToggleFullscreen={() => {
            void toggleFullscreen();
          }}
          onChange={handleUpdateSettings}
          onOpenControlsCustomizer={() => setShowCustomizer(true)}
          onClose={() => setShowSettings(false)}
          onLeaveMatch={handleLeaveMatch}
          onLogout={handleLogout}
        />
      )}

      {/* Full-Screen Touch HUD Controls Customizer */}
      {showCustomizer && profile && (
        <ControlsCustomizer
          layout={profile.settings.hudLayout}
          loadout={profile.loadout}
          onSave={handleSaveHudLayout}
          onCancel={() => setShowCustomizer(false)}
        />
      )}

      {/* Always-Accessible Fullscreen Toggle Button */}
      <button
        type="button"
        onClick={() => {
          void toggleFullscreen();
        }}
        title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        className={`fixed z-40 bg-[#343b46]/90 hover:bg-[#434c5a] border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer ${
          showCustomizer
            ? 'top-3 left-16 w-10 h-10 rounded-full'
            : screen === 'playing'
              ? 'top-3 left-1/2 translate-x-[118px] w-9 h-9 rounded-full'
              : screen === 'home'
                ? 'top-4 right-[72px] w-11 h-11 rounded-xl'
                : screen === 'vs_lobby' || screen === 'lan_lobby'
                  ? 'top-4 right-[74px] w-11 h-11 rounded-xl'
                  : screen === 'loadout'
                    ? 'top-4 right-5 w-9 h-9 rounded-xl'
                    : 'top-4 right-4 w-11 h-11 rounded-xl'
        }`}
      >
        {isFullscreen ? (
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        )}
      </button>

      {/* Fullscreen Permission Error Notice */}
      {fullscreenError && !isPortrait && (
        <div className="fixed top-16 right-4 z-50 max-w-xs bg-[#141a24] border border-amber-400/50 rounded-xl px-4 py-2.5 text-xs text-amber-200 flex items-center gap-3 shadow-2xl">
          <span>{fullscreenError}</span>
          <button type="button" onClick={clearFullscreenError} className="text-slate-400 hover:text-white cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Horizontal Orientation Lock Guard (enforces Landscape mode) */}
      {isPortrait && (
        <div className="fixed inset-0 z-50 bg-[#090c12] flex flex-col items-center justify-center p-6 text-center select-none">
          <div className="max-w-sm w-full bg-[#121721] border border-cyan-400/40 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="mx-auto w-20 h-12 rounded-xl border-2 border-cyan-400 flex items-center justify-center relative">
              <div className="w-1.5 h-4 rounded-full bg-cyan-400/80 absolute right-1.5" />
              <span className="text-xs font-display font-bold tracking-widest text-cyan-200">16:9</span>
            </div>

            <div>
              <h2
                className="font-display text-xl font-bold tracking-wider text-white"
                style={{ textShadow: '0 0 12px rgba(56, 189, 248, 0.7)' }}
              >
                HORIZONTAL MODE REQUIRED
              </h2>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                CIVIL WAR is locked horizontally. Rotate your screen to landscape or tap below to enter fullscreen landscape.
              </p>
            </div>

            {fullscreenError && (
              <div className="text-xs text-amber-200 bg-amber-950/60 border border-amber-500/40 rounded-lg px-3 py-2">
                {fullscreenError}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                void enterFullscreenAndLock();
              }}
              className="w-full py-3 rounded-xl bg-[#167441] hover:bg-[#1b8a4e] border border-emerald-400/40 text-white font-display text-sm font-bold tracking-wider cursor-pointer"
            >
              LOCK LANDSCAPE &amp; FULLSCREEN
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
