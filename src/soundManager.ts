/**
 * Hybrid Cozy Audio Engine for Waste to World (CMU Baby Elephant Edition).
 *
 * Combines:
 *  - Preloaded studio-mastered 16-bit PCM `.wav` assets in `/audio/*.wav` for
 *    cozy Chiang Mai / CMU signature SFX and seamless looping BGM.
 *  - Bespoke real-time Web Audio API synthesis (warm marimba, kalimba, wooden
 *    percussion, filtered breeze/brush, temple chimes) for ultra-snappy UI
 *    feedback AND as an instant zero-latency fallback while buffers decode.
 *  - Scan-mode BGM ducking, tab visibility pausing, mobile autoplay unlock,
 *    localStorage persistence, reactive UI subscriptions, and deterministic
 *    `window.__W2W_SOUND_LOG__` QA telemetry.
 *
 * Guaranteed never to throw uncaught exceptions even when AudioContext,
 * localStorage, or fetch are blocked or unavailable.
 */

export type SoundId =
  // Core UI (6)
  | 'ui_tap'
  | 'ui_confirm'
  | 'ui_switch'
  | 'ui_modal_open'
  | 'ui_modal_close'
  | 'ui_error'
  // World 3D (7)
  | 'world_place'
  | 'world_move'
  | 'world_rotate'
  | 'world_store'
  | 'world_paint'
  | 'world_expand'
  | 'world_snapshot'
  // Scan & Reward (4)
  | 'scan_rec_start'
  | 'scan_rec_stop'
  | 'reward_ep_gain'
  | 'mascot_elephant_cheer'
  // Spin Wheel (3)
  | 'spin_tick'
  | 'spin_win_normal'
  | 'spin_win_jackpot'
  // Cards (3)
  | 'card_buy'
  | 'card_upgrade'
  | 'card_preview'
  // Quests / Notif / CM Passport (3)
  | 'quest_claim'
  | 'passport_stamp'
  | 'notif_ping'
  // Bin Finder / Social / Account (3)
  | 'map_pin_tap'
  | 'social_visit'
  | 'account_welcome';

export type BgmAssetId = 'bgm_cozy_cmu';
export type AudioAssetId = SoundId | BgmAssetId;

export interface SoundSettings {
  sfxEnabled: boolean;
  bgmEnabled: boolean;
  masterVolume: number;
  muted: boolean;
}

export type SoundSettingsListener = (settings: SoundSettings) => void;

export interface SoundPlayEntry {
  id: SoundId;
  ts: number;
  source: 'file' | 'synth' | 'muted';
}

export interface SoundLogState {
  played: SoundPlayEntry[];
  sfxEnabled: boolean;
  bgmEnabled: boolean;
  masterVolume: number;
  bgmPlaying: boolean;
  bgmDucked: boolean;
  loadedBuffers: string[];
}

export const BGM_ASSET_ID: BgmAssetId = 'bgm_cozy_cmu';

export const ALL_SOUND_IDS: readonly SoundId[] = [
  'ui_tap',
  'ui_confirm',
  'ui_switch',
  'ui_modal_open',
  'ui_modal_close',
  'ui_error',
  'world_place',
  'world_move',
  'world_rotate',
  'world_store',
  'world_paint',
  'world_expand',
  'world_snapshot',
  'scan_rec_start',
  'scan_rec_stop',
  'reward_ep_gain',
  'mascot_elephant_cheer',
  'spin_tick',
  'spin_win_normal',
  'spin_win_jackpot',
  'card_buy',
  'card_upgrade',
  'card_preview',
  'quest_claim',
  'passport_stamp',
  'notif_ping',
  'map_pin_tap',
  'social_visit',
  'account_welcome',
] as const;

export const FILE_BACKED_SOUND_IDS: readonly SoundId[] = [
  'mascot_elephant_cheer',
  'passport_stamp',
  'reward_ep_gain',
  'spin_win_jackpot',
  'spin_tick',
  'world_place',
  'world_expand',
  'world_snapshot',
  'card_upgrade',
  'quest_claim',
  'account_welcome',
] as const;

const STORAGE_KEYS = {
  sfxEnabled: 'w2w_sfx_enabled_v1',
  bgmEnabled: 'w2w_bgm_enabled_v1',
  masterVolume: 'w2w_master_volume_v1',
} as const;

const MAX_LOG_ENTRIES = 100;
const BGM_BASE_GAIN = 0.28; // Cozy gentle background volume relative to masterVolume

