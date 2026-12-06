import { useRef, useState } from 'react';
import { HudControlKey, HudLayoutConfig, LoadoutConfig } from '../game/types';
import { DEFAULT_HUD_LAYOUT, WEAPONS } from '../game/weapons';

interface ControlsCustomizerProps {
  layout: HudLayoutConfig;
  loadout: LoadoutConfig;
  onSave: (next: HudLayoutConfig) => void;
  onCancel: () => void;
  onOpenSettings?: () => void;
}

const HUD_CONTROL_ORDER: HudControlKey[] = [
  'fire',
  'leftFire',
  'ads',
  'jump',
  'climb',
  'slide',
  'crouch',
  'prone',
  'reload',
  'swap',
  'joystick',
  'autoSprint',
  'inspect',
  'settingsBtn',
  'exitBtn',
];

export const HUD_BASE_PX: Record<HudControlKey, number> = {
  joystick: 112,
  fire: 88,
  leftFire: 64,
  ads: 62,
  jump: 62,
  climb: 56,
  slide: 62,
  crouch: 50,
  prone: 50,
  reload: 50,
  swap: 50,
  autoSprint: 48,
  inspect: 48,
  settingsBtn: 38,
  exitBtn: 38,
};

const CONTROL_LABELS: Record<HudControlKey, string> = {
  fire: 'FIRE',
  leftFire: 'LEFT FIRE',
  ads: 'ADS',
  jump: 'JUMP',
  climb: 'CLIMB',
  slide: 'SLIDE',
  crouch: 'CROUCH',
  prone: 'PRONE',
  reload: 'RELOAD',
  swap: 'SWAP',
  joystick: 'JOYSTICK',
  autoSprint: 'AUTO-SPRINT',
  inspect: 'INSPECT',
  settingsBtn: 'SETTINGS',
  exitBtn: 'EXIT MATCH',
};

export function renderHudIcon(key: HudControlKey, selected: boolean) {
  const stroke = selected ? '#a5f3fc' : '#f1f5f9';
  const fill = selected ? '#a5f3fc' : '#f1f5f9';

  switch (key) {
    case 'fire':
      return (
        <svg viewBox="0 0 40 40" className="w-8 h-8">
          <path d="M12 28V16c0-2.5 1.5-5 2-6 .5 1 2 3.5 2 6v12h-4z" fill={fill} />
          <path d="M18 28V11c0-3 1.5-5.5 2-7 .5 1.5 2 4 2 7v17h-4z" fill={fill} />
          <path d="M24 28V16c0-2.5 1.5-5 2-6 .5 1 2 3.5 2 6v12h-4z" fill={fill} />
        </svg>
      );
    case 'leftFire':
      return (
        <svg viewBox="0 0 40 40" className="w-7 h-7">
          <path d="M12 28V16c0-2.5 1.5-5 2-6 .5 1 2 3.5 2 6v12h-4z" fill={fill} />
          <path d="M18 28V11c0-3 1.5-5.5 2-7 .5 1.5 2 4 2 7v17h-4z" fill={fill} />
          <path d="M24 28V16c0-2.5 1.5-5 2-6 .5 1 2 3.5 2 6v12h-4z" fill={fill} />
        </svg>
      );
    case 'joystick':
      return (
        <div
          className="w-8 h-8 rounded-full"
          style={{ backgroundColor: selected ? 'rgba(165, 243, 252, 0.7)' : 'rgba(226, 232, 240, 0.65)' }}
        />
      );
    case 'ads':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" stroke={stroke} strokeWidth="2.4">
          <circle cx="18" cy="18" r="9" />
          <circle cx="18" cy="18" r="2" fill={fill} />
          <path d="M18 4v6M18 26v6M4 18h6M26 18h6" strokeLinecap="round" />
        </svg>
      );
    case 'jump':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 17l8-8 8 8" />
          <path d="M10 25l8-8 8 8" />
        </svg>
      );
    case 'climb':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 26h14V16h8" />
          <path d="M13 18l5-8 5 8" />
          <path d="M18 10v10" />
        </svg>
      );
    case 'slide':
      return (
        <svg viewBox="0 0 36 36" className="w-7 h-7" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round">
          <circle cx="24" cy="11" r="2.6" fill={fill} stroke="none" />
          <path d="M22 15l-6 7 6 3M16 22l-7 3M10 13h6M8 17h4" />
        </svg>
      );
    case 'crouch':
      return (
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="10" r="2.5" fill={fill} stroke="none" />
          <path d="M18 14v7h5v6M14 27h10" />
        </svg>
      );
    case 'prone':
      return (
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round">
          <circle cx="10" cy="17" r="2.5" fill={fill} stroke="none" />
          <path d="M14 19h12l3 3M9 24h19" />
        </svg>
      );
    case 'swap':
      return (
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 14h18l-4-4M27 22H9l4 4" />
        </svg>
      );
    case 'reload':
      return (
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M26 16a8 8 0 1 1-2.5-5.8L27 13" />
          <path d="M27 7v6h-6" />
        </svg>
      );
    case 'autoSprint':
      return (
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="21" cy="9" r="2.3" fill={fill} stroke="none" />
          <path d="M13 15l6-2 3 4-4 3-3 7M22 17l5 2M9 24h5" />
          <path d="M18 4l3-2 3 2" />
        </svg>
      );
    case 'inspect':
      return (
        <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 18s4.5-7 12-7 12 7 12 7-4.5 7-12 7-12-7-12-7z" />
          <circle cx="18" cy="18" r="3" fill={fill} />
        </svg>
      );
    case 'settingsBtn':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill={fill}>
          <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.1 7.1 0 0 0-1.63-.94l-.36-2.54a.49.49 0 0 0-.49-.42h-3.84a.49.49 0 0 0-.49.42l-.36 2.54c-.58.23-1.13.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.82 14.52a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.4 1.05.71 1.63.94l.36 2.54c.05.24.25.42.49.42h3.84c.24 0 .44-.18.49-.42l.36-2.54c.58-.23 1.13-.54 1.63-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
        </svg>
      );
    case 'exitBtn':
      return (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      );
  }
}

