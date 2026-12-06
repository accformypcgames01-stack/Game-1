import { useState } from 'react';
import { MAP_LIST } from '../game/mapData';
import { AccountProfile, BotDifficulty, MapId } from '../game/types';
import { WEAPONS } from '../game/weapons';

interface HomeOverlayProps {
  profile: AccountProfile;
  onOpenLoadout: () => void;
  onOpenSkinStudio: () => void;
  onOpenSettings: () => void;
  onEnterMultiplayer: () => void;
  onEnterLanMultiplayer: () => void;
  onStartOffline: (botCount: number, difficulty: BotDifficulty, mapId: MapId) => void;
}

export function HomeOverlay({
  profile,
  onOpenLoadout,
  onOpenSkinStudio,
  onOpenSettings,
  onEnterMultiplayer,
  onEnterLanMultiplayer,
  onStartOffline,
}: HomeOverlayProps) {
  const [playModalStep, setPlayModalStep] = useState<'none' | 'choose_mode' | 'offline_bots'>('none');
  const [botCount, setBotCount] = useState(5);
  const [difficulty, setDifficulty] = useState<BotDifficulty>('veteran');
  const [selectedMap, setSelectedMap] = useState<MapId>('killhouse');

  const gunShortName = WEAPONS[profile.loadout.primary].shortName;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between p-4 sm:p-5">
      {/* Top Bar: Profile Card (Left), CIVIL WAR Title (Center), Gear Settings (Right) */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Player Badge */}
        <div className="pointer-events-auto bg-[#2a313c]/85 border border-white/20 rounded-xl px-4 py-2.5 min-w-[165px]">
          <div className="text-sm font-medium text-white truncate">{profile.username}</div>
          <div className="text-xs text-slate-300 mt-0.5">Gun: {gunShortName}</div>
        </div>

        {/* Top-Center Title */}
        <div className="flex flex-col items-center pt-1">
          <h1
            className="font-display text-3xl sm:text-4xl font-bold tracking-[0.14em] text-cyan-200"
            style={{ textShadow: '0 0 18px rgba(56, 189, 248, 0.85), 0 2px 4px rgba(0,0,0,0.8)' }}
          >
            CIVIL WAR
          </h1>
          <div className="w-64 sm:w-80 h-1 mt-1.5 rounded-full bg-slate-600/70 overflow-hidden">
            <div className="w-2/3 h-full bg-cyan-400" />
          </div>
        </div>

        {/* Top-Right Settings Gear */}
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open Settings"
          className="pointer-events-auto w-11 h-11 rounded-xl bg-[#343b46]/90 hover:bg-[#434c5a] border border-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-6 h-6" fill="currentColor">
            <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.1 7.1 0 0 0-1.63-.94l-.36-2.54a.49.49 0 0 0-.49-.42h-3.84a.49.49 0 0 0-.49.42l-.36 2.54c-.58.23-1.13.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.52a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.4 1.05.71 1.63.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.58-.23 1.13-.54 1.63-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
          </svg>
        </button>
      </div>

      {/* Bottom Bar: LOADOUT + SKINS (Left) & PLAY (Right) */}
      <div className="flex items-end justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenLoadout}
            className="px-7 py-3.5 rounded-xl bg-[#414852]/90 hover:bg-[#505966] border border-white/25 text-white font-display text-base font-medium tracking-wider transition-colors cursor-pointer"
          >
            LOADOUT
          </button>
          <button
            type="button"
            onClick={onOpenSkinStudio}
            className="px-5 py-3.5 rounded-xl bg-[#273947]/90 hover:bg-[#314a5c] border border-sky-400/45 text-cyan-200 font-display text-base font-medium tracking-wider transition-colors cursor-pointer"
          >
            SKINS
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPlayModalStep('choose_mode')}
          className="pointer-events-auto px-10 py-3.5 rounded-xl bg-[#167441] hover:bg-[#1b8a4e] border border-emerald-400/35 text-white font-display text-base font-semibold tracking-wider transition-colors cursor-pointer shadow-lg"
        >
          PLAY
        </button>
      </div>

      {/* Mode Select Overlay (SINGLEPLAYER / LAN WI-FI / MULTIPLAYER) */}
      {playModalStep === 'choose_mode' && (
        <div
          onClick={() => setPlayModalStep('none')}
          className="fixed inset-0 z-30 pointer-events-auto bg-black/50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-4xl w-full"
          >
            <button
              type="button"
              onClick={() => setPlayModalStep('offline_bots')}
              className="bg-[#343b45]/95 hover:bg-[#3d4551] border border-white/25 hover:border-cyan-400/70 rounded-2xl px-6 py-9 text-center transition-colors cursor-pointer shadow-2xl"
            >
              <div className="font-display text-xl sm:text-2xl font-bold tracking-wider text-white">
                SINGLEPLAYER
              </div>
              <p className="text-xs sm:text-sm text-slate-200 mt-3 leading-relaxed">
                An <span className="text-rose-400 font-semibold">OFFLINE</span> world built to practice with bots and improve your skills.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPlayModalStep('none');
                onEnterLanMultiplayer();
              }}
              className="bg-[#273847]/95 hover:bg-[#304558] border border-amber-400/40 hover:border-amber-300 rounded-2xl px-6 py-9 text-center transition-colors cursor-pointer shadow-2xl"
            >
              <div className="font-display text-xl sm:text-2xl font-bold tracking-wider text-amber-200">
                LAN / WI-FI
              </div>
              <p className="text-xs sm:text-sm text-slate-200 mt-3 leading-relaxed">
                Play with friends on the same <span className="text-amber-300 font-semibold">WI-FI / HOTSPOT</span> even with zero internet.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPlayModalStep('none');
                onEnterMultiplayer();
              }}
              className="bg-[#343b45]/95 hover:bg-[#3d4551] border border-white/25 hover:border-emerald-400/70 rounded-2xl px-6 py-9 text-center transition-colors cursor-pointer shadow-2xl"
            >
              <div className="font-display text-xl sm:text-2xl font-bold tracking-wider text-white">
                MULTIPLAYER
              </div>
              <p className="text-xs sm:text-sm text-slate-200 mt-3 leading-relaxed">
                An <span className="text-emerald-400 font-semibold">ONLINE</span> world built to fight with real players and test your skills.
              </p>
            </button>
          </div>
        </div>
      )}

      {/* Offline Bot Count & Map Selector */}
      {playModalStep === 'offline_bots' && (
        <div
          onClick={() => setPlayModalStep('none')}
          className="fixed inset-0 z-30 pointer-events-auto bg-black/60 flex items-center justify-center p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[#121720] border border-white/20 rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="text-center">
              <h2 className="font-display text-xl font-bold tracking-wider text-white">
                OFFLINE PRACTICE
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Select a 1v1 arena map and the number of bots
              </p>
            </div>

            {/* 5 CODM 1v1 Maps */}
            <div className="bg-[#1b222e] border border-white/12 rounded-xl p-3 space-y-2">
              <div className="text-xs text-slate-300 font-medium">1v1 Map Arena</div>
              <div className="grid grid-cols-5 gap-1.5">
                {MAP_LIST.map((m) => {
                  const active = selectedMap === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMap(m.id)}
                      className={`p-2 rounded-lg text-left border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2ba6b4]/25 border-cyan-400 text-white'
                          : 'bg-[#252d3b] border-white/10 text-slate-300 hover:bg-[#2f394a]'
                      }`}
                    >
                      <div className="text-xs font-display font-bold truncate">{m.name}</div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">{m.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#1b222e] border border-white/12 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-white">
                  <span>Number of Bots</span>
                  <span className="font-mono-tabular font-bold text-cyan-300 text-base">{botCount}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={botCount}
                  onChange={(e) => setBotCount(Number(e.target.value))}
                  className="w-full accent-[#2ba6b4] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono-tabular text-slate-400">
                  <span>1</span>
                  <span>5</span>
                  <span>10</span>
                </div>
              </div>

              <div className="bg-[#1b222e] border border-white/12 rounded-xl p-3.5 space-y-2">
                <div className="text-xs text-slate-300">Bot Difficulty</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['recruit', 'veteran', 'pro'] as BotDifficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`py-2 rounded-lg text-[11px] font-semibold capitalize border cursor-pointer ${
                        difficulty === d
                          ? 'bg-[#2ba6b4] border-cyan-300 text-white'
                          : 'bg-[#252d3b] border-white/10 text-slate-300 hover:bg-[#2f394a]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPlayModalStep('choose_mode')}
                className="flex-1 py-2.5 rounded-xl bg-[#2c3340] hover:bg-[#3a4354] text-white text-sm font-medium cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlayModalStep('none');
                  onStartOffline(botCount, difficulty, selectedMap);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#167441] hover:bg-[#1b8a4e] text-white font-display text-sm font-bold tracking-wider cursor-pointer"
              >
                START MATCH
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

