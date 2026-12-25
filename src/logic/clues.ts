// What each tool reveals about an entry. Pure functions, used by the renderer and tests.
import type { Cheat, Entry, Side } from './generate';

export type Tool = 'knock' | 'scale' | 'magnify' | 'swab';
export const TOOLS: readonly Tool[] = ['knock', 'scale', 'magnify', 'swab'];

/** The only tool that can reveal each cheat. */
export const TOOL_FOR_CHEAT: Record<Cheat, Tool> = {
  pumped: 'knock',
  rocks: 'scale',
  glued: 'magnify',
  painted: 'swab',
};

export interface KnockClue { tool: 'knock'; pumped: boolean; label: 'SLOSH' | 'THUNK' }
export interface ScaleClue { tool: 'scale'; reading: number; declared: number; over: boolean; label: 'OVER' | 'MATCHES' }
export interface MagnifyClue { tool: 'magnify'; side: Side; seam: boolean; label: 'GLUE SEAM' | 'CLEAN' }
export interface SwabClue { tool: 'swab'; paint: boolean; label: 'PAINT' | 'CLEAN' }
export type Clue = KnockClue | ScaleClue | MagnifyClue | SwabClue;

export function knockClue(e: Entry): KnockClue {
  const pumped = e.cheat === 'pumped';
  return { tool: 'knock', pumped, label: pumped ? 'SLOSH' : 'THUNK' };
}

/** Rock-stuffed reads 10-25% over declared; everything else is within 3%. */
export function scaleClue(e: Entry): ScaleClue {
  const over = e.cheat === 'rocks';
  return { tool: 'scale', reading: e.scaleWeight, declared: e.declaredWeight, over, label: over ? 'OVER' : 'MATCHES' };
}

export function magnifyClue(e: Entry, side: Side): MagnifyClue {
  const seam = e.cheat === 'glued' && e.glueSide === side;
  return { tool: 'magnify', side, seam, label: seam ? 'GLUE SEAM' : 'CLEAN' };
}

export function swabClue(e: Entry): SwabClue {
  const paint = e.cheat === 'painted';
  return { tool: 'swab', paint, label: paint ? 'PAINT' : 'CLEAN' };
}

/** True if the clue shows the cheat this tool looks for. */
export function showsCheat(c: Clue): boolean {
  switch (c.tool) {
    case 'knock': return c.pumped;
    case 'scale': return c.over;
    case 'magnify': return c.seam;
    case 'swab': return c.paint;
  }
}
