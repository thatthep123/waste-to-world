import type { Language } from './catalog';

export const STORAGE_KEYS = {
  CONSENT: 'w2w_consent_v1',
  CAMERA_PERMISSION: 'w2w_camera_permission_v1',
  CAMERA_GATE_DONE: 'w2w_camera_gate_done_v1',
  LANGUAGE: 'w2w_lang_v1',
  ACCOUNTS: 'w2w_accounts_v1',
  SESSION: 'w2w_session_v1',
  PENDING_GUEST: 'w2w_pending_guest_v1',
  LEADERBOARD: 'w2w_leaderboard_v1',
  REMOVED_GUESTS: 'w2w_removed_guests_v1',
} as const;

export type CameraPermissionState = 'unknown' | 'granted' | 'denied' | 'unavailable';
export type CountryCode = 'TH' | 'US';

export type ProvinceOption = {
  code: string;
  th: string;
  en: string;
};

export const COUNTRIES: { code: CountryCode; th: string; en: string }[] = [
  { code: 'TH', th: 'ไทย', en: 'Thailand' },
  { code: 'US', th: 'สหรัฐอเมริกา', en: 'United States' },
];

export const PROVINCES_BY_COUNTRY: Record<CountryCode, ProvinceOption[]> = {
  TH: [
    { code: 'chiang-mai', th: 'เชียงใหม่', en: 'Chiang Mai' },
    { code: 'bangkok', th: 'กรุงเทพมหานคร', en: 'Bangkok' },
    { code: 'khon-kaen', th: 'ขอนแก่น', en: 'Khon Kaen' },
    { code: 'chonburi', th: 'ชลบุรี', en: 'Chonburi' },
    { code: 'phuket', th: 'ภูเก็ต', en: 'Phuket' },
    { code: 'chiang-rai', th: 'เชียงราย', en: 'Chiang Rai' },
    { code: 'lamphun', th: 'ลำพูน', en: 'Lamphun' },
    { code: 'songkhla', th: 'สงขลา', en: 'Songkhla' },
  ],
  US: [
    { code: 'california', th: 'แคลิฟอร์เนีย (California)', en: 'California' },
    { code: 'new-york', th: 'นิวยอร์ก (New York)', en: 'New York' },
    { code: 'texas', th: 'เท็กซัส (Texas)', en: 'Texas' },
    { code: 'washington', th: 'วอชิงตัน (Washington)', en: 'Washington' },
    { code: 'florida', th: 'ฟลอริดา (Florida)', en: 'Florida' },
    { code: 'illinois', th: 'อิลลินอยส์ (Illinois)', en: 'Illinois' },
    { code: 'massachusetts', th: 'แมสซาชูเซตส์ (Massachusetts)', en: 'Massachusetts' },
  ],
};

export function isValidCountry(value: unknown): value is CountryCode {
  return value === 'TH' || value === 'US';
}

export function findProvinceOption(country: CountryCode, provinceValue: string): ProvinceOption | undefined {
  const clean = provinceValue.trim().toLowerCase();
  if (!clean) return undefined;
  return PROVINCES_BY_COUNTRY[country].find(
    opt =>
      opt.code.toLowerCase() === clean ||
      opt.th.toLowerCase() === clean ||
      opt.en.toLowerCase() === clean
  );
}

export function formatLocation(
  country?: CountryCode,
  province?: string,
  lang: Language = 'th'
): string | null {
  if (!country || !isValidCountry(country)) return null;
  const countryMeta = COUNTRIES.find(c => c.code === country);
  const countryLabel = countryMeta ? (lang === 'th' ? countryMeta.th : countryMeta.en) : country;
  if (!province) return countryLabel;
  const provMeta = findProvinceOption(country, province);
  const provLabel = provMeta ? (lang === 'th' ? provMeta.th : provMeta.en) : province;
  return `${countryLabel} · ${provLabel}`;
}

export type RegisteredAccount = {
  key: string; // trimmed lowercase username/email
  username: string;
  displayName: string;
  country: CountryCode;
  province: string; // canonical province code (e.g. 'chiang-mai', 'california')
  avatar: number;
  createdAt: string;
  migratedFromGuestId?: string;
  migratedFromGuestName?: string;
};

export type AuthSession =
  | { type: 'guest'; guestId: string; displayName: string; avatar: number }
  | {
      type: 'account';
      username: string;
      displayName: string;
      avatar: number;
      country?: CountryCode;
      province?: string;
    };