// Per-SFX relative mix levels so UI stays soft & tactile while celebratory chimes shine
const SFX_MIX_GAIN: Record<SoundId, number> = {
  ui_tap: 0.42,
  ui_confirm: 0.56,
  ui_switch: 0.44,
  ui_modal_open: 0.46,
  ui_modal_close: 0.42,
  ui_error: 0.55,
  world_place: 0.72,
  world_move: 0.48,
  world_rotate: 0.48,
  world_store: 0.52,
  world_paint: 0.54,
  world_expand: 0.78,
  world_snapshot: 0.68,
  scan_rec_start: 0.54,
  scan_rec_stop: 0.54,
  reward_ep_gain: 0.76,
  mascot_elephant_cheer: 0.66,
  spin_tick: 0.52,
  spin_win_normal: 0.68,
  spin_win_jackpot: 0.80,
  card_buy: 0.62,
  card_upgrade: 0.74,
  card_preview: 0.46,
  quest_claim: 0.72,
  passport_stamp: 0.78,
  notif_ping: 0.50,
  map_pin_tap: 0.50,
  social_visit: 0.60,
  account_welcome: 0.72,
};

// Default URL map for shipped `.wav` assets; custom `.mp3` overrides can be registered via registerAudioOverride()
const assetUrlMap = new Map<AudioAssetId, string>([
  [BGM_ASSET_ID, '/audio/bgm_cozy_cmu.wav'],
  ...FILE_BACKED_SOUND_IDS.map((id): [AudioAssetId, string] => [id, `/audio/${id}.wav`]),
]);

// --- Internal state ---
let sfxEnabled = readStoredBool(STORAGE_KEYS.sfxEnabled, true);
let bgmEnabled = readStoredBool(STORAGE_KEYS.bgmEnabled, true);
let masterVolume = readStoredVolume(STORAGE_KEYS.masterVolume, 0.75);

// Remember pre-mute preferences for toggleAllMute()
let preMuteState: { sfxEnabled: boolean; bgmEnabled: boolean; masterVolume: number } = {
  sfxEnabled: true,
  bgmEnabled: true,
  masterVolume: 0.75,
};

let audioCtx: AudioContext | null = null;
let masterGainNode: GainNode | null = null;
let sfxGainNode: GainNode | null = null;
let bgmGainNode: GainNode | null = null;

const rawArrayBuffers = new Map<AudioAssetId, ArrayBuffer>();
const decodedBuffers = new Map<AudioAssetId, AudioBuffer>();
const loadingPromises = new Map<AudioAssetId, Promise<AudioBuffer | null>>();

let bgmWanted = false;
let bgmDucked = false;
let bgmPlaying = false;
let bgmSourceNode: AudioBufferSourceNode | null = null;
let bgmFallbackTimer: ReturnType<typeof setInterval> | null = null;
let bgmFallbackStep = 0;
let bgmStopTimeout: ReturnType<typeof setTimeout> | null = null;
let bgmPendingStopNode: AudioBufferSourceNode | null = null;

let noiseBufferCache: AudioBuffer | null = null;
let preloadInitiated = false;
let lifecycleBound = false;

const listeners = new Set<SoundSettingsListener>();
const playedLog: SoundPlayEntry[] = [];

// --- Storage helpers (never throw) ---
function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    if (raw === 'true' || raw === '1') return true;
    if (raw === 'false' || raw === '0') return false;
    return fallback;
  } catch {
    return fallback;
  }
}

function readStoredVolume(key: string, fallback: number): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return clamp01(parsed);
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.75;
  return Math.max(0, Math.min(1, v));
}

function isTabHidden(): boolean {
  try {
    return typeof document !== 'undefined' && document.hidden === true;
  } catch {
    return false;
  }
}

function computeMuted(): boolean {
  return (!sfxEnabled && !bgmEnabled) || masterVolume <= 0.001;
}

// --- Deterministic QA/Telemetry hook ---
function syncTelemetry(): SoundLogState {
  const snapshot: SoundLogState = {
    played: playedLog,
    sfxEnabled,
    bgmEnabled,
    masterVolume,
    bgmPlaying,
    bgmDucked,
    loadedBuffers: Array.from(decodedBuffers.keys()).sort(),
  };
  try {
    if (typeof window !== 'undefined') {
      (window as unknown as { __W2W_SOUND_LOG__?: SoundLogState }).__W2W_SOUND_LOG__ = snapshot;
    }
  } catch {
    // Ignore restricted window globals
  }
  return snapshot;
}

function recordPlay(id: SoundId, source: 'file' | 'synth' | 'muted'): void {
  playedLog.push({ id, ts: Date.now(), source });
  if (playedLog.length > MAX_LOG_ENTRIES) {
    playedLog.splice(0, playedLog.length - MAX_LOG_ENTRIES);
  }
  syncTelemetry();
}

function emitSettingsChange(): void {
  const current = getSoundSettings();
  syncTelemetry();
  for (const listener of listeners) {
    try {
      listener(current);
    } catch {
      // Isolate listener errors
    }
  }
}

// --- AudioContext creation & unlock ---
function getAudioContextConstructor(): (typeof AudioContext) | null {
  try {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return w.AudioContext ?? w.webkitAudioContext ?? null;
  } catch {
    return null;
  }
}

