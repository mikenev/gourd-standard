import type { DayState } from '../logic/day';
import { DAY_SECONDS, SLIDE_IN_SECONDS } from '../logic/constants';
import { CHEATS, type Cheat, type Entry, type Vegetable } from '../logic/generate';
import { knockClue, magnifyClue, scaleClue, swabClue } from '../logic/clues';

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
  /** Seconds since the last tool finished, for clue animation. */
  clueTime: number;
  /** Seconds since the stamp started. */
  stampTime: number;
  scale: number;
  /** Trust and Heat for the HUD (M3). */
  trust?: number;
  heat?: number;
  /** Twin Lens owned: the lens shows both sides. */
  twinLens?: boolean;
  /** Extra downward shift of the card and banner when the top buttons grow tall. */
  topShift?: number;
}

export const CHEAT_NAMES: Record<Cheat, string> = {
  pumped: 'Water-pumped',
  rocks: 'Rock-stuffed',
  glued: 'Glued together',
  painted: 'Painted',
};

export const CHEAT_TOOL: Record<Cheat, string> = {
  pumped: 'Knock (1)',
  rocks: 'Scale (2)',
  glued: 'Magnify (3)',
  painted: 'Swab (4)',
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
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

function hud(ctx: CanvasRenderingContext2D, s: DayState, view: View) {
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DAY ' + s.day + '/5', 12, 32);
  const secs = Math.max(0, Math.ceil(s.clock - 1e-6));
  ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = secs <= 10 ? PALETTE.red : PALETTE.ink;
  ctx.fillText(String(secs) + 's', 104, 32);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  // Coins sit left of the clock, clear of the BOOK and pause buttons on short screens.
  ctx.textAlign = 'left';
  ctx.textAlign = 'right';
  ctx.fillText(s.coins + 'c', 150, 32, 30);
  // Trust and Heat meters, left side under the top row.
  if (view.trust !== undefined && view.heat !== undefined) {
    meter(ctx, 12, 45, 'TRUST', view.trust, PALETTE.blue, view.trust <= 20);
    meter(ctx, 12, 59, 'HEAT', view.heat, PALETTE.red, view.heat >= 65);
  }
  // Clock bar, to the right of the meters.
  const bx = view.trust !== undefined ? 150 : 12;
  const by = view.trust !== undefined ? 62 : 58;
  const bwid = 336 - (bx - 12);
  ctx.fillStyle = '#fff8e8';
  rr(ctx, bx, by, bwid, 10, 5);
  ctx.fill();
  const bw = bwid * Math.max(0, Math.min(1, s.clock / DAY_SECONDS));
  if (bw > 0.5) {
    ctx.fillStyle = secs <= 10 ? PALETTE.red : PALETTE.leaf;
    rr(ctx, bx, by, Math.max(bw, 10), 10, 5);
    ctx.fill();
  }
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;
  rr(ctx, bx, by, bwid, 10, 5);
  ctx.stroke();
}

function meter(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, value: number, color: string, warn: boolean) {
  ctx.fillStyle = warn ? PALETTE.red : PALETTE.ink;
  ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 4);
  const bx = x + 36;
  const w = 60;
  ctx.fillStyle = '#fff8e8';
  rr(ctx, bx, y, w, 8, 4);
  ctx.fill();
  const fw = w * Math.max(0, Math.min(100, value)) / 100;
  if (fw > 0.5) {
    ctx.fillStyle = color;
    rr(ctx, bx, y, Math.max(fw, 6), 8, 4);
    ctx.fill();
  }
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.5;
  rr(ctx, bx, y, w, 8, 4);
  ctx.stroke();
  ctx.fillStyle = warn ? PALETTE.red : PALETTE.ink;
  ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
  ctx.fillText(String(value), bx + w + 4, y + 4);
}

