// Audio (M4). Nothing is created or played until the first user input (design doc section 7).
// OGG is preferred (loops are gapless in OGG); MP3 is the fallback.
// stamp_approve / stamp_reject already contain the stamp thud, so stamp_thud is never played.

export type SoundKey =
  | 'music_game' | 'music_title'
  | 'knock_thunk' | 'knock_slosh' | 'scale_creak' | 'scale_ding' | 'lens_pop' | 'swab_squeak'
  | 'envelope_rustle' | 'win_sting' | 'lose_sting' | 'stamp_approve' | 'stamp_reject'
  | 'menu_move' | 'menu_select' | 'day_end';

const VOLUME: Record<SoundKey, number> = {
  music_game: 0.45, music_title: 0.45,
  knock_thunk: 0.8, knock_slosh: 0.8, scale_creak: 0.75, scale_ding: 0.7, lens_pop: 0.7, swab_squeak: 0.7,
  envelope_rustle: 0.7, win_sting: 0.7, lose_sting: 0.7, stamp_approve: 0.8, stamp_reject: 0.8,
  menu_move: 0.5, menu_select: 0.6, day_end: 0.7,
};

const KEYS = Object.keys(VOLUME) as SoundKey[];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let unlocked = false;
let format: 'ogg' | 'mp3' = 'ogg';
const buffers = new Map<SoundKey, AudioBuffer>();
const failed: string[] = [];
let loading: Promise<void> | null = null;

let musicWanted: 'music_game' | 'music_title' | null = null;
let musicPlaying: 'music_game' | 'music_title' | null = null;
let musicSource: AudioBufferSourceNode | null = null;

/** Sounds started since unlock, for automated checks. */
const played: string[] = [];
let active = 0;

function url(key: string): string {
  return new URL(`audio/${key}.${format}`, document.baseURI).href;
}

async function loadAll() {
  if (!ctx) return;
  const c = ctx;
  await Promise.all(KEYS.map(async (key) => {
    try {
      const res = await fetch(url(key));
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.arrayBuffer();
      buffers.set(key, await c.decodeAudioData(data));
    } catch {
      failed.push(key);
    }
  }));
  startMusicIfReady();
}

/** Call from the first pointer or key input. Safe to call repeatedly. */
export function unlockAudio(): void {
  if (unlocked) {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !away) resumeIfActive();
    return;
  }
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  unlocked = true;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ctx.destination);
  if (ctx.state !== 'running' && ctx.state !== 'closed' && !away) resumeIfActive();
  const probe = document.createElement('audio');
  format = probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
  loading = loadAll();
}

export function setAudioMuted(m: boolean): void {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.01);
}

export function playSound(key: SoundKey): void {
  if (!ctx || !master || !unlocked) return;
  const buf = buffers.get(key);
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  g.gain.value = VOLUME[key];
  src.connect(g);
  g.connect(master);
  active++;
  src.onended = () => {
    active--;
  };
  src.start();
  played.push(key);
  if (played.length > 50) played.shift();
}

function startMusicIfReady() {
  if (!ctx || !master || !musicWanted || musicPlaying === musicWanted) return;
  const buf = buffers.get(musicWanted);
  if (!buf) return;
  if (musicSource) {
    try {
      musicSource.stop();
    } catch {
      // already stopped
    }
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const g = ctx.createGain();
  g.gain.value = VOLUME[musicWanted];
  src.connect(g);
  g.connect(master);
  src.start();
  musicSource = src;
  musicPlaying = musicWanted;
  played.push(musicWanted);
}

let away = false;

function suspendIfAway(): void {
  if (!ctx || !away || ctx.state === 'closed') return;
  const c = ctx;
  void c.suspend().then(() => {
    if (!away && c.state !== 'running' && c.state !== 'closed') resumeIfActive();
  }).catch(() => {});
}

function resumeIfActive(): void {
  if (!ctx || away || ctx.state === 'closed') return;
  const c = ctx;
  void c.resume().then(() => {
    if (away && c.state === 'running') suspendIfAway();
  }).catch(() => {});
}

/**
 * Tab hidden or window blurred: silence everything, music included, by suspending the
 * audio context. Coming back to the tab resumes it. The game itself pauses on blur too.
 */
export function audioAway(isAway: boolean): void {
  away = isAway;
  if (!ctx || ctx.state === 'closed') return;
  if (isAway) suspendIfAway();
  else resumeIfActive();
}

/** Choose the looping music; it starts once audio is unlocked and the file is decoded. */
export function setMusic(which: 'music_game' | 'music_title' | null): void {
  musicWanted = which;
  if (which === null) {
    if (musicSource) {
      try {
        musicSource.stop();
      } catch {
        // already stopped
      }
    }
    musicSource = null;
    musicPlaying = null;
    return;
  }
  startMusicIfReady();
}

export function audioStatus() {
  return {
    unlocked,
    muted,
    format,
    contextState: ctx ? ctx.state : 'none',
    masterGain: master ? master.gain.value : null,
    decoded: [...buffers.keys()],
    failed: [...failed],
    durations: Object.fromEntries([...buffers.entries()].map(([k, b]) => [k, Math.round(b.duration * 1000) / 1000])),
    music: musicPlaying,
    played: [...played],
    activeSources: active,
    loading: !!loading,
  };
}
