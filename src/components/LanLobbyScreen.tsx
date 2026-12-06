import { FormEvent, useEffect, useRef, useState } from 'react';
import { LanDirectP2pSession } from '../game/lanDirectP2p';
import { MAP_LIST, getMapDefinition } from '../game/mapData';
import {
  AccountProfile,
  LanNetworkInfo,
  LanRoomState,
  LanRoomSummary,
  MapId,
  OperatorSkin,
  ServerToClientMessage,
  TeamId,
} from '../game/types';
import { DEFAULT_OPERATOR_SKIN, WEAPONS } from '../game/weapons';

interface LanLobbyScreenProps {
  token: string;
  profile: AccountProfile;
  wsConnected: boolean;
  lanRooms: LanRoomSummary[];
  lanRoomState: LanRoomState | null;
  notice: string | null;
  customHostUrl: string | null;
  onClearNotice: () => void;
  onBack: () => void;
  onOpenSettings: () => void;
  onRefreshRooms: () => void;
  onCreateLanRoom: (opts: {
    roomName: string;
    mapId: MapId;
    maxPlayers: number;
    scoreLimit: number;
    fillBots: boolean;
  }) => void;
  onJoinLanRoom: (roomId: string) => void;
  onLeaveLanRoom: () => void;
  onSetLanTeam: (team: TeamId) => void;
  onSetLanReady: (ready: boolean) => void;
  onUpdateLanConfig: (opts: {
    mapId?: MapId;
    maxPlayers?: number;
    scoreLimit?: number;
    fillBots?: boolean;
  }) => void;
  onKickLanMember: (username: string) => void;
  onStartLanMatch: () => void;
  onConnectCustomLanHost: (hostInput: string, username: string) => Promise<string | null>;
  onResetLanHost: () => Promise<void>;
  onAttachP2pSession: (session: LanDirectP2pSession) => void;
  onP2pServerMessage: (msg: ServerToClientMessage) => void;
}

function resolveSkin(profile: AccountProfile): OperatorSkin {
  if (profile.equippedSkinId && profile.equippedSkinId !== DEFAULT_OPERATOR_SKIN.id) {
    const found = (profile.customSkins || []).find((s) => s.id === profile.equippedSkinId);
    if (found) return found;
  }
  return DEFAULT_OPERATOR_SKIN;
}

