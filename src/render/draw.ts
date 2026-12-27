import type { DayState } from '../logic/day';
import { DAY_SECONDS, SLIDE_IN_SECONDS } from '../logic/constants';
import { CHEATS, type Cheat, type Entry, type Vegetable } from '../logic/generate';
import { knockClue, magnifyClue, scaleClue, swabClue } from '../logic/clues';
import { drawSprite, GROWER_ART, sprite } from './assets';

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
  /** Right edge available to the HUD, left of the BOOK button (logical units). */
  hudRight?: number;
  /** Seconds the envelope has been taken on this entry (open envelope art), or null. */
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
  if (drawSprite(ctx, 'bg.booth', 0, 0, { ax: 0, ay: 0 })) return;
  ctx.fillStyle = '#e8d3a8';
  ctx.fillRect(0, 0, W, H);
}

/**
 * HUD: art panel with coin, Trust and Heat icons and numbers, the day clock frame and the day.
 * Everything stays left of `hudRight` (the BOOK button), which moves left on short screens
 * where the top buttons grow to the 48 CSS px minimum.
 */
function hud(ctx: CanvasRenderingContext2D, s: DayState, view: View) {
  const right = Math.min(W - 4, view.hudRight ?? W - 4);
  drawSprite(ctx, 'hud.panel', 4, 3, { ax: 0, ay: 0 });
  const trust = Math.max(0, view.trust ?? 100);
  const heat = view.heat ?? 0;
  const secs = Math.max(0, Math.ceil(s.clock - 1e-6));
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const num = (text: string, x: number, y: number, warn = false) => {
    ctx.fillStyle = warn ? PALETTE.red : PALETTE.ink;
    ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  };
  // Left block, two rows inside the 40 px panel: coins + Trust, then Heat + seconds.
  const ic = 0.72;
  let x = 11;
  drawSprite(ctx, 'hud.coin', x + 8, 14, { scale: ic });
  x += 18;
  x += num(String(s.coins), x, 15) + 6;
  drawSprite(ctx, 'hud.trust', x + 8, 14, { scale: ic });
  x += 18;
  const trustEnd = x + num(String(trust), x, 15, trust <= 20);
  x = 11;
  drawSprite(ctx, 'hud.heat', x + 8, 32, { frame: heat >= 65 ? 1 : 0, scale: ic });
  x += 18;
  x += num(String(heat), x, 33, heat >= 65) + 6;
  const leftEnd = Math.max(trustEnd, x + num(String(secs) + 's', x, 33, secs <= 10));

  // Day clock at the right of the available area, with the day label under it.
  const fw = Math.max(60, Math.min(96, right - leftEnd - 6));
  const k = fw / 96;
  const fx = right - fw;
  const fy = 4;
  const frame = sprite('hud.clockFrame');
  if (frame) ctx.drawImage(frame.img, fx, fy, fw, 28 * k);
  else {
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    rr(ctx, fx, fy, fw, 28 * k, 8);
    ctx.stroke();
  }
  // fillArea [28, 9, 61, 10] relative to the frame.
  const frac = Math.max(0, Math.min(1, s.clock / DAY_SECONDS));
  const fill = sprite('hud.clockFill');
  if (frac > 0.01) {
    const fwid = 61 * frac * k;
    if (fill) {
      ctx.save();
      if (secs <= 10) ctx.filter = 'hue-rotate(-80deg) saturate(2)';
      ctx.drawImage(fill.img, 0, 0, fill.img.naturalWidth * frac, fill.img.naturalHeight, fx + 28 * k, fy + 9 * k, fwid, 10 * k);
      ctx.restore();
    } else {
      ctx.fillStyle = secs <= 10 ? PALETTE.red : PALETTE.leaf;
      ctx.fillRect(fx + 28 * k, fy + 9 * k, fwid, 10 * k);
    }
  }
  const dayText = 'DAY ' + s.day + '/5';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  const dw = ctx.measureText(dayText).width + 10;
  ctx.fillStyle = '#fff8e8';
  rr(ctx, fx + fw / 2 - dw / 2, 32, dw, 14, 5);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.fillText(dayText, fx + fw / 2, 39.5);
}