function ensureAudioContext(): AudioContext | null {
  if (audioCtx) return audioCtx;
  try {
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    const sfx = ctx.createGain();
    const bgm = ctx.createGain();

    master.gain.value = masterVolume;
    sfx.gain.value = sfxEnabled ? 1 : 0;
    bgm.gain.value = 0;

    sfx.connect(master);
    bgm.connect(master);
    master.connect(ctx.destination);

    audioCtx = ctx;
    masterGainNode = master;
    sfxGainNode = sfx;
    bgmGainNode = bgm;
    return ctx;
  } catch {
    return null;
  }
}

function unlockAudioContext(): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        if (bgmWanted && bgmEnabled && !bgmDucked && !isTabHidden()) {
          if (!bgmPlaying) {
            startBgmInternal();
          } else if (bgmGainNode && audioCtx) {
            rampGain(bgmGainNode, BGM_BASE_GAIN, 0.45);
          }
        }
      }).catch(() => {});
    }
    if (!preloadInitiated) {
      void preloadAudioAssets();
    } else if (rawArrayBuffers.size > decodedBuffers.size) {
      // Decode any fetched raw buffers now that AudioContext exists
      for (const [id, raw] of rawArrayBuffers.entries()) {
        if (!decodedBuffers.has(id)) {
          void decodeAssetBuffer(id, raw);
        }
      }
    }
  } catch {
    // Never throw
  }
}

function rampGain(node: GainNode | null, target: number, durationSec: number): void {
  if (!node || !audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(Math.max(0, target), now + Math.max(0.01, durationSec));
  } catch {
    try {
      node.gain.value = Math.max(0, target);
    } catch {
      // Ignore
    }
  }
}

// --- Asset loading & optional `.mp3` / custom URL overrides ---
function readWindowOverrides(): void {
  try {
    if (typeof window === 'undefined') return;
    const overrides = (window as unknown as { __W2W_AUDIO_OVERRIDES__?: Record<string, string> })
      .__W2W_AUDIO_OVERRIDES__;
    if (!overrides || typeof overrides !== 'object') return;
    for (const [k, url] of Object.entries(overrides)) {
      if (typeof url === 'string' && url.length > 0) {
        assetUrlMap.set(k as AudioAssetId, url);
      }
    }
  } catch {
    // Ignore
  }
}

async function decodeAssetBuffer(id: AudioAssetId, raw: ArrayBuffer): Promise<AudioBuffer | null> {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return null;
    // Copy buffer because decodeAudioData detaches the ArrayBuffer
    const copy = raw.slice(0);
    const decoded = await ctx.decodeAudioData(copy);
    decodedBuffers.set(id, decoded);
    syncTelemetry();

    // If BGM finished loading while fallback ambient synth was playing, hot-swap smoothly!
    if (id === BGM_ASSET_ID && bgmWanted && bgmEnabled && !bgmDucked && !isTabHidden() && !bgmSourceNode) {
      startBgmInternal();
    }
    return decoded;
  } catch {
    return null;
  }
}

async function loadAsset(id: AudioAssetId): Promise<AudioBuffer | null> {
  if (decodedBuffers.has(id)) return decodedBuffers.get(id) ?? null;
  const existing = loadingPromises.get(id);
  if (existing) return existing;

  const url = assetUrlMap.get(id);
  if (!url || typeof fetch !== 'function') return null;

  const promise = (async () => {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const buf = await response.arrayBuffer();
      if (!buf || buf.byteLength < 44) return null;
      rawArrayBuffers.set(id, buf);
      return await decodeAssetBuffer(id, buf);
    } catch {
      return null;
    } finally {
      loadingPromises.delete(id);
    }
  })();

  loadingPromises.set(id, promise);
  return promise;
}

/**
 * Preload and decode all shipped `.wav` assets (and any registered custom overrides).
 * Safe to call multiple times; never throws.
 */
export async function preloadAudioAssets(): Promise<void> {
  preloadInitiated = true;
  try {
    readWindowOverrides();
    const ids = Array.from(assetUrlMap.keys());
    await Promise.allSettled(ids.map((id) => loadAsset(id)));
  } catch {
    // Never throw
  }
}

/**
 * Register a custom audio override URL (e.g. `/audio/mascot_elephant_cheer.mp3`)
 * for any sound ID or `bgm_cozy_cmu`, and immediately attempt to load & decode it.
 */
export async function registerAudioOverride(id: AudioAssetId, url: string): Promise<boolean> {
  try {
    if (!url || typeof url !== 'string') return false;
    assetUrlMap.set(id, url);
    decodedBuffers.delete(id);
    rawArrayBuffers.delete(id);
    const loaded = await loadAsset(id);
    return loaded !== null;
  } catch {
    return false;
  }
}

