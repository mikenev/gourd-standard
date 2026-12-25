import type { DayState } from '../logic/day';
import { DAY_SECONDS, SLIDE_IN_SECONDS } from '../logic/constants';
import type { Entry, Vegetable } from '../logic/generate';

export const W = 360;
export const H = 640;

export const PALETTE = {
  cream: '#F6EBD3',
  pumpkin: '#E8792B',
  leaf: '#4F7D3A',
  blue: '#2F5FA8',
  red: '#B93A32',
  ink: '#3B2A1E',
};

export interface View {
  /** Seconds since the knock finished, for ring animation. */
  clueTime: number;
  /** Seconds since the stamp started. */
  stampTime: number;
  scale: number;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function booth(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#e8d3a8';
  ctx.fillRect(0, 0, W, H);
  // Wooden booth boards.
  ctx.strokeStyle = 'rgba(59,42,30,0.12)';
  ctx.lineWidth = 2;
  for (let y = 70; y < 400; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  // Bunting.
  const colors = [PALETTE.red, PALETTE.cream, PALETTE.blue];
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = colors[i % 3];
    ctx.beginPath();
    ctx.moveTo(i * 40, 0);
    ctx.lineTo(i * 40 + 40, 0);
    ctx.lineTo(i * 40 + 20, 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Gingham tablecloth.
  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(0, 392, W, 248);
  ctx.fillStyle = 'rgba(185,58,50,0.22)';
  for (let x = 0; x < W; x += 24) ctx.fillRect(x, 392, 12, 248);
  for (let y = 392; y < H; y += 24) ctx.fillRect(0, y, W, 12);
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(0, 390, W, 3);
}

function hud(ctx: CanvasRenderingContext2D, s: DayState) {
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DAY ' + s.day, 12, 32);
  const secs = Math.max(0, Math.ceil(s.clock - 1e-6));
  ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = secs <= 10 ? PALETTE.red : PALETTE.ink;
  ctx.fillText(String(secs) + 's', 150, 32);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(s.coins + ' coins', 292, 32);
  // Clock bar.
  ctx.fillStyle = '#fff8e8';
  rr(ctx, 12, 58, 336, 10, 5);
  ctx.fill();
  const bw = 336 * Math.max(0, Math.min(1, s.clock / DAY_SECONDS));
  if (bw > 0.5) {
    ctx.fillStyle = secs <= 10 ? PALETTE.red : PALETTE.leaf;
    rr(ctx, 12, 58, Math.max(bw, 10), 10, 5);
    ctx.fill();
  }
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;
  rr(ctx, 12, 58, 336, 10, 5);
  ctx.stroke();
}

function card(ctx: CanvasRenderingContext2D, s: DayState, e: Entry) {
  ctx.fillStyle = '#fff8e8';
  rr(ctx, 16, 78, 328, 70, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillText(e.grower.name, 28, 96);
  ctx.font = 'italic 13px "Trebuchet MS", sans-serif';
  ctx.fillText('"' + e.grower.line + '"', 28, 116);
  ctx.font = '14px "Trebuchet MS", sans-serif';
  const veg = e.vegetable[0].toUpperCase() + e.vegetable.slice(1);
  ctx.fillText(veg + '  ·  declared ' + e.declaredWeight + ' lb', 28, 136);
  ctx.textAlign = 'right';
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.fillText((s.index + 1) + '/' + s.entries.length, 332, 96);
}

function vegetable(ctx: CanvasRenderingContext2D, v: Vegetable, cx: number, cy: number, t: number, slosh: boolean) {
  const sway = slosh ? Math.sin(t * 14) * 3 : 0;
  ctx.save();
  ctx.translate(cx + sway, cy);
  ctx.lineWidth = 4;
  ctx.strokeStyle = PALETTE.ink;
  const body = (rx: number, ry: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  if (v === 'pumpkin') {
    body(78, 58, PALETTE.pumpkin);
    ctx.strokeStyle = 'rgba(59,42,30,0.55)';
    ctx.lineWidth = 3;
    for (const k of [-0.5, 0, 0.5]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 78 * Math.abs(k) + 14, 58, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.leaf;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    rr(ctx, -7, -76, 14, 22, 4);
    ctx.fill();
    ctx.stroke();
  } else if (v === 'marrow') {
    body(92, 40, '#d8d27a');
    ctx.strokeStyle = 'rgba(59,42,30,0.45)';
    ctx.lineWidth = 3;
    for (const k of [-18, 0, 18]) {
      ctx.beginPath();
      ctx.moveTo(-80, k);
      ctx.quadraticCurveTo(0, k + 6, 80, k);
      ctx.stroke();
    }
  } else if (v === 'beet') {
    body(52, 50, '#8e2f4f');
    ctx.fillStyle = PALETTE.leaf;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    for (const a of [-0.6, 0, 0.6]) {
      ctx.save();
      ctx.translate(0, -44);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, -16, 9, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else {
    body(50, 46, '#e6c86a');
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -44);
    ctx.quadraticCurveTo(6, -62, -2, -74);
    ctx.stroke();
  }
  ctx.restore();
}

/** Knock rings: straight circles and THUNK for honest; wavy rings and SLOSH for pumped. */
function clue(ctx: CanvasRenderingContext2D, pumped: boolean, cx: number, cy: number, t: number) {
  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PALETTE.ink;
  for (let i = 0; i < 3; i++) {
    const phase = (t * 0.9 + i / 3) % 1;
    const r = 30 + phase * 70;
    ctx.globalAlpha = 1 - phase * 0.8;
    ctx.beginPath();
    if (pumped) {
      const steps = 72;
      for (let k = 0; k <= steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        const wob = Math.sin(a * 9 + t * 6 + i) * 5;
        const x = cx + Math.cos(a) * (r + wob);
        const y = cy + Math.sin(a) * (r + wob) * 0.8;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    } else {
      ctx.ellipse(cx, cy, r, r * 0.8, 0, 0, Math.PI * 2);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Label with a shape icon so the clue never relies on colour.
  const label = pumped ? 'SLOSH' : 'THUNK';
  ctx.font = 'bold 18px "Trebuchet MS", sans-serif';
  const tw = ctx.measureText(label).width;
  const bw = tw + 44;
  ctx.fillStyle = '#fff8e8';
  rr(ctx, cx - bw / 2, cy + 78, bw, 30, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const ix = cx - bw / 2 + 20;
  const iy = cy + 93;
  if (pumped) {
    for (let k = 0; k <= 16; k++) {
      const x = ix - 10 + (k / 16) * 20;
      const y = iy + Math.sin(k * 0.9) * 4;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    ctx.moveTo(ix - 10, iy);
    ctx.lineTo(ix + 10, iy);
  }
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, ix + 16, iy + 1);
  ctx.restore();
}

function stampMark(ctx: CanvasRenderingContext2D, s: DayState, view: View) {
  if (s.phase !== 'stamp' || !s.pendingStamp) return;
  const approve = s.pendingStamp === 'approve';
  const p = Math.min(1, view.stampTime / 0.15);
  const size = 1.6 - 0.6 * p;
  ctx.save();
  ctx.translate(180, 270);
  ctx.rotate(-0.18);
  ctx.scale(size, size);
  ctx.globalAlpha = Math.min(1, p + 0.2);
  ctx.strokeStyle = approve ? PALETTE.leaf : PALETTE.red;
  ctx.fillStyle = approve ? PALETTE.leaf : PALETTE.red;
  ctx.lineWidth = 5;
  rr(ctx, -80, -26, 160, 52, 8);
  ctx.stroke();
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(approve ? 'APPROVED' : 'REJECTED', 0, 2);
  ctx.restore();
}

export function draw(ctx: CanvasRenderingContext2D, s: DayState, view: View) {
  ctx.save();
  ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
  booth(ctx);
  hud(ctx, s);
  const e = s.entries[Math.min(s.index, s.entries.length - 1)];
  if (s.phase !== 'done' && e) {
    // Slide in from the right over 0.4 s.
    let dx = 0;
    if (s.phase === 'slide') {
      const p = Math.min(1, s.phaseTime / SLIDE_IN_SECONDS);
      dx = (1 - p) * (1 - p) * 380;
    }
    ctx.save();
    ctx.translate(dx, 0);
    card(ctx, s, e);
    const knocking = s.phase === 'knock';
    const bob = knocking ? Math.sin(s.phaseTime * 30) * 2 : 0;
    vegetable(ctx, e.vegetable, 180, 270 + bob, view.clueTime, s.knocked && e.cheat === 'pumped');
    if (s.knocked && s.phase !== 'slide') clue(ctx, e.cheat === 'pumped', 180, 262, view.clueTime);
    if (knocking) {
      ctx.fillStyle = PALETTE.ink;
      ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Knocking...', 180, 372);
    }
    stampMark(ctx, s, view);
    ctx.restore();
  }
  // Legend under the buttons.
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (!e?.guided || s.phase === 'done') {
    ctx.fillText('Knock: button, 1 or tap  ·  Approve: A  ·  Reject: R  ·  Pause: P', 180, 580);
    ctx.fillText('Straight rings + THUNK = honest', 180, 598);
    ctx.fillText('Wavy rings + SLOSH = water-pumped', 180, 616);
  }
  ctx.restore();
}
