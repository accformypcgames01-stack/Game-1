import { useEffect, useRef, useState } from 'react';
import { HudSnapshot } from '../game/GameEngine';
import {
  GunWeaponId,
  HudControlKey,
  LoadoutConfig,
  MeleeWeaponId,
  StanceState,
  UserSettings,
  WeaponId,
  WeaponSkin,
} from '../game/types';
import { normalizeSettings, WEAPONS } from '../game/weapons';
import { HUD_BASE_PX, renderHudIcon } from './ControlsCustomizer';
import { TacticalMinimap } from './TacticalMinimap';

interface GameHudProps {
  hud: HudSnapshot;
  loadout: LoadoutConfig;
  settings: UserSettings;
  activeWeaponSkin?: WeaponSkin | null;
  weaponSkins?: WeaponSkin[];
  equippedWeaponSkins?: Partial<Record<WeaponId, string>>;
  showArmory?: boolean;
  onOpenArmory?: () => void;
  onCloseArmory?: () => void;
  onChangeWeaponInMatch?: (
    nextLoadout: LoadoutConfig,
    targetSlot: 'primary' | 'secondary',
    nextEquippedWeaponSkins?: Partial<Record<WeaponId, string>>,
  ) => void;
  onResumeClick: () => void;
  onOpenSettings: () => void;
  onLeaveMatch: () => void;
  onRestartMatch: () => void;
  onSwitchSlot: (slot: 'primary' | 'secondary') => void;
  onReload: () => void;
  onInspect?: () => void;
  onToggleAutoSprint?: () => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchLookDelta: (dx: number, dy: number) => void;
  onTouchFire: (down: boolean) => void;
  onTouchLeftFire?: (down: boolean) => void;
  onTouchAds: (down: boolean) => void;
  onTouchJump: () => void;
  onTouchClimb: () => void;
  onTouchSlideOrCrouch: () => void;
  onTouchProne: () => void;
}

const ARMORY_CATEGORIES: Array<{ key: 'Shotgun' | 'Sniper' | 'Melee'; label: string; weapons: WeaponId[] }> = [
  { key: 'Shotgun', label: 'Shotguns', weapons: ['krm_glorious_blaze', 'krm_262', 'by15', 'argus', 'hs2126'] },
  {
    key: 'Sniper',
    label: 'Snipers',
    weapons: ['dl_q33', 'dl_q33_zealot', 'three_line_rifle', 'lw3_tundra', 'locus', 'hdr', 'koshka', 'outlaw', 'rytec_amr'],
  },
  { key: 'Melee', label: 'Melee', weapons: ['laser_sword'] },
];

const STANCE_LABELS: Record<StanceState, string> = {
  stand: 'STAND',
  sprint: 'SPRINT',
  tac_sprint: 'TAC-SPRINT',
  slide: 'SLIDE',
  crouch: 'CROUCH',
  prone: 'PRONE',
  air: 'AIR',
};