// --- BGM Controller ---
function clearBgmFallback(): void {
  if (bgmFallbackTimer !== null) {
    clearInterval(bgmFallbackTimer);
    bgmFallbackTimer = null;
  }
}

function flushPendingStopNode(): void {
  if (bgmStopTimeout !== null) {
    clearTimeout(bgmStopTimeout);
    bgmStopTimeout = null;
  }
  if (bgmPendingStopNode) {
    try {
      bgmPendingStopNode.stop();
    } catch {
      // Already stopped
    }
    try {
      bgmPendingStopNode.disconnect();
    } catch {
      // Ignore
    }
    bgmPendingStopNode = null;
  }
}

function playBgmFallbackPluck(): void {
  try {
    if (!audioCtx || !bgmGainNode || audioCtx.state !== 'running') return;
    if (!bgmWanted || !bgmEnabled || bgmDucked || isTabHidden()) return;
    // Gentle C major pentatonic Chiang Mai kalimba ambient progression
    const pattern = [
      523.25, 659.25, 783.99, 880.0,
      783.99, 659.25, 587.33, 523.25,
      440.0, 523.25, 659.25, 783.99,
      659.25, 587.33, 523.25, 392.0,
    ];
    const freq = pattern[bgmFallbackStep % pattern.length];
    bgmFallbackStep++;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const harm = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    harm.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    harm.frequency.setValueAtTime(freq * 2, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    const hGain = audioCtx.createGain();
    hGain.gain.value = 0.12;

    osc.connect(g);
    harm.connect(hGain);
    hGain.connect(g);
    g.connect(bgmGainNode);

    osc.start(now);
    harm.start(now);
    osc.stop(now + 0.76);
    harm.stop(now + 0.76);
  } catch {
    // Ignore
  }
}

function startBgmInternal(): void {
  try {
    flushPendingStopNode();
    if (!bgmWanted || !bgmEnabled || bgmDucked || isTabHidden()) {
      bgmPlaying = false;
      syncTelemetry();
      return;
    }

    const ctx = ensureAudioContext();
    if (!ctx || !bgmGainNode) {
      // Even in headless environments without AudioContext, reflect logical BGM state cleanly
      bgmPlaying = true;
      syncTelemetry();
      return;
    }

    const buffer = decodedBuffers.get(BGM_ASSET_ID);
    if (buffer) {
      clearBgmFallback();
      if (bgmSourceNode) {
        rampGain(bgmGainNode, BGM_BASE_GAIN, 0.45);
        bgmPlaying = true;
        syncTelemetry();
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(bgmGainNode);
      bgmGainNode.gain.cancelScheduledValues(ctx.currentTime);
      bgmGainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
      bgmGainNode.gain.linearRampToValueAtTime(BGM_BASE_GAIN, ctx.currentTime + 0.65);
      src.start(0);
      bgmSourceNode = src;
      bgmPlaying = true;
      syncTelemetry();
      return;
    }

    // Buffer not decoded yet -> kick off load and run gentle Web Audio pentatonic ambient fallback
    void loadAsset(BGM_ASSET_ID);
    rampGain(bgmGainNode, BGM_BASE_GAIN, 0.45);
    if (bgmFallbackTimer === null) {
      playBgmFallbackPluck();
      bgmFallbackTimer = setInterval(playBgmFallbackPluck, 620);
    }
    bgmPlaying = true;
    syncTelemetry();
  } catch {
    // Never throw
  }
}

function fadeOutAndPauseBgm(fadeSec = 0.24): void {
  try {
    flushPendingStopNode();
    clearBgmFallback();
    bgmPlaying = false;
    syncTelemetry();

    if (bgmGainNode && audioCtx) {
      rampGain(bgmGainNode, 0, fadeSec);
    }
    if (bgmSourceNode) {
      bgmPendingStopNode = bgmSourceNode;
      bgmSourceNode = null;
      bgmStopTimeout = setTimeout(() => {
        flushPendingStopNode();
      }, Math.ceil(fadeSec * 1000) + 40);
    }
  } catch {
    // Never throw
  }
}

export function startBgm(): void {
  try {
    bindLifecycleListeners();
    bgmWanted = true;
    if (!preloadInitiated) {
      void preloadAudioAssets();
    }
    if (!bgmEnabled || bgmDucked || isTabHidden()) {
      bgmPlaying = false;
      syncTelemetry();
      return;
    }
    startBgmInternal();
  } catch {
    // Never throw
  }
}

export function stopBgm(): void {
  try {
    bgmWanted = false;
    fadeOutAndPauseBgm(0.25);
  } catch {
    // Never throw
  }
}

/**
 * Duck/pause cozy BGM smoothly during Scan / camera video recording so BGM
 * never bleeds into the microphone, then resume smoothly when leaving Scan.
 */
export function setScanDucking(isScanning: boolean): void {
  try {
    const next = Boolean(isScanning);
    if (bgmDucked === next) {
      syncTelemetry();
      return;
    }
    bgmDucked = next;
    if (bgmDucked) {
      fadeOutAndPauseBgm(0.20);
    } else if (bgmWanted && bgmEnabled && !isTabHidden()) {
      startBgmInternal();
    } else {
      syncTelemetry();
    }
  } catch {
    // Never throw
  }
}

// --- Web Audio API Cozy Synthesizer (All 29 sounds + instant fallbacks) ---
function getNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
  try {
    if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
      return noiseBufferCache;
    }
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x51a7c3;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 2147483648) - 1;
    }
    noiseBufferCache = buffer;
    return buffer;
  } catch {
    return null;
  }
}