export function ControlsCustomizer({ layout, loadout, onSave, onCancel }: ControlsCustomizerProps) {
  const [draft, setDraft] = useState<HudLayoutConfig>(() => {
    const merged = structuredClone(DEFAULT_HUD_LAYOUT);
    for (const k of HUD_CONTROL_ORDER) {
      if (layout?.[k]) {
        merged[k] = { ...merged[k], ...layout[k] };
      }
    }
    return merged;
  });
  const [selected, setSelected] = useState<HudControlKey>('fire');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragKeyRef = useRef<HudControlKey | null>(null);

  const activeBtn = draft[selected];

  const cycleSelected = (dir: -1 | 1) => {
    const idx = HUD_CONTROL_ORDER.indexOf(selected);
    const nextIdx = (idx + dir + HUD_CONTROL_ORDER.length) % HUD_CONTROL_ORDER.length;
    setSelected(HUD_CONTROL_ORDER[nextIdx]);
  };

  const updateSelected = (patch: Partial<HudButtonTransformPatch>) => {
    setDraft((prev) => ({
      ...prev,
      [selected]: { ...prev[selected], ...patch },
    }));
  };

  const nudge = (dx: number, dy: number) => {
    setDraft((prev) => ({
      ...prev,
      [selected]: {
        ...prev[selected],
        x: Math.max(3, Math.min(97, Number((prev[selected].x + dx).toFixed(1)))),
        y: Math.max(4, Math.min(95, Number((prev[selected].y + dy).toFixed(1)))),
      },
    }));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const key = dragKeyRef.current;
    const el = containerRef.current;
    if (!key || !el) return;
    const rect = el.getBoundingClientRect();
    const xPct = Math.max(3, Math.min(97, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(4, Math.min(95, ((e.clientY - rect.top) / rect.height) * 100));
    setDraft((prev) => ({
      ...prev,
      [key]: { ...prev[key], x: Number(xPct.toFixed(1)), y: Number(yPct.toFixed(1)) },
    }));
  };

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerUp={() => {
        dragKeyRef.current = null;
      }}
      onPointerCancel={() => {
        dragKeyRef.current = null;
      }}
      className="fixed inset-0 z-40 bg-[#27292f] select-none overflow-hidden touch-none"
    >
      {/* Top FPS */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 text-xs font-mono-tabular text-slate-200">
        FPS: 60 · ALL {HUD_CONTROL_ORDER.length} BUTTONS EDITABLE
      </div>

      {/* Top-left Cancel button (leaves top-right free for Exit & Settings buttons) */}
      <button
        type="button"
        onClick={onCancel}
        className="absolute top-3 left-4 w-10 h-10 rounded-full bg-[#474b54] border border-white/25 text-white flex items-center justify-center hover:bg-[#575c67] cursor-pointer"
        title="Exit without saving"
      >
        ✕
      </button>

      {/* Top-left static reference quick icon */}
      <div className="absolute top-16 left-6 w-14 h-14 rounded-xl bg-[#4f535b]/85 border border-white/30 flex flex-col items-center justify-center text-white opacity-85 pointer-events-none">
        <span className="text-lg font-bold leading-none">↑</span>
        <span className="text-[10px] mt-1 font-mono-tabular">2/2</span>
      </div>

      {/* Draggable HUD Buttons */}
      {HUD_CONTROL_ORDER.map((key) => {
        const cfg = draft[key];
        const isSel = selected === key;
        const basePx = HUD_BASE_PX[key];
        const px = Math.round((basePx * cfg.size) / 100);

        return (
          <button
            key={key}
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              setSelected(key);
              dragKeyRef.current = key;
            }}
            style={{
              left: `${cfg.x}%`,
              top: `${cfg.y}%`,
              width: `${px}px`,
              height: `${px}px`,
              opacity: cfg.opacity / 100,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute rounded-full flex items-center justify-center cursor-move transition-colors ${
              isSel
                ? 'bg-[#2ba6b4]/60 border-2 border-[#3dd1e0] shadow-[0_0_16px_rgba(61,209,224,0.6)] z-20'
                : key === 'exitBtn'
                  ? 'bg-[#8b2626]/80 border border-white/40 hover:border-white/75 z-10'
                  : 'bg-[#5c6068]/75 border border-white/40 hover:border-white/75 z-10'
            }`}
          >
            {renderHudIcon(key, isSel)}
            {isSel && (
              <span className="pointer-events-none absolute -bottom-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0d121b]/95 border border-cyan-400/50 text-[9px] font-bold tracking-wider text-cyan-200 whitespace-nowrap">
                {CONTROL_LABELS[key]}
              </span>
            )}
          </button>
        );
      })}

      {/* Center Floating Panel: CONTROLS: <KEY> */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] bg-[#12161e] border border-white/20 rounded-xl overflow-hidden shadow-2xl z-30">
        <div className="bg-[#1b2e3b] px-3 py-2 text-xs font-semibold tracking-wider text-white border-b border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => cycleSelected(-1)}
            className="w-6 h-6 rounded bg-black/30 hover:bg-black/50 text-cyan-200 flex items-center justify-center cursor-pointer"
            title="Previous Control"
          >
            ◀
          </button>
          <span className="truncate">
            CONTROLS: {CONTROL_LABELS[selected]}
          </span>
          <button
            type="button"
            onClick={() => cycleSelected(1)}
            className="w-6 h-6 rounded bg-black/30 hover:bg-black/50 text-cyan-200 flex items-center justify-center cursor-pointer"
            title="Next Control"
          >
            ▶
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          <div>
            <div className="flex justify-between text-xs text-slate-200 mb-1">
              <span>Size</span>
              <span className="font-mono-tabular">{activeBtn.size}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={150}
              value={activeBtn.size}
              onChange={(e) => updateSelected({ size: Number(e.target.value) })}
              className="w-full accent-[#2ba6b4] cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-slate-200 mb-1">
              <span>Opacity</span>
              <span className="font-mono-tabular">{activeBtn.opacity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={activeBtn.opacity}
              onChange={(e) => updateSelected({ opacity: Number(e.target.value) })}
              className="w-full accent-[#2ba6b4] cursor-pointer"
            />
          </div>

          {/* D-pad + Reset / Done */}
          <div className="grid grid-cols-12 gap-3 items-center pt-1">
            <div className="col-span-6 grid grid-cols-3 gap-1 place-items-center">
              <div />
              <button
                type="button"
                onClick={() => nudge(0, -1.5)}
                className="w-8 h-8 rounded-md bg-[#2a313d] hover:bg-[#384150] text-white text-xs cursor-pointer"
              >
                ▲
              </button>
              <div />
              <button
                type="button"
                onClick={() => nudge(-1.5, 0)}
                className="w-8 h-8 rounded-md bg-[#2a313d] hover:bg-[#384150] text-white text-xs cursor-pointer"
              >
                ◄
              </button>
              <div className="w-6 h-6" />
              <button
                type="button"
                onClick={() => nudge(1.5, 0)}
                className="w-8 h-8 rounded-md bg-[#2a313d] hover:bg-[#384150] text-white text-xs cursor-pointer"
              >
                ►
              </button>
              <div />
              <button
                type="button"
                onClick={() => nudge(0, 1.5)}
                className="w-8 h-8 rounded-md bg-[#2a313d] hover:bg-[#384150] text-white text-xs cursor-pointer"
              >
                ▼
              </button>
              <div />
            </div>

            <div className="col-span-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setDraft(structuredClone(DEFAULT_HUD_LAYOUT))}
                className="w-full py-2 rounded-lg bg-[#2a313d] hover:bg-[#37404f] text-white text-xs font-medium cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => onSave(draft)}
                className="w-full py-2 rounded-lg bg-[#229fb0] hover:bg-[#2bb4c7] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Preview Bar matching screenshot */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-none">
        <div className="text-base font-mono-tabular font-semibold text-white">
          0{WEAPONS[loadout.primary].magSize} / {WEAPONS[loadout.primary].reserveMax}
        </div>
        <div className="flex items-center gap-2">
          <div className="w-40 h-2 bg-black/50 rounded-full overflow-hidden">
            <div className="h-full w-full bg-[#2de346]" />
          </div>
          <span className="text-[11px] font-mono-tabular text-white">100</span>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <div className="px-4 py-1.5 rounded-lg bg-[#1c4b57] border border-[#2ba6b4]/50 text-xs font-semibold text-cyan-200 min-w-[78px] text-center">
            {WEAPONS[loadout.primary].shortName}
          </div>
          <div className="px-4 py-1.5 rounded-lg bg-[#16191f] border border-white/15 text-xs font-medium text-slate-200 min-w-[96px] text-center">
            {WEAPONS[loadout.secondary].shortName}
          </div>
        </div>
      </div>
    </div>
  );
}

interface HudButtonTransformPatch {
  x?: number;
  y?: number;
  size?: number;
  opacity?: number;
}
