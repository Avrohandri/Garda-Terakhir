import type { WeaponDef } from '../data';
import type { Reward } from '../logic/rewards';
import { rewardLabel } from '../logic/rewards';

/**
 * Canvas drawings for reward icons (PRD 4.4: the reward is always visible above
 * the barrel). Simple vector shapes, no external art, so nothing is borrowed.
 */
export function drawReward(
  ctx: CanvasRenderingContext2D,
  reward: Reward,
  weapons: Readonly<Record<string, WeaponDef>>,
  cx: number,
  cy: number,
  size: number,
): void {
  const label = rewardLabel(reward, weapons);
  const iconY = cy - size * 0.18;
  if (reward.type === 'weapon') drawGun(ctx, cx, iconY, size * 0.9, weapons[reward.id]?.tier ?? 1);
  else if (reward.type === 'soldiers') drawSoldier(ctx, cx, iconY, size * 0.62);
  else drawBolt(ctx, cx, iconY, size * 0.55, reward.op === 'dmg' ? '#ff9a2e' : '#36d17c');

  ctx.font = `900 ${Math.round(size * 0.3)}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.08;
  // Long names ("Assault Rifle") are squeezed to fit the label instead of being cut off.
  const maxWidth = ctx.canvas.width - 16;
  ctx.strokeStyle = 'rgba(15, 20, 30, 0.85)';
  ctx.strokeText(label, cx, cy + size * 0.36, maxWidth);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, cx, cy + size * 0.36, maxWidth);
}

/** Gun silhouette; longer / chunkier for higher tiers. */
function drawGun(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, tier: number): void {
  const len = w * (0.55 + tier * 0.08);
  const h = w * 0.16;
  const left = cx - len / 2;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = w * 0.06;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = tier >= 5 ? '#8a4fd0' : tier >= 3 ? '#c97f10' : '#12756f';
  ctx.beginPath();
  // body + barrel
  ctx.rect(left, cy - h / 2, len * 0.62, h);
  ctx.rect(left + len * 0.6, cy - h * 0.28, len * 0.4, h * 0.56);
  // grip
  ctx.moveTo(left + len * 0.18, cy + h / 2);
  ctx.lineTo(left + len * 0.3, cy + h / 2);
  ctx.lineTo(left + len * 0.24, cy + h * 1.9);
  ctx.lineTo(left + len * 0.1, cy + h * 1.9);
  ctx.closePath();
  if (tier >= 5) {
    // minigun barrels
    ctx.rect(left + len * 0.6, cy - h * 0.6, len * 0.4, h * 0.25);
    ctx.rect(left + len * 0.6, cy + h * 0.35, len * 0.4, h * 0.25);
  }
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function drawSoldier(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.save();
  ctx.lineWidth = s * 0.1;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#14a39a';
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.2, s * 0.18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.38, cy + s * 0.42);
  ctx.quadraticCurveTo(cx - s * 0.38, cy - s * 0.06, cx, cy - s * 0.06);
  ctx.quadraticCurveTo(cx + s * 0.38, cy - s * 0.06, cx + s * 0.38, cy + s * 0.42);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  // Conical hat.
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.42, cy - s * 0.2);
  ctx.lineTo(cx, cy - s * 0.58);
  ctx.lineTo(cx + s * 0.42, cy - s * 0.2);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function drawBolt(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, fill: string): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.12;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(cx + s * 0.1, cy - s * 0.55);
  ctx.lineTo(cx - s * 0.35, cy + s * 0.08);
  ctx.lineTo(cx - s * 0.02, cy + s * 0.08);
  ctx.lineTo(cx - s * 0.12, cy + s * 0.55);
  ctx.lineTo(cx + s * 0.35, cy - s * 0.1);
  ctx.lineTo(cx + s * 0.02, cy - s * 0.1);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}
