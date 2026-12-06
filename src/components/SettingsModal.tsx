import { useState } from 'react';
import {
  AdsModeOption,
  FrameRateCap,
  GraphicsQuality,
  RotationMode,
  ScopeSensitivitySet,
  SensitivityPreset,
  UserSettings,
  WeaponClassFireBehavior,
} from '../game/types';
import { DEFAULT_HUD_LAYOUT, normalizeSettings, SENSITIVITY_PRESETS } from '../game/weapons';

interface SettingsModalProps {
  settings: UserSettings;
  isFullscreen: boolean;
  inMatch?: boolean;
  onToggleFullscreen: () => void;
  onChange: (next: UserSettings) => void;
  onOpenControlsCustomizer: () => void;
  onClose: () => void;
  onLeaveMatch?: () => void;
  onLogout: () => void;
}

type SettingsTab = 'Controls' | 'Sensitivity' | 'Audio & Graphics';
type ControlsSubTab = 'Basic' | 'Firing & Weapons' | 'Movement' | 'View & Cues' | 'HUD Layout';
type SensitivitySubTab = 'Presets & Rotation' | 'Camera' | 'Firing' | 'Gyroscope';
type AudioGraphicsSubTab = 'Graphics' | 'Audio';

const SCOPE_TIERS: Array<{ key: keyof ScopeSensitivitySet; label: string }> = [
  { key: 'standard', label: 'Standard Sensitivity' },
  { key: 'ads', label: 'ADS Sensitivity' },
  { key: 'tactical', label: 'Red Dot / Holo' },
  { key: 'tacScope', label: 'Tactical Scope' },
  { key: 'sniper', label: 'Sniper Scope' },
  { key: 'scope3x', label: '3x Tactical Scope' },
  { key: 'scope4x', label: '4x Tactical Scope' },
  { key: 'scope6x', label: '6x Tactical Scope' },
  { key: 'scope8x', label: '8x Tactical Scope' },
];

const WEAPON_CLASS_ROWS: Array<{
  key: keyof UserSettings['weaponClassModes'];
  label: string;
}> = [
  { key: 'ar', label: 'Assault Rifles' },
  { key: 'smg', label: 'SMGs' },
  { key: 'shotgun', label: 'Shotguns' },
  { key: 'lmg', label: 'LMGs' },
  { key: 'sniper', label: 'Snipers' },
  { key: 'pistol', label: 'Pistols' },
];

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="w-full flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-lg bg-[#1d232d] border border-white/10 text-sm text-white cursor-pointer hover:border-white/20">
      <div className="min-w-0">
        <div className="text-xs sm:text-sm font-medium text-slate-100">{label}</div>
        {description && <div className="text-[11px] text-slate-400 mt-0.5">{description}</div>}
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 sm:w-5 sm:h-5 accent-[#2ba6b4] rounded cursor-pointer shrink-0"
      />
    </label>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="px-3.5 py-2.5 rounded-lg bg-[#1d232d] border border-white/10 space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-xs text-slate-100">
        <span>{label}</span>
        <span className="font-mono-tabular text-cyan-300 font-semibold">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#2ba6b4] cursor-pointer"
      />
    </div>
  );
}

