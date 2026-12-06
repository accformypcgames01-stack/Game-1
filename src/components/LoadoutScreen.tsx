import { FormEvent, useEffect, useState } from 'react';
import {
  AccountProfile,
  GunWeaponId,
  LoadoutConfig,
  MeleeWeaponId,
  OperatorSkin,
  WeaponId,
  WeaponSkin,
} from '../game/types';
import { DEFAULT_OPERATOR_SKIN, WEAPONS, resolveEliminationEffect } from '../game/weapons';
import { CharacterPreviewCanvas } from './CharacterPreviewCanvas';
import { WeaponPreviewCanvas } from './WeaponPreviewCanvas';

export type LoadoutCategoryTab = 'Melee' | 'Shotgun' | 'Sniper' | 'Character';

interface LoadoutScreenProps {
  token: string;
  profile: AccountProfile;
  initialTab?: LoadoutCategoryTab;
  onEquip: (next: LoadoutConfig) => void;
  onProfileUpdated: (next: AccountProfile) => void;
  onBack: () => void;
}

const CATEGORY_WEAPONS: Record<Exclude<LoadoutCategoryTab, 'Character'>, WeaponId[]> = {
  Melee: ['laser_sword'],
  Shotgun: ['krm_glorious_blaze', 'krm_262', 'by15', 'argus', 'hs2126'],
  Sniper: [
    'dl_q33',
    'dl_q33_zealot',
    'three_line_rifle',
    'lw3_tundra',
    'locus',
    'hdr',
    'koshka',
    'outlaw',
    'rytec_amr',
  ],
};