export type PlayerStatsSnapshot = {
  ep: number;
  coins: number;
  score: number;
  level: number;
  restored: number;
  travel?: boolean;
};

export type PendingGuestMigration = {
  guestId: string;
  guestName: string;
  avatar: number;
  ep: number;
  coins: number;
  score: number;
  level: number;
  restored: number;
  travel: boolean;
  updatedAt: string;
};

export type LeaderboardEntry = {
  id: string;
  code: string;
  name: string;
  avatar: number;
  isGuest: boolean;
  country?: CountryCode;
  province?: string;
  ep: number;
  score: number;
  level: number;
  restored: number;
  likes: number;
  travel: boolean;
  updatedAt: string;
};

type RemovedGuestRecord = {
  id: string;
  name: string;
};

const DEFAULT_NPCS: LeaderboardEntry[] = [
  {
    id: 'npc:cmu-doi-suthep',
    code: 'CMU00001',
    name: 'น้องช้างดอยสุเทพ',
    avatar: 0,
    isGuest: false,
    country: 'TH',
    province: 'chiang-mai',
    ep: 320,
    score: 680,
    level: 4,
    restored: 9,
    likes: 14,
    travel: true,
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'npc:cmu-ang-kaew',
    code: 'CMU00002',
    name: 'อ่างแก้ว Eco',
    avatar: 1,
    isGuest: false,
    country: 'TH',
    province: 'chiang-mai',
    ep: 210,
    score: 420,
    level: 3,
    restored: 6,
    likes: 9,
    travel: true,
    updatedAt: '2026-12-01T09:00:00.000Z',
  },
  {
    id: 'npc:cmu-ilc-green',
    code: 'CMU00003',
    name: 'ILC Green Club',
    avatar: 2,
    isGuest: false,
    country: 'TH',
    province: 'chiang-mai',
    ep: 145,
    score: 210,
    level: 2,
    restored: 4,
    likes: 6,
    travel: false,
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
];

function safeReadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJSON(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota failures in restricted environments
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function normalizeKey(identifier: string): string {
  return identifier.trim().toLowerCase();
}

export function makeCode(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 8);
}

// --- Consent & Camera & Language ---
export function getConsentAccepted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.CONSENT) === 'accepted';
  } catch {
    return false;
  }
}

export function saveConsentAccepted(): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.CONSENT, 'accepted');
  } catch {
    // ignore
  }
}

export function getCameraPermission(): CameraPermissionState {
  try {
    const val = window.localStorage.getItem(STORAGE_KEYS.CAMERA_PERMISSION);
    if (val === 'granted' || val === 'denied' || val === 'unavailable') return val;
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export function saveCameraPermission(status: CameraPermissionState, gateDone: boolean): void {
  try {
    if (status !== 'unknown') {
      window.localStorage.setItem(STORAGE_KEYS.CAMERA_PERMISSION, status);
    }
    if (gateDone) {
      window.localStorage.setItem(STORAGE_KEYS.CAMERA_GATE_DONE, '1');
    }
  } catch {
    // ignore
  }
}

export function getCameraGateDone(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.CAMERA_GATE_DONE) === '1';
  } catch {
    return false;
  }
}

export function getSavedLanguage(): Language {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.LANGUAGE);
    if (raw === 'en' || raw === 'th') return raw;
  } catch {
    // ignore
  }
  return 'th';
}

export function saveLanguage(lang: Language): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.LANGUAGE, lang);
  } catch {
    // ignore
  }
}

// --- Accounts & Session ---
export function getRegisteredAccounts(): RegisteredAccount[] {
  const saved=safeReadJSON<(RegisteredAccount&{password?:unknown})[]>(STORAGE_KEYS.ACCOUNTS,[]);
  if(!Array.isArray(saved))return [];
  const profiles=saved.filter(account=>account&&typeof account==='object');
  if(profiles.length===saved.length&&!profiles.some(account=>Object.hasOwn(account,'password')))return profiles;
  const clean=profiles.map(({password,...profile})=>profile);
  saveRegisteredAccounts(clean);
  return clean;
}

function saveRegisteredAccounts(accounts: RegisteredAccount[]): void {
  safeWriteJSON(STORAGE_KEYS.ACCOUNTS, accounts);
}