function synthMarimbaNote(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  freq: number,
  gainAmount: number,
  decaySec: number,
): void {
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const g1 = ctx.createGain();
  const g2 = ctx.createGain();

  osc1.type = 'sine';
  osc2.type = 'triangle';
  osc1.frequency.setValueAtTime(freq, startTime);
  osc2.frequency.setValueAtTime(freq * 3.98, startTime);

  g1.gain.setValueAtTime(0.0001, startTime);
  g1.gain.linearRampToValueAtTime(gainAmount, startTime + 0.004);
  g1.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

  g2.gain.setValueAtTime(0.0001, startTime);
  g2.gain.linearRampToValueAtTime(gainAmount * 0.22, startTime + 0.003);
  g2.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.08, decaySec * 0.3));

  osc1.connect(g1);
  osc2.connect(g2);
  g1.connect(dest);
  g2.connect(dest);

  osc1.start(startTime);
  osc2.start(startTime);
  osc1.stop(startTime + decaySec + 0.02);
  osc2.stop(startTime + Math.min(0.1, decaySec) + 0.02);
}

function synthBellNote(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  freq: number,
  gainAmount: number,
  decaySec: number,
): void {
  const ratios: Array<[number, number, number]> = [
    [1.0, 0.72, 1.0],
    [2.0, 0.28, 0.65],
    [2.76, 0.16, 0.42],
  ];
  for (const [ratio, weight, dMul] of ratios) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * ratio, startTime);
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(gainAmount * weight, startTime + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec * dMul);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + decaySec * dMul + 0.02);
  }
}

function synthWoodPop(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  fStart: number,
  fEnd: number,
  gainAmount: number,
  durSec: number,
): void {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(fStart, startTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), startTime + durSec);

  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gainAmount, startTime + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + durSec);

  osc.connect(g);
  g.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + durSec + 0.02);
}

function synthFilteredNoise(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  freqStart: number,
  freqEnd: number,
  q: number,
  gainAmount: number,
  durSec: number,
): void {
  const buf = getNoiseBuffer(ctx);
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freqStart, startTime);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), startTime + durSec);
  filter.Q.value = q;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gainAmount, startTime + Math.min(0.02, durSec * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + durSec);

  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(startTime);
  src.stop(startTime + durSec + 0.02);
}