const QUICK_PROMPTS = [
  'Neon cyber samurai with glowing cyan visor and black carbon cape',
  'Desert ghost sniper with sand camo armor and assassin hood',
  'Royal golden phantom with cyber crown and obsidian suit',
];

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export function LoadoutScreen({
  token,
  profile,
  initialTab = 'Melee',
  onEquip,
  onProfileUpdated,
  onBack,
}: LoadoutScreenProps) {
  const loadout = profile.loadout;
  const [category, setCategory] = useState<LoadoutCategoryTab>(initialTab);
  const [selectedId, setSelectedId] = useState<WeaponId>(
    initialTab === 'Character' ? loadout.primary : CATEGORY_WEAPONS[initialTab][0],
  );

  // Character skins state
  const allSkins: OperatorSkin[] = [DEFAULT_OPERATOR_SKIN, ...(profile.customSkins || [])];
  const [selectedSkinId, setSelectedSkinId] = useState<string>(
    profile.equippedSkinId || DEFAULT_OPERATOR_SKIN.id,
  );
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [syncingSkin, setSyncingSkin] = useState(false);

  // Per-weapon skins + video replicator + inspect & elimination preview state
  const [previewWeaponSkinId, setPreviewWeaponSkinId] = useState<string>(
    profile.equippedWeaponSkins?.[selectedId] || 'default',
  );
  const [inspectSeq, setInspectSeq] = useState(0);
  const [elimSeq, setElimSeq] = useState(0);
  const [showVideoModal, setShowVideoModal] = useState<'none' | 'skin' | 'elim'>('none');
  const [elimTargetType, setElimTargetType] = useState<'gun' | 'skin'>('gun');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoNotes, setVideoNotes] = useState('');
  const [videoBusy, setVideoBusy] = useState(false);
  const [weaponSkinError, setWeaponSkinError] = useState<string | null>(null);

  useEffect(() => {
    setCategory(initialTab);
    if (initialTab !== 'Character') {
      const nextWid = CATEGORY_WEAPONS[initialTab][0];
      setSelectedId(nextWid);
      setPreviewWeaponSkinId(profile.equippedWeaponSkins?.[nextWid] || 'default');
    }
  }, [initialTab, profile.equippedWeaponSkins]);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const handleCategoryChange = (cat: LoadoutCategoryTab) => {
    setCategory(cat);
    if (cat !== 'Character') {
      const nextWid = CATEGORY_WEAPONS[cat][0];
      setSelectedId(nextWid);
      setPreviewWeaponSkinId(profile.equippedWeaponSkins?.[nextWid] || 'default');
      setWeaponSkinError(null);
    }
  };

  const handleSelectWeapon = (vid: WeaponId) => {
    setSelectedId(vid);
    setPreviewWeaponSkinId(profile.equippedWeaponSkins?.[vid] || 'default');
    setWeaponSkinError(null);
  };

  const previewSkin =
    allSkins.find((s) => s.id === selectedSkinId) ||
    allSkins.find((s) => s.id === profile.equippedSkinId) ||
    DEFAULT_OPERATOR_SKIN;

  const weaponSkinsForSelected = (profile.weaponSkins || []).filter((s) => s.weaponId === selectedId);
  const equippedWeaponSkinId = profile.equippedWeaponSkins?.[selectedId] || 'default';
  const activePreviewWeaponSkin =
    previewWeaponSkinId === 'default'
      ? null
      : weaponSkinsForSelected.find((s) => s.id === previewWeaponSkinId) || null;

  const getEquippedSkinForWeapon = (wid: WeaponId): WeaponSkin | null => {
    const sid = profile.equippedWeaponSkins?.[wid];
    if (!sid || sid === 'default') return null;
    return (profile.weaponSkins || []).find((s) => s.id === sid && s.weaponId === wid) || null;
  };

  const activeElimEffect = resolveEliminationEffect(
    selectedId,
    activePreviewWeaponSkin,
    profile.weaponElimEffects,
  );
  const elimSourceTag = activePreviewWeaponSkin?.eliminationEffect
    ? 'Skin VFX'
    : profile.weaponElimEffects?.[selectedId]
      ? 'Gun VFX'
      : 'Default';
  const hasCustomElim = Boolean(
    activePreviewWeaponSkin?.eliminationEffect || profile.weaponElimEffects?.[selectedId],
  );

  const isWeaponEquipped =
    selectedId === loadout.primary || selectedId === loadout.secondary;
  const isSkinEquipped = previewSkin.id === (profile.equippedSkinId || DEFAULT_OPERATOR_SKIN.id);

  const handleEquipWeapon = () => {
    const spec = WEAPONS[selectedId];
    if (spec.slot === 'secondary') {
      onEquip({ ...loadout, secondary: selectedId as MeleeWeaponId });
    } else {
      onEquip({ ...loadout, primary: selectedId as GunWeaponId });
    }
  };

  const handleSelectAndEquipWeaponSkin = async (skinId: string) => {
    setPreviewWeaponSkinId(skinId);
    setWeaponSkinError(null);
    setSyncingSkin(true);
    try {
      const res = await fetch('/api/account/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          equippedWeaponSkins: { [selectedId]: skinId },
        }),
      });
      const data = (await res.json()) as { profile?: AccountProfile; error?: string };
      if (!res.ok || !data.profile) {
        setWeaponSkinError(data.error || 'Could not update weapon skin.');
        return;
      }
      onProfileUpdated(data.profile);
    } catch {
      setWeaponSkinError('Network error equipping weapon skin.');
    } finally {
      setSyncingSkin(false);
    }
  };

  const handleDeleteWeaponSkin = async (skinId: string) => {
    setSyncingSkin(true);
    setWeaponSkinError(null);
    try {
      const res = await fetch('/api/account/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ deleteWeaponSkinId: skinId }),
      });
      const data = (await res.json()) as { profile?: AccountProfile; error?: string };
      if (res.ok && data.profile) {
        onProfileUpdated(data.profile);
        if (previewWeaponSkinId === skinId) {
          setPreviewWeaponSkinId('default');
        }
      }
    } finally {
      setSyncingSkin(false);
    }
  };

  const handlePickVideoFile = (file: File | null) => {
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(null);
    }
    setWeaponSkinError(null);
    if (!file) {
      setVideoFile(null);
      return;
    }
    if (!file.type.startsWith('video/')) {
      setWeaponSkinError('Please select a valid video file (.mp4, .webm, .mov).');
      setVideoFile(null);
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setWeaponSkinError('Video clip must be 100 MB or smaller.');
      setVideoFile(null);
      return;
    }
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
  };

  const handleGenerateWeaponSkinFromVideo = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoFile) {
      setWeaponSkinError('Select a showcase video first.');
      return;
    }
    setVideoBusy(true);
    setWeaponSkinError(null);
    try {
      const qs = new URLSearchParams({
        weaponId: selectedId,
        mimeType: videoFile.type || 'video/mp4',
        fileName: videoFile.name.slice(0, 64),
        notes: videoNotes.trim().slice(0, 180),
      });

      const res = await fetch(`/api/weapon-skins/generate-from-video?${qs.toString()}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': videoFile.type || 'application/octet-stream',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: videoFile,
      });
      const data = (await res.json()) as {
        skin?: WeaponSkin;
        profile?: AccountProfile;
        error?: string;
      };
      if (!res.ok || !data.skin || !data.profile) {
        setWeaponSkinError(data.error || 'Could not replicate skin from video.');
        return;
      }

      onProfileUpdated(data.profile);
      setPreviewWeaponSkinId(data.skin.id);
      setShowVideoModal('none');
      setVideoFile(null);
      setVideoNotes('');
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
        setVideoPreviewUrl(null);
      }
      setInspectSeq((n) => n + 1);
      if (data.skin.eliminationEffect) {
        setTimeout(() => setElimSeq((n) => n + 1), 350);
      }
    } catch (err) {
      setWeaponSkinError(err instanceof Error ? err.message : 'Network error uploading video.');
    } finally {
      setVideoBusy(false);
    }
  };

  const handleGenerateElimFromVideo = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoFile) {
      setWeaponSkinError('Select an elimination effect video first.');
      return;
    }
    setVideoBusy(true);
    setWeaponSkinError(null);
    try {
      const targetSkinId =
        elimTargetType === 'skin' && activePreviewWeaponSkin ? activePreviewWeaponSkin.id : undefined;

      const qs = new URLSearchParams({
        weaponId: selectedId,
        mimeType: videoFile.type || 'video/mp4',
        fileName: videoFile.name.slice(0, 64),
        notes: videoNotes.trim().slice(0, 180),
        ...(targetSkinId ? { skinId: targetSkinId } : {}),
      });

      const res = await fetch(`/api/elimination-effects/generate-from-video?${qs.toString()}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': videoFile.type || 'application/octet-stream',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: videoFile,
      });
      const data = (await res.json()) as {
        profile?: AccountProfile;
        error?: string;
      };
      if (!res.ok || !data.profile) {
        setWeaponSkinError(data.error || 'Could not replicate elimination effect from video.');
        return;
      }

      onProfileUpdated(data.profile);
      setShowVideoModal('none');
      setVideoFile(null);
      setVideoNotes('');
      if (videoPreviewUrl) {
        URL.revokeObjectURL(videoPreviewUrl);
        setVideoPreviewUrl(null);
      }
      setElimSeq((n) => n + 1);
    } catch (err) {
      setWeaponSkinError(err instanceof Error ? err.message : 'Network error uploading video.');
    } finally {
      setVideoBusy(false);
    }
  };

  const handleClearCustomElim = async () => {
    setSyncingSkin(true);
    setWeaponSkinError(null);
    try {
      const body = activePreviewWeaponSkin?.eliminationEffect
        ? { clearSkinElimEffectId: activePreviewWeaponSkin.id }
        : { clearWeaponElimEffectId: selectedId };
      const res = await fetch('/api/account/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { profile?: AccountProfile; error?: string };
      if (res.ok && data.profile) {
        onProfileUpdated(data.profile);
      }
    } finally {
      setSyncingSkin(false);
    }
  };

  const handleEquipSkin = async (skinId: string) => {
    setSyncingSkin(true);
    setGenError(null);
    try {
      const res = await fetch('/api/account/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ equippedSkinId: skinId }),
      });
      const data = (await res.json()) as { profile?: AccountProfile; error?: string };
      if (!res.ok || !data.profile) {
        setGenError(data.error || 'Could not equip skin.');
        return;
      }
      onProfileUpdated(data.profile);
    } catch {
      setGenError('Network error equipping skin.');
    } finally {
      setSyncingSkin(false);
    }
  };

  const handleDeleteSkin = async (skinId: string) => {
    if (skinId === DEFAULT_OPERATOR_SKIN.id) return;
    setSyncingSkin(true);
    setGenError(null);
    try {
      const res = await fetch('/api/account/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ deleteSkinId: skinId }),
      });
      const data = (await res.json()) as { profile?: AccountProfile; error?: string };
      if (res.ok && data.profile) {
        onProfileUpdated(data.profile);
        if (selectedSkinId === skinId) {
          setSelectedSkinId(data.profile.equippedSkinId || DEFAULT_OPERATOR_SKIN.id);
        }
      }
    } finally {
      setSyncingSkin(false);
    }
  };

  const handleGenerateSkin = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (trimmed.length < 2) {
      setGenError('Describe the character skin you want to create.');
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch('/api/skins/generate', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ prompt: trimmed }),
      });
      const data = (await res.json()) as {
        skin?: OperatorSkin;
        profile?: AccountProfile;
        error?: string;
      };
      if (!res.ok || !data.skin || !data.profile) {
        setGenError(data.error || 'Skin generation failed.');
        return;
      }
      onProfileUpdated(data.profile);
      setSelectedSkinId(data.skin.id);
      setPrompt('');
    } catch {
      setGenError('Network error contacting skin generator.');
    } finally {
      setGenerating(false);
    }
  };

  const selectedSpec = WEAPONS[selectedId];
  const variants = category !== 'Character' ? CATEGORY_WEAPONS[category] : [];

  return (
    <div className="fixed inset-0 z-30 bg-[#363a42] flex flex-col p-3 gap-2.5 select-none">
      {/* Top Bar */}
      <div className="bg-[#4b5059] border border-white/15 rounded-lg py-2 text-center font-display text-lg font-medium tracking-wider text-white">
        {category === 'Character' ? 'CHARACTER SKIN STUDIO' : 'LOADOUT'}
      </div>

      {/* Main 3-Column Body */}
      <div className="flex-1 grid grid-cols-12 gap-3 min-h-0">
        {/* Left Category Column */}
        <div className="col-span-2 flex flex-col justify-between min-h-0">
          <div className="flex flex-col gap-2">
            {(['Melee', 'Shotgun', 'Sniper', 'Character'] as LoadoutCategoryTab[]).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategoryChange(cat)}
                  className={`py-2.5 px-3 rounded-lg text-sm font-medium bg-[#4b5059] text-white transition-colors cursor-pointer ${
                    active ? 'border-2 border-sky-400' : 'border border-white/15 hover:border-white/35'
                  }`}
                >
                  {cat === 'Character' ? 'Skins' : cat}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onBack}
            className="py-2.5 px-3 rounded-lg text-sm font-medium bg-[#4b5059] border border-white/15 hover:border-white/35 text-white cursor-pointer"
          >
            Back
          </button>
        </div>

        {/* Center 3D Showcase */}
        {category !== 'Character' ? (
          <>
            <div className="col-span-7 flex flex-col gap-2 min-h-0">
              <div className="relative flex-1 bg-[#32353b] border-2 border-sky-400 rounded-xl overflow-hidden min-h-0">
                <div className="absolute top-3 left-4 right-4 z-10 flex items-start justify-between gap-4 pointer-events-none">
                  <div className="max-w-md">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-semibold text-white">{selectedSpec.name}</span>
                      {activePreviewWeaponSkin && (
                        <span className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-[11px] font-semibold text-cyan-200">
                          {activePreviewWeaponSkin.name}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5 leading-snug">
                      {activePreviewWeaponSkin?.description || selectedSpec.description}
                    </div>
                  </div>

                  <div className="text-right font-mono-tabular text-[11px] text-slate-200 bg-black/45 border border-white/10 rounded-lg px-2.5 py-1.5 space-y-0.5 shrink-0">
                    <div>
                      DMG{' '}
                      <span className="text-cyan-300 font-semibold">
                        {selectedSpec.pellets
                          ? `${selectedSpec.damageBody}x${selectedSpec.pellets}`
                          : selectedSpec.damageChest && selectedSpec.damageChest !== selectedSpec.damageBody
                            ? `${selectedSpec.damageBody}-${selectedSpec.damageChest}`
                            : selectedSpec.damageBody}
                      </span>
                    </div>
                    <div>
                      ADS <span className="text-cyan-300 font-semibold">{selectedSpec.adsTimeMs}ms</span> · MOB{' '}
                      <span className="text-cyan-300 font-semibold">
                        {Math.round(selectedSpec.mobilityMultiplier * 100)}%
                      </span>
                    </div>
                    <div>
                      RPM <span className="text-cyan-300 font-semibold">{selectedSpec.rpm}</span> · MAG{' '}
                      <span className="text-cyan-300 font-semibold">{selectedSpec.magSize}</span>
                    </div>
                  </div>
                </div>

                {/* Bottom-left active Elimination Effect badge */}
                <div className="absolute bottom-2.5 left-3 z-10 flex items-center gap-1.5 bg-black/55 border border-white/15 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 max-w-[60%]">
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/50 shrink-0"
                    style={{ backgroundColor: activeElimEffect.primaryColor }}
                  />
                  <span className="truncate font-semibold text-white">{activeElimEffect.name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-bold text-amber-200 shrink-0">
                    {elimSourceTag}
                  </span>
                  {hasCustomElim && (
                    <button
                      type="button"
                      disabled={syncingSkin}
                      onClick={() => void handleClearCustomElim()}
                      title="Reset elimination effect to default"
                      className="ml-0.5 text-rose-300 hover:text-rose-100 text-[10px] cursor-pointer shrink-0"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Bottom-right showcase controls: Test Elim & Inspect */}
                <div className="absolute bottom-2.5 right-3 z-10 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setElimSeq((n) => n + 1)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#2e1e26]/90 hover:bg-[#3f2632] border border-amber-400/50 text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
                    </svg>
                    Test Elim
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectSeq((n) => n + 1)}
                    className="px-3 py-1.5 rounded-lg bg-[#1d2836]/90 hover:bg-[#263649] border border-cyan-400/50 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" />
                      <circle cx="12" cy="12" r="2.5" />
                    </svg>
                    Inspect
                  </button>
                </div>

                <WeaponPreviewCanvas
                  weaponId={selectedId}
                  skin={activePreviewWeaponSkin}
                  inspectSeq={inspectSeq}
                  elimSeq={elimSeq}
                  elimEffect={activeElimEffect}
                  interactive
                />
              </div>

              {/* Per-Weapon Skins Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 shrink-0">
                <span className="text-[11px] font-semibold tracking-wider text-slate-300 shrink-0 mr-1">SKINS:</span>
                <button
                  type="button"
                  disabled={syncingSkin}
                  onClick={() => void handleSelectAndEquipWeaponSkin('default')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                    previewWeaponSkinId === 'default'
                      ? 'bg-[#2a3b47] border-2 border-sky-400 text-white'
                      : 'bg-[#424750] border border-white/15 text-slate-200 hover:border-white/35'
                  }`}
                >
                  Default {equippedWeaponSkinId === 'default' && <span className="text-cyan-300 ml-1">✓</span>}
                </button>

                {weaponSkinsForSelected.map((ws) => {
                  const isSel = previewWeaponSkinId === ws.id;
                  const isEq = equippedWeaponSkinId === ws.id;
                  return (
                    <div
                      key={ws.id}
                      onClick={() => void handleSelectAndEquipWeaponSkin(ws.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 cursor-pointer flex items-center gap-1.5 transition-colors ${
                        isSel
                          ? 'bg-[#2a3b47] border-2 border-sky-400 text-white'
                          : 'bg-[#424750] border border-white/15 text-slate-200 hover:border-white/35'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                        style={{ backgroundColor: ws.accentColor }}
                      />
                      <span className="max-w-[120px] truncate">{ws.name}</span>
                      {isEq && <span className="text-cyan-300 text-[10px]">✓</span>}
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleDeleteWeaponSkin(ws.id);
                        }}
                        title="Delete skin"
                        className="ml-0.5 text-rose-300 hover:text-rose-100 text-[10px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setWeaponSkinError(null);
                    setShowVideoModal('skin');
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#167441] hover:bg-[#1b8a4e] border border-emerald-400/45 text-white shrink-0 cursor-pointer"
                >
                  + Add Skin from Video
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWeaponSkinError(null);
                    setElimTargetType(activePreviewWeaponSkin ? 'skin' : 'gun');
                    setShowVideoModal('elim');
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#7c2d12] hover:bg-[#9a3412] border border-amber-400/45 text-amber-100 shrink-0 cursor-pointer"
                >
                  + Elim Video
                </button>
              </div>

              {weaponSkinError && showVideoModal === 'none' && (
                <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-1 shrink-0">
                  {weaponSkinError}
                </div>
              )}

              {/* Variants Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[104px] overflow-y-auto pr-0.5 shrink-0">
                {variants.map((vid) => {
                  const vSpec = WEAPONS[vid];
                  const active = selectedId === vid;
                  const equipped = vid === loadout.primary || vid === loadout.secondary;
                  return (
                    <button
                      key={vid}
                      type="button"
                      onClick={() => handleSelectWeapon(vid)}
                      className={`py-1.5 px-3 rounded-lg text-xs sm:text-sm font-medium bg-[#4b5059] text-white transition-colors cursor-pointer flex items-center justify-between gap-2 whitespace-nowrap ${
                        active ? 'border-2 border-sky-400' : 'border border-white/15 hover:border-white/35'
                      }`}
                    >
                      <span className="truncate">{vSpec.name}</span>
                      {equipped && (
                        <span className="text-[10px] font-semibold text-cyan-300 shrink-0">EQ</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Selected Weapons Panel */}
            <div className="col-span-3 bg-[#32353b] border border-white/15 rounded-xl p-3.5 flex flex-col justify-between min-h-0">
              <div className="flex flex-col gap-3 min-h-0">
                <div className="text-center font-display text-sm font-medium tracking-wide text-white">
                  SELECTED WEAPONS
                </div>

                <div>
                  <div className="text-[11px] text-slate-300 mb-1">MELEE</div>
                  <div className="h-24 rounded-lg border border-white/20 bg-[#2d3036] overflow-hidden">
                    <WeaponPreviewCanvas
                      weaponId={loadout.secondary}
                      skin={getEquippedSkinForWeapon(loadout.secondary)}
                      interactive={false}
                    />
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-300 mb-1">GUN</div>
                  <div className="h-24 rounded-lg border border-white/20 bg-[#2d3036] overflow-hidden">
                    <WeaponPreviewCanvas
                      weaponId={loadout.primary}
                      skin={getEquippedSkinForWeapon(loadout.primary)}
                      interactive={false}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleEquipWeapon}
                className={`w-full py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  isWeaponEquipped
                    ? 'bg-[#3b3f47] border border-white/20 text-white'
                    : 'bg-[#2a3b47] border-2 border-sky-400 hover:bg-[#314857] text-white'
                }`}
              >
                {isWeaponEquipped ? 'EQUIPPED' : 'EQUIP'}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Center 3D Character Viewer + AI Prompt Skin Generator */}
            <div className="col-span-6 flex flex-col gap-2 min-h-0">
              <div className="relative flex-1 bg-[#2b2e35] border-2 border-sky-400 rounded-xl overflow-hidden min-h-0">
                <div className="absolute top-3 left-4 z-10 pointer-events-none space-y-1">
                  <div className="text-base font-semibold text-white">{previewSkin.name}</div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-300 uppercase tracking-wider">
                    <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10">
                      {previewSkin.helmetStyle.replace('_', ' ')}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10">
                      {previewSkin.pattern.replace('_', ' ')}
                    </span>
                    {previewSkin.hasCape && (
                      <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10">
                        CAPE
                      </span>
                    )}
                  </div>
                </div>
                <div className="absolute bottom-2 right-3 z-10 text-[11px] text-slate-400 pointer-events-none">
                  Drag to rotate 3D operator
                </div>
                <CharacterPreviewCanvas skin={previewSkin} weaponId={loadout.primary} interactive />
              </div>

              {/* Prompt Skin Generator Box */}
              <form
                onSubmit={handleGenerateSkin}
                className="bg-[#2c3038] border border-white/15 rounded-xl p-3 space-y-2 shrink-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="skin-prompt-input" className="text-xs font-semibold tracking-wider text-cyan-300">
                    CUSTOM SKIN GENERATOR
                  </label>
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {QUICK_PROMPTS.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPrompt(preset)}
                        className="px-2 py-0.5 rounded bg-[#3b424d] hover:bg-[#495261] text-[10px] text-slate-200 whitespace-nowrap cursor-pointer"
                      >
                        Idea {idx + 1}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    id="skin-prompt-input"
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    maxLength={220}
                    placeholder="Describe your character skin (e.g. Emerald cyber ninja with glowing visor)..."
                    className="flex-1 px-3.5 py-2 rounded-lg bg-[#1d2128] border border-white/15 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    disabled={generating || prompt.trim().length < 2}
                    className="px-4 py-2 rounded-lg bg-[#167441] hover:bg-[#1b8a4e] disabled:opacity-50 border border-emerald-400/40 text-white font-display text-xs font-bold tracking-wider whitespace-nowrap cursor-pointer"
                  >
                    {generating ? 'DESIGNING...' : 'GENERATE'}
                  </button>
                </div>

                {genError && (
                  <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-1.5">
                    {genError}
                  </div>
                )}
              </form>
            </div>

            {/* Right Saved Skins Wardrobe */}
            <div className="col-span-4 bg-[#32353b] border border-white/15 rounded-xl p-3.5 flex flex-col justify-between min-h-0 gap-2">
              <div className="text-center font-display text-sm font-medium tracking-wide text-white shrink-0">
                OPERATOR SKINS ({allSkins.length})
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-0">
                {allSkins.map((s) => {
                  const isSelected = previewSkin.id === s.id;
                  const isEq = (profile.equippedSkinId || DEFAULT_OPERATOR_SKIN.id) === s.id;
                  const isDefault = s.id === DEFAULT_OPERATOR_SKIN.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedSkinId(s.id)}
                      className={`rounded-xl p-2.5 bg-[#2a2d33] transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-2 border-sky-400'
                          : 'border border-white/10 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="flex items-center -space-x-1 shrink-0">
                            <span
                              className="w-4 h-4 rounded-full border border-white/30"
                              style={{ backgroundColor: s.primaryColor }}
                            />
                            <span
                              className="w-4 h-4 rounded-full border border-white/30"
                              style={{ backgroundColor: s.trimColor }}
                            />
                            <span
                              className="w-4 h-4 rounded-full border border-white/30"
                              style={{ backgroundColor: s.visorColor }}
                            />
                          </div>
                          <span className="text-xs sm:text-sm font-semibold text-white truncate">
                            {s.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isEq && (
                            <span className="px-2 py-0.5 rounded bg-emerald-600/30 border border-emerald-400/40 text-[10px] font-bold text-emerald-200">
                              EQUIPPED
                            </span>
                          )}
                          {!isDefault && (
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void handleDeleteSkin(s.id);
                              }}
                              title="Delete custom skin"
                              className="px-1.5 py-0.5 rounded bg-rose-900/50 hover:bg-rose-700/70 text-rose-200 text-[10px] cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                        {s.prompt}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={isSkinEquipped || syncingSkin}
                onClick={() => void handleEquipSkin(previewSkin.id)}
                className={`w-full py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer shrink-0 ${
                  isSkinEquipped
                    ? 'bg-[#3b3f47] border border-white/20 text-white'
                    : 'bg-[#2a3b47] border-2 border-sky-400 hover:bg-[#314857] text-white'
                }`}
              >
                {syncingSkin ? 'SAVING...' : isSkinEquipped ? 'EQUIPPED' : 'EQUIP SKIN'}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Video-to-Skin / Elimination Effect Replicator Modal */}
      {showVideoModal !== 'none' && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={showVideoModal === 'elim' ? handleGenerateElimFromVideo : handleGenerateWeaponSkinFromVideo}
            className="bg-[#181c23] border border-sky-400/50 rounded-xl w-full max-w-lg p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h3 className="font-display text-base font-bold text-white tracking-wider">
                  {showVideoModal === 'elim'
                    ? 'REPLICATE ELIMINATION EFFECT FROM VIDEO'
                    : 'REPLICATE SKIN FROM VIDEO'}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Target Weapon: <span className="text-cyan-300 font-semibold">{selectedSpec.name}</span>
                </p>
              </div>
              <button
                type="button"
                disabled={videoBusy}
                onClick={() => setShowVideoModal('none')}
                className="w-8 h-8 rounded-lg bg-[#2a313d] hover:bg-[#384150] text-white text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {showVideoModal === 'elim' && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-200">Attach Elimination Effect To:</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setElimTargetType('gun')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      elimTargetType === 'gun'
                        ? 'bg-[#2a3b47] border-sky-400 text-white'
                        : 'bg-[#252a33] border-white/15 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    Gun ({selectedSpec.shortName})
                  </button>
                  <button
                    type="button"
                    disabled={!activePreviewWeaponSkin}
                    onClick={() => setElimTargetType('skin')}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      elimTargetType === 'skin' && activePreviewWeaponSkin
                        ? 'bg-[#2a3b47] border-sky-400 text-white'
                        : 'bg-[#252a33] border-white/15 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    {activePreviewWeaponSkin ? `Skin (${activePreviewWeaponSkin.name})` : 'Select Custom Skin First'}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-200">
                {showVideoModal === 'elim'
                  ? 'Upload Elimination / Kill Animation Video (MP4 / WebM / MOV, max 100 MB)'
                  : 'Upload Showcase, Inspection & Gunfire Sound Video (MP4 / WebM / MOV, max 100 MB)'}
              </label>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/*"
                onChange={(e) => handlePickVideoFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-200 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#2a3b47] file:text-cyan-200 file:font-semibold hover:file:bg-[#324857] cursor-pointer"
              />
            </div>

            {videoPreviewUrl && (
              <div className="rounded-lg overflow-hidden bg-black border border-white/15 max-h-44 flex items-center justify-center">
                <video
                  src={videoPreviewUrl}
                  controls
                  muted
                  loop
                  playsInline
                  className="max-h-44 w-full object-contain"
                />
              </div>
            )}

            <div>
              <input
                type="text"
                value={videoNotes}
                onChange={(e) => setVideoNotes(e.target.value)}
                maxLength={180}
                placeholder={
                  showVideoModal === 'elim'
                    ? 'Optional notes (e.g. spiral lightning beam, ice shatter burst, skull crest)...'
                    : 'Optional style or animation notes (e.g. keep glowing core, spin & kill effect)...'
                }
                className="w-full px-3 py-2 rounded-lg bg-[#101319] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-sky-400"
              />
            </div>

            {weaponSkinError && (
              <div className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-1.5">
                {weaponSkinError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={videoBusy}
                onClick={() => setShowVideoModal('none')}
                className="px-4 py-2 rounded-lg bg-[#2a313d] hover:bg-[#37404f] text-slate-200 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={videoBusy || !videoFile}
                className="px-4 py-2 rounded-lg bg-[#167441] hover:bg-[#1b8a4e] disabled:opacity-50 border border-emerald-400/40 text-white font-display text-xs font-bold tracking-wider cursor-pointer"
              >
                {videoBusy
                  ? 'REPLICATING FROM VIDEO...'
                  : showVideoModal === 'elim'
                    ? 'REPLICATE ELIMINATION EFFECT'
                    : 'REPLICATE SKIN & INSPECT'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
