// Art assets (M4). Every PNG is 2x the 360x640 logical canvas, so it is drawn at half size.
// URLs are relative to the page, so they resolve under a subfolder such as /gourd-standard/.

export interface Sprite {
  img: HTMLImageElement;
  /** Number of horizontal frames in the sheet. */
  frames: number;
}

/** key -> [file, frames] */
const FILES: Record<string, [string, number]> = {
  'bg.booth': ['GS_BG_Booth.png', 1],
  'veg.pumpkin.front': ['GS_Veg_Pumpkin_Front.png', 1],
  'veg.pumpkin.back': ['GS_Veg_Pumpkin_Back.png', 1],
  'veg.marrow.front': ['GS_Veg_Marrow_Front.png', 1],
  'veg.marrow.back': ['GS_Veg_Marrow_Back.png', 1],
  'veg.beet.front': ['GS_Veg_Beet_Front.png', 1],
  'veg.beet.back': ['GS_Veg_Beet_Back.png', 1],
  'veg.onion.front': ['GS_Veg_Onion_Front.png', 1],
  'veg.onion.back': ['GS_Veg_Onion_Back.png', 1],
  'clue.glueSeam.h': ['GS_Clue_GlueSeam_H.png', 1],
  'clue.glueSeam.v': ['GS_Clue_GlueSeam_V.png', 1],
  'grower.marge': ['GS_Grower_01_Marge.png', 1],
  'grower.otis': ['GS_Grower_02_Otis.png', 1],
  'grower.junie': ['GS_Grower_03_Junie.png', 1],
  'grower.hank': ['GS_Grower_04_Hank.png', 1],
  'grower.dotty': ['GS_Grower_05_Dotty.png', 1],
  'grower.rufus': ['GS_Grower_06_Rufus.png', 1],
  'grower.bess': ['GS_Grower_07_Bess.png', 1],
  'grower.pip': ['GS_Grower_08_Pip.png', 1],
  'btn.flip': ['GS_Btn_Flip.png', 2],
  'stamp.approve': ['GS_Stamp_Approve.png', 2],
  'stamp.reject': ['GS_Stamp_Reject.png', 2],
  'mark.approve': ['GS_Mark_Approved.png', 1],
  'mark.reject': ['GS_Mark_Rejected.png', 1],
  'envelope.closed': ['GS_Envelope_Closed.png', 1],
  'envelope.open': ['GS_Envelope_Open.png', 1],
  'clue.knockWavy': ['GS_Clue_KnockWavy.png', 6],
  'clue.knockStraight': ['GS_Clue_KnockStraight.png', 6],
  'clue.swabClean': ['GS_Clue_Swab_Clean.png', 1],
  'clue.swabPaint': ['GS_Clue_Swab_Paint.png', 1],
  'clue.paintSplat': ['GS_Clue_PaintSplat.png', 1],
  'clue.scaleOk': ['GS_Clue_Scale_OK.png', 1],
  'clue.scaleOver': ['GS_Clue_Scale_Over.png', 1],
  'card.resultIcons': ['GS_ResultIcons.png', 8],
  'hud.coin': ['GS_HUD_Coin.png', 1],
  'hud.trust': ['GS_HUD_Trust.png', 1],
  'hud.heat': ['GS_HUD_Heat.png', 2],
  'hud.clockFrame': ['GS_HUD_ClockFrame.png', 1],
  'hud.clockFill': ['GS_HUD_ClockFill.png', 1],
  'hud.panel': ['GS_HUD_Panel.png', 1],
  'card.entry': ['GS_Card_Entry.png', 1],
};

const sprites = new Map<string, Sprite>();
let loaded = 0;
let failed = 0;
const listeners: (() => void)[] = [];

export function artUrl(file: string): string {
  return new URL('art/' + file, document.baseURI).href;
}

export function loadArt(onChange: () => void): void {
  listeners.push(onChange);
  for (const [key, [file, frames]] of Object.entries(FILES)) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      sprites.set(key, { img, frames });
      loaded++;
      for (const l of listeners) l();
    };
    img.onerror = () => {
      failed++;
    };
    img.src = artUrl(file);
  }
}

export function artStatus() {
  return { total: Object.keys(FILES).length, loaded, failed, keys: [...sprites.keys()] };
}

export function sprite(key: string): Sprite | undefined {
  return sprites.get(key);
}

/** Portrait key for a grower name (the art set names the eight growers). */
export const GROWER_ART: Record<string, string> = {
  'Marge Pettibone': 'grower.marge',
  'Otis Bramble': 'grower.otis',
  'Junie Calder': 'grower.junie',
  'Hank Sorrel': 'grower.hank',
  'Dotty Quill': 'grower.dotty',
  'Rufus Alder': 'grower.rufus',
  'Bess Marlow': 'grower.bess',
  'Pip Tansy': 'grower.pip',
};

interface DrawOpts {
  frame?: number;
  /** Anchor within the destination rectangle, 0..1. Default centre. */
  ax?: number;
  ay?: number;
  alpha?: number;
  rotate?: number;
  scale?: number;
}

/**
 * Draw a sprite (or one frame of a sheet) with its anchor at (x, y), at half its pixel size
 * times opts.scale. Returns false if the image is not loaded yet.
 */
export function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, o: DrawOpts = {}): boolean {
  const s = sprites.get(key);
  if (!s) return false;
  const fw = s.img.naturalWidth / s.frames;
  const fh = s.img.naturalHeight;
  const k = 0.5 * (o.scale ?? 1);
  const w = fw * k;
  const h = fh * k;
  const ax = o.ax ?? 0.5;
  const ay = o.ay ?? 0.5;
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  ctx.translate(x, y);
  if (o.rotate) ctx.rotate(o.rotate);
  ctx.drawImage(s.img, (o.frame ?? 0) * fw, 0, fw, fh, -w * ax, -h * ay, w, h);
  ctx.restore();
  return true;
}

/** Logical size of one frame. */
export function spriteSize(key: string): [number, number] | null {
  const s = sprites.get(key);
  if (!s) return null;
  return [s.img.naturalWidth / s.frames / 2, s.img.naturalHeight / 2];
}
