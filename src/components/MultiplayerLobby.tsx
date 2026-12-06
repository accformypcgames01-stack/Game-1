import { FormEvent, useEffect, useState } from 'react';
import { MAP_LIST } from '../game/mapData';
import {
  AccountProfile,
  LobbyInvitePayload,
  LobbyMember,
  MapId,
  PlayerSearchResult,
} from '../game/types';
import { WEAPONS } from '../game/weapons';

interface MultiplayerLobbyProps {
  token: string;
  profile: AccountProfile;
  lobbyMapId: MapId;
  lobbyMembers: LobbyMember[];
  wsConnected: boolean;
  notice: string | null;
  pendingInvite: LobbyInvitePayload | null;
  onSelectMap: (mapId: MapId) => void;
  onClearNotice: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
  onStartMatch: () => void;
  onToggleReady: (ready: boolean) => void;
  onKickMember: (username: string) => void;
  onInviteFriend: (username: string) => void;
  onRespondLobbyInvite: (lobbyId: string, accept: boolean) => void;
  onRefreshSocial: (friends: AccountProfile['friends'], incoming: string[], outgoing: string[]) => void;
}

export function MultiplayerLobby({
  token,
  profile,
  lobbyMapId,
  lobbyMembers,
  wsConnected,
  notice,
  pendingInvite,
  onSelectMap,
  onClearNotice,
  onOpenSettings,
  onBack,
  onStartMatch,
  onToggleReady,
  onKickMember,
  onInviteFriend,
  onRespondLobbyInvite,
  onRefreshSocial,
}: MultiplayerLobbyProps) {
  const [showAddPlayers, setShowAddPlayers] = useState(false);
  const [showFriendRequests, setShowFriendRequests] = useState(false);
  const [searchName, setSearchName] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const hasSecondPlayer = lobbyMembers.length >= 2;
  const meMember = lobbyMembers.find(
    (m) => m.username.toLowerCase() === profile.username.toLowerCase(),
  );
  const opponent = lobbyMembers.find(
    (m) => m.username.toLowerCase() !== profile.username.toLowerCase(),
  );
  const amLeader = lobbyMembers.length === 0 || Boolean(meMember?.isLeader);
  const myReady = Boolean(meMember?.ready);
  const opponentReady = Boolean(opponent?.ready);

  // Live player account search when typing in ADD PLAYERS
  useEffect(() => {
    const q = searchName.trim();
    if (!showAddPlayers || !q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(q)}`, {
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok) {
          if (!cancelled) setSearchResults([]);
          return;
        }
        const data = (await res.json()) as { players?: PlayerSearchResult[] };
        if (!cancelled) {
          setSearchResults(Array.isArray(data.players) ? data.players : []);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchName, showAddPlayers, token, profile.friends, profile.incomingRequests, profile.outgoingRequests]);

  const sendFriendRequestTo = async (target: string, clearInput: boolean) => {
    const clean = target.trim();
    if (!clean) return;
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await fetch('/api/friends/request', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ username: clean }),
      });
      const data = (await res.json()) as {
        error?: string;
        profile?: AccountProfile;
      };
      if (!res.ok) {
        setActionMsg(data.error || 'Could not send friend request.');
      } else {
        setActionMsg(`Friend request sent to ${clean}.`);
        if (clearInput) setSearchName('');
        if (data.profile) {
          onRefreshSocial(
            data.profile.friends,
            data.profile.incomingRequests,
            data.profile.outgoingRequests,
          );
        }
      }
    } catch {
      setActionMsg('Network error sending friend request.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendFriendRequest = async (e: FormEvent) => {
    e.preventDefault();
    await sendFriendRequestTo(searchName, true);
  };

  const handleRespondFriendRequest = async (fromUsername: string, accept: boolean) => {
    setBusy(true);
    try {
      const res = await fetch('/api/friends/respond', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ username: fromUsername, accept }),
      });
      const data = (await res.json()) as {
        profile?: AccountProfile;
      };
      if (res.ok && data.profile) {
        onRefreshSocial(
          data.profile.friends,
          data.profile.incomingRequests,
          data.profile.outgoingRequests,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const bottomStatusText = hasSecondPlayer
    ? opponentReady
      ? amLeader
        ? 'Opponent ready — Press START'
        : 'Ready — Waiting for host to start'
      : 'Waiting for opponent to ready'
    : 'Waiting for player — tap [ + ] to invite';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Top-Left Connection Status + 1v1 Map Selector */}
      <div className="pointer-events-auto absolute top-4 left-5 flex flex-col gap-2">
        <div className="inline-flex items-center gap-2 self-start bg-[#232933]/85 border border-white/15 rounded-lg px-3 py-1.5 text-xs text-slate-200">
          <span className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span>{wsConnected ? 'Online Connected' : 'Reconnecting...'}</span>
        </div>

        <div className="bg-[#232933]/90 border border-white/15 rounded-xl px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[10px] font-semibold tracking-wider text-slate-300 uppercase">
              1v1 Map Arena
            </span>
            {!amLeader && <span className="text-[10px] text-cyan-300">Host picks map</span>}
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {MAP_LIST.map((m) => {
              const active = lobbyMapId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!amLeader}
                  onClick={() => onSelectMap(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-display font-semibold border transition-colors ${
                    active
                      ? 'bg-[#2ba6b4] border-cyan-300 text-white'
                      : 'bg-[#323946] border-white/10 text-slate-300 hover:bg-[#3f4757] disabled:opacity-60'
                  } ${amLeader ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top-Right Settings Gear */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Open Settings"
        className="pointer-events-auto absolute top-4 right-5 w-11 h-11 rounded-xl bg-[#414752]/90 hover:bg-[#4e5563] border border-white/20 text-white flex items-center justify-center cursor-pointer"
      >
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
          <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.1 7.1 0 0 0-1.63-.94l-.36-2.54a.49.49 0 0 0-.49-.42h-3.84a.49.49 0 0 0-.49.42l-.36 2.54c-.58.23-1.13.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.52a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.4 1.05.71 1.63.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.58-.23 1.13-.54 1.63-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
        </svg>
      </button>

      {/* Notice Banner */}
      {notice && (
        <div className="pointer-events-auto absolute top-16 left-1/2 -translate-x-1/2 bg-[#141a24]/95 border border-cyan-400/50 rounded-xl px-4 py-2 text-xs text-cyan-200 flex items-center gap-3 shadow-lg z-40">
          <span>{notice}</span>
          <button type="button" onClick={onClearNotice} className="text-slate-400 hover:text-white cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Incoming Lobby Invite Toast */}
      {pendingInvite && (
        <div className="pointer-events-auto absolute top-24 left-1/2 -translate-x-1/2 bg-[#161e29]/95 border border-emerald-400/60 rounded-xl px-5 py-3.5 shadow-2xl flex items-center gap-4 z-40">
          <div className="text-xs sm:text-sm text-white">
            <span className="font-semibold text-emerald-300">{pendingInvite.fromUsername}</span> invited you to their VS Lobby
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRespondLobbyInvite(pendingInvite.lobbyId, true)}
              className="px-3 py-1.5 rounded-lg bg-[#198249] hover:bg-[#1e9b57] text-white text-xs font-semibold cursor-pointer"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => onRespondLobbyInvite(pendingInvite.lobbyId, false)}
              className="px-3 py-1.5 rounded-lg bg-[#3c434f] hover:bg-[#4b5362] text-slate-200 text-xs cursor-pointer"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Right Podium [ + ] Card when second slot is open (Screenshot 1) */}
      {!hasSecondPlayer && !showAddPlayers && (
        <div className="pointer-events-auto absolute top-[22%] right-[16%] sm:right-[21%] flex flex-col items-center gap-2">
          <div className="px-4 py-1.5 rounded-lg bg-[#2a303a]/75 border border-white/10 text-xs text-slate-300">
            Waiting for player...
          </div>
          <button
            type="button"
            onClick={() => setShowAddPlayers(true)}
            className="w-40 py-2.5 rounded-xl bg-[#414752]/85 hover:bg-[#4e5563] border border-white/25 text-white font-display text-lg tracking-widest cursor-pointer shadow-lg"
          >
            [ + ]
          </button>
        </div>
      )}

      {/* Opponent Ready & Remove Card over Right Podium (Screenshot 2) */}
      {hasSecondPlayer && opponent && !showAddPlayers && (
        <div className="pointer-events-auto absolute top-[20%] right-[15%] sm:right-[20%] min-w-[195px] bg-[#3f4550]/90 border border-white/20 rounded-xl px-3.5 py-2.5 shadow-xl">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-white truncate max-w-[140px]">
              {opponent.username}
            </span>
            {amLeader && (
              <button
                type="button"
                onClick={() => onKickMember(opponent.username)}
                title={`Remove ${opponent.username}`}
                aria-label={`Remove ${opponent.username}`}
                className="w-7 h-7 rounded-md bg-[#167441] hover:bg-[#1b8a4e] text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
                  <path d="M9 3v1H4v2h1v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6h1V4h-5V3H9zm2 5h2v9h-2V8zm4 0h2v9h-2V8zM7 8h2v9H7V8z" />
                </svg>
              </button>
            )}
          </div>
          <div
            className={`text-[11px] font-semibold tracking-wider mt-1 ${
              opponent.ready ? 'text-emerald-300' : 'text-slate-300'
            }`}
          >
            {opponent.ready ? 'READY' : 'NOT READY'}
          </div>
        </div>
      )}

      {/* Bottom-Center VS Status Text (Screenshot 2) */}
      <div className="absolute bottom-7 left-1/2 -translate-x-1/2 text-center pointer-events-none">
        <span
          className={`text-sm font-medium tracking-wide ${
            hasSecondPlayer && opponentReady ? 'text-emerald-300' : 'text-slate-200'
          }`}
          style={{ textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}
        >
          {bottomStatusText}
        </span>
      </div>

      {/* Bottom-Left FRIEND REQUEST & BACK */}
      <div className="pointer-events-auto absolute bottom-5 left-5 flex flex-col gap-2.5 w-44">
        <button
          type="button"
          onClick={() => setShowFriendRequests(true)}
          className="relative py-3 px-4 rounded-xl bg-[#4b515c]/90 hover:bg-[#59606d] border border-white/20 text-white text-xs font-medium tracking-wider cursor-pointer"
        >
          FRIEND REQUEST
          {profile.incomingRequests.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center">
              {profile.incomingRequests.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="py-3 px-4 rounded-xl bg-[#4b515c]/90 hover:bg-[#59606d] border border-white/20 text-white text-xs font-medium tracking-wider cursor-pointer"
        >
          BACK
        </button>
      </div>

      {/* Bottom-Right START (Host) / READY (Guest) */}
      {amLeader ? (
        <button
          type="button"
          onClick={onStartMatch}
          disabled={!wsConnected || (hasSecondPlayer && !opponentReady)}
          className={`pointer-events-auto absolute bottom-5 right-5 px-12 py-4 rounded-xl border border-white/25 text-white font-display text-base font-semibold tracking-wider transition-colors ${
            !wsConnected || (hasSecondPlayer && !opponentReady)
              ? 'bg-[#4b515c]/80 opacity-60 cursor-not-allowed'
              : 'bg-[#167441] hover:bg-[#1b8a4e] cursor-pointer shadow-lg'
          }`}
        >
          START
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onToggleReady(!myReady)}
          disabled={!wsConnected}
          className={`pointer-events-auto absolute bottom-5 right-5 px-10 py-4 rounded-xl border text-white font-display text-base font-semibold tracking-wider transition-colors cursor-pointer shadow-lg ${
            myReady
              ? 'bg-[#229fb0] hover:bg-[#2bb4c7] border-cyan-300/60'
              : 'bg-[#167441] hover:bg-[#1b8a4e] border-emerald-300/60'
          } disabled:opacity-50`}
        >
          {myReady ? 'READY ✓' : 'READY'}
        </button>
      )}

      {/* Right-Side ADD PLAYERS Drawer (Screenshot 1) */}
      {showAddPlayers && (
        <div className="pointer-events-auto fixed top-3 right-3 bottom-3 w-full max-w-[440px] bg-[#2f343d]/95 border border-white/20 rounded-2xl p-4 flex flex-col shadow-2xl z-30">
          <div className="flex items-center gap-3 pb-3">
            <button
              type="button"
              onClick={() => setShowAddPlayers(false)}
              className="w-9 h-9 rounded-lg bg-[#474e59] hover:bg-[#565f6d] text-white text-sm font-bold cursor-pointer"
            >
              &lt;
            </button>
            <h2 className="font-display text-lg font-medium tracking-wider text-white">
              ADD PLAYERS
            </h2>
          </div>

          <form onSubmit={handleSendFriendRequest} className="flex items-center gap-2">
            <input
              type="text"
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
              placeholder="Add Players by searching their names"
              className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#484d56] border border-white/15 text-sm text-white placeholder-slate-300 focus:outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              disabled={busy || !searchName.trim()}
              className="px-5 py-2.5 rounded-lg bg-[#147942] hover:bg-[#199150] disabled:opacity-50 text-white text-xs font-bold tracking-wider cursor-pointer"
            >
              SEND
            </button>
          </form>

          <div className="text-[11px] text-slate-300 mt-1.5">
            Search player accounts below or type an exact username and tap SEND
          </div>

          {actionMsg && (
            <div className="mt-2 px-3 py-2 rounded-lg bg-[#1d2530] border border-cyan-400/40 text-xs text-cyan-200 flex items-center justify-between gap-2">
              <span>{actionMsg}</span>
              <button
                type="button"
                onClick={() => setActionMsg(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Live Player Account Search Results */}
          {searchName.trim().length > 0 && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold tracking-wider text-cyan-300 uppercase mb-1.5">
                {searching ? 'Searching Accounts...' : 'Located Accounts'}
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {!searching && searchResults.length === 0 ? (
                  <div className="text-xs text-slate-400 px-2 py-1.5 bg-[#363c46] rounded-lg">
                    No player accounts found matching "{searchName.trim()}"
                  </div>
                ) : (
                  searchResults.map((p) => {
                    const alreadyInLobby = lobbyMembers.some(
                      (m) => m.username.toLowerCase() === p.username.toLowerCase(),
                    );
                    const gunName = WEAPONS[p.equippedGun]?.shortName || p.equippedGun;
                    return (
                      <div
                        key={p.username}
                        className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#383f4a] border border-white/10"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-white truncate">
                              {p.username}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                p.online ? 'text-emerald-400' : 'text-slate-400'
                              }`}
                            >
                              {p.online ? 'Online' : 'Offline'}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400">Gun: {gunName}</div>
                        </div>

                        {p.relation === 'friend' ? (
                          alreadyInLobby ? (
                            <span className="text-[11px] text-cyan-300 font-semibold px-2">
                              In Lobby
                            </span>
                          ) : p.online ? (
                            <button
                              type="button"
                              onClick={() => onInviteFriend(p.username)}
                              title={`Invite ${p.username} to VS Lobby`}
                              className="px-3 py-1 rounded-md bg-[#147942] hover:bg-[#199150] text-white text-xs font-bold cursor-pointer"
                            >
                              +
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400 px-2">Friend</span>
                          )
                        ) : p.relation === 'incoming' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRespondFriendRequest(p.username, true)}
                            className="px-2.5 py-1 rounded-md bg-[#147942] hover:bg-[#199150] text-white text-xs font-semibold cursor-pointer"
                          >
                            Accept
                          </button>
                        ) : p.relation === 'outgoing' ? (
                          <span className="text-[11px] text-amber-300 px-2">Pending</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => sendFriendRequestTo(p.username, false)}
                            title={`Add ${p.username} as friend`}
                            className="px-3 py-1 rounded-md bg-[#147942] hover:bg-[#199150] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            +
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="mt-4 text-xs font-medium tracking-wider text-slate-200">
            ONLINE FRIENDS
          </div>

          <div className="mt-2 flex-1 overflow-y-auto space-y-2 pr-1">
            {profile.friends.length === 0 ? (
              <div className="text-xs text-slate-400 pt-1">No friends yet</div>
            ) : (
              profile.friends.map((f) => {
                const alreadyInLobby = lobbyMembers.some(
                  (m) => m.username.toLowerCase() === f.username.toLowerCase(),
                );
                return (
                  <div
                    key={f.username}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#3c424d] border border-white/10"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="text-sm font-medium text-white truncate">{f.username}</div>
                      <div
                        className={`text-xs font-medium shrink-0 ${
                          alreadyInLobby
                            ? 'text-cyan-300'
                            : f.online
                              ? 'text-emerald-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {alreadyInLobby ? 'In Lobby' : f.online ? 'Online' : 'Offline'}
                      </div>
                    </div>

                    {f.online && !alreadyInLobby && (
                      <button
                        type="button"
                        onClick={() => onInviteFriend(f.username)}
                        title={`Invite ${f.username} to play`}
                        aria-label={`Invite ${f.username}`}
                        className="w-8 h-7 rounded-md bg-[#147942] hover:bg-[#199150] text-white text-sm font-bold flex items-center justify-center cursor-pointer shrink-0"
                      >
                        +
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Center FRIEND REQUESTS Modal */}
      {showFriendRequests && (
        <div
          onClick={() => setShowFriendRequests(false)}
          className="pointer-events-auto fixed inset-0 z-30 bg-black/50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm min-h-[420px] bg-[#2e333c]/95 border border-white/20 rounded-2xl p-5 flex flex-col justify-between shadow-2xl"
          >
            <div>
              <h2 className="font-display text-lg font-medium tracking-wider text-white text-center">
                FRIEND REQUESTS
              </h2>

              <div className="mt-5 space-y-2.5">
                {profile.incomingRequests.length === 0 ? (
                  <div className="text-xs text-slate-400 text-center pt-6">
                    No friend requests
                  </div>
                ) : (
                  profile.incomingRequests.map((reqUser) => (
                    <div
                      key={reqUser}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#3d4450] border border-white/10"
                    >
                      <span className="text-sm font-medium text-white truncate">{reqUser}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespondFriendRequest(reqUser, true)}
                          className="px-3 py-1 rounded-md bg-[#167441] hover:bg-[#1b8a4e] text-white text-xs font-semibold cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespondFriendRequest(reqUser, false)}
                          className="px-2.5 py-1 rounded-md bg-[#565d6a] hover:bg-[#666f7e] text-slate-200 text-xs cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={() => setShowFriendRequests(false)}
                className="px-8 py-2 rounded-lg bg-[#4e5460] hover:bg-[#5e6573] text-white text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