function playSynthSound(id: SoundId): void {
  const ctx = ensureAudioContext();
  const dest = sfxGainNode;
  if (!ctx || !dest) return;
  const now = ctx.currentTime + 0.002;
  const vol = SFX_MIX_GAIN[id] ?? 0.55;

  switch (id) {
    // --- Core UI ---
    case 'ui_tap':
      synthWoodPop(ctx, dest, now, 620, 420, vol * 0.72, 0.055);
      synthMarimbaNote(ctx, dest, now, 880, vol * 0.24, 0.045);
      break;

    case 'ui_confirm':
      synthMarimbaNote(ctx, dest, now, 523.25, vol * 0.65, 0.14);
      synthMarimbaNote(ctx, dest, now + 0.065, 783.99, vol * 0.75, 0.22);
      break;

    case 'ui_switch':
      synthWoodPop(ctx, dest, now, 480, 740, vol * 0.60, 0.065);
      synthMarimbaNote(ctx, dest, now + 0.01, 1046.5, vol * 0.22, 0.06);
      break;

    case 'ui_modal_open':
      synthFilteredNoise(ctx, dest, now, 650, 2100, 1.4, vol * 0.34, 0.16);
      synthMarimbaNote(ctx, dest, now + 0.02, 523.25, vol * 0.40, 0.14);
      synthMarimbaNote(ctx, dest, now + 0.07, 659.25, vol * 0.45, 0.18);
      break;

    case 'ui_modal_close':
      synthFilteredNoise(ctx, dest, now, 1800, 520, 1.4, vol * 0.30, 0.14);
      synthMarimbaNote(ctx, dest, now, 659.25, vol * 0.36, 0.11);
      synthMarimbaNote(ctx, dest, now + 0.05, 440.0, vol * 0.40, 0.14);
      break;

    case 'ui_error':
      // Cozy soft wooden double-bonk (friendly, never harsh buzzer!)
      synthWoodPop(ctx, dest, now, 280, 195, vol * 0.75, 0.11);
      synthWoodPop(ctx, dest, now + 0.10, 230, 160, vol * 0.70, 0.13);
      break;

    // --- World 3D ---
    case 'world_place':
      synthWoodPop(ctx, dest, now, 270, 125, vol * 0.85, 0.11);
      synthMarimbaNote(ctx, dest, now + 0.015, 783.99, vol * 0.42, 0.12);
      synthFilteredNoise(ctx, dest, now + 0.015, 2800, 3800, 1.5, vol * 0.28, 0.14);
      break;

    case 'world_move':
      synthWoodPop(ctx, dest, now, 340, 520, vol * 0.62, 0.08);
      synthFilteredNoise(ctx, dest, now, 1200, 2200, 1.8, vol * 0.22, 0.09);
      break;

    case 'world_rotate':
      synthWoodPop(ctx, dest, now, 720, 980, vol * 0.56, 0.055);
      synthMarimbaNote(ctx, dest, now + 0.02, 1174.66, vol * 0.28, 0.075);
      break;

    case 'world_store':
      synthWoodPop(ctx, dest, now, 560, 260, vol * 0.68, 0.12);
      synthMarimbaNote(ctx, dest, now + 0.04, 392.0, vol * 0.36, 0.14);
      break;

    case 'world_paint':
      synthFilteredNoise(ctx, dest, now, 1400, 3600, 1.2, vol * 0.36, 0.16);
      synthBellNote(ctx, dest, now + 0.03, 987.77, vol * 0.35, 0.22);
      synthBellNote(ctx, dest, now + 0.08, 1318.51, vol * 0.30, 0.22);
      break;

    case 'world_expand':
      synthFilteredNoise(ctx, dest, now, 500, 1900, 1.0, vol * 0.32, 0.55);
      [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        synthMarimbaNote(ctx, dest, now + idx * 0.07, f, vol * 0.45, 0.35);
      });
      break;

    case 'world_snapshot':
      synthFilteredNoise(ctx, dest, now, 3200, 2400, 1.6, vol * 0.72, 0.038);
      synthFilteredNoise(ctx, dest, now + 0.058, 2500, 1800, 1.6, vol * 0.52, 0.042);
      synthBellNote(ctx, dest, now + 0.07, 1318.51, vol * 0.20, 0.12);
      break;

    // --- Scan & Reward ---
    case 'scan_rec_start':
      synthMarimbaNote(ctx, dest, now, 587.33, vol * 0.58, 0.12);
      synthBellNote(ctx, dest, now + 0.07, 880.0, vol * 0.52, 0.24);
      break;

    case 'scan_rec_stop':
      synthMarimbaNote(ctx, dest, now, 880.0, vol * 0.54, 0.12);
      synthMarimbaNote(ctx, dest, now + 0.07, 587.33, vol * 0.58, 0.20);
      break;

    case 'reward_ep_gain':
      synthBellNote(ctx, dest, now, 1318.51, vol * 0.42, 0.22);
      synthBellNote(ctx, dest, now + 0.07, 1975.53, vol * 0.42, 0.26);
      [523.25, 783.99, 880.0, 1046.5].forEach((f, idx) => {
        synthMarimbaNote(ctx, dest, now + 0.04 + idx * 0.08, f, vol * 0.55, 0.28);
      });
      break;

    case 'mascot_elephant_cheer': {
      // Adorable cartoon baby elephant chirp fallback
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(430, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.15);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.23);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.34);

      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(1050, now);
      filt.Q.value = 1.6;

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * 0.65, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      osc.connect(filt);
      filt.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.40);
      synthBellNote(ctx, dest, now + 0.18, 1046.5, vol * 0.30, 0.22);
      break;
    }

    // --- Spin Wheel ---
    case 'spin_tick':
      synthWoodPop(ctx, dest, now, 1220, 640, vol * 0.72, 0.032);
      break;

    case 'spin_win_normal':
      synthMarimbaNote(ctx, dest, now, 659.25, vol * 0.62, 0.18);
      synthMarimbaNote(ctx, dest, now + 0.08, 783.99, vol * 0.66, 0.20);
      synthMarimbaNote(ctx, dest, now + 0.16, 1046.5, vol * 0.74, 0.34);
      synthBellNote(ctx, dest, now + 0.17, 1567.98, vol * 0.26, 0.30);
      break;

    case 'spin_win_jackpot':
      [523.25, 659.25, 783.99, 880.0, 1046.5, 783.99, 1046.5].forEach((f, idx) => {
        synthMarimbaNote(ctx, dest, now + idx * 0.085, f, vol * 0.60, 0.34);
      });
      synthBellNote(ctx, dest, now + 0.52, 1567.98, vol * 0.40, 0.45);
      synthBellNote(ctx, dest, now + 0.64, 2093.0, vol * 0.35, 0.45);
      break;

    // --- Cards ---
    case 'card_buy':
      synthBellNote(ctx, dest, now, 1174.66, vol * 0.46, 0.18);
      synthMarimbaNote(ctx, dest, now + 0.055, 659.25, vol * 0.56, 0.18);
      synthMarimbaNote(ctx, dest, now + 0.11, 1046.5, vol * 0.64, 0.26);
      break;

    case 'card_upgrade':
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        synthMarimbaNote(ctx, dest, now + idx * 0.08, f, vol * 0.62, 0.26);
      });
      synthBellNote(ctx, dest, now + 0.25, 1567.98, vol * 0.30, 0.28);
      break;

    case 'card_preview':
      synthFilteredNoise(ctx, dest, now, 1800, 3400, 1.8, vol * 0.32, 0.09);
      synthBellNote(ctx, dest, now + 0.02, 1046.5, vol * 0.28, 0.16);
      break;

    // --- Quests / Notif / CM Passport ---
    case 'quest_claim':
      synthWoodPop(ctx, dest, now, 440, 700, vol * 0.66, 0.075);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        synthMarimbaNote(ctx, dest, now + 0.08 + idx * 0.03, f, vol * 0.46, 0.30);
      });
      break;

    case 'passport_stamp':
      synthWoodPop(ctx, dest, now, 175, 58, vol * 0.90, 0.085);
      synthFilteredNoise(ctx, dest, now, 1700, 900, 1.2, vol * 0.45, 0.06);
      synthBellNote(ctx, dest, now + 0.14, 880.0, vol * 0.56, 0.48);
      synthBellNote(ctx, dest, now + 0.21, 1318.51, vol * 0.38, 0.42);
      break;

    case 'notif_ping':
      synthBellNote(ctx, dest, now, 1046.5, vol * 0.50, 0.28);
      synthBellNote(ctx, dest, now + 0.09, 1318.51, vol * 0.40, 0.32);
      break;

    // --- Bin Finder / Social / Account ---
    case 'map_pin_tap':
      synthWoodPop(ctx, dest, now, 520, 860, vol * 0.62, 0.07);
      synthMarimbaNote(ctx, dest, now + 0.02, 1046.5, vol * 0.32, 0.12);
      break;

    case 'social_visit':
      synthFilteredNoise(ctx, dest, now, 900, 2400, 1.3, vol * 0.24, 0.18);
      synthMarimbaNote(ctx, dest, now + 0.01, 392.0, vol * 0.48, 0.16);
      synthMarimbaNote(ctx, dest, now + 0.075, 523.25, vol * 0.54, 0.20);
      synthMarimbaNote(ctx, dest, now + 0.14, 659.25, vol * 0.60, 0.28);
      break;

    case 'account_welcome':
      [523.25, 587.33, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        synthMarimbaNote(ctx, dest, now + idx * 0.095, f, vol * 0.54, 0.32);
      });
      synthBellNote(ctx, dest, now + 0.40, 1567.98, vol * 0.26, 0.36);
      break;
  }
}