export function findRegisteredAccount(identifier: string): RegisteredAccount | undefined {
  const key = normalizeKey(identifier);
  if (!key) return undefined;
  return getRegisteredAccounts().find(acc => acc.key === key);
}

export function getAuthSession(): AuthSession | null {
  return safeReadJSON<AuthSession | null>(STORAGE_KEYS.SESSION, null);
}

export function saveAuthSession(session: AuthSession | null): void {
  if (!session) safeRemove(STORAGE_KEYS.SESSION);
  else safeWriteJSON(STORAGE_KEYS.SESSION, session);
}

export function getPendingGuestMigration(): PendingGuestMigration | null {
  return safeReadJSON<PendingGuestMigration | null>(STORAGE_KEYS.PENDING_GUEST, null);
}

export function savePendingGuestMigration(pending: PendingGuestMigration | null): void {
  if (!pending) safeRemove(STORAGE_KEYS.PENDING_GUEST);
  else safeWriteJSON(STORAGE_KEYS.PENDING_GUEST, pending);
}

export function getRemovedGuests(): RemovedGuestRecord[] {
  return safeReadJSON<RemovedGuestRecord[]>(STORAGE_KEYS.REMOVED_GUESTS, []);
}

function addRemovedGuest(id: string, name: string): void {
  const existing = getRemovedGuests();
  const normName = normalizeKey(name);
  if (existing.some(r => r.id === id && normalizeKey(r.name) === normName)) return;
  existing.push({ id, name });
  safeWriteJSON(STORAGE_KEYS.REMOVED_GUESTS, existing);
}

export function isRemovedGuest(id: string, name: string): boolean {
  const normName = normalizeKey(name);
  return getRemovedGuests().some(
    r => r.id === id || (normName && normalizeKey(r.name) === normName)
  );
}

// --- Leaderboard ---
export function getLeaderboard(): LeaderboardEntry[] {
  const stored = safeReadJSON<LeaderboardEntry[] | null>(STORAGE_KEYS.LEADERBOARD, null);
  if (stored && Array.isArray(stored)) return stored;
  safeWriteJSON(STORAGE_KEYS.LEADERBOARD, DEFAULT_NPCS);
  return [...DEFAULT_NPCS];
}

function saveLeaderboard(entries: LeaderboardEntry[]): void {
  safeWriteJSON(STORAGE_KEYS.LEADERBOARD, entries);
}

export function sessionLeaderboardId(session: AuthSession): string {
  return session.type === 'guest'
    ? `guest:${session.guestId}`
    : `acc:${normalizeKey(session.username)}`;
}

export function syncPlayerToLeaderboard(
  session: AuthSession,
  stats?: Partial<PlayerStatsSnapshot>
): LeaderboardEntry[] {
  const board = getLeaderboard();
  const id = sessionLeaderboardId(session);
  const now = new Date().toISOString();
  const existingIdx = board.findIndex(e => e.id === id);
  const existing = existingIdx >= 0 ? board[existingIdx] : undefined;

  const entry: LeaderboardEntry = {
    id,
    code: existing?.code ?? makeCode(id),
    name: session.displayName,
    avatar: session.avatar ?? existing?.avatar ?? 0,
    isGuest: session.type === 'guest',
    country: session.type === 'account' ? (session.country ?? existing?.country) : existing?.country,
    province: session.type === 'account' ? (session.province ?? existing?.province) : existing?.province,
    ep: stats?.ep ?? existing?.ep ?? 90,
    score: stats?.score ?? existing?.score ?? 0,
    level: stats?.level ?? existing?.level ?? 1,
    restored: stats?.restored ?? existing?.restored ?? 0,
    likes: existing?.likes ?? 0,
    travel: stats?.travel ?? existing?.travel ?? false,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    board[existingIdx] = entry;
  } else {
    board.push(entry);
  }
  saveLeaderboard(board);

  if (session.type === 'guest') {
    savePendingGuestMigration({
      guestId: session.guestId,
      guestName: session.displayName,
      avatar: entry.avatar,
      ep: entry.ep,
      coins: stats?.coins ?? 500,
      score: entry.score,
      level: entry.level,
      restored: entry.restored,
      travel: entry.travel,
      updatedAt: now,
    });
  }

  return board;
}

