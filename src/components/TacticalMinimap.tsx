import { useEffect, useRef } from 'react';
import { getMapDefinition } from '../game/mapData';
import { MapId, PlayerSnapshot, TeamId, Vec3 } from '../game/types';

interface TacticalMinimapProps {
  players: PlayerSnapshot[];
  localPlayerId: string;
  localTeam: TeamId;
  isFfa: boolean;
  mapId?: MapId;
  ammoBox?: Vec3 | null;
  soundVisual?: boolean;
  teammateMarkers?: boolean;
}

export function TacticalMinimap({
  players,
  localPlayerId,
  localTeam,
  isFfa,
  mapId = 'killhouse',
  ammoBox = null,
  soundVisual = true,
  teammateMarkers = true,
}: TacticalMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const map = getMapDefinition(mapId);
    const size = 144;
    ctx.clearRect(0, 0, size, size);

    // Background
    ctx.fillStyle = 'rgba(11, 15, 22, 0.88)';
    ctx.fillRect(0, 0, size, size);

    const local = players.find((p) => p.id === localPlayerId);
    const cx = size / 2;
    const cy = size / 2;
    const scale = 2.15;

    ctx.save();
    ctx.translate(cx, cy);
    if (local) {
      // Rotate radar so player forward is always UP
      ctx.rotate(local.yaw);
      ctx.translate(-local.x * scale, -local.z * scale);
    }

    // Arena floor boundary
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      -map.halfWidth * scale,
      -map.halfLength * scale,
      map.halfWidth * 2 * scale,
      map.halfLength * 2 * scale,
    );

    // Obstacles
    ctx.fillStyle = 'rgba(100, 116, 139, 0.55)';
    for (const box of map.boxes) {
      if (box.invisible || box.id.includes('wall_')) continue;
      const bw = (box.maxX - box.minX) * scale;
      const bd = (box.maxZ - box.minZ) * scale;
      ctx.fillRect(box.minX * scale, box.minZ * scale, bw, bd);
    }

    // Ground Ammo Box Pickup Beacon
    if (ammoBox) {
      const ax = ammoBox.x * scale;
      const az = ammoBox.z * scale;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.3)';
      ctx.beginPath();
      ctx.arc(ax, az, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#10b981';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.fillRect(ax - 4, az - 4, 8, 8);
      ctx.strokeRect(ax - 4, az - 4, 8, 8);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ax - 2.4, az);
      ctx.lineTo(ax + 2.4, az);
      ctx.moveTo(ax, az - 2.4);
      ctx.lineTo(ax, az + 2.4);
      ctx.stroke();
    }

    // Other players
    for (const p of players) {
      if (!p.alive || p.id === localPlayerId) continue;
      const isFriend = !isFfa && p.team === localTeam;
      if (isFriend && !teammateMarkers) continue;

      const dist = local ? Math.hypot(p.x - local.x, p.z - local.z) : 0;
      const spd = Math.hypot(p.vx, p.vz);
      const noisyEnemy = !isFriend && (p.isFiring || (soundVisual && spd > 5.2 && dist < 22));
      if (!isFriend && !noisyEnemy && dist > 18) continue;

      if (soundVisual && !isFriend && (p.isFiring || spd > 5.8)) {
        ctx.strokeStyle = p.isFiring ? 'rgba(244, 63, 94, 0.8)' : 'rgba(251, 146, 60, 0.65)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x * scale, p.z * scale, p.isFiring ? 7.5 : 5.8, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isFriend ? '#38bdf8' : '#f43f5e';
      ctx.beginPath();
      ctx.arc(p.x * scale, p.z * scale, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Local player arrow fixed at center pointing up
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Outer tactical frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  }, [players, localPlayerId, localTeam, isFfa, mapId, ammoBox, soundVisual, teammateMarkers]);

  return (
    <canvas
      ref={canvasRef}
      width={144}
      height={144}
      className="rounded-md block border border-white/10"
    />
  );
}