function SegmentedRow<T extends string>({
  label,
  description,
  value,
  options,
  onChange,
}: {
  label: string;
  description?: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <div className="px-3.5 py-2.5 rounded-lg bg-[#1d232d] border border-white/10 space-y-2">
      <div>
        <div className="text-xs sm:text-sm font-medium text-slate-100">{label}</div>
        {description && <div className="text-[11px] text-slate-400 mt-0.5">{description}</div>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              value === opt.value
                ? 'bg-[#2ba6b4]/30 border-[#2ba6b4] text-white'
                : 'bg-[#29303b] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsModal({
  settings,
  isFullscreen,
  inMatch = false,
  onToggleFullscreen,
  onChange,
  onOpenControlsCustomizer,
  onClose,
  onLeaveMatch,
  onLogout,
}: SettingsModalProps) {
  const s = normalizeSettings(settings);
  const [tab, setTab] = useState<SettingsTab>('Controls');
  const [controlsSub, setControlsSub] = useState<ControlsSubTab>('Basic');
  const [sensSub, setSensSub] = useState<SensitivitySubTab>('Presets & Rotation');
  const [agSub, setAgSub] = useState<AudioGraphicsSubTab>('Graphics');

  const update = (patch: Partial<UserSettings>) => {
    onChange({ ...s, ...patch });
  };

  const applySensPreset = (preset: Exclude<SensitivityPreset, 'custom'>) => {
    const table = SENSITIVITY_PRESETS[preset];
    update({
      sensitivityPreset: preset,
      cameraSensitivity: table.cameraSens.standard,
      gyroSensitivity: table.gyroCameraSens.standard,
      cameraSens: { ...table.cameraSens },
      firingSens: { ...table.firingSens },
      gyroCameraSens: { ...table.gyroCameraSens },
      gyroFiringSens: { ...table.gyroFiringSens },
    });
  };

  const updateScopeTable = (
    tableKey: 'cameraSens' | 'firingSens' | 'gyroCameraSens' | 'gyroFiringSens',
    tier: keyof ScopeSensitivitySet,
    value: number,
  ) => {
    const nextTable: ScopeSensitivitySet = { ...s[tableKey], [tier]: value };
    const patch: Partial<UserSettings> = {
      sensitivityPreset: 'custom',
      [tableKey]: nextTable,
    };
    if (tableKey === 'cameraSens' && tier === 'standard') {
      patch.cameraSensitivity = value;
    }
    if (tableKey === 'gyroCameraSens' && tier === 'standard') {
      patch.gyroSensitivity = value;
    }
    update(patch);
  };

  const handleGyroModeChange = (mode: UserSettings['gyroMode']) => {
    const enabled = mode !== 'off';
    if (enabled) {
      const DevOrient = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DevOrient?.requestPermission === 'function') {
        void DevOrient.requestPermission().catch(() => {});
      }
    }
    update({ gyroMode: mode, gyroscope: enabled });
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-3 sm:p-4 select-none">
      <div className="w-full max-w-4xl bg-[#11151d] border border-white/20 rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-[#182936] border-b border-white/15 py-2.5 px-4 flex items-center justify-between">
          <div className="text-xs text-slate-300 font-medium">Multiplayer Configuration</div>
          <div className="font-display text-base font-semibold tracking-wider text-white">SETTINGS</div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-300 hover:text-white px-2 py-1 rounded cursor-pointer"
          >
            Done
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-12 flex-1 min-h-0">
          {/* Left Navigation Column */}
          <div className="col-span-4 sm:col-span-3 border-r border-white/12 p-3 flex flex-col justify-between bg-[#0e131b]">
            <div className="flex flex-col gap-2">
              {(['Controls', 'Sensitivity', 'Audio & Graphics'] as SettingsTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-medium text-left whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    tab === t
                      ? 'bg-[#2ba6b4] text-white'
                      : 'bg-[#272d37] text-slate-200 hover:bg-[#353d4a]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="py-2 px-3 rounded-lg text-xs sm:text-sm font-medium bg-[#2ba6b4] hover:bg-[#33b6c4] text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Close
              </button>
              {inMatch && onLeaveMatch && (
                <button
                  type="button"
                  onClick={onLeaveMatch}
                  className="py-2 px-3 rounded-lg text-xs sm:text-sm font-medium bg-[#b45309] hover:bg-[#c8620c] text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Exit Match
                </button>
              )}
              <button
                type="button"
                onClick={onLogout}
                className="py-2 px-3 rounded-lg text-xs sm:text-sm font-medium bg-[#8b2626] hover:bg-[#a12d2d] text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                Logout
              </button>
            </div>
          </div>

          {/* Right Settings Content Pane */}
          <div className="col-span-8 sm:col-span-9 flex flex-col min-h-0 bg-[#11161f]">
            {/* Sub-tab bar */}
            <div className="px-4 pt-3 pb-2 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto bg-[#0f141d]">
              {tab === 'Controls' &&
                (['Basic', 'Firing & Weapons', 'Movement', 'View & Cues', 'HUD Layout'] as ControlsSubTab[]).map(
                  (sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setControlsSub(sub)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        controlsSub === sub
                          ? 'bg-[#2ba6b4] text-white'
                          : 'bg-[#1e2530] text-slate-300 hover:text-white'
                      }`}
                    >
                      {sub}
                    </button>
                  ),
                )}

              {tab === 'Sensitivity' &&
                (['Presets & Rotation', 'Camera', 'Firing', 'Gyroscope'] as SensitivitySubTab[]).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSensSub(sub)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      sensSub === sub
                        ? 'bg-[#2ba6b4] text-white'
                        : 'bg-[#1e2530] text-slate-300 hover:text-white'
                    }`}
                  >
                    {sub}
                  </button>
                ))}

              {tab === 'Audio & Graphics' &&
                (['Graphics', 'Audio'] as AudioGraphicsSubTab[]).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setAgSub(sub)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      agSub === sub
                        ? 'bg-[#2ba6b4] text-white'
                        : 'bg-[#1e2530] text-slate-300 hover:text-white'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
            </div>

            {/* Scrollable Body */}
            <div className="p-4 space-y-2.5 overflow-y-auto flex-1 min-h-[340px] max-h-[68vh]">
              {/* CONTROLS TAB */}
              {tab === 'Controls' && controlsSub === 'Basic' && (
                <>
                  <SegmentedRow<'simple' | 'advanced'>
                    label="Shooting Mode"
                    description="Simple auto-fires on target lock; Advanced unlocks separate aiming, 1-Tap ADS, and per-weapon class rules"
                    value={s.mpFiringMode}
                    options={[
                      { value: 'simple', label: 'Simple Mode' },
                      { value: 'advanced', label: 'Advanced / Custom' },
                    ]}
                    onChange={(v) => update({ mpFiringMode: v })}
                  />

                  <ToggleRow
                    label="1-Tap ADS Fire"
                    description="Combines aiming down sights and shooting into a single press on the right fire button"
                    checked={s.oneTapAdsFire}
                    onChange={(v) => update({ oneTapAdsFire: v })}
                  />

                  {s.oneTapAdsFire && (
                    <SegmentedRow<'immediate' | 'after_ads'>
                      label="1-Tap ADS Fire Timing"
                      description="Choose whether shots fire immediately as the weapon raises or wait until ADS finishes"
                      value={s.oneTapAdsFireTiming}
                      options={[
                        { value: 'immediate', label: 'Fire While Raising' },
                        { value: 'after_ads', label: 'Fire Once ADS Finishes' },
                      ]}
                      onChange={(v) => update({ oneTapAdsFireTiming: v })}
                    />
                  )}

                  <SegmentedRow<AdsModeOption>
                    label="ADS Behavior"
                    description="Controls whether tapping toggles ADS or holding keeps you scoped until release"
                    value={s.adsMode}
                    options={[
                      { value: 'tap', label: 'Tap to ADS' },
                      { value: 'hold', label: 'Tap and Hold' },
                      { value: 'tap_and_hold', label: 'Tap & Hold Smart' },
                      { value: 'hybrid', label: 'Hybrid' },
                      { value: 'double_tap', label: 'Double Tap' },
                    ]}
                    onChange={(v) => update({ adsMode: v })}
                  />

                  <ToggleRow
                    label="Fixed R-Fire Button"
                    description="Keeps the right fire button locked in place rather than letting it float with touch movement"
                    checked={s.fixedRightFireBtn}
                    onChange={(v) => update({ fixedRightFireBtn: v })}
                  />

                  <SegmentedRow<UserSettings['displayLeftFire']>
                    label="Display Left Fire Button"
                    description="Adds a dedicated hipfire button on the left side of the screen for multi-finger claw setups"
                    value={s.displayLeftFire}
                    options={[
                      { value: 'always', label: 'Always On' },
                      { value: 'ads_only', label: 'While ADS' },
                      { value: 'off', label: 'Off' },
                    ]}
                    onChange={(v) => update({ displayLeftFire: v })}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleRow
                      label="Right Fire Button for Rotation"
                      description="Drag the right fire button to rotate camera while shooting"
                      checked={s.rightFireRotation}
                      onChange={(v) =>
                        update({
                          rightFireRotation: v,
                          firingMode: v ? 'drag_to_rotate' : 'off',
                        })
                      }
                    />
                    <ToggleRow
                      label="ADS Button for Rotation"
                      description="Drag the ADS button to rotate camera while aiming"
                      checked={s.adsBtnRotation}
                      onChange={(v) => update({ adsBtnRotation: v })}
                    />
                  </div>

                  <ToggleRow
                    label="Aim Assist"
                    description="Gently pulls aim toward targets near your crosshair when firing or aiming"
                    checked={s.aimAssist}
                    onChange={(v) => update({ aimAssist: v })}
                  />

                  <ToggleRow
                    label="Fixed Virtual Joystick"
                    description="Keep joystick anchored instead of recentering on initial touch"
                    checked={s.fixedJoystick}
                    onChange={(v) => update({ fixedJoystick: v })}
                  />

                  <ToggleRow
                    label="Mistouch Prevention"
                    description="Ignore unintended look swipes near the outer screen edges"
                    checked={s.mistouchPrevention}
                    onChange={(v) => update({ mistouchPrevention: v })}
                  />

                  <ToggleRow
                    label="Show On-Screen Touch Buttons"
                    description="Enable virtual HUD buttons for touchscreens or testing"
                    checked={s.showTouchControls}
                    onChange={(v) => update({ showTouchControls: v })}
                  />
                </>
              )}

              {tab === 'Controls' && controlsSub === 'Firing & Weapons' && (
                <>
                  <div className="px-3.5 py-3 rounded-lg bg-[#1d232d] border border-white/10 space-y-2.5">
                    <div className="text-xs sm:text-sm font-medium text-slate-100">
                      Per-Weapon Class Firing Mode (Custom / Advanced)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Run 1-Tap ADS for rifles, SMGs, LMGs, snipers, and pistols while keeping Hipfire for shotguns
                    </div>
                    <div className="space-y-2">
                      {WEAPON_CLASS_ROWS.map((row) => {
                        const current = s.weaponClassModes[row.key];
                        return (
                          <div
                            key={row.key}
                            className="flex items-center justify-between gap-3 py-1 border-b border-white/5 last:border-b-0"
                          >
                            <span className="text-xs text-slate-200">{row.label}</span>
                            <div className="flex items-center gap-1">
                              {(['ads', 'hipfire', 'custom'] as WeaponClassFireBehavior[]).map((mode) => (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() =>
                                    update({
                                      weaponClassModes: { ...s.weaponClassModes, [row.key]: mode },
                                    })
                                  }
                                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                                    current === mode
                                      ? 'bg-[#2ba6b4] text-white'
                                      : 'bg-[#29303b] text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {mode === 'ads' ? 'ADS' : mode === 'hipfire' ? 'Hipfire' : 'Custom'}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <SegmentedRow<UserSettings['shotgunHipfireBehavior']>
                    label="Shotgun Hipfire Behavior"
                    description="Control close-range shotgun trigger behavior: tap, release to fire, or continuous hold to fire"
                    value={s.shotgunHipfireBehavior}
                    options={[
                      { value: 'hipfire_button', label: 'Tap to Fire' },
                      { value: 'hold_to_fire', label: 'Hold to Fire (Continuous)' },
                      { value: 'release_to_fire', label: 'Release to Fire' },
                    ]}
                    onChange={(v) => update({ shotgunHipfireBehavior: v })}
                  />

                  <ToggleRow
                    label="Bolt-Action Weapon Pre-Input"
                    description="Queues the next shot while cycling bolt-action rifles; turn off for tighter shot control"
                    checked={s.boltActionPreInput}
                    onChange={(v) => update({ boltActionPreInput: v })}
                  />

                  <ToggleRow
                    label="One-Tap Aim"
                    description="Quick-engage scope alignment immediately on ADS tap"
                    checked={s.oneTapAim}
                    onChange={(v) => update({ oneTapAim: v })}
                  />

                  <ToggleRow
                    label="Sync ADS FOV to Scope Zoom"
                    description="Scales ADS zoom level with your camera Field of View instead of forcing a fixed zoom"
                    checked={s.syncAdsFov}
                    onChange={(v) => update({ syncAdsFov: v })}
                  />

                  <SliderRow
                    label="ADS FOV Curve"
                    value={s.adsFovCurve}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => update({ adsFovCurve: v })}
                  />
                </>
              )}

              {tab === 'Controls' && controlsSub === 'Movement' && (
                <>
                  <ToggleRow
                    label="Always Sprint"
                    description="Automatically sprint whenever moving forward"
                    checked={s.autoSprint}
                    onChange={(v) => update({ autoSprint: v })}
                  />

                  <SliderRow
                    label="Sprint Sensitivity"
                    value={s.sprintSensitivity}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => update({ sprintSensitivity: v })}
                  />

                  <ToggleRow
                    label="Quick Run (From Prone)"
                    description="Allows sprinting directly out of prone without tapping crouch first"
                    checked={s.quickRunFromProne}
                    onChange={(v) => update({ quickRunFromProne: v })}
                  />

                  <ToggleRow
                    label="Jump Button Supports Jump & Climb"
                    description="Automatically vaults low cover when pressing Jump near obstacles"
                    checked={s.jumpClimbCombined}
                    onChange={(v) => update({ jumpClimbCombined: v })}
                  />

                  <ToggleRow
                    label="Fast Climb"
                    description="Boosts upward vault velocity over crates and ledges"
                    checked={s.fastClimb}
                    onChange={(v) => update({ fastClimb: v })}
                  />

                  <SegmentedRow<'slide' | 'crouch'>
                    label="Slide / Crouch While Sprinting"
                    description="Tap crouch during sprint to execute a CODM slide or drop to crouch"
                    value={s.slideHint}
                    options={[
                      { value: 'slide', label: 'Slide' },
                      { value: 'crouch', label: 'Crouch' },
                    ]}
                    onChange={(v) => update({ slideHint: v })}
                  />

                  <ToggleRow
                    label="Quick Execution"
                    description="Trigger finishing strikes immediately with melee behind enemies"
                    checked={s.quickExecution}
                    onChange={(v) => update({ quickExecution: v })}
                  />

                  <SegmentedRow<'tap' | 'hold'>
                    label="Secondary Fire Mode"
                    description="Action behavior for underbarrel or alternate weapon fire"
                    value={s.secondaryFireMode}
                    options={[
                      { value: 'tap', label: 'Tap' },
                      { value: 'hold', label: 'Hold' },
                    ]}
                    onChange={(v) => update({ secondaryFireMode: v })}
                  />

                  <ToggleRow
                    label="Fast Throw Grenade"
                    description="Throws tactical and lethal equipment on button press"
                    checked={s.fastThrow}
                    onChange={(v) => update({ fastThrow: v })}
                  />

                  <ToggleRow
                    label="Continuous Grenade Throw"
                    description="Re-readies remaining equipment immediately after throwing"
                    checked={s.continuousThrow}
                    onChange={(v) => update({ continuousThrow: v })}
                  />
                </>
              )}

              {tab === 'Controls' && controlsSub === 'View & Cues' && (
                <>
                  <SliderRow
                    label="Camera Field of View (FOV)"
                    value={s.fov}
                    min={65}
                    max={100}
                    suffix="°"
                    onChange={(v) => update({ fov: v })}
                  />

                  <SliderRow
                    label="Weapon View Distance"
                    value={s.weaponFovOffset}
                    min={50}
                    max={100}
                    suffix="%"
                    onChange={(v) => update({ weaponFovOffset: v })}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleRow
                      label="First-Person Depth of Field"
                      description="Blurs peripheral background while aiming or firing"
                      checked={s.depthOfField}
                      onChange={(v) => update({ depthOfField: v })}
                    />
                    <ToggleRow
                      label="FOV Sync (Sync ADS FOV)"
                      description="Scales ADS zoom proportionally with Camera FOV"
                      checked={s.syncAdsFov}
                      onChange={(v) => update({ syncAdsFov: v })}
                    />
                  </div>

                  <div className="px-3.5 py-3 rounded-lg bg-[#151a22] border border-white/10 space-y-2.5">
                    <div>
                      <div className="text-xs sm:text-sm font-medium text-slate-100">
                        Weapon Performance While ADS
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Lower or zero these sliders for minimal visual shake and a cleaner ADS sight picture
                      </div>
                    </div>
                    <SliderRow
                      label="ADS Gun Kick"
                      value={s.adsGunKick}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ adsGunKick: v })}
                    />
                    <SliderRow
                      label="ADS View Kick"
                      value={s.adsViewKick}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ adsViewKick: v })}
                    />
                    <SliderRow
                      label="ADS Recoil Rotation"
                      value={s.adsRecoilRotation}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ adsRecoilRotation: v })}
                    />
                  </div>

                  <div className="px-3.5 py-3 rounded-lg bg-[#151a22] border border-white/10 space-y-2.5">
                    <div>
                      <div className="text-xs sm:text-sm font-medium text-slate-100">
                        Weapon Performance While Hipfire
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Controls gun shake, camera bounce, and twist when firing from the hip
                      </div>
                    </div>
                    <SliderRow
                      label="Hipfire Gun Kick"
                      value={s.hipGunKick}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ hipGunKick: v })}
                    />
                    <SliderRow
                      label="Hipfire View Kick"
                      value={s.hipViewKick}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ hipViewKick: v })}
                    />
                    <SliderRow
                      label="Hipfire Recoil Rotation"
                      value={s.hipRecoilRotation}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ hipRecoilRotation: v })}
                    />
                  </div>

                  <ToggleRow
                    label="Allow Weapon Inspect"
                    description="Enables inspecting equipped weapons (Press F or HUD Inspect button)"
                    checked={s.allowWeaponInspect}
                    onChange={(v) => update({ allowWeaponInspect: v })}
                  />

                  <ToggleRow
                    label="Enemy Tactical Scope Flash"
                    description="Displays optic glint when distant snipers aim toward you"
                    checked={s.enemyScopeFlash}
                    onChange={(v) => update({ enemyScopeFlash: v })}
                  />

                  <ToggleRow
                    label="Sound Visualization on Mini-Map"
                    description="Shows directional audio rings on radar for nearby enemy footsteps and gunfire"
                    checked={s.minimapSoundVisual}
                    onChange={(v) => update({ minimapSoundVisual: v })}
                  />

                  <ToggleRow
                    label="Teammate Markers"
                    description="Displays friendly blue indicators on radar and above allied operators"
                    checked={s.teammateMarkers}
                    onChange={(v) => update({ teammateMarkers: v })}
                  />

                  <SegmentedRow<UserSettings['crosshairMode']>
                    label="Crosshair Display"
                    description="Control hipfire reticle expansion or hide crosshairs"
                    value={s.crosshairMode}
                    options={[
                      { value: 'dynamic', label: 'Dynamic Spread' },
                      { value: 'static', label: 'Static Tight' },
                      { value: 'hidden', label: 'Hidden' },
                    ]}
                    onChange={(v) => update({ crosshairMode: v })}
                  />
                </>
              )}

              {tab === 'Controls' && controlsSub === 'HUD Layout' && (
                <>
                  <div className="p-4 rounded-lg bg-[#1d232d] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-white">Custom HUD Layout Editor</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Drag every circular control button and adjust exact size and opacity
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => update({ hudLayout: structuredClone(DEFAULT_HUD_LAYOUT) })}
                        className="px-3 py-2 rounded-lg bg-[#2a313d] hover:bg-[#37404f] text-xs font-medium text-slate-200 cursor-pointer"
                      >
                        Reset Layout
                      </button>
                      <button
                        type="button"
                        onClick={onOpenControlsCustomizer}
                        className="px-4 py-2 rounded-lg bg-[#2ba6b4] hover:bg-[#33b6c4] text-xs font-semibold text-white cursor-pointer"
                      >
                        Customize HUD
                      </button>
                    </div>
                  </div>

                  <SliderRow
                    label="Virtual Joystick Size"
                    value={s.hudLayout.joystick.size}
                    min={60}
                    max={150}
                    suffix="%"
                    onChange={(v) =>
                      update({
                        hudLayout: {
                          ...s.hudLayout,
                          joystick: { ...s.hudLayout.joystick, size: v },
                        },
                      })
                    }
                  />

                  <SliderRow
                    label="Virtual Joystick Horizontal Position (X)"
                    value={Math.round(s.hudLayout.joystick.x)}
                    min={5}
                    max={40}
                    suffix="%"
                    onChange={(v) =>
                      update({
                        hudLayout: {
                          ...s.hudLayout,
                          joystick: { ...s.hudLayout.joystick, x: v },
                        },
                      })
                    }
                  />

                  <SliderRow
                    label="Virtual Joystick Vertical Position (Y)"
                    value={Math.round(s.hudLayout.joystick.y)}
                    min={45}
                    max={92}
                    suffix="%"
                    onChange={(v) =>
                      update({
                        hudLayout: {
                          ...s.hudLayout,
                          joystick: { ...s.hudLayout.joystick, y: v },
                        },
                      })
                    }
                  />

                  <SliderRow
                    label="Virtual Joystick Opacity"
                    value={s.hudLayout.joystick.opacity}
                    min={20}
                    max={100}
                    suffix="%"
                    onChange={(v) =>
                      update({
                        hudLayout: {
                          ...s.hudLayout,
                          joystick: { ...s.hudLayout.joystick, opacity: v },
                        },
                      })
                    }
                  />
                </>
              )}

              {/* SENSITIVITY TAB */}
              {tab === 'Sensitivity' && sensSub === 'Presets & Rotation' && (
                <>
                  <div className="px-3.5 py-3 rounded-lg bg-[#1d232d] border border-white/10 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs sm:text-sm font-medium text-slate-100">
                        Sensitivity Presets (MP)
                      </span>
                      <span className="text-xs text-cyan-300 font-medium capitalize">
                        Active: {s.sensitivityPreset}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {(['low', 'medium', 'high', 'custom'] as SensitivityPreset[]).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            if (preset === 'custom') {
                              update({ sensitivityPreset: 'custom' });
                            } else {
                              applySensPreset(preset);
                            }
                          }}
                          className={`py-2 px-3 rounded-md border text-xs font-medium capitalize cursor-pointer ${
                            s.sensitivityPreset === preset
                              ? 'bg-[#2ba6b4]/35 border-[#2ba6b4] text-white'
                              : 'bg-[#29303b] border-white/10 text-slate-300 hover:text-white'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <SegmentedRow<RotationMode>
                    label="Rotation Mode"
                    description="Controls horizontal swipe acceleration across touch and mouse look"
                    value={s.rotationMode}
                    options={[
                      { value: 'fixed_speed', label: 'Fixed Speed' },
                      { value: 'distance_accel', label: 'Distance Acceleration' },
                      { value: 'speed_accel', label: 'Speed Acceleration' },
                    ]}
                    onChange={(v) => update({ rotationMode: v })}
                  />

                  {s.rotationMode !== 'fixed_speed' && (
                    <SliderRow
                      label="Acceleration Value"
                      value={s.speedAcceleration}
                      min={0}
                      max={200}
                      onChange={(v) => update({ speedAcceleration: v })}
                    />
                  )}

                  <SegmentedRow<UserSettings['sensitivitySwitch']>
                    label="Sensitivity Switch"
                    description="When camera sensitivity transitions to ADS zoom sensitivity"
                    value={s.sensitivitySwitch}
                    options={[
                      { value: 'while_opening_ads', label: 'While Opening ADS' },
                      { value: 'after_aiming', label: 'After Aiming' },
                      { value: 'gradual', label: 'Gradual Switch' },
                    ]}
                    onChange={(v) => update({ sensitivitySwitch: v })}
                  />

                  <ToggleRow
                    label="Aim Assist"
                    description="Gently pulls aim toward targets near your crosshair when firing or aiming"
                    checked={s.aimAssist}
                    onChange={(v) => update({ aimAssist: v })}
                  />

                  <ToggleRow
                    label="Link Sensitivity with Resolution"
                    description="Normalizes turn speed across different display sizes and aspect ratios"
                    checked={s.linkWithResolution}
                    onChange={(v) => update({ linkWithResolution: v })}
                  />
                </>
              )}

              {tab === 'Sensitivity' && sensSub === 'Camera' && (
                <>
                  <div className="text-xs text-slate-400 px-1">
                    Camera Sensitivity adjusts look speed when not firing across every optic zoom tier.
                  </div>
                  {SCOPE_TIERS.map((tier) => (
                    <SliderRow
                      key={tier.key}
                      label={tier.label}
                      value={s.cameraSens[tier.key]}
                      min={10}
                      max={300}
                      onChange={(v) => updateScopeTable('cameraSens', tier.key, v)}
                    />
                  ))}
                </>
              )}

              {tab === 'Sensitivity' && sensSub === 'Firing' && (
                <>
                  <div className="text-xs text-slate-400 px-1">
                    Firing Sensitivity controls turn and recoil tracking speed while actively shooting.
                  </div>
                  {SCOPE_TIERS.map((tier) => (
                    <SliderRow
                      key={tier.key}
                      label={tier.label}
                      value={s.firingSens[tier.key]}
                      min={10}
                      max={300}
                      onChange={(v) => updateScopeTable('firingSens', tier.key, v)}
                    />
                  ))}
                </>
              )}

              {tab === 'Sensitivity' && sensSub === 'Gyroscope' && (
                <>
                  <SegmentedRow<UserSettings['gyroMode']>
                    label="Gyroscope Mode"
                    description="Use device tilt to track targets continuously or only while ADS"
                    value={s.gyroMode}
                    options={[
                      { value: 'off', label: 'Off' },
                      { value: 'while_ads', label: 'While ADS' },
                      { value: 'always_on', label: 'Always On' },
                    ]}
                    onChange={handleGyroModeChange}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleRow
                      label="Invert Gyro X-Axis"
                      description="Reverses horizontal tilt direction"
                      checked={s.gyroInvertX}
                      onChange={(v) => update({ gyroInvertX: v })}
                    />
                    <ToggleRow
                      label="Invert Gyro Y-Axis"
                      description="Reverses vertical tilt direction"
                      checked={s.gyroInvertY}
                      onChange={(v) => update({ gyroInvertY: v })}
                    />
                  </div>

                  <div className="pt-1 text-xs font-semibold text-cyan-300 px-1">
                    Gyroscope Camera Sensitivity
                  </div>
                  {SCOPE_TIERS.map((tier) => (
                    <SliderRow
                      key={`gc_${tier.key}`}
                      label={tier.label}
                      value={s.gyroCameraSens[tier.key]}
                      min={10}
                      max={300}
                      suffix="%"
                      onChange={(v) => updateScopeTable('gyroCameraSens', tier.key, v)}
                    />
                  ))}

                  <div className="pt-2 text-xs font-semibold text-amber-300 px-1">
                    Gyroscope Firing Sensitivity
                  </div>
                  {SCOPE_TIERS.map((tier) => (
                    <SliderRow
                      key={`gf_${tier.key}`}
                      label={tier.label}
                      value={s.gyroFiringSens[tier.key]}
                      min={10}
                      max={300}
                      suffix="%"
                      onChange={(v) => updateScopeTable('gyroFiringSens', tier.key, v)}
                    />
                  ))}
                </>
              )}

              {/* AUDIO & GRAPHICS TAB */}
              {tab === 'Audio & Graphics' && agSub === 'Graphics' && (
                <>
                  <SegmentedRow<GraphicsQuality>
                    label="Graphics Quality"
                    description="Adjusts WebGL render scale, shader fidelity, and texture clarity"
                    value={s.graphicsQuality}
                    options={[
                      { value: 'low', label: 'Low' },
                      { value: 'medium', label: 'Medium' },
                      { value: 'high', label: 'High' },
                      { value: 'very_high', label: 'Very High' },
                    ]}
                    onChange={(v) => update({ graphicsQuality: v })}
                  />

                  <SegmentedRow<FrameRateCap>
                    label="Frame Rate Cap"
                    description="Target frame pacing limit"
                    value={s.frameRateCap}
                    options={[
                      { value: 'low', label: 'Low (30)' },
                      { value: 'medium', label: 'Medium (45)' },
                      { value: 'high', label: 'High (60)' },
                      { value: 'very_high', label: 'Very High (90)' },
                      { value: 'max', label: 'Max (120)' },
                      { value: 'ultra', label: 'Ultra' },
                    ]}
                    onChange={(v) => update({ frameRateCap: v })}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleRow
                      label="Real-Time Shadows"
                      checked={s.shadows}
                      onChange={(v) => update({ shadows: v })}
                    />
                    <ToggleRow
                      label="Bloom & Lighting Exposure"
                      checked={s.bloom}
                      onChange={(v) => update({ bloom: v })}
                    />
                    <ToggleRow
                      label="Depth of Field"
                      checked={s.depthOfField}
                      onChange={(v) => update({ depthOfField: v })}
                    />
                    <ToggleRow
                      label="Ragdoll Physics"
                      checked={s.ragdoll}
                      onChange={(v) => update({ ragdoll: v })}
                    />
                    <ToggleRow
                      label="Anti-Aliasing"
                      checked={s.antiAliasing}
                      onChange={(v) => update({ antiAliasing: v })}
                    />
                    <ToggleRow
                      label="Realistic Scope"
                      checked={s.realisticScope}
                      onChange={(v) => update({ realisticScope: v })}
                    />
                    <ToggleRow
                      label="High-Res Rendering"
                      checked={s.highResRendering}
                      onChange={(v) => update({ highResRendering: v })}
                    />
                  </div>

                  <div className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#1d232d] border border-white/10 text-sm text-white">
                    <div>
                      <div className="text-xs sm:text-sm font-medium">Fullscreen &amp; Horizontal Lock</div>
                      <div className="text-[11px] text-slate-400">Expands viewport and locks landscape</div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleFullscreen}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                        isFullscreen
                          ? 'bg-[#2ba6b4] text-white'
                          : 'bg-[#2a313d] hover:bg-[#37404f] text-slate-200 border border-white/15'
                      }`}
                    >
                      {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                    </button>
                  </div>
                </>
              )}

              {tab === 'Audio & Graphics' && agSub === 'Audio' && (
                <>
                  <ToggleRow
                    label="Mute All Audio"
                    description="Silences master gameplay, UI, and voice channels"
                    checked={s.muted}
                    onChange={(v) => update({ muted: v })}
                  />

                  <SliderRow
                    label="Master Volume"
                    value={Math.round(s.volume * 100)}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => update({ volume: v / 100 })}
                  />

                  <SliderRow
                    label="SFX Volume (Weapons & Footsteps)"
                    value={Math.round(s.sfxVolume * 100)}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => update({ sfxVolume: v / 100 })}
                  />

                  <SliderRow
                    label="UI & Tactical Alerts Volume"
                    value={Math.round(s.uiVolume * 100)}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => update({ uiVolume: v / 100 })}
                  />

                  <SliderRow
                    label="Ambient Map Volume"
                    value={Math.round(s.ambientVolume * 100)}
                    min={0}
                    max={100}
                    suffix="%"
                    onChange={(v) => update({ ambientVolume: v / 100 })}
                  />

                  <SegmentedRow<UserSettings['voiceChat']>
                    label="Voice Chat Channel"
                    value={s.voiceChat}
                    options={[
                      { value: 'off', label: 'Off' },
                      { value: 'team', label: 'Team Only' },
                      { value: 'all', label: 'All Players' },
                    ]}
                    onChange={(v) => update({ voiceChat: v })}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <SliderRow
                      label="Microphone Volume"
                      value={Math.round(s.micVolume * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ micVolume: v / 100 })}
                    />
                    <SliderRow
                      label="Speaker Volume"
                      value={Math.round(s.speakerVolume * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => update({ speakerVolume: v / 100 })}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <ToggleRow
                      label="Hit Sound Boost"
                      checked={s.hitSoundEnhance}
                      onChange={(v) => update({ hitSoundEnhance: v })}
                    />
                    <ToggleRow
                      label="Footstep Boost"
                      checked={s.footstepBoost}
                      onChange={(v) => update({ footstepBoost: v })}
                    />
                    <ToggleRow
                      label="Tactical Alerts"
                      checked={s.tacticalAlerts}
                      onChange={(v) => update({ tacticalAlerts: v })}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