/** Small result icons for used tools, drawn on the card. */
function toolIcons(ctx: CanvasRenderingContext2D, s: DayState, e: Entry) {
  const icons: { kind: string; bad: boolean; text?: string }[] = [];
  if (s.knocked) icons.push({ kind: 'knock', bad: knockClue(e).pumped });
  if (s.scaled) icons.push({ kind: 'scale', bad: scaleClue(e).over });
  if (s.magnified) {
    // Only sides already examined count, so a back seam is not revealed before the flip.
    const seam = magnifyClue(e, 'front').seam || (s.flipped && magnifyClue(e, 'back').seam);
    icons.push({ kind: 'magnify', bad: seam });
  }
  if (s.swabbed) icons.push({ kind: 'swab', bad: swabClue(e).paint });
  icons.forEach((ic, i) => {
    const x = 318 - i * 30;
    const y = 136;
    ctx.save();
    ctx.fillStyle = '#fff8e8';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = PALETTE.ink;
    ctx.fillStyle = PALETTE.ink;
    if (ic.kind === 'knock') {
      // straight line (thunk) or wavy line (slosh)
      ctx.beginPath();
      for (let k = 0; k <= 12; k++) {
        const px = x - 8 + (k / 12) * 16;
        const py = y + (ic.bad ? Math.sin(k * 1.1) * 3.5 : 0);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (ic.kind === 'scale') {
      // balance: level bar, or tilted bar with an up arrow when over
      ctx.beginPath();
      if (ic.bad) {
        ctx.moveTo(x - 8, y + 4);
        ctx.lineTo(x + 8, y - 3);
      } else {
        ctx.moveTo(x - 8, y + 1);
        ctx.lineTo(x + 8, y + 1);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x, y + 8);
      ctx.stroke();
    } else if (ic.kind === 'magnify') {
      ctx.beginPath();
      ctx.arc(x - 2, y - 2, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 2, y + 2);
      ctx.lineTo(x + 8, y + 8);
      ctx.stroke();
      if (ic.bad) {
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 2);
        ctx.lineTo(x - 3, y - 5);
        ctx.lineTo(x - 1, y + 1);
        ctx.lineTo(x + 2, y - 3);
        ctx.stroke();
      }
    } else {
      // swab: plain stick, or stick with a splat when painted
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 7);
      ctx.lineTo(x + 3, y - 3);
      ctx.stroke();
      if (ic.bad) {
        splat(ctx, x + 5, y - 5, 5, PALETTE.blue);
      } else {
        ctx.beginPath();
        ctx.arc(x + 5, y - 5, 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  });
}

function splat(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const pts = 10;
  for (let i = 0; i < pts * 2; i++) {
    const a = (i / (pts * 2)) * Math.PI * 2;
    const rad = i % 2 === 0 ? r : r * 0.55;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function card(ctx: CanvasRenderingContext2D, s: DayState, e: Entry, shift = 0) {
  ctx.save();
  ctx.translate(0, shift);
  ctx.fillStyle = '#fff8e8';
  rr(ctx, 16, 76, 328, 76, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillText(e.grower.name, 28, 93, 250);
  ctx.font = 'italic 13px "Trebuchet MS", sans-serif';
  ctx.fillText('"' + e.grower.line + '"', 28, 111, 304);
  ctx.font = '14px "Trebuchet MS", sans-serif';
  const veg = e.vegetable[0].toUpperCase() + e.vegetable.slice(1);
  ctx.fillText(veg + '  ·  declared ' + e.declaredWeight + ' lb', 28, 134, 190);
  ctx.textAlign = 'right';
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.fillText(s.index + 1 + '/' + s.entries.length, 332, 93);
  if (s.phase !== 'slide') toolIcons(ctx, s, e);
  ctx.restore();
}

/** Day 5 amendment banner. */
function banner(ctx: CanvasRenderingContext2D, s: DayState) {
  if (s.day !== 5 || !s.amendment) return;
  ctx.fillStyle = '#f2c14e';
  rr(ctx, 16, 156, 328, 26, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AMENDMENT: ' + CHEAT_NAMES[s.amendment].toUpperCase() + ' IS LEGAL TODAY - APPROVE IT', 180, 169, 318);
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

function labelBox(ctx: CanvasRenderingContext2D, cx: number, y: number, label: string, icon: (ix: number, iy: number) => void, h = 30) {
  ctx.font = 'bold 18px "Trebuchet MS", sans-serif';
  const tw = ctx.measureText(label).width;
  const bw = tw + 46;
  ctx.fillStyle = '#fff8e8';
  rr(ctx, cx - bw / 2, y, bw, h, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  icon(cx - bw / 2 + 20, y + h / 2);
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx - bw / 2 + 36, y + h / 2 + 1);
}

function scaleView(ctx: CanvasRenderingContext2D, e: Entry) {
  const c = scaleClue(e);
  // Scale platform under the vegetable.
  ctx.save();
  ctx.fillStyle = '#b9b2a6';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  rr(ctx, 96, 338, 168, 16, 5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  // Readout panel.
  ctx.fillStyle = '#fff8e8';
  rr(ctx, 70, 358, 220, 40, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillText('Scale: ' + c.reading.toFixed(1) + ' lb', 180, 371);
  ctx.font = '13px "Trebuchet MS", sans-serif';
  ctx.fillText('declared ' + c.declared + ' lb', 180, 389);
  // Shape marker: up arrow = over, equals sign = matches.
  labelBox(ctx, 180, 404, c.over ? 'OVER WEIGHT' : 'MATCHES', (ix, iy) => {
    ctx.strokeStyle = PALETTE.ink;
    ctx.fillStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (c.over) {
      ctx.moveTo(ix, iy + 9);
      ctx.lineTo(ix, iy - 8);
      ctx.moveTo(ix - 6, iy - 2);
      ctx.lineTo(ix, iy - 9);
      ctx.lineTo(ix + 6, iy - 2);
    } else {
      ctx.moveTo(ix - 8, iy - 3);
      ctx.lineTo(ix + 8, iy - 3);
      ctx.moveTo(ix - 8, iy + 3);
      ctx.lineTo(ix + 8, iy + 3);
    }
    ctx.stroke();
  });
}

function swabView(ctx: CanvasRenderingContext2D, e: Entry, t: number) {
  const c = swabClue(e);
  // Cotton swab lying beside the vegetable.
  ctx.save();
  ctx.translate(262, 330);
  ctx.rotate(-0.5);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.fillStyle = '#e8d3a8';
  rr(ctx, -4, -6, 60, 8, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = c.paint ? PALETTE.blue : '#ffffff';
  ctx.beginPath();
  ctx.ellipse(-12, -2, 14, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (c.paint) {
    // Streaks on the tip so the paint reads by pattern too.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    for (const k of [-6, 0, 6]) {
      ctx.beginPath();
      ctx.moveTo(-12 + k, -8);
      ctx.lineTo(-16 + k, 4);
      ctx.stroke();
    }
  }
  ctx.restore();
  void t;
  labelBox(ctx, 180, 372, c.paint ? 'PAINT' : 'CLEAN SWAB', (ix, iy) => {
    if (c.paint) {
      splat(ctx, ix, iy, 10, PALETTE.blue);
    } else {
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ix, iy, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ix - 4, iy);
      ctx.lineTo(ix - 1, iy + 3);
      ctx.lineTo(ix + 5, iy - 4);
      ctx.stroke();
    }
  });
}

function zigzag(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, amp: number, n: number) {
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = i / n;
    const x = x0 + (x1 - x0) * p;
    const y = y0 + (y1 - y0) * p + (i === 0 || i === n ? 0 : (i % 2 ? amp : -amp));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

/** Lens overlay: shows the front or back of the vegetable. */
function lens(ctx: CanvasRenderingContext2D, s: DayState, e: Entry, view: View) {
  const twin = !!view.twinLens;
  const side = s.lensSide;
  const c = magnifyClue(e, side);
  const twinSeam = twin && (magnifyClue(e, 'front').seam || magnifyClue(e, 'back').seam);
  ctx.save();
  ctx.fillStyle = 'rgba(42,33,24,0.35)';
  ctx.fillRect(0, 150, W, 262);
  const cx = 180;
  const cy = 268;
  const R = 104;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#fffdf5';
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  // Skin close-up: faint texture lines; the back has a small stem scar pattern.
  vegetable(ctx, e.vegetable, cx, cy + 6, 0, false);
  ctx.strokeStyle = 'rgba(59,42,30,0.25)';
  ctx.lineWidth = 1.5;
  for (let i = -3; i <= 3; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - R, cy + i * 26 + (side === 'back' ? 8 : 0));
    ctx.quadraticCurveTo(cx, cy + i * 26 + 10, cx + R, cy + i * 26 + (side === 'back' ? 8 : 0));
    ctx.stroke();
  }
  if (side === 'back') {
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy + 62, 9, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (twin ? twinSeam : c.seam) {
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 5;
    zigzag(ctx, cx - 80, cy - 10, cx + 80, cy + 14, 9, 12);
  }
  ctx.restore();
  // Lens rim and handle.
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#8a6a45';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  // Side tag.
  ctx.fillStyle = '#fff8e8';
  rr(ctx, 22, 160, 92, 26, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(twin ? 'BOTH SIDES' : side === 'front' ? 'FRONT' : 'BACK', 68, 173);
  const seamShown = twin ? twinSeam : c.seam;
  labelBox(ctx, 180, 380, seamShown ? 'GLUE SEAM' : 'CLEAN SKIN', (ix, iy) => {
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.5;
    if (seamShown) zigzag(ctx, ix - 9, iy, ix + 9, iy, 5, 6);
    else {
      ctx.beginPath();
      ctx.moveTo(ix - 5, iy);
      ctx.lineTo(ix - 1, iy + 4);
      ctx.lineTo(ix + 6, iy - 5);
      ctx.stroke();
    }
  });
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

const TOOL_TEXT: Record<string, string> = { knock: 'Knocking...', scale: 'Weighing...', magnify: 'Focusing...', flip: 'Flipping...', swab: 'Swabbing...' };

export function draw(ctx: CanvasRenderingContext2D, s: DayState, view: View) {
  ctx.save();
  ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
  booth(ctx);
  hud(ctx, s, view);
  const shift = view.topShift ?? 0;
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
    card(ctx, s, e, shift);
    ctx.save();
    ctx.translate(0, shift);
    banner(ctx, s);
    ctx.restore();
    const knocking = s.phase === 'knock';
    const bob = knocking ? Math.sin(s.phaseTime * 30) * 2 : 0;
    const cy = 268;
    vegetable(ctx, e.vegetable, 180, cy + bob, view.clueTime, s.knocked && e.cheat === 'pumped');
    if (s.phase !== 'slide') {
if (s.lastTool === 'scale' && s.scaled) scaleView(ctx, e);
        else if (s.lastTool === 'swab' && s.swabbed) swabView(ctx, e, view.clueTime);
        else if (s.knocked && (s.lastTool === 'knock' || s.lastTool === null)) clue(ctx, e.cheat === 'pumped', 180, cy - 8, view.clueTime);
      if (s.lensOpen && s.phase !== 'stamp') lens(ctx, s, e, view);
    }
    const busy = TOOL_TEXT[s.phase];
    if (busy && !(s.lensOpen && s.phase === 'flip')) {
      ctx.fillStyle = '#fff8e8';
      rr(ctx, 120, 344, 120, 26, 8);
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
      ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(busy, 180, 357);
    }
    if (s.phase === 'flip') {
      // Turning indicator while the flip animates.
      ctx.fillStyle = 'rgba(255,253,245,0.85)';
      ctx.beginPath();
      ctx.arc(180, 268, 104, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      ctx.font = 'bold 20px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Flipping...', 180, 268);
    }
    stampMark(ctx, s, view);
    ctx.restore();
  }
  ctx.restore();
}

/** Rulebook panel contents are DOM; this draws nothing. Kept for reference of the four rules. */
export const RULEBOOK_CHEATS = CHEATS;