const RESULT_FRAME: Record<string, number> = {
  knock_ok: 0, knock_wavy: 1, scale_ok: 2, scale_over: 3, magnify_ok: 4, magnify_seam: 5, swab_ok: 6, swab_paint: 7,
};

/** Used-tool result icons on the entry card, from the result icon strip. */
function toolIcons(ctx: CanvasRenderingContext2D, s: DayState, e: Entry, cx0: number, y: number) {
  const icons: string[] = [];
  if (s.knocked) icons.push(knockClue(e).pumped ? 'knock_wavy' : 'knock_ok');
  if (s.scaled) icons.push(scaleClue(e).over ? 'scale_over' : 'scale_ok');
  if (s.magnified) {
    // Only sides already examined count, so a back seam is not revealed before the flip.
    const seam = magnifyClue(e, 'front').seam || (s.flipped && magnifyClue(e, 'back').seam);
    icons.push(seam ? 'magnify_seam' : 'magnify_ok');
  }
  if (s.swabbed) icons.push(swabClue(e).paint ? 'swab_paint' : 'swab_ok');
  icons.forEach((name, i) => {
    const x = cx0 - i * 26;
    if (!drawSprite(ctx, 'card.resultIcons', x, y, { frame: RESULT_FRAME[name], scale: 0.75 })) {
      ctx.strokeStyle = PALETTE.ink;
      ctx.strokeRect(x - 11, y - 11, 22, 22);
    }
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

const CARD_X = 124;
const CARD_Y = 58;
const CARD_W = 228;
const CARD_H = 88;

function card(ctx: CanvasRenderingContext2D, s: DayState, e: Entry, shift = 0) {
  ctx.save();
  ctx.translate(0, shift);
  // Grower portrait on the left, entry card on the right.
  const portrait = GROWER_ART[e.grower.name];
  if (!portrait || !drawSprite(ctx, portrait, 62, 118)) {
    ctx.fillStyle = '#fff8e8';
    rr(ctx, 6, 58, 112, 120, 8);
    ctx.fill();
  }
  if (sprite('card.entry')) {
    const c = sprite('card.entry')!;
    ctx.drawImage(c.img, CARD_X, CARD_Y, CARD_W, CARD_H);
  } else {
    ctx.fillStyle = '#fff8e8';
    rr(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.fillText(e.grower.name, CARD_X + 12, CARD_Y + 17, CARD_W - 58);
  ctx.textAlign = 'right';
  ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
  ctx.fillText(s.index + 1 + '/' + s.entries.length, CARD_X + CARD_W - 12, CARD_Y + 17);
  ctx.textAlign = 'left';
  ctx.font = 'italic 12px "Trebuchet MS", sans-serif';
  ctx.fillText('"' + e.grower.line + '"', CARD_X + 12, CARD_Y + 35, CARD_W - 24);
  ctx.font = '13px "Trebuchet MS", sans-serif';
  const veg = e.vegetable[0].toUpperCase() + e.vegetable.slice(1);
  ctx.fillText(veg + ' · ' + e.declaredWeight + ' lb', CARD_X + 12, CARD_Y + 53, CARD_W - 24);
  if (s.phase !== 'slide') toolIcons(ctx, s, e, CARD_X + CARD_W - 26, CARD_Y + 72);
  ctx.restore();
}

/** Day 5 amendment banner geometry (logical px, before the short-screen shift). */
const BANNER_TOP = 192;
const BANNER_H = 26;
const BANNER_BOTTOM = BANNER_TOP + BANNER_H;

/** Day 5 amendment banner. */
function banner(ctx: CanvasRenderingContext2D, s: DayState) {
  if (s.day !== 5 || !s.amendment) return;
  ctx.fillStyle = '#f2c14e';
  rr(ctx, 16, BANNER_TOP, 328, BANNER_H, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AMENDMENT: ' + CHEAT_NAMES[s.amendment].toUpperCase() + ' IS LEGAL TODAY - APPROVE IT', 180, BANNER_TOP + BANNER_H / 2, 318);
}
const VEG_POS: Record<Vegetable, [number, number]> = {
  pumpkin: [180, 345],
  marrow: [180, 345],
  beet: [180, 340],
  onion: [180, 340],
};

function vegetable(ctx: CanvasRenderingContext2D, v: Vegetable, cx: number, cy: number, slosh: boolean, t: number, side: 'front' | 'back' = 'front') {
  const sway = slosh ? Math.sin(t * 14) * 3 : 0;
  if (drawSprite(ctx, `veg.${v}.${side}`, cx + sway, cy)) return;
  ctx.save();
  ctx.fillStyle = PALETTE.pumpkin;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 78, 58, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Knock rings: straight rings and THUNK for honest; wavy rings and SLOSH for pumped. */
function clue(ctx: CanvasRenderingContext2D, pumped: boolean, cx: number, cy: number, t: number, minLabelY = 0) {
  const frame = Math.floor(t * 8) % 6;
  drawSprite(ctx, pumped ? 'clue.knockWavy' : 'clue.knockStraight', cx, cy, { frame });
  // Label with a shape icon so the clue never relies on colour or sound.
  const label = pumped ? 'SLOSH' : 'THUNK';
  ctx.save();
  ctx.font = 'bold 18px "Trebuchet MS", sans-serif';
  const tw = ctx.measureText(label).width;
  const bw = tw + 44;
  ctx.fillStyle = '#fff8e8';
  // On short screens the day 5 banner is pushed down over the usual label spot, so move the label below it.
  let labelY = Math.max(cy - 112, minLabelY);
  let labelX = cx;
  // The outermost knock rings reach up to about cy - 52. If the moved label would reach them,
  // park it at the left edge beside the rings instead (the rings start about 80 px left of centre).
  const ringTop = cy - 52;
  if (labelY + 30 > ringTop - 2) {
    labelX = bw / 2 + 4;
    labelY = minLabelY;
  }
  rr(ctx, labelX - bw / 2, labelY, bw, 30, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  const ix = labelX - bw / 2 + 20;
  const iy = labelY + 15;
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

function scaleView(ctx: CanvasRenderingContext2D, e: Entry, cy: number, s_day5Banner = false) {
  const c = scaleClue(e);
  // Dial art: needle centred with OK, or needle right with an up arrow and OVER.
  // On day 5 the dial sits left of the vegetable so it does not cover the amendment banner.
  const dialX = s_day5Banner ? 64 : 180;
  drawSprite(ctx, c.over ? 'clue.scaleOver' : 'clue.scaleOk', dialX, cy - 104);
  // Readout panel with the numbers.
  ctx.fillStyle = '#fff8e8';
  rr(ctx, 70, cy - 52, 220, 40, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillText('Scale: ' + c.reading.toFixed(1) + ' lb', 180, cy - 39);
  ctx.font = '13px "Trebuchet MS", sans-serif';
  // Status shares the readout panel so it stays above the day 1 guide on short screens.
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.fillText('declared ' + c.declared + ' lb  ·  ' + (c.over ? 'OVER WEIGHT' : 'MATCHES'), 180, cy - 21);
}

function swabView(ctx: CanvasRenderingContext2D, e: Entry, cy: number) {
  const c = swabClue(e);
  // Swab art lying beside the vegetable: white head when clean, blue head with a drip when painted.
  if (!drawSprite(ctx, c.paint ? 'clue.swabPaint' : 'clue.swabClean', 272, cy + 30, { rotate: -0.5 })) {
    ctx.fillStyle = c.paint ? PALETTE.blue : '#ffffff';
    ctx.fillRect(250, cy + 20, 40, 12);
  }
  // The blue splat labelled PAINT, so the painted clue is not colour-only.
  if (c.paint) drawSprite(ctx, 'clue.paintSplat', 292, cy - 62);
  // High on the vegetable so the day 1 guide cannot cover it on short landscape screens.
  labelBox(ctx, 180, cy - 70, c.paint ? 'PAINT' : 'CLEAN SWAB', (ix, iy) => {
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
  // Close-up of the front or back art (the back views differ from the fronts).
  const shownSide = twin ? 'front' : side;
  vegetable(ctx, e.vegetable, cx, cy + 4, false, 0, shownSide);
  if (twin) {
    // Twin Lens: a small back view in the corner of the lens.
    drawSprite(ctx, `veg.${e.vegetable}.back`, cx + 46, cy + 46, { scale: 0.34 });
  }
  const seamHere = twin ? twinSeam : c.seam;
  if (seamHere) {
    // Zigzag glue seam overlay with glue beads. The marrow lies flat, so its seam runs vertically.
    const seamKey = e.vegetable === 'marrow' ? 'clue.glueSeam.v' : 'clue.glueSeam.h';
    if (twin && !magnifyClue(e, 'front').seam) drawSprite(ctx, seamKey, cx + 46, cy + 46, { scale: 0.34 });
    else drawSprite(ctx, seamKey, cx, cy + 4);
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
  labelBox(ctx, 104, 190, seamShown ? 'GLUE SEAM' : 'CLEAN SKIN', (ix, iy) => {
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
  ctx.translate(180, 345);
  ctx.rotate(-0.18);
  ctx.scale(size, size);
  ctx.globalAlpha = Math.min(1, p + 0.2);
  if (!drawSprite(ctx, approve ? 'mark.approve' : 'mark.reject', 0, 0)) {
    ctx.strokeStyle = approve ? PALETTE.leaf : PALETTE.red;
    ctx.fillStyle = approve ? PALETTE.leaf : PALETTE.red;
    ctx.lineWidth = 5;
    rr(ctx, -80, -26, 160, 52, 8);
    ctx.stroke();
    ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(approve ? 'APPROVED' : 'REJECTED', 0, 2);
  }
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
    const knocking = s.phase === 'knock';
    const bob = knocking ? Math.sin(s.phaseTime * 30) * 2 : 0;
    const [, cy] = VEG_POS[e.vegetable];
    vegetable(ctx, e.vegetable, 180, cy + bob, s.knocked && e.cheat === 'pumped', view.clueTime);
    if (s.phase === 'slide') {
      ctx.save();
      ctx.translate(0, shift);
      banner(ctx, s);
      ctx.restore();
    }
    if (s.phase !== 'slide') {
      if (s.lastTool === 'scale' && s.scaled) scaleView(ctx, e, cy, s.day === 5 && !!s.amendment);
      else if (s.lastTool === 'swab' && s.swabbed) swabView(ctx, e, cy);
      else if (s.knocked && (s.lastTool === 'knock' || s.lastTool === null)) clue(ctx, e.cheat === 'pumped', 180, cy, view.clueTime, s.day === 5 && s.amendment ? BANNER_BOTTOM + shift + 4 : 0);
      // Banner after the tool clues so the day 5 scale dial cannot hide its text; the lens still covers it.
      ctx.save();
      ctx.translate(0, shift);
      banner(ctx, s);
      ctx.restore();
      if (s.lensOpen && s.phase !== 'stamp') lens(ctx, s, e, view);
    }
    const busy = TOOL_TEXT[s.phase];
    if (busy && !(s.lensOpen && s.phase === 'flip')) {
      ctx.fillStyle = '#fff8e8';
      rr(ctx, 120, cy - 40, 120, 26, 8);
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
      ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(busy, 180, cy - 27);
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