export function enterAsGuest(
  displayNameInput?: string,
  stats?: Partial<PlayerStatsSnapshot>
): AuthSession {
  const pending = getPendingGuestMigration();
  const cleanInput = displayNameInput?.trim();
  const guestId =
    pending?.guestId ??
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : String(Date.now()));
  const displayName = cleanInput || pending?.guestName || `Guest-${guestId.slice(0, 4).toUpperCase()}`;
  const session: AuthSession = {
    type: 'guest',
    guestId,
    displayName,
    avatar: pending?.avatar ?? 0,
  };
  saveAuthSession(session);
  syncPlayerToLeaderboard(session, stats);
  return session;
}

export function updatePlayerProfile(
  session: AuthSession,
  updates: { displayName?: string; avatar?: number },
  stats?: Partial<PlayerStatsSnapshot>
): AuthSession {
  const nextName = updates.displayName?.trim() || session.displayName;
  const nextAvatar = typeof updates.avatar === 'number' ? updates.avatar : session.avatar;

  if (session.type === 'guest' && nextName !== session.displayName) {
    const oldNorm = normalizeKey(session.displayName);
    const cleaned = getLeaderboard().filter(
      e => !(e.isGuest && e.id !== `guest:${session.guestId}` && normalizeKey(e.name) === oldNorm)
    );
    saveLeaderboard(cleaned);
  }

  const nextSession: AuthSession = { ...session, displayName: nextName, avatar: nextAvatar };
  saveAuthSession(nextSession);

  if (nextSession.type === 'account') {
    const accounts = getRegisteredAccounts();
    const key = normalizeKey(nextSession.username);
    const idx = accounts.findIndex(a => a.key === key);
    if (idx >= 0) {
      accounts[idx] = { ...accounts[idx], displayName: nextName, avatar: nextAvatar };
      saveRegisteredAccounts(accounts);
    }
  }

  syncPlayerToLeaderboard(nextSession, stats);
  return nextSession;
}

export function migrateGuestEntryToAccount(
  account: RegisteredAccount,
  currentStats?: Partial<PlayerStatsSnapshot>,
  clearPending = false
): { removedGuestName?: string; entries: LeaderboardEntry[] } {
  const pending = getPendingGuestMigration();
  const board = getLeaderboard();

  const guestIdsToRemove = new Set<string>();
  const guestNamesToRemove = new Set<string>();

  if (pending) {
    guestIdsToRemove.add(`guest:${pending.guestId}`);
    guestIdsToRemove.add(pending.guestId);
    guestNamesToRemove.add(normalizeKey(pending.guestName));
    addRemovedGuest(`guest:${pending.guestId}`, pending.guestName);
  }
  if (account.migratedFromGuestId) {
    guestIdsToRemove.add(`guest:${account.migratedFromGuestId}`);
    guestIdsToRemove.add(account.migratedFromGuestId);
  }
  if (account.migratedFromGuestName) {
    guestNamesToRemove.add(normalizeKey(account.migratedFromGuestName));
    addRemovedGuest(`guest:${account.migratedFromGuestId ?? 'prev'}`, account.migratedFromGuestName);
  }

  const matchingGuest = board.find(
    e =>
      e.isGuest &&
      (guestIdsToRemove.has(e.id) || guestNamesToRemove.has(normalizeKey(e.name)) || !!pending)
  );

  for (const entry of board) {
    if (
      entry.isGuest &&
      (guestIdsToRemove.has(entry.id) || guestNamesToRemove.has(normalizeKey(entry.name)) || !!pending)
    ) {
      addRemovedGuest(entry.id, entry.name);
    }
  }

  const filtered = board.filter(entry => {
    if (!entry.isGuest) return true;
    if (guestIdsToRemove.has(entry.id)) return false;
    if (guestNamesToRemove.has(normalizeKey(entry.name))) return false;
    if (pending || account.migratedFromGuestId) return false;
    return true;
  });

  const accId = `acc:${account.key}`;
  const existingAccIdx = filtered.findIndex(e => e.id === accId);
  const existingAcc = existingAccIdx >= 0 ? filtered[existingAccIdx] : undefined;

  const carriedEp = Math.max(
    currentStats?.ep ?? 0,
    pending?.ep ?? 0,
    matchingGuest?.ep ?? 0,
    existingAcc?.ep ?? 90
  );
  const carriedScore = Math.max(
    currentStats?.score ?? 0,
    pending?.score ?? 0,
    matchingGuest?.score ?? 0,
    existingAcc?.score ?? 0
  );
  const carriedLevel = Math.max(
    currentStats?.level ?? 1,
    pending?.level ?? 1,
    matchingGuest?.level ?? 1,
    existingAcc?.level ?? 1
  );
  const carriedRestored = Math.max(
    currentStats?.restored ?? 0,
    pending?.restored ?? 0,
    matchingGuest?.restored ?? 0,
    existingAcc?.restored ?? 0
  );

  const accountEntry: LeaderboardEntry = {
    id: accId,
    code: existingAcc?.code ?? makeCode(accId),
    name: account.displayName,
    avatar: account.avatar ?? pending?.avatar ?? matchingGuest?.avatar ?? 0,
    isGuest: false,
    country: account.country,
    province: account.province,
    ep: carriedEp,
    score: carriedScore,
    level: carriedLevel,
    restored: carriedRestored,
    likes: Math.max(existingAcc?.likes ?? 0, matchingGuest?.likes ?? 0),
    travel: Boolean(currentStats?.travel || pending?.travel || matchingGuest?.travel || existingAcc?.travel),
    updatedAt: new Date().toISOString(),
  };

  if (existingAccIdx >= 0) {
    filtered[existingAccIdx] = accountEntry;
  } else {
    filtered.push(accountEntry);
  }

  saveLeaderboard(filtered);
  if (clearPending) {
    savePendingGuestMigration(null);
  }

  return {
    removedGuestName: pending?.guestName ?? matchingGuest?.name ?? account.migratedFromGuestName,
    entries: filtered,
  };
}