export function LanLobbyScreen({
  token,
  profile,
  wsConnected,
  lanRooms,
  lanRoomState,
  notice,
  customHostUrl,
  onClearNotice,
  onBack,
  onOpenSettings,
  onRefreshRooms,
  onCreateLanRoom,
  onJoinLanRoom,
  onLeaveLanRoom,
  onSetLanTeam,
  onSetLanReady,
  onUpdateLanConfig,
  onKickLanMember,
  onStartLanMatch,
  onConnectCustomLanHost,
  onResetLanHost,
  onAttachP2pSession,
  onP2pServerMessage,
}: LanLobbyScreenProps) {
  const [tab, setTab] = useState<'rooms' | 'p2p'>(token === 'offline_local' ? 'p2p' : 'rooms');
  const [lanInfo, setLanInfo] = useState<LanNetworkInfo | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);

  // Direct host IP connect
  const [hostInput, setHostInput] = useState('');
  const [connectingHost, setConnectingHost] = useState(false);
  const [hostError, setHostError] = useState<string | null>(null);

  // Host LAN room form
  const [roomName, setRoomName] = useState(`${profile.username}'s LAN`);
  const [selectedMap, setSelectedMap] = useState<MapId>('killhouse');
  const [maxPlayers, setMaxPlayers] = useState(8);
  const [scoreLimit, setScoreLimit] = useState(25);
  const [fillBots, setFillBots] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  // Wi-Fi Direct P2P state
  const p2pRef = useRef<LanDirectP2pSession | null>(null);
  const [p2pRole, setP2pRole] = useState<'host' | 'guest'>('host');
  const [p2pStatus, setP2pStatus] = useState<'idle' | 'awaiting_answer' | 'connecting' | 'connected' | 'closed'>('idle');
  const [p2pInfo, setP2pInfo] = useState('');
  const [p2pMap, setP2pMap] = useState<MapId>('killhouse');
  const [p2pScoreLimit, setP2pScoreLimit] = useState(25);
  const [p2pFillBots, setP2pFillBots] = useState(false);
  const [offerCode, setOfferCode] = useState('');
  const [answerCodeInput, setAnswerCodeInput] = useState('');
  const [guestOfferInput, setGuestOfferInput] = useState('');
  const [guestAnswerCode, setGuestAnswerCode] = useState('');
  const [p2pBusy, setP2pBusy] = useState(false);
  const [p2pError, setP2pError] = useState<string | null>(null);

  const onRefreshRoomsRef = useRef(onRefreshRooms);
  onRefreshRoomsRef.current = onRefreshRooms;

  useEffect(() => {
    if (token !== 'offline_local') {
      if (customHostUrl) setTab('rooms');
      onRefreshRoomsRef.current();
    }
  }, [token, customHostUrl]);

  useEffect(() => {
    let cancelled = false;
    const base = customHostUrl || '';
    fetch(`${base}/api/lan/info`)
      .then((res) => (res.ok ? (res.json() as Promise<LanNetworkInfo>) : null))
      .then((data) => {
        if (!cancelled && data) setLanInfo(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customHostUrl]);

  useEffect(() => {
    if (tab !== 'rooms' || lanRoomState || token === 'offline_local') return;
    const t = window.setInterval(() => onRefreshRoomsRef.current(), 3500);
    return () => clearInterval(t);
  }, [tab, lanRoomState, token]);

  const ensureP2pSession = (): LanDirectP2pSession => {
    if (p2pRef.current && p2pStatus !== 'closed') return p2pRef.current;
    const session = new LanDirectP2pSession({
      onStatusChange: (status, info) => {
        setP2pStatus(status);
        if (info) setP2pInfo(info);
        if (status === 'closed') {
          if (p2pRef.current === session) {
            p2pRef.current = null;
          }
        }
      },
      onServerMessage: (msg) => onP2pServerMessage(msg),
    });
    p2pRef.current = session;
    onAttachP2pSession(session);
    return session;
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAddr(label);
      window.setTimeout(() => setCopiedAddr(null), 1800);
    } catch {
      // ignore clipboard errors on non-secure origins
    }
  };

  const handleConnectHost = async (e: FormEvent) => {
    e.preventDefault();
    setHostError(null);
    const trimmed = hostInput.trim();
    if (!trimmed) return;
    setConnectingHost(true);
    const err = await onConnectCustomLanHost(trimmed, profile.username);
    setConnectingHost(false);
    if (err) setHostError(err);
    else setHostInput('');
  };

  const handleCreateRoom = () => {
    onCreateLanRoom({
      roomName: roomName.trim() || `${profile.username}'s LAN`,
      mapId: selectedMap,
      maxPlayers,
      scoreLimit,
      fillBots,
    });
  };

  const handleJoinByCode = (e: FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    onJoinLanRoom(code);
    setJoinCodeInput('');
  };

  const handleGenerateHostOffer = async () => {
    setP2pError(null);
    setP2pBusy(true);
    try {
      const session = ensureP2pSession();
      const tokenStr = await session.createHostOffer({
        hostName: profile.username,
        loadout: profile.loadout,
        skin: resolveSkin(profile),
        mapId: p2pMap,
        scoreLimit: p2pScoreLimit,
        fillBots: p2pFillBots,
      });
      setOfferCode(tokenStr);
      setAnswerCodeInput('');
    } catch (err) {
      setP2pError(err instanceof Error ? err.message : 'Unable to create Wi-Fi Direct invite.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleAcceptGuestAnswer = async (e: FormEvent) => {
    e.preventDefault();
    if (!p2pRef.current || !answerCodeInput.trim()) return;
    setP2pError(null);
    setP2pBusy(true);
    try {
      await p2pRef.current.acceptGuestAnswer(answerCodeInput.trim());
    } catch (err) {
      setP2pError(err instanceof Error ? err.message : 'Invalid reply code.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleAcceptHostOffer = async (e: FormEvent) => {
    e.preventDefault();
    if (!guestOfferInput.trim()) return;
    setP2pError(null);
    setP2pBusy(true);
    try {
      const session = ensureP2pSession();
      const res = await session.acceptHostOfferAndCreateAnswer(guestOfferInput.trim(), {
        guestName: profile.username,
        loadout: profile.loadout,
        skin: resolveSkin(profile),
      });
      setGuestAnswerCode(res.answerToken);
      setP2pMap(res.mapId);
    } catch (err) {
      setP2pError(err instanceof Error ? err.message : 'Invalid host code.');
    } finally {
      setP2pBusy(false);
    }
  };

  const handleStartP2pMatch = () => {
    if (!p2pRef.current || !p2pRef.current.isConnected()) return;
    p2pRef.current.startHostMatch();
  };

  const handleBackPress = () => {
    if (lanRoomState) {
      onLeaveLanRoom();
    }
    onBack();
  };

  const myLanMember = lanRoomState?.members.find(
    (m) => m.username.toLowerCase() === profile.username.toLowerCase(),
  );
  const amLanHost = Boolean(myLanMember?.isHost);
  const blueMembers = lanRoomState?.members.filter((m) => m.team === 'blue') || [];
  const redMembers = lanRoomState?.members.filter((m) => m.team === 'red') || [];

  const primaryLanUrl =
    lanInfo && lanInfo.addresses.length > 0 ? `http://${lanInfo.addresses[0]}:${lanInfo.port}` : null;

  return (
    <div className="fixed inset-0 z-20 bg-[#0b1018]/92 backdrop-blur-sm text-white flex flex-col p-3 sm:p-5 select-none overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/12 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBackPress}
            className="px-4 py-2 rounded-xl bg-[#272f3b] hover:bg-[#353f4f] border border-white/15 text-xs font-display font-bold tracking-wider cursor-pointer"
          >
            BACK
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-wider text-cyan-200">
                LAN / WI-FI MULTIPLAYER
              </h2>
              <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                NO INTERNET NEEDED
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              Play on the same Wi-Fi router or phone Hotspot (Mini Militia / Special Force LAN style)
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!lanRoomState && (
            <div className="flex bg-[#171d27] border border-white/15 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setTab('rooms')}
                className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold tracking-wide cursor-pointer transition-colors ${
                  tab === 'rooms' ? 'bg-[#2ba6b4] text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                LAN ROOMS
              </button>
              <button
                type="button"
                onClick={() => setTab('p2p')}
                className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold tracking-wide cursor-pointer transition-colors ${
                  tab === 'p2p' ? 'bg-amber-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                WI-FI DIRECT (P2P)
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="w-10 h-10 rounded-xl bg-[#272f3b] hover:bg-[#353f4f] border border-white/15 flex items-center justify-center cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.1 7.1 0 0 0-1.63-.94l-.36-2.54a.49.49 0 0 0-.49-.42h-3.84a.49.49 0 0 0-.49.42l-.36 2.54c-.58.23-1.13.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.52a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.4 1.05.71 1.63.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.58-.23 1.13-.54 1.63-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Notice Banner */}
      {(notice || hostError) && (
        <div className="mt-2.5 px-4 py-2 rounded-xl bg-amber-950/75 border border-amber-400/50 text-xs text-amber-100 flex items-center justify-between shrink-0">
          <span>{hostError || notice}</span>
          <button
            type="button"
            onClick={() => {
              setHostError(null);
              onClearNotice();
            }}
            className="text-amber-300 hover:text-white ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: LAN ROOM BROWSER OR TEAM STAGING LOBBY */}
      {tab === 'rooms' && !lanRoomState && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 pt-3 overflow-y-auto">
          {/* Wi-Fi IP & Direct Host Connector Strip */}
          <div className="bg-[#141a24] border border-white/12 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400 font-semibold">LOCAL WI-FI ADDRESS:</span>
              {primaryLanUrl ? (
                <>
                  <span className="font-mono-tabular px-2.5 py-1 rounded bg-[#1d2635] border border-cyan-400/35 text-cyan-200">
                    {primaryLanUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(primaryLanUrl, 'lan_url')}
                    className="px-2.5 py-1 rounded bg-[#273345] hover:bg-[#324158] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {copiedAddr === 'lan_url' ? 'COPIED!' : 'COPY'}
                  </button>
                  <span className="text-slate-400 text-[11px]">
                    Friends on your Hotspot/Wi-Fi open this URL in their browser
                  </span>
                </>
              ) : (
                <span className="text-slate-300">
                  {customHostUrl ? `Connected to ${customHostUrl}` : `Origin: ${window.location.origin}`}
                </span>
              )}
            </div>

            <form onSubmit={handleConnectHost} className="flex items-center gap-1.5">
              <input
                type="text"
                value={hostInput}
                onChange={(e) => setHostInput(e.target.value)}
                placeholder="Host IP (e.g. 192.168.1.42)"
                className="w-44 sm:w-52 px-2.5 py-1.5 text-xs bg-[#0e131b] border border-white/15 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={connectingHost}
                className="px-3 py-1.5 rounded-lg bg-[#246f7d] hover:bg-[#2ba6b4] disabled:opacity-50 text-xs font-semibold cursor-pointer"
              >
                {connectingHost ? '...' : 'CONNECT'}
              </button>
              {customHostUrl && (
                <button
                  type="button"
                  onClick={() => {
                    void onResetLanHost();
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#3a424f] hover:bg-[#4b5565] text-xs cursor-pointer"
                >
                  LOCAL
                </button>
              )}
            </form>
          </div>

          {token === 'offline_local' && (
            <div className="bg-rose-950/55 border border-rose-400/40 rounded-xl px-4 py-3 text-xs text-rose-100 flex items-center justify-between gap-3 shrink-0">
              <span>
                No local LAN server is reachable from this offline session. Enter a Host IP above over HTTP or switch to{' '}
                <strong className="text-amber-300">WI-FI DIRECT (P2P)</strong> for zero-server play!
              </span>
              <button
                type="button"
                onClick={() => setTab('p2p')}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-display font-bold text-xs shrink-0 cursor-pointer"
              >
                OPEN P2P
              </button>
            </div>
          )}

          {/* Split Browser: Available LAN Rooms (Left) + Create LAN Room (Right) */}
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Available LAN Rooms */}
            <div className="md:col-span-7 bg-[#141a24] border border-white/12 rounded-2xl p-4 flex flex-col min-h-0">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div>
                  <h3 className="font-display text-sm font-bold tracking-wider text-white">
                    AVAILABLE LAN ROOMS ({lanRooms.length})
                  </h3>
                  <div className="text-[11px] text-slate-400">
                    {wsConnected ? 'Scanning local server rooms automatically' : 'Connecting to LAN server...'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <form onSubmit={handleJoinByCode} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                      placeholder="Room Code"
                      className="w-24 px-2.5 py-1.5 text-xs uppercase bg-[#0e131b] border border-white/15 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1.5 rounded-lg bg-[#273345] hover:bg-[#35465f] text-xs font-semibold cursor-pointer"
                    >
                      JOIN
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={onRefreshRooms}
                    className="px-3 py-1.5 rounded-lg bg-[#202938] hover:bg-[#2c384c] border border-white/12 text-xs font-semibold cursor-pointer"
                  >
                    REFRESH
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto pt-3 space-y-2 pr-1">
                {lanRooms.length === 0 ? (
                  <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center text-slate-400 text-xs px-4">
                    <div className="font-display text-sm text-slate-300 mb-1">NO ACTIVE LAN ROOMS YET</div>
                    <div>Create a LAN room on the right — friends on the same Wi-Fi or Hotspot will see it instantly here.</div>
                  </div>
                ) : (
                  lanRooms.map((r) => {
                    const mapInfo = getMapDefinition(r.mapId);
                    const isFull = r.playerCount >= r.maxPlayers;
                    return (
                      <div
                        key={r.roomId}
                        className="bg-[#1b2330] border border-white/12 hover:border-cyan-400/50 rounded-xl p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display text-sm font-bold text-white truncate">{r.roomName}</span>
                            <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 text-cyan-300">
                              {r.roomId}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                r.status === 'in_match'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              }`}
                            >
                              {r.status === 'in_match' ? 'IN MATCH (DROP-IN)' : 'WAITING'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 mt-1">
                            Host: <span className="text-white">{r.hostName}</span> · Map:{' '}
                            <span className="text-cyan-200">{mapInfo.name}</span> · Score Limit:{' '}
                            <span className="font-mono-tabular">{r.scoreLimit}</span>
                            {r.fillBots ? ' · +Bots' : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right font-mono-tabular text-xs">
                            <span className="text-white font-bold">{r.playerCount}</span>
                            <span className="text-slate-400">/{r.maxPlayers}</span>
                          </div>
                          <button
                            type="button"
                            disabled={isFull || !wsConnected}
                            onClick={() => onJoinLanRoom(r.roomId)}
                            className="px-4 py-2 rounded-xl bg-[#167441] hover:bg-[#1b8a4e] disabled:opacity-45 text-white font-display text-xs font-bold tracking-wider cursor-pointer"
                          >
                            {isFull ? 'FULL' : 'JOIN'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Create LAN Room Panel */}
            <div className="md:col-span-5 bg-[#141a24] border border-white/12 rounded-2xl p-4 flex flex-col justify-between gap-3 overflow-y-auto">
              <div className="space-y-3">
                <h3 className="font-display text-sm font-bold tracking-wider text-cyan-200 border-b border-white/10 pb-2">
                  HOST A LAN ROOM
                </h3>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Room Name</label>
                  <input
                    type="text"
                    maxLength={28}
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#0e131b] border border-white/15 rounded-xl text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Arena Map</label>
                  <div className="grid grid-cols-5 gap-1">
                    {MAP_LIST.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMap(m.id)}
                        className={`p-1.5 rounded-lg text-center border text-[10px] font-display font-bold truncate cursor-pointer ${
                          selectedMap === m.id
                            ? 'bg-[#2ba6b4]/30 border-cyan-400 text-white'
                            : 'bg-[#1c2432] border-white/10 text-slate-300 hover:bg-[#263144]'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Max Players</label>
                    <div className="grid grid-cols-4 gap-1">
                      {[2, 4, 6, 8].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setMaxPlayers(n)}
                          className={`py-1.5 rounded-lg text-xs font-mono-tabular font-bold border cursor-pointer ${
                            maxPlayers === n
                              ? 'bg-[#2ba6b4] border-cyan-300 text-white'
                              : 'bg-[#1c2432] border-white/10 text-slate-300'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Kills to Win</label>
                    <div className="grid grid-cols-4 gap-1">
                      {[10, 15, 25, 40].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setScoreLimit(k)}
                          className={`py-1.5 rounded-lg text-xs font-mono-tabular font-bold border cursor-pointer ${
                            scoreLimit === k
                              ? 'bg-[#2ba6b4] border-cyan-300 text-white'
                              : 'bg-[#1c2432] border-white/10 text-slate-300'
                          }`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setFillBots((b) => !b)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs flex items-center justify-between cursor-pointer ${
                    fillBots
                      ? 'bg-emerald-950/50 border-emerald-400/50 text-emerald-200'
                      : 'bg-[#1c2432] border-white/12 text-slate-300'
                  }`}
                >
                  <span>Fill Empty Slots with AI Bots</span>
                  <span className="font-display font-bold">{fillBots ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <button
                type="button"
                disabled={!wsConnected}
                onClick={handleCreateRoom}
                className="w-full py-3 rounded-xl bg-[#167441] hover:bg-[#1b8a4e] disabled:opacity-45 text-white font-display text-sm font-bold tracking-wider cursor-pointer shadow-lg"
              >
                CREATE LAN ROOM
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1B: INSIDE LAN TEAM STAGING ROOM (BLUE VS RED) */}
      {tab === 'rooms' && lanRoomState && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 pt-3 overflow-y-auto">
          {/* Room Header & Host Config Strip */}
          <div className="bg-[#141a24] border border-white/12 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-bold text-white">{lanRoomState.roomName}</span>
                  <span className="font-mono-tabular text-xs px-2 py-0.5 rounded bg-[#1f2937] border border-cyan-400/40 text-cyan-200">
                    {lanRoomState.roomId}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Map: <span className="text-cyan-200 font-semibold">{getMapDefinition(lanRoomState.mapId).name}</span> ·
                  First to <span className="text-white font-mono-tabular">{lanRoomState.scoreLimit}</span> kills ·{' '}
                  {lanRoomState.playerCount}/{lanRoomState.maxPlayers} players
                  {lanRoomState.fillBots ? ' · +Bots' : ''}
                </div>
              </div>
            </div>

            {amLanHost && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={lanRoomState.mapId}
                  onChange={(e) => onUpdateLanConfig({ mapId: e.target.value as MapId })}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0e131b] border border-white/15 text-xs text-white"
                >
                  {MAP_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <select
                  value={lanRoomState.scoreLimit}
                  onChange={(e) => onUpdateLanConfig({ scoreLimit: Number(e.target.value) })}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0e131b] border border-white/15 text-xs text-white"
                >
                  {[10, 15, 25, 40, 50].map((k) => (
                    <option key={k} value={k}>
                      {k} Kills
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onUpdateLanConfig({ fillBots: !lanRoomState.fillBots })}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    lanRoomState.fillBots
                      ? 'bg-emerald-900/60 border-emerald-400/50 text-emerald-200'
                      : 'bg-[#1f2836] border-white/15 text-slate-300'
                  }`}
                >
                  Bots: {lanRoomState.fillBots ? 'ON' : 'OFF'}
                </button>
              </div>
            )}
          </div>

          {/* Two Teams: BLUE vs RED */}
          <div className="flex-1 min-h-0 grid grid-cols-2 gap-3">
            {/* BLUE TEAM */}
            <div className="bg-[#111928] border border-sky-500/35 rounded-2xl p-3.5 flex flex-col min-h-0">
              <div className="flex items-center justify-between pb-2.5 border-b border-sky-400/20">
                <span className="font-display text-sm font-bold tracking-wider text-sky-300">
                  BLUE TEAM ({blueMembers.length})
                </span>
                <button
                  type="button"
                  disabled={myLanMember?.team === 'blue'}
                  onClick={() => onSetLanTeam('blue')}
                  className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-display font-bold cursor-pointer"
                >
                  {myLanMember?.team === 'blue' ? 'JOINED' : 'JOIN BLUE'}
                </button>
              </div>
              <div className="flex-1 overflow-y-auto pt-2.5 space-y-2">
                {blueMembers.map((m) => (
                  <div
                    key={m.username}
                    className="bg-[#182336] border border-white/12 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">{m.username}</span>
                        {m.isHost && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 font-bold">
                            HOST
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Gun: {WEAPONS[m.equippedGun].shortName}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          m.ready
                            ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                            : 'bg-slate-700/60 text-slate-300'
                        }`}
                      >
                        {m.ready ? 'READY' : 'WAIT'}
                      </span>
                      {amLanHost && !m.isHost && (
                        <button
                          type="button"
                          onClick={() => onKickLanMember(m.username)}
                          className="px-2 py-0.5 rounded bg-rose-700/70 hover:bg-rose-600 text-[10px] font-bold cursor-pointer"
                        >
                          KICK
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {blueMembers.length === 0 && (
                  <div className="text-xs text-slate-500 text-center py-8">No players in Blue Team</div>
                )}
              </div>
            </div>

            {/* RED TEAM */}
            <div className="bg-[#231419] border border-rose-500/35 rounded-2xl p-3.5 flex flex-col min-h-0">
              <div className="flex items-center justify-between pb-2.5 border-b border-rose-400/20">
                <span className="font-display text-sm font-bold tracking-wider text-rose-300">
                  RED TEAM ({redMembers.length})
                </span>
                <button
                  type="button"
                  disabled={myLanMember?.team === 'red'}
                  onClick={() => onSetLanTeam('red')}
                  className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-display font-bold cursor-pointer"
                >
                  {myLanMember?.team === 'red' ? 'JOINED' : 'JOIN RED'}
                </button>
              </div>
              <div className="flex-1 overflow-y-auto pt-2.5 space-y-2">
                {redMembers.map((m) => (
                  <div
                    key={m.username}
                    className="bg-[#301b22] border border-white/12 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">{m.username}</span>
                        {m.isHost && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 font-bold">
                            HOST
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Gun: {WEAPONS[m.equippedGun].shortName}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          m.ready
                            ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                            : 'bg-slate-700/60 text-slate-300'
                        }`}
                      >
                        {m.ready ? 'READY' : 'WAIT'}
                      </span>
                      {amLanHost && !m.isHost && (
                        <button
                          type="button"
                          onClick={() => onKickLanMember(m.username)}
                          className="px-2 py-0.5 rounded bg-rose-700/70 hover:bg-rose-600 text-[10px] font-bold cursor-pointer"
                        >
                          KICK
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {redMembers.length === 0 && (
                  <div className="text-xs text-slate-500 text-center py-8">No players in Red Team</div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Room Actions */}
          <div className="flex items-center justify-between gap-3 shrink-0 pt-1">
            <button
              type="button"
              onClick={onLeaveLanRoom}
              className="px-5 py-2.5 rounded-xl bg-[#343c4a] hover:bg-[#434d5e] text-xs font-display font-bold tracking-wider cursor-pointer"
            >
              LEAVE ROOM
            </button>

            <div className="flex items-center gap-3">
              {!amLanHost && myLanMember && (
                <button
                  type="button"
                  onClick={() => onSetLanReady(!myLanMember.ready)}
                  className={`px-7 py-2.5 rounded-xl font-display text-sm font-bold tracking-wider cursor-pointer ${
                    myLanMember.ready
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : 'bg-[#167441] hover:bg-[#1b8a4e] text-white'
                  }`}
                >
                  {myLanMember.ready ? 'NOT READY' : 'READY UP'}
                </button>
              )}

              {amLanHost && (
                <button
                  type="button"
                  onClick={onStartLanMatch}
                  className="px-9 py-2.5 rounded-xl bg-[#167441] hover:bg-[#1b8a4e] border border-emerald-400/40 text-white font-display text-sm font-bold tracking-wider cursor-pointer shadow-lg"
                >
                  {lanRoomState.status === 'in_match' ? 'DEPLOY INTO MATCH' : 'START LAN MATCH'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WI-FI DIRECT P2P (ZERO SERVER / ZERO INTERNET) */}
      {tab === 'p2p' && !lanRoomState && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 pt-3 overflow-y-auto">
          <div className="bg-[#141a24] border border-amber-400/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="text-xs text-slate-200">
              <strong className="text-amber-300">Serverless Wi-Fi Direct:</strong> Connect two devices on the same Wi-Fi or Hotspot directly via local WebRTC without needing any internet or shared server.
            </div>
            <div className="flex bg-[#0e131b] border border-white/15 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setP2pRole('host')}
                className={`px-3 py-1 rounded text-xs font-display font-bold cursor-pointer ${
                  p2pRole === 'host' ? 'bg-amber-600 text-white' : 'text-slate-300'
                }`}
              >
                HOST MATCH
              </button>
              <button
                type="button"
                onClick={() => setP2pRole('guest')}
                className={`px-3 py-1 rounded text-xs font-display font-bold cursor-pointer ${
                  p2pRole === 'guest' ? 'bg-cyan-600 text-white' : 'text-slate-300'
                }`}
              >
                JOIN MATCH
              </button>
            </div>
          </div>

          {p2pError && (
            <div className="bg-rose-950/75 border border-rose-400/45 rounded-xl px-4 py-2 text-xs text-rose-200 shrink-0">
              {p2pError}
            </div>
          )}

          {p2pRole === 'host' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-0">
              {/* Step 1: Host settings + Generate Invite Code */}
              <div className="bg-[#141a24] border border-white/12 rounded-2xl p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="font-display text-sm font-bold text-amber-300">STEP 1 · CREATE WI-FI INVITE CODE</div>
                  <div className="grid grid-cols-5 gap-1">
                    {MAP_LIST.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setP2pMap(m.id)}
                        className={`p-1.5 rounded-lg border text-[10px] font-display font-bold truncate cursor-pointer ${
                          p2pMap === m.id
                            ? 'bg-amber-500/25 border-amber-400 text-white'
                            : 'bg-[#1c2432] border-white/10 text-slate-300'
                        }`}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400">Kills to Win:</span>
                    {[10, 15, 25, 40].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setP2pScoreLimit(k)}
                        className={`px-2.5 py-1 rounded text-xs font-mono-tabular font-bold border cursor-pointer ${
                          p2pScoreLimit === k
                            ? 'bg-amber-600 border-amber-400 text-white'
                            : 'bg-[#1c2432] border-white/10 text-slate-300'
                        }`}
                      >
                        {k}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setP2pFillBots((b) => !b)}
                      className={`ml-auto px-2.5 py-1 rounded text-xs font-bold border cursor-pointer ${
                        p2pFillBots ? 'bg-emerald-700/60 border-emerald-400 text-emerald-100' : 'bg-[#1c2432] border-white/10 text-slate-300'
                      }`}
                    >
                      +Bots: {p2pFillBots ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {offerCode && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-300">
                        <span>Send this Host Code to your friend (Nearby Share / Bluetooth / Chat):</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(offerCode, 'p2p_offer')}
                          className="px-2 py-0.5 rounded bg-[#273345] hover:bg-[#35465f] text-cyan-200 font-semibold cursor-pointer"
                        >
                          {copiedAddr === 'p2p_offer' ? 'COPIED!' : 'COPY CODE'}
                        </button>
                      </div>
                      <textarea
                        readOnly
                        value={offerCode}
                        rows={3}
                        className="w-full p-2 text-[10px] font-mono-tabular bg-[#0b1017] border border-white/15 rounded-lg text-cyan-200"
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={p2pBusy}
                  onClick={() => {
                    void handleGenerateHostOffer();
                  }}
                  className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 font-display text-xs font-bold tracking-wider cursor-pointer"
                >
                  {p2pBusy ? 'GATHERING LOCAL WI-FI...' : offerCode ? 'REGENERATE INVITE CODE' : 'GENERATE WI-FI CODE'}
                </button>
              </div>

              {/* Step 2: Paste Guest Reply + Start Match */}
              <div className="bg-[#141a24] border border-white/12 rounded-2xl p-4 flex flex-col justify-between space-y-3">
                <form onSubmit={handleAcceptGuestAnswer} className="space-y-2.5">
                  <div className="font-display text-sm font-bold text-cyan-200">STEP 2 · PASTE FRIEND REPLY CODE</div>
                  <textarea
                    value={answerCodeInput}
                    onChange={(e) => setAnswerCodeInput(e.target.value)}
                    placeholder="Paste CWLAN1:... reply code from your friend"
                    rows={3}
                    className="w-full p-2.5 text-xs font-mono-tabular bg-[#0b1017] border border-white/15 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    disabled={p2pBusy || !offerCode || !answerCodeInput.trim()}
                    className="w-full py-2 rounded-xl bg-[#246f7d] hover:bg-[#2ba6b4] disabled:opacity-45 font-display text-xs font-bold tracking-wider cursor-pointer"
                  >
                    LINK OVER WI-FI
                  </button>
                </form>

                <div className="bg-[#0e131b] border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300">
                  Status: <span className={p2pStatus === 'connected' ? 'text-emerald-300 font-bold' : 'text-amber-300'}>{p2pInfo || p2pStatus.toUpperCase()}</span>
                </div>

                <button
                  type="button"
                  disabled={p2pStatus !== 'connected'}
                  onClick={handleStartP2pMatch}
                  className="w-full py-3 rounded-xl bg-[#167441] hover:bg-[#1b8a4e] disabled:opacity-45 text-white font-display text-sm font-bold tracking-wider cursor-pointer"
                >
                  START WI-FI DIRECT MATCH
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-0">
              <form
                onSubmit={handleAcceptHostOffer}
                className="bg-[#141a24] border border-white/12 rounded-2xl p-4 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2.5">
                  <div className="font-display text-sm font-bold text-cyan-200">STEP 1 · PASTE HOST CODE</div>
                  <textarea
                    value={guestOfferInput}
                    onChange={(e) => setGuestOfferInput(e.target.value)}
                    placeholder="Paste CWLAN1:... code from the Host"
                    rows={4}
                    className="w-full p-2.5 text-xs font-mono-tabular bg-[#0b1017] border border-white/15 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={p2pBusy || !guestOfferInput.trim()}
                  className="w-full py-2.5 rounded-xl bg-[#246f7d] hover:bg-[#2ba6b4] disabled:opacity-45 font-display text-xs font-bold tracking-wider cursor-pointer"
                >
                  {p2pBusy ? 'CREATING REPLY...' : 'CREATE REPLY CODE'}
                </button>
              </form>

              <div className="bg-[#141a24] border border-white/12 rounded-2xl p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-bold text-emerald-300">STEP 2 · SEND REPLY TO HOST</span>
                    {guestAnswerCode && (
                      <button
                        type="button"
                        onClick={() => handleCopy(guestAnswerCode, 'p2p_ans')}
                        className="px-2.5 py-1 rounded bg-[#273345] hover:bg-[#35465f] text-xs font-semibold text-cyan-200 cursor-pointer"
                      >
                        {copiedAddr === 'p2p_ans' ? 'COPIED!' : 'COPY REPLY'}
                      </button>
                    )}
                  </div>
                  <textarea
                    readOnly
                    value={guestAnswerCode}
                    placeholder="Your reply code will appear here..."
                    rows={4}
                    className="w-full p-2.5 text-[10px] font-mono-tabular bg-[#0b1017] border border-white/15 rounded-xl text-emerald-200 placeholder-slate-500"
                  />
                </div>

                <div className="bg-[#0e131b] border border-white/10 rounded-xl px-3 py-2.5 text-xs text-slate-300">
                  Status:{' '}
                  <span className={p2pStatus === 'connected' ? 'text-emerald-300 font-bold' : 'text-cyan-200'}>
                    {p2pStatus === 'connected'
                      ? 'Connected! Waiting for Host to start match...'
                      : p2pInfo || p2pStatus.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