// --- Public Playback API ---
export function playSound(id: SoundId): void {
  try {
    bindLifecycleListeners();
    if (!sfxEnabled || masterVolume <= 0.001) {
      recordPlay(id, 'muted');
      return;
    }

    const ctx = ensureAudioContext();
    const buffer = decodedBuffers.get(id);

    if (buffer && ctx && sfxGainNode) {
      try {
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const src = ctx.createBufferSource();
        const gain = ctx.createGain();
        src.buffer = buffer;
        gain.gain.value = SFX_MIX_GAIN[id] ?? 0.7;
        src.connect(gain);
        gain.connect(sfxGainNode);
        src.start(0);
        recordPlay(id, 'file');
        return;
      } catch {
        // Fall through to synth fallback
      }
    }

    // Trigger lazy decode for file-backed sounds if not yet preloaded
    if (assetUrlMap.has(id) && !decodedBuffers.has(id)) {
      void loadAsset(id);
    }

    try {
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      playSynthSound(id);
    } catch {
      // Ignore synthesis error in unsupported environments
    }
    recordPlay(id, 'synth');
  } catch {
    // Must NEVER throw
  }
}

export function playTestSound(): void {
  playSound('reward_ep_gain');
}

// --- Settings & Reactive Subscription API ---
export function getSoundSettings(): SoundSettings {
  return {
    sfxEnabled,
    bgmEnabled,
    masterVolume,
    muted: computeMuted(),
  };
}