export function rememberDemoProfile({
  username,
  displayName,
  country,
  province,
  currentStats,
}: {
  username: string;
  displayName?: string;
  country: string;
  province: string;
  currentStats?: Partial<PlayerStatsSnapshot>;
}):
  | { ok: true; account: RegisteredAccount; migratedGuestName?: string }
  | {
      ok: false;
      code:
        | 'EMPTY_USERNAME'
        | 'MISSING_COUNTRY'
        | 'MISSING_PROVINCE';
    } {
  const trimmedUser = username.trim();
  const key = normalizeKey(trimmedUser);
  if (key.length < 2) {
    return { ok: false, code: 'EMPTY_USERNAME' };
  }
  if (!isValidCountry(country)) {
    return { ok: false, code: 'MISSING_COUNTRY' };
  }
  const matchedProvince = findProvinceOption(country, province);
  if (!matchedProvince) {
    return { ok: false, code: 'MISSING_PROVINCE' };
  }
  const accounts = getRegisteredAccounts();

  const pending = getPendingGuestMigration();
  const cleanDisplayName = displayName?.trim() || trimmedUser;
  const account: RegisteredAccount = {
    key,
    username: trimmedUser,
    displayName: cleanDisplayName,
      country,
    province: matchedProvince.code,
    avatar: pending?.avatar ?? 0,
    createdAt: new Date().toISOString(),
    migratedFromGuestId: pending?.guestId,
    migratedFromGuestName: pending?.guestName,
  };

  saveRegisteredAccounts([...accounts.filter(entry=>entry.key!==key),account]);

  // Immediately replace previous Guest on Leaderboard so zero duplicates exist
  const { removedGuestName } = migrateGuestEntryToAccount(account, currentStats, false);

  return { ok: true, account, migratedGuestName: removedGuestName };
}

export function demoSessionFor(username: string, currentStats?: Partial<PlayerStatsSnapshot>): AuthSession {
  const account=findRegisteredAccount(username);
  if(!account)return {type:'account',username,displayName:username,avatar:0};

  // Finalize any pending Guest -> Registered leaderboard replacement and clear pending tracker
  migrateGuestEntryToAccount(account, currentStats, true);

  const session: AuthSession = {
    type: 'account',
    username: account.username,
    displayName: account.displayName,
    avatar: account.avatar,
    country: account.country,
    province: account.province,
  };
  saveAuthSession(session);
  syncPlayerToLeaderboard(session, currentStats);
  return session;
}

export function logoutLocalSession(currentStats?: Partial<PlayerStatsSnapshot>): void {
  const current = getAuthSession();
  if (current) {
    syncPlayerToLeaderboard(current, currentStats);
  }
  saveAuthSession(null);
}