function formatClock(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function GameHud({
  hud,
  loadout,
  settings,
  activeWeaponSkin,
  weaponSkins = [],
  equippedWeaponSkins = {},
  showArmory = false,
  onOpenArmory,
  onCloseArmory,
  onChangeWeaponInMatch,
  onResumeClick,
  onOpenSettings,
  onLeaveMatch,
  onRestartMatch,
  onSwitchSlot,
  onReload,
  onInspect,
  onToggleAutoSprint,
  onTouchMove,
  onTouchLookDelta,
  onTouchFire,
  onTouchLeftFire,
  onTouchAds,
  onTouchJump,
  onTouchClimb,
  onTouchSlideOrCrouch,
  onTouchProne,
}: GameHudProps) {
  const s = normalizeSettings(settings);
  const [tabHeld, setTabHeld] = useState(false);
  const [armoryCat, setArmoryCat] = useState<'Shotgun' | 'Sniper' | 'Melee'>(() => {
    const curCat = WEAPONS[hud.weaponId]?.category;
    return curCat === 'Sniper' ? 'Sniper' : curCat === 'Melee' ? 'Melee' : 'Shotgun';
  });
  const [armoryWeaponId, setArmoryWeaponId] = useState<WeaponId>(hud.weaponId);
  const [armorySkinMap, setArmorySkinMap] = useState<Partial<Record<WeaponId, string>>>(equippedWeaponSkins);
  const [localPressed, setLocalPressed] = useState<Partial<Record<HudControlKey, boolean>>>({});
  const [rightFireOffset, setRightFireOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const wasArmoryOpenRef = useRef(false);

  useEffect(() => {
    if (showArmory && !wasArmoryOpenRef.current) {
      const curCat = WEAPONS[hud.weaponId]?.category;
      setArmoryCat(curCat === 'Sniper' ? 'Sniper' : curCat === 'Melee' ? 'Melee' : 'Shotgun');
      setArmoryWeaponId(hud.weaponId);
      setArmorySkinMap({ ...equippedWeaponSkins });
    }
    wasArmoryOpenRef.current = showArmory;
  }, [showArmory, hud.weaponId, equippedWeaponSkins]);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number } | null>(null);
  const fireDragLast = useRef<{ x: number; y: number } | null>(null);
  const rightFireStart = useRef<{ x: number; y: number } | null>(null);
  const adsDragLast = useRef<{ x: number; y: number } | null>(null);
  const lookDragLast = useRef<{ id: number; x: number; y: number } | null>(null);
  const releaseShotTimer = useRef<number | null>(null);

  const setBtnPressed = (key: HudControlKey, pressed: boolean) => {
    setLocalPressed((prev) => {
      if (Boolean(prev[key]) === pressed) return prev;
      return { ...prev, [key]: pressed };
    });
  };

  const isBtnActive = (key: HudControlKey) =>
    Boolean(localPressed[key] || hud.activeInputs?.[key]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setTabHeld(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        setTabHeld(false);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      if (releaseShotTimer.current !== null) {
        window.clearTimeout(releaseShotTimer.current);
      }
    };
  }, []);

  const spec = WEAPONS[hud.weaponId];
  const match = hud.match;
  const matchEnded = match?.status === 'ended';
  const showScoreboard = tabHeld || matchEnded;
  const isSniperScoped = spec.category === 'Sniper' && hud.adsBlend >= 0.55 && hud.alive;
  const scopeShape: 'circle' | 'octagon' =
    hud.weaponId === 'rytec_amr' ||
    hud.weaponId === 'locus' ||
    activeWeaponSkin?.finish === 'cyber_glow' ||
    activeWeaponSkin?.shapeMod?.style === 'cyber_rails'
      ? 'octagon'
      : 'circle';
  const scopeRimColor = activeWeaponSkin?.accentColor
    ? activeWeaponSkin.accentColor
    : hud.weaponId === 'lw3_tundra' || hud.weaponId === 'outlaw'
      ? '#2563eb'
      : hud.weaponId === 'koshka' || hud.weaponId === 'hdr'
        ? '#38a88b'
        : hud.weaponId === 'dl_q33_zealot'
          ? '#b91c1c'
          : '#eab308';
  const scopeInnerAccent =
    hud.weaponId === 'lw3_tundra' || hud.weaponId === 'outlaw' ? '#c9973e' : '#181c24';
  const sortedPlayers = [...(match?.players || [])].sort((a, b) => b.score - a.score || b.kills - a.kills);
  const layout = s.hudLayout;
  const spreadPx = s.crosshairMode === 'static' ? 0 : hud.crosshairSpreadPx;
  const isReleaseShotgun = spec.category === 'Shotgun' && s.shotgunHipfireBehavior === 'release_to_fire';
  const showLeftFireBtn =
    s.displayLeftFire === 'always' || (s.displayLeftFire === 'ads_only' && hud.isAds);

  const updateJoystickFromEvent = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = !s.fixedJoystick && joyOrigin.current ? joyOrigin.current.x : rect.left + rect.width / 2;
    const cy = !s.fixedJoystick && joyOrigin.current ? joyOrigin.current.y : rect.top + rect.height / 2;
    const r = Math.max(24, rect.width / 2);
    const dx = (clientX - cx) / r;
    const dy = (clientY - cy) / r;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      onTouchMove(dx / len, dy / len);
    } else {
      onTouchMove(dx, dy);
    }
  };

  return (
    <div className="fixed inset-0 pointer-events-none z-20 select-none overflow-hidden">
      {/* Right-half touch look zone when Touch Controls are active */}
      {s.showTouchControls && !matchEnded && (
        <div
          className="absolute inset-y-0 right-0 left-1/2 pointer-events-auto touch-none"
          onPointerDown={(e) => {
            if (
              s.mistouchPrevention &&
              (e.clientX > window.innerWidth - 22 ||
                e.clientY < 22 ||
                e.clientY > window.innerHeight - 22)
            ) {
              return;
            }
            lookDragLast.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (lookDragLast.current && lookDragLast.current.id === e.pointerId) {
              const dx = e.clientX - lookDragLast.current.x;
              const dy = e.clientY - lookDragLast.current.y;
              lookDragLast.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
              onTouchLookDelta(dx, dy);
            }
          }}
          onPointerUp={(e) => {
            if (lookDragLast.current?.id === e.pointerId) lookDragLast.current = null;
          }}
          onPointerCancel={() => {
            lookDragLast.current = null;
          }}
        />
      )}

      {/* First-Person Depth of Field Peripheral Blur While Aiming */}
      {s.depthOfField && hud.isAds && hud.alive && !isSniperScoped && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backdropFilter: 'blur(2.5px)',
            WebkitBackdropFilter: 'blur(2.5px)',
            maskImage: 'radial-gradient(circle at center, transparent 42%, black 88%)',
            WebkitMaskImage: 'radial-gradient(circle at center, transparent 42%, black 88%)',
            background: 'radial-gradient(circle at center, transparent 48%, rgba(4, 7, 13, 0.34) 100%)',
          }}
        />
      )}

      {/* CODM Slide Peripheral Speed Vignette */}
      {hud.stance === 'slide' && hud.alive && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse at center, transparent 58%, rgba(56, 189, 248, 0.22) 100%)',
          }}
        />
      )}

      {/* Damage Vignette Flash */}
      {hud.damageFlashSeq > 0 && (
        <div
          key={hud.damageFlashSeq}
          className="absolute inset-0 pointer-events-none animate-damage-flash"
          style={{
            background: 'radial-gradient(circle at center, transparent 52%, rgba(220, 38, 38, 0.55) 100%)',
          }}
        />
      )}

      {/* Unobstructed CODM-style Sniper Scope Overlay */}
      {isSniperScoped && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          {scopeShape === 'octagon' ? (
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
              <defs>
                <mask id="octa-scope-mask">
                  <rect width="1000" height="1000" fill="white" />
                  <polygon points="340,180 660,180 820,340 820,660 660,820 340,820 180,660 180,340" fill="black" />
                </mask>
              </defs>
              <rect width="1000" height="1000" fill="rgba(5, 8, 13, 0.985)" mask="url(#octa-scope-mask)" />
              <polygon
                points="340,180 660,180 820,340 820,660 660,820 340,820 180,660 180,340"
                fill="none"
                stroke="#323946"
                strokeWidth="18"
              />
              <polygon
                points="340,180 660,180 820,340 820,660 660,820 340,820 180,660 180,340"
                fill="none"
                stroke={activeWeaponSkin?.accentColor || '#64748b'}
                strokeWidth="3"
              />
              {/* Subtle translucent HUD arc inside futuristic octagonal lens */}
              <circle
                cx="500"
                cy="500"
                r="210"
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="2.5"
                strokeDasharray="410 180"
                transform="rotate(-125 500 500)"
              />
              <circle
                cx="500"
                cy="500"
                r="142"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="2"
                strokeDasharray="240 160"
                transform="rotate(-100 500 500)"
              />
            </svg>
          ) : (
            <div
              className="w-full h-full flex items-center justify-center"
              style={{
                background: s.realisticScope
                  ? 'radial-gradient(circle at center, transparent 31%, rgba(10, 14, 22, 0.98) 33.5%, rgba(4, 6, 10, 0.995) 37%)'
                  : 'radial-gradient(circle at center, transparent 31.5%, rgba(5, 7, 11, 0.985) 33.5%)',
              }}
            >
              {/* Crisp Colored Outer Scope Bezel + Inner Metallic Ring */}
              <div
                className="w-[70vh] h-[70vh] rounded-full flex items-center justify-center"
                style={{
                  border: `14px solid ${scopeRimColor}`,
                  boxShadow: 'inset 0 0 0 10px #0d121a',
                }}
              >
                <div
                  className="w-full h-full rounded-full"
                  style={{
                    border: `4px solid ${scopeInnerAccent}`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Precision Optical Mil-Dot Reticle with Unobstructed Red Center Crosshair */}
          <svg viewBox="0 0 400 400" className="absolute w-[62vh] h-[62vh] pointer-events-none">
            {/* Outer thick stadia posts (stop well clear of center) */}
            <line x1="22" y1="200" x2="118" y2="200" stroke="#090c10" strokeWidth="4.2" />
            <line x1="282" y1="200" x2="378" y2="200" stroke="#090c10" strokeWidth="4.2" />
            <line x1="200" y1="22" x2="200" y2="56" stroke="#090c10" strokeWidth="4.2" />
            <line x1="200" y1="282" x2="200" y2="372" stroke="#090c10" strokeWidth="4.2" />

            {/* Fine hairline stadia lines stopping cleanly around the red center cross */}
            <line x1="118" y1="200" x2="184" y2="200" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="216" y1="200" x2="282" y2="200" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="200" y1="56" x2="200" y2="184" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="200" y1="216" x2="200" y2="282" stroke="#0f172a" strokeWidth="1.2" />

            {/* Horizontal mil-dot ticks */}
            {[132, 146, 160, 174, 226, 240, 254, 268].map((xPos) => (
              <line key={xPos} x1={xPos} y1="196" x2={xPos} y2="204" stroke="#0f172a" strokeWidth="1.1" />
            ))}

            {/* Vertical BDC rangefinder ticks (3, 4, 5) */}
            <line x1="194" y1="224" x2="206" y2="224" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="176" y1="224" x2="184" y2="224" stroke="#0f172a" strokeWidth="1.1" />
            <line x1="216" y1="224" x2="224" y2="224" stroke="#0f172a" strokeWidth="1.1" />
            <text x="210" y="227" fill="#0f172a" fontSize="9" fontWeight="600" fontFamily="monospace">3</text>

            <line x1="194" y1="246" x2="206" y2="246" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="168" y1="246" x2="180" y2="246" stroke="#0f172a" strokeWidth="1.1" />
            <line x1="220" y1="246" x2="232" y2="246" stroke="#0f172a" strokeWidth="1.1" />
            <text x="210" y="249" fill="#0f172a" fontSize="9" fontWeight="600" fontFamily="monospace">4</text>

            <line x1="194" y1="270" x2="206" y2="270" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="158" y1="270" x2="176" y2="270" stroke="#0f172a" strokeWidth="1.1" />
            <line x1="224" y1="270" x2="242" y2="270" stroke="#0f172a" strokeWidth="1.1" />
            <text x="210" y="273" fill="#0f172a" fontSize="9" fontWeight="600" fontFamily="monospace">5</text>

            {/* Open-center crisp red + reticle: leaves the exact center target pixel unobstructed */}
            <line x1="186" y1="200" x2="197.5" y2="200" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="202.5" y1="200" x2="214" y2="200" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="200" y1="186" x2="200" y2="197.5" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="200" y1="202.5" x2="200" y2="214" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Dynamic CODM Crosshair + Clean Unobstructed ADS Dot + Hitmarker */}
      {hud.alive && !isSniperScoped && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative w-24 h-24 flex items-center justify-center">
            {s.crosshairMode !== 'hidden' && (
              <>
                <div
                  className={`rounded-full ${
                    hud.isAds
                      ? 'w-1 h-1 bg-white shadow-[0_0_2px_rgba(0,0,0,0.95)]'
                      : 'w-1 h-1 bg-white/90'
                  }`}
                />

                {hud.isAds && (hud.weaponId === 'krm_glorious_blaze' || Boolean(activeWeaponSkin)) && (
                  <svg viewBox="0 0 40 40" className="absolute w-7 h-7 pointer-events-none opacity-85">
                    <path d="M9 14 V9 H14" fill="none" stroke="#ef4444" strokeWidth="1.6" />
                    <path d="M26 9 H31 V14" fill="none" stroke="#ef4444" strokeWidth="1.6" />
                    <path d="M9 26 V31 H14" fill="none" stroke="#ef4444" strokeWidth="1.6" />
                    <path d="M26 31 H31 V26" fill="none" stroke="#ef4444" strokeWidth="1.6" />
                  </svg>
                )}

                {!hud.isAds && (
                  <>
                    <div
                      className="absolute w-0.5 h-2.5 bg-white/85"
                      style={{ transform: `translateY(${-spreadPx - 6}px)` }}
                    />
                    <div
                      className="absolute w-0.5 h-2.5 bg-white/85"
                      style={{ transform: `translateY(${spreadPx + 6}px)` }}
                    />
                    <div
                      className="absolute h-0.5 w-2.5 bg-white/85"
                      style={{ transform: `translateX(${-spreadPx - 6}px)` }}
                    />
                    <div
                      className="absolute h-0.5 w-2.5 bg-white/85"
                      style={{ transform: `translateX(${spreadPx + 6}px)` }}
                    />
                  </>
                )}
              </>
            )}

            {hud.hitmarker.active && (
              <div className="absolute inset-0 flex items-center justify-center">
                {[45, 135, 225, 315].map((deg) => (
                  <div
                    key={deg}
                    className={`absolute w-0.5 h-3 ${
                      hud.hitmarker.killed || hud.hitmarker.headshot ? 'bg-rose-500' : 'bg-white'
                    }`}
                    style={{ transform: `rotate(${deg}deg) translateY(-10px)` }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Directional Damage Indicator */}
      {hud.damageDirRad !== null && hud.alive && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-44 h-44 flex items-start justify-center" style={{ transform: `rotate(${-hud.damageDirRad}rad)` }}>
            <div className="w-10 h-2 bg-rose-500/90 rounded-sm" />
          </div>
        </div>
      )}

      {/* Top Row: Radar (Left), FPS + Score/Clock (Center), Kill Feed + Gear (Right) */}
      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          {match && (
            <TacticalMinimap
              players={match.players}
              localPlayerId={hud.localPlayerId}
              localTeam={hud.localTeam}
              isFfa={false}
              mapId={hud.mapId}
              ammoBox={hud.ammoBox}
              soundVisual={s.minimapSoundVisual}
              teammateMarkers={s.teammateMarkers}
            />
          )}
          <div className="text-[11px] font-mono-tabular text-slate-300 bg-[#0b0f16]/85 border border-white/10 px-2.5 py-0.5 rounded w-fit">
            {STANCE_LABELS[hud.stance]} · {hud.speedMps.toFixed(1)} m/s
          </div>
        </div>

        {/* Center FPS + Match Score */}
        <div className="flex flex-col items-center gap-1">
          <div className="text-xs font-mono-tabular text-white drop-shadow">FPS: {hud.fps}</div>
          {match && (
            <div className="bg-[#0b0f16]/85 border border-white/15 rounded-md px-4 py-1.5 flex items-center gap-4 font-mono-tabular">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-sky-400">BLUE</span>
                <span className="text-lg font-bold text-white">{match.blueScore}</span>
              </div>
              <div className="flex flex-col items-center px-2 border-x border-white/10">
                <span className="text-xs font-semibold text-slate-100">{formatClock(match.timeRemainingSec)}</span>
                <span className="text-[10px] text-slate-400">/{match.scoreLimit}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold text-white">{match.redScore}</span>
                <span className="text-xs font-medium text-rose-400">RED</span>
              </div>
            </div>
          )}
          {hud.alive && !matchEnded && hud.ammoBox && (
            <div className="bg-emerald-950/90 border border-emerald-400/70 rounded px-3 py-1 text-[11px] font-semibold text-emerald-200 tracking-wide shadow-lg animate-pulse">
              OUT OF AMMO · PICK UP AMMO BOX ON MAP ({hud.ammoBoxDistanceM ?? 0}m)
            </div>
          )}
          {hud.alive && !matchEnded && !hud.ammoBox && hud.ammoRefilledBanner && (
            <div className="bg-emerald-900/90 border border-emerald-300/70 rounded px-3 py-1 text-[11px] font-semibold text-white tracking-wide shadow-lg">
              AMMO BOX COLLECTED · FULL AMMO RESTORED
            </div>
          )}
        </div>

        {/* Top-Right: Kill Feed */}
        <div className="flex flex-col items-end gap-2 pt-11">
          <div className="w-60 flex flex-col items-end gap-1">
            {hud.killFeed.slice(0, 4).map((ev) => (
              <div
                key={ev.id}
                className="bg-[#0b0f16]/85 border border-white/10 rounded px-2 py-1 text-[11px] flex items-center gap-1.5 whitespace-nowrap"
              >
                <span className={ev.killerTeam === 'blue' ? 'text-sky-400 font-semibold' : 'text-rose-400 font-semibold'}>
                  {ev.killerName}
                </span>
                <span className="text-slate-400">{ev.headshot ? 'HS' : '·'}</span>
                <span className="text-slate-300 font-mono-tabular">{WEAPONS[ev.weaponId].shortName}</span>
                <span className="text-slate-500">·</span>
                <span className={ev.victimTeam === 'blue' ? 'text-sky-400 font-semibold' : 'text-rose-400 font-semibold'}>
                  {ev.victimName}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Customizable Circular Utility Buttons (Auto-Sprint, Inspect, Exit, Settings) */}
      {!matchEnded && (
        <div className="absolute inset-0 pointer-events-none z-20">
          {onToggleAutoSprint && (() => {
            const cfg = layout.autoSprint;
            const px = Math.round((HUD_BASE_PX.autoSprint * cfg.size) / 100);
            const active = isBtnActive('autoSprint');
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: Math.max(0.25, cfg.opacity / 100),
                  transform: `translate(-50%, -50%) scale(${localPressed.autoSprint ? 0.9 : 1})`,
                }}
                onPointerDown={() => {
                  setBtnPressed('autoSprint', true);
                  onToggleAutoSprint();
                }}
                onPointerUp={() => setBtnPressed('autoSprint', false)}
                onPointerLeave={() => setBtnPressed('autoSprint', false)}
                onPointerCancel={() => setBtnPressed('autoSprint', false)}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center cursor-pointer transition-all duration-75 ${
                  active
                    ? 'bg-[#22b8cf]/85 border-2 border-cyan-200 text-white shadow-[0_0_18px_rgba(34,211,238,0.85)] ring-4 ring-cyan-300/35'
                    : 'bg-[#242c38]/90 hover:bg-[#333e4f] border-white/25 text-white'
                }`}
                title="Toggle Auto-Sprint"
                aria-label="Toggle Auto-Sprint"
              >
                {renderHudIcon('autoSprint', active)}
              </button>
            );
          })()}

          {s.allowWeaponInspect && onInspect && (() => {
            const cfg = layout.inspect;
            const px = Math.round((HUD_BASE_PX.inspect * cfg.size) / 100);
            const active = isBtnActive('inspect');
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: Math.max(0.25, cfg.opacity / 100),
                  transform: `translate(-50%, -50%) scale(${localPressed.inspect ? 0.9 : 1})`,
                }}
                onPointerDown={() => {
                  setBtnPressed('inspect', true);
                  onInspect();
                }}
                onPointerUp={() => setBtnPressed('inspect', false)}
                onPointerLeave={() => setBtnPressed('inspect', false)}
                onPointerCancel={() => setBtnPressed('inspect', false)}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center cursor-pointer transition-all duration-75 ${
                  active
                    ? 'bg-[#22b8cf]/85 border-2 border-cyan-200 text-white shadow-[0_0_18px_rgba(34,211,238,0.85)] ring-4 ring-cyan-300/35'
                    : 'bg-[#242c38]/90 hover:bg-[#333e4f] border-white/25 text-white'
                }`}
                title="Inspect Weapon (F)"
                aria-label="Inspect Weapon"
              >
                {renderHudIcon('inspect', active)}
              </button>
            );
          })()}

          {(() => {
            const cfg = layout.exitBtn;
            const px = Math.round((HUD_BASE_PX.exitBtn * cfg.size) / 100);
            const active = isBtnActive('exitBtn');
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: Math.max(0.25, cfg.opacity / 100),
                  transform: `translate(-50%, -50%) scale(${active ? 0.9 : 1})`,
                }}
                onPointerDown={() => setBtnPressed('exitBtn', true)}
                onPointerUp={() => setBtnPressed('exitBtn', false)}
                onPointerLeave={() => setBtnPressed('exitBtn', false)}
                onPointerCancel={() => setBtnPressed('exitBtn', false)}
                onClick={onLeaveMatch}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center cursor-pointer transition-all duration-75 ${
                  active
                    ? 'bg-rose-600 border-2 border-rose-200 text-white shadow-[0_0_18px_rgba(244,63,94,0.85)] ring-4 ring-rose-300/35'
                    : 'bg-[#8b2626]/90 hover:bg-[#a63030] border-white/25 text-white'
                }`}
                title="Exit Match"
                aria-label="Exit Match"
              >
                {renderHudIcon('exitBtn', active)}
              </button>
            );
          })()}

          {(() => {
            const cfg = layout.settingsBtn;
            const px = Math.round((HUD_BASE_PX.settingsBtn * cfg.size) / 100);
            const active = isBtnActive('settingsBtn');
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: Math.max(0.25, cfg.opacity / 100),
                  transform: `translate(-50%, -50%) scale(${active ? 0.9 : 1})`,
                }}
                onPointerDown={() => setBtnPressed('settingsBtn', true)}
                onPointerUp={() => setBtnPressed('settingsBtn', false)}
                onPointerLeave={() => setBtnPressed('settingsBtn', false)}
                onPointerCancel={() => setBtnPressed('settingsBtn', false)}
                onClick={onOpenSettings}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center cursor-pointer transition-all duration-75 ${
                  active
                    ? 'bg-[#22b8cf]/85 border-2 border-cyan-200 text-white shadow-[0_0_18px_rgba(34,211,238,0.85)] ring-4 ring-cyan-300/35'
                    : 'bg-[#343b46]/90 hover:bg-[#434c5a] border-white/25 text-white'
                }`}
                title="Settings"
                aria-label="Settings"
              >
                {renderHudIcon('settingsBtn', active)}
              </button>
            );
          })()}
        </div>
      )}

      {/* Eliminated / Respawn Overlay */}
      {!hud.alive && !matchEnded && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="bg-[#0b0f16]/90 border border-rose-500/40 rounded-md px-6 py-4 text-center">
            <div className="font-display text-xl font-bold text-rose-400">Eliminated</div>
            <div className="text-sm text-slate-300 mt-1 font-mono-tabular">
              Deploying in {Math.max(1, hud.respawnSeconds)}s
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Center CIVIL WAR HUD Bar */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-auto">
        {hud.isReloading ? (
          <div className="flex items-center gap-2 text-xs font-mono-tabular text-amber-300">
            <span>RELOADING</span>
            <div className="w-24 h-1.5 bg-slate-800 rounded overflow-hidden">
              <div className="h-full bg-amber-400" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
            </div>
          </div>
        ) : (
          <div
            className={`text-base font-mono-tabular font-semibold drop-shadow ${
              !spec.isMelee && hud.ammoInMag === 0 && hud.ammoReserve === 0
                ? 'text-rose-400'
                : 'text-white'
            }`}
          >
            {spec.isMelee
              ? 'MELEE'
              : hud.ammoInMag === 0 && hud.ammoReserve === 0
                ? '00 / 0 · EMPTY'
                : `${String(hud.ammoInMag).padStart(2, '0')} / ${hud.ammoReserve}`}
          </div>
        )}

        <div className="flex items-center gap-2">
          <div className="w-40 h-2 bg-black/60 rounded-full overflow-hidden border border-white/15">
            <div
              className={`h-full transition-all duration-100 ${hud.health > 35 ? 'bg-[#2de346]' : 'bg-rose-500'}`}
              style={{ width: `${Math.max(0, Math.min(100, hud.health))}%` }}
            />
          </div>
          <span className="text-xs font-mono-tabular text-white">{hud.health}</span>
        </div>

        <div className="flex items-center gap-2 mt-0.5">
          <button
            type="button"
            onClick={() => onSwitchSlot('primary')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold min-w-[84px] text-center border cursor-pointer transition-all duration-75 ${
              hud.activeSlot === 'primary'
                ? 'bg-[#1c4b57] border-[#2ba6b4] text-cyan-200'
                : 'bg-[#16191f]/90 border-white/15 text-slate-300'
            } ${isBtnActive('swap') && hud.activeSlot === 'primary' ? 'ring-2 ring-cyan-300 scale-95' : ''}`}
          >
            {WEAPONS[loadout.primary].shortName}
          </button>
          <button
            type="button"
            onClick={() => onSwitchSlot('secondary')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold min-w-[96px] text-center border cursor-pointer transition-all duration-75 ${
              hud.activeSlot === 'secondary'
                ? 'bg-[#1c4b57] border-[#2ba6b4] text-cyan-200'
                : 'bg-[#16191f]/90 border-white/15 text-slate-300'
            } ${isBtnActive('swap') && hud.activeSlot === 'secondary' ? 'ring-2 ring-cyan-300 scale-95' : ''}`}
          >
            {WEAPONS[loadout.secondary].shortName}
          </button>
          {onOpenArmory && !matchEnded && (
            <button
              type="button"
              onClick={onOpenArmory}
              disabled={!hud.canSwitchWeapon}
              title={
                hud.canSwitchWeapon
                  ? `Switch Weapon (${hud.weaponSwitchSecondsLeft.toFixed(1)}s left after spawn) [G]`
                  : 'Weapon switch locked (available for 5s after respawning)'
              }
              aria-label="Change Weapon"
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
                hud.canSwitchWeapon
                  ? 'bg-[#242c38]/90 hover:bg-[#313d4f] border-amber-400/65 text-amber-200 cursor-pointer'
                  : 'bg-[#16191f]/75 border-white/10 text-slate-500 cursor-not-allowed'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M4 7h12l3 3v3h-3l-2 4h-3l1-4H7l-3 2V7z" />
              </svg>
              <span>
                {hud.canSwitchWeapon
                  ? `GUNS ${hud.weaponSwitchSecondsLeft.toFixed(1)}s`
                  : 'GUNS LOCKED'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Customizable On-Screen Touch Controls (All Circular with Pressed Indicators) */}
      {s.showTouchControls && !matchEnded && (
        <div className="absolute inset-0 pointer-events-none">
          {/* Virtual Joystick with Live Thumb Puck Tracking */}
          {(() => {
            const joyPx = Math.round((HUD_BASE_PX.joystick * layout.joystick.size) / 100);
            const joyActive = isBtnActive('joystick');
            const maxShift = Math.max(12, joyPx * 0.24);
            const puckPx = Math.round(joyPx * 0.36);
            const vecX = hud.moveStickVec?.x || 0;
            const vecY = hud.moveStickVec?.y || 0;

            return (
              <div
                ref={joyRef}
                style={{
                  left: `${layout.joystick.x}%`,
                  top: `${layout.joystick.y}%`,
                  width: `${joyPx}px`,
                  height: `${joyPx}px`,
                  opacity: layout.joystick.opacity / 100,
                  transform: 'translate(-50%, -50%)',
                }}
                onPointerDown={(e) => {
                  joyPointerId.current = e.pointerId;
                  joyOrigin.current = { x: e.clientX, y: e.clientY };
                  setBtnPressed('joystick', true);
                  updateJoystickFromEvent(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (joyPointerId.current === e.pointerId) updateJoystickFromEvent(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (joyPointerId.current === e.pointerId) {
                    joyPointerId.current = null;
                    joyOrigin.current = null;
                    setBtnPressed('joystick', false);
                    onTouchMove(0, 0);
                  }
                }}
                onPointerCancel={() => {
                  joyPointerId.current = null;
                  joyOrigin.current = null;
                  setBtnPressed('joystick', false);
                  onTouchMove(0, 0);
                }}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center touch-none transition-colors duration-75 ${
                  joyActive
                    ? 'bg-[#2ba6b4]/35 border-2 border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.65)]'
                    : 'bg-[#5c6068]/75 border-white/40'
                }`}
              >
                <div
                  style={{
                    width: `${puckPx}px`,
                    height: `${puckPx}px`,
                    transform: `translate(${(vecX * maxShift).toFixed(1)}px, ${(vecY * maxShift).toFixed(1)}px)`,
                  }}
                  className={`rounded-full transition-transform duration-75 ${
                    joyActive
                      ? 'bg-cyan-300 shadow-[0_0_14px_rgba(103,232,249,0.9)]'
                      : 'bg-slate-200/70'
                  }`}
                />
              </div>
            );
          })()}

          {/* Editable Left Hipfire Button (Dedicated Hipfire) */}
          {showLeftFireBtn && (() => {
            const cfg = layout.leftFire;
            const px = Math.round((HUD_BASE_PX.leftFire * cfg.size) / 100);
            const active = isBtnActive('leftFire');
            const fireLeft = onTouchLeftFire ?? onTouchFire;
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: cfg.opacity / 100,
                  transform: `translate(-50%, -50%) scale(${active ? 0.88 : 1})`,
                }}
                onPointerDown={() => {
                  setBtnPressed('leftFire', true);
                  fireLeft(true);
                }}
                onPointerUp={() => {
                  setBtnPressed('leftFire', false);
                  fireLeft(false);
                }}
                onPointerLeave={() => {
                  if (localPressed.leftFire) {
                    setBtnPressed('leftFire', false);
                    fireLeft(false);
                  }
                }}
                onPointerCancel={() => {
                  setBtnPressed('leftFire', false);
                  fireLeft(false);
                }}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center touch-none transition-all duration-75 ${
                  active
                    ? 'bg-amber-500/85 border-2 border-amber-200 shadow-[0_0_22px_rgba(245,158,11,0.9)] ring-4 ring-amber-300/40'
                    : 'bg-[#5c6068]/75 border-white/40'
                }`}
                title="Left Hipfire"
                aria-label="Left Hipfire"
              >
                {renderHudIcon('leftFire', active)}
              </button>
            );
          })()}

          {/* Right Fire (supports Fixed vs Floating R-Fire, Independent Drag Rotation, and Shotgun Release/Hold) */}
          {(() => {
            const cfg = layout.fire;
            const px = Math.round((HUD_BASE_PX.fire * cfg.size) / 100);
            const active = isBtnActive('fire');
            const shiftX = s.fixedRightFireBtn ? 0 : rightFireOffset.x;
            const shiftY = s.fixedRightFireBtn ? 0 : rightFireOffset.y;
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: cfg.opacity / 100,
                  transform: `translate(calc(-50% + ${shiftX}px), calc(-50% + ${shiftY}px)) scale(${active ? 0.88 : 1})`,
                }}
                onPointerDown={(e) => {
                  fireDragLast.current = { x: e.clientX, y: e.clientY };
                  rightFireStart.current = { x: e.clientX, y: e.clientY };
                  setRightFireOffset({ x: 0, y: 0 });
                  setBtnPressed('fire', true);
                  if (!isReleaseShotgun) {
                    onTouchFire(true);
                  }
                }}
                onPointerMove={(e) => {
                  if (s.rightFireRotation && fireDragLast.current) {
                    const dx = e.clientX - fireDragLast.current.x;
                    const dy = e.clientY - fireDragLast.current.y;
                    fireDragLast.current = { x: e.clientX, y: e.clientY };
                    onTouchLookDelta(dx, dy);
                  }
                  if (!s.fixedRightFireBtn && rightFireStart.current) {
                    const rawX = e.clientX - rightFireStart.current.x;
                    const rawY = e.clientY - rightFireStart.current.y;
                    setRightFireOffset({
                      x: Math.max(-28, Math.min(28, rawX)),
                      y: Math.max(-28, Math.min(28, rawY)),
                    });
                  }
                }}
                onPointerUp={() => {
                  fireDragLast.current = null;
                  rightFireStart.current = null;
                  setRightFireOffset({ x: 0, y: 0 });
                  setBtnPressed('fire', false);
                  if (isReleaseShotgun) {
                    onTouchFire(true);
                    if (releaseShotTimer.current !== null) window.clearTimeout(releaseShotTimer.current);
                    releaseShotTimer.current = window.setTimeout(() => {
                      onTouchFire(false);
                    }, 65);
                  } else {
                    onTouchFire(false);
                  }
                }}
                onPointerCancel={() => {
                  fireDragLast.current = null;
                  rightFireStart.current = null;
                  setRightFireOffset({ x: 0, y: 0 });
                  setBtnPressed('fire', false);
                  onTouchFire(false);
                }}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center touch-none transition-all duration-75 ${
                  active
                    ? 'bg-amber-500/85 border-2 border-amber-200 shadow-[0_0_24px_rgba(245,158,11,0.95)] ring-4 ring-amber-300/40'
                    : 'bg-[#5c6068]/75 border-white/40'
                }`}
              >
                {renderHudIcon('fire', active)}
              </button>
            );
          })()}

          {/* ADS (supports optional drag-to-rotate while aiming) */}
          {(() => {
            const cfg = layout.ads;
            const px = Math.round((HUD_BASE_PX.ads * cfg.size) / 100);
            const active = isBtnActive('ads');
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: cfg.opacity / 100,
                  transform: `translate(-50%, -50%) scale(${localPressed.ads ? 0.9 : 1})`,
                }}
                onPointerDown={(e) => {
                  adsDragLast.current = { x: e.clientX, y: e.clientY };
                  setBtnPressed('ads', true);
                  onTouchAds(true);
                }}
                onPointerMove={(e) => {
                  if (s.adsBtnRotation && adsDragLast.current) {
                    const dx = e.clientX - adsDragLast.current.x;
                    const dy = e.clientY - adsDragLast.current.y;
                    adsDragLast.current = { x: e.clientX, y: e.clientY };
                    onTouchLookDelta(dx, dy);
                  }
                }}
                onPointerUp={() => {
                  adsDragLast.current = null;
                  setBtnPressed('ads', false);
                  onTouchAds(false);
                }}
                onPointerCancel={() => {
                  adsDragLast.current = null;
                  setBtnPressed('ads', false);
                  onTouchAds(false);
                }}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center touch-none transition-all duration-75 ${
                  active
                    ? 'bg-[#22b8cf]/80 border-2 border-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.85)] ring-4 ring-cyan-300/35'
                    : 'bg-[#5c6068]/75 border-white/40'
                }`}
              >
                {renderHudIcon('ads', active)}
              </button>
            );
          })()}

          {/* Manual Climb / Mantle Button (Always shown when separate; pops up on ledge reach when combined) */}
          {(!s.jumpClimbCombined || hud.canClimb || hud.isClimbing) && (() => {
            const cfg = layout.climb;
            const px = Math.round((HUD_BASE_PX.climb * cfg.size) / 100);
            const pressed = isBtnActive('climb');
            const ready = hud.canClimb;
            return (
              <button
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: cfg.opacity / 100,
                  transform: `translate(-50%, -50%) scale(${localPressed.climb || hud.isClimbing ? 0.9 : 1})`,
                }}
                onPointerDown={() => {
                  setBtnPressed('climb', true);
                  onTouchClimb();
                }}
                onPointerUp={() => setBtnPressed('climb', false)}
                onPointerLeave={() => setBtnPressed('climb', false)}
                onPointerCancel={() => setBtnPressed('climb', false)}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center touch-none transition-all duration-75 ${
                  pressed
                    ? 'bg-cyan-500/85 border-2 border-white shadow-[0_0_22px_rgba(34,211,238,0.95)] ring-4 ring-cyan-300/45'
                    : ready
                      ? 'bg-emerald-600/80 border-2 border-emerald-300 shadow-[0_0_18px_rgba(52,211,153,0.85)]'
                      : 'bg-[#5c6068]/55 border-white/30'
                }`}
                title="Climb Ledge (V)"
                aria-label="Climb Ledge"
              >
                {renderHudIcon('climb', pressed || ready)}
                {ready && (
                  <span className="pointer-events-none absolute -bottom-3.5 px-1 rounded bg-emerald-950/90 border border-emerald-300/60 text-[8px] font-bold tracking-wider text-emerald-200">
                    CLIMB
                  </span>
                )}
              </button>
            );
          })()}

          {/* Slide / Crouch / Prone / Jump / Reload / Swap (All Circular with Press Indicators) */}
          {(
            [
              ['slide', onTouchSlideOrCrouch],
              ['crouch', onTouchSlideOrCrouch],
              ['prone', onTouchProne],
              ['jump', onTouchJump],
              ['reload', onReload],
              ['swap', () => onSwitchSlot(hud.activeSlot === 'primary' ? 'secondary' : 'primary')],
            ] as const
          ).map(([key, handler]) => {
            const cfg = layout[key];
            const px = Math.round((HUD_BASE_PX[key] * cfg.size) / 100);
            const active = isBtnActive(key);
            const showClimbTagOnJump = key === 'jump' && s.jumpClimbCombined && hud.canClimb;

            return (
              <button
                key={key}
                type="button"
                style={{
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  width: `${px}px`,
                  height: `${px}px`,
                  opacity: cfg.opacity / 100,
                  transform: `translate(-50%, -50%) scale(${localPressed[key] ? 0.9 : 1})`,
                }}
                onPointerDown={() => {
                  setBtnPressed(key, true);
                  handler();
                }}
                onPointerUp={() => setBtnPressed(key, false)}
                onPointerLeave={() => setBtnPressed(key, false)}
                onPointerCancel={() => setBtnPressed(key, false)}
                className={`pointer-events-auto absolute rounded-full border flex items-center justify-center touch-none transition-all duration-75 ${
                  active
                    ? 'bg-[#22b8cf]/80 border-2 border-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.85)] ring-4 ring-cyan-300/35'
                    : showClimbTagOnJump
                      ? 'bg-emerald-600/75 border-2 border-emerald-300 shadow-[0_0_16px_rgba(52,211,153,0.75)]'
                      : 'bg-[#5c6068]/75 border-white/40'
                }`}
              >
                {renderHudIcon(key, active || showClimbTagOnJump)}
                {showClimbTagOnJump && (
                  <span className="pointer-events-none absolute -bottom-3.5 px-1 rounded bg-emerald-950/90 border border-emerald-300/60 text-[8px] font-bold tracking-wider text-emerald-200">
                    CLIMB
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* In-Game Weapon & Skin Swap Armory Modal */}
      {showArmory && !matchEnded && onChangeWeaponInMatch && (
        <div className="absolute inset-0 z-30 bg-black/70 flex items-center justify-center pointer-events-auto p-4">
          <div className="bg-[#0d121b] border border-sky-400/50 rounded-xl w-full max-w-2xl p-5 flex flex-col gap-3.5 shadow-2xl max-h-[90vh]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h2 className="font-display text-lg font-bold tracking-wider text-white">CHANGE WEAPON</h2>
                <p className="text-xs text-amber-300 mt-0.5 font-mono-tabular">
                  {hud.canSwitchWeapon
                    ? `Spawn switch window: ${hud.weaponSwitchSecondsLeft.toFixed(1)}s remaining`
                    : 'Switch window expired — respawn to change weapons'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onCloseArmory?.();
                  if (!s.showTouchControls) onResumeClick();
                }}
                className="w-8 h-8 rounded-lg bg-[#232a36] hover:bg-[#313b4c] text-white text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Category Tabs */}
            <div className="flex items-center gap-2">
              {ARMORY_CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    setArmoryCat(cat.key);
                    if (!cat.weapons.includes(armoryWeaponId)) {
                      setArmoryWeaponId(cat.weapons[0]);
                    }
                  }}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    armoryCat === cat.key
                      ? 'bg-[#1c4b57] border-sky-400 text-white'
                      : 'bg-[#18202c] border-white/10 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Weapon Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 overflow-y-auto pr-1 max-h-52">
              {(ARMORY_CATEGORIES.find((c) => c.key === armoryCat)?.weapons || []).map((wid) => {
                const wSpec = WEAPONS[wid];
                const isSelected = armoryWeaponId === wid;
                const isEquipped = wid === loadout.primary || wid === loadout.secondary;
                return (
                  <button
                    key={wid}
                    type="button"
                    onClick={() => setArmoryWeaponId(wid)}
                    className={`p-2.5 rounded-lg text-left border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#1a3344] border-2 border-sky-400 text-white'
                        : 'bg-[#151c27] border-white/10 text-slate-200 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold truncate">{wSpec.name}</span>
                      {isEquipped && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-[9px] font-bold text-cyan-200 shrink-0">
                          EQ
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono-tabular text-slate-400 mt-1">
                      DMG {wSpec.pellets ? `${wSpec.damageBody}x${wSpec.pellets}` : wSpec.damageBody} · ADS{' '}
                      {wSpec.adsTimeMs}ms · MAG {wSpec.magSize}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Skin Selector for Chosen Weapon */}
            {(() => {
              const selSpec = WEAPONS[armoryWeaponId];
              const skinsForWep = weaponSkins.filter((ws) => ws.weaponId === armoryWeaponId);
              const activeSkinId = armorySkinMap[armoryWeaponId] || 'default';
              return (
                <div className="bg-[#131923] border border-white/10 rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">{selSpec.name} — Skin</span>
                    <span className="text-[11px] font-mono-tabular text-cyan-300">
                      {selSpec.category} · MOB {Math.round(selSpec.mobilityMultiplier * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => setArmorySkinMap((prev) => ({ ...prev, [armoryWeaponId]: 'default' }))}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 border cursor-pointer ${
                        activeSkinId === 'default'
                          ? 'bg-[#2a3b47] border-sky-400 text-white'
                          : 'bg-[#1f2633] border-white/15 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      Default
                    </button>
                    {skinsForWep.map((ws) => (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => setArmorySkinMap((prev) => ({ ...prev, [armoryWeaponId]: ws.id }))}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 border flex items-center gap-1.5 cursor-pointer ${
                          activeSkinId === ws.id
                            ? 'bg-[#2a3b47] border-sky-400 text-white'
                            : 'bg-[#1f2633] border-white/15 text-slate-300 hover:border-white/30'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/40"
                          style={{ backgroundColor: ws.accentColor }}
                        />
                        <span>{ws.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  onCloseArmory?.();
                  if (!s.showTouchControls) onResumeClick();
                }}
                className="px-4 py-2 rounded-lg bg-[#252c38] hover:bg-[#323b4b] text-slate-200 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!hud.canSwitchWeapon}
                onClick={() => {
                  if (!hud.canSwitchWeapon) return;
                  const chosenSpec = WEAPONS[armoryWeaponId];
                  const targetSlot: 'primary' | 'secondary' = chosenSpec.slot === 'secondary' ? 'secondary' : 'primary';
                  const nextLoadout: LoadoutConfig =
                    targetSlot === 'secondary'
                      ? { ...loadout, secondary: armoryWeaponId as MeleeWeaponId }
                      : { ...loadout, primary: armoryWeaponId as GunWeaponId };
                  onChangeWeaponInMatch(nextLoadout, targetSlot, armorySkinMap);
                  onCloseArmory?.();
                  if (!s.showTouchControls) onResumeClick();
                }}
                className={`px-5 py-2 rounded-lg font-display text-xs font-bold tracking-wider border ${
                  hud.canSwitchWeapon
                    ? 'bg-[#167441] hover:bg-[#1b8a4e] border-emerald-400/45 text-white cursor-pointer'
                    : 'bg-slate-800 border-white/10 text-slate-500 cursor-not-allowed'
                }`}
              >
                {hud.canSwitchWeapon ? 'EQUIP & DEPLOY' : 'WINDOW EXPIRED'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click-to-Lock / Pause Overlay for Desktop */}
      {!s.showTouchControls && !hud.pointerLocked && !matchEnded && !tabHeld && !showArmory && (
        <div className="absolute inset-0 bg-black/55 flex items-center justify-center pointer-events-auto">
          <div className="bg-[#0d121b] border border-white/15 rounded-xl p-6 max-w-md w-full mx-4 text-center">
            <h2 className="font-display text-2xl font-bold text-white">CIVIL WAR</h2>
            <p className="text-xs text-slate-300 mt-1">
              Click below to lock cursor and deploy. Press Esc anytime to pause.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-300 text-left bg-[#131a26] p-3 rounded-lg border border-white/10">
              <div>WASD · Move</div>
              <div>Shift (x2) · Sprint / Tac</div>
              <div>C / Ctrl · Slide & Crouch</div>
              <div>Space / V · Jump & Climb Ledge</div>
              <div>Left Click · Fire / Swing</div>
              <div>Right Click / E · ADS Scope</div>
              <div>Z · Prone Dropshot</div>
              <div>R / Q / F / G · Reload / Swap / Inspect / Guns</div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onResumeClick}
                className="px-5 py-2.5 bg-[#167441] hover:bg-[#1b8a4e] text-white font-semibold text-xs tracking-wider rounded-lg cursor-pointer"
              >
                DEPLOY
              </button>
              {onOpenArmory && (
                <button
                  type="button"
                  disabled={!hud.canSwitchWeapon}
                  onClick={onOpenArmory}
                  className={`px-4 py-2.5 text-xs font-semibold rounded-lg border ${
                    hud.canSwitchWeapon
                      ? 'bg-[#1c4b57] hover:bg-[#225d6c] text-cyan-100 border-cyan-400/40 cursor-pointer'
                      : 'bg-[#1a202c] text-slate-500 border-white/10 cursor-not-allowed'
                  }`}
                >
                  {hud.canSwitchWeapon
                    ? `Change Weapons (${hud.weaponSwitchSecondsLeft.toFixed(1)}s)`
                    : 'Weapons Locked (Respawn)'}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-4 py-2.5 bg-[#2a313d] hover:bg-[#37404f] text-white text-xs rounded-lg border border-white/15 cursor-pointer"
              >
                Settings
              </button>
              <button
                type="button"
                onClick={onLeaveMatch}
                className="px-4 py-2.5 bg-[#8b2626] hover:bg-[#a12d2d] text-white text-xs rounded-lg cursor-pointer"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab Scoreboard & Post-Match Summary */}
      {showScoreboard && match && (
        <div className="absolute inset-0 bg-black/70 flex items-center justify-center pointer-events-auto p-4">
          <div className="bg-[#0d121b] border border-white/15 rounded-xl w-full max-w-3xl p-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  {matchEnded
                    ? match.winnerTeam === 'draw'
                      ? 'Match Draw'
                      : match.winnerTeam === hud.localTeam
                        ? 'VICTORY'
                        : 'DEFEAT'
                    : match.roomName}
                </h2>
                <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                  <span>Team Deathmatch</span>
                  <span>·</span>
                  <span>Target {match.scoreLimit} Eliminations</span>
                </div>
              </div>
              <div className="flex items-center gap-4 font-mono-tabular text-2xl font-bold">
                <span className="text-sky-400">{match.blueScore}</span>
                <span className="text-slate-600">:</span>
                <span className="text-rose-400">{match.redScore}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="text-xs text-slate-400 border-b border-white/10">
                    <th className="py-2 font-medium">Operator</th>
                    <th className="py-2 font-medium">Team</th>
                    <th className="py-2 font-medium text-right">Kills</th>
                    <th className="py-2 font-medium text-right">Deaths</th>
                    <th className="py-2 font-medium text-right">Assists</th>
                    <th className="py-2 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono-tabular">
                  {sortedPlayers.map((p) => {
                    const isSelf = p.id === hud.localPlayerId;
                    return (
                      <tr key={p.id} className={isSelf ? 'bg-cyan-500/10 text-cyan-200' : 'text-slate-200'}>
                        <td className="py-2 font-sans font-medium">
                          {p.name} {isSelf && <span className="text-xs text-cyan-400">(You)</span>}
                        </td>
                        <td className="py-2 font-sans text-xs">
                          <span className={p.team === 'blue' ? 'text-sky-400' : 'text-rose-400'}>
                            {p.team === 'blue' ? 'Spec Ops' : 'Guerilla'}
                          </span>
                        </td>
                        <td className="py-2 text-right">{p.kills}</td>
                        <td className="py-2 text-right">{p.deaths}</td>
                        <td className="py-2 text-right">{p.assists}</td>
                        <td className="py-2 text-right font-semibold">{p.score}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {matchEnded && (
              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onLeaveMatch}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm rounded-lg border border-white/10 cursor-pointer"
                >
                  Return
                </button>
                <button
                  type="button"
                  onClick={onRestartMatch}
                  className="px-5 py-2 bg-[#167441] hover:bg-[#1b8a4e] text-white font-semibold text-sm rounded-lg cursor-pointer"
                >
                  Play Again
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