export function subscribeSoundSettings(listener: SoundSettingsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setSfxEnabled(enabled: boolean): void {
  try {
    const next = Boolean(enabled);
    sfxEnabled = next;
    writeStorage(STORAGE_KEYS.sfxEnabled, String(next));
    if (sfxGainNode && audioCtx) {
      rampGain(sfxGainNode, next ? 1 : 0, 0.04);
    }
    if (next) {
      preMuteState.sfxEnabled = true;
    }
    emitSettingsChange();
  } catch {
    // Never throw
  }
}

export function setBgmEnabled(enabled: boolean): void {
  try {
    const next = Boolean(enabled);
    bgmEnabled = next;
    writeStorage(STORAGE_KEYS.bgmEnabled, String(next));
    if (next) {
      preMuteState.bgmEnabled = true;
      if (bgmWanted && !bgmDucked && !isTabHidden()) {
        startBgmInternal();
      }
    } else {
      fadeOutAndPauseBgm(0.22);
    }
    emitSettingsChange();
  } catch {
    // Never throw
  }
}

export function setMasterVolume(volume: number): void {
  try {
    const next = clamp01(volume);
    masterVolume = next;
    writeStorage(STORAGE_KEYS.masterVolume, next.toFixed(3));
    if (next > 0.001) {
      preMuteState.masterVolume = next;
    }
    if (masterGainNode && audioCtx) {
      rampGain(masterGainNode, next, 0.06);
    }
    emitSettingsChange();
  } catch {
    // Never throw
  }
}

/**
 * Smart mute toggle:
 *  - When currently audible -> saves current flags/volume and mutes both SFX & BGM (returns `true` = muted).
 *  - When currently muted -> restores prior SFX & BGM flags and audible volume (returns `false` = unmuted).
 */
export function toggleAllMute(): boolean {
  try {
    const currentlyMuted = computeMuted();
    if (!currentlyMuted) {
      preMuteState = {
        sfxEnabled,
        bgmEnabled,
        masterVolume: masterVolume > 0.05 ? masterVolume : 0.75,
      };
      sfxEnabled = false;
      bgmEnabled = false;
      writeStorage(STORAGE_KEYS.sfxEnabled, 'false');
      writeStorage(STORAGE_KEYS.bgmEnabled, 'false');
      if (sfxGainNode && audioCtx) rampGain(sfxGainNode, 0, 0.04);
      fadeOutAndPauseBgm(0.20);
      emitSettingsChange();
      return true;
    }

    sfxEnabled = preMuteState.sfxEnabled || (!preMuteState.sfxEnabled && !preMuteState.bgmEnabled);
    bgmEnabled = preMuteState.bgmEnabled || (!preMuteState.sfxEnabled && !preMuteState.bgmEnabled);
    if (masterVolume <= 0.001) {
      masterVolume = preMuteState.masterVolume > 0.05 ? preMuteState.masterVolume : 0.75;
      writeStorage(STORAGE_KEYS.masterVolume, masterVolume.toFixed(3));
    }
    writeStorage(STORAGE_KEYS.sfxEnabled, String(sfxEnabled));
    writeStorage(STORAGE_KEYS.bgmEnabled, String(bgmEnabled));

    if (masterGainNode && audioCtx) rampGain(masterGainNode, masterVolume, 0.06);
    if (sfxGainNode && audioCtx) rampGain(sfxGainNode, sfxEnabled ? 1 : 0, 0.04);
    if (bgmEnabled && bgmWanted && !bgmDucked && !isTabHidden()) {
      startBgmInternal();
    }
    emitSettingsChange();
    return false;
  } catch {
    return computeMuted();
  }
}

export function getSoundTelemetry(): SoundLogState {
  return syncTelemetry();
}

// --- Browser lifecycle & Autoplay Unlock ---
function handleVisibilityChange(): void {
  try {
    if (isTabHidden()) {
      if (bgmPlaying) {
        fadeOutAndPauseBgm(0.18);
      }
      if (audioCtx && audioCtx.state === 'running') {
        void audioCtx.suspend().catch(() => {});
      }
    } else {
      if (audioCtx && audioCtx.state === 'suspended') {
        void audioCtx.resume().catch(() => {});
      }
      if (bgmWanted && bgmEnabled && !bgmDucked) {
        startBgmInternal();
      }
    }
  } catch {
    // Never throw
  }
}

function bindLifecycleListeners(): void {
  if (lifecycleBound) return;
  lifecycleBound = true;
  try {
    if (typeof window !== 'undefined') {
      const onFirstGesture = () => {
        unlockAudioContext();
        if (audioCtx && audioCtx.state === 'running') {
          window.removeEventListener('pointerdown', onFirstGesture, { capture: true });
          window.removeEventListener('keydown', onFirstGesture, { capture: true });
        }
      };
      window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
      window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
  } catch {
    // Never throw
  }
}

// Initialize telemetry & eager non-blocking preload on module load in browser environments
try {
  readWindowOverrides();
  syncTelemetry();
  bindLifecycleListeners();
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    void preloadAudioAssets();
  }
} catch {
  // Never throw at module evaluation
}
