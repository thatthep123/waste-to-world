import { create } from 'zustand';
import type { GameState, Language, Point, Reward } from './catalog';
import { runtime } from './runtime';
import type { BinCategory } from './WasteBin';
import {
  enterAsGuest,
  getAuthSession,
  getCameraGateDone,
  getCameraPermission,
  getConsentAccepted,
  getSavedLanguage,
  getRegisteredAccounts,
  demoSessionFor,
  rememberDemoProfile,
  logoutLocalSession,
  saveCameraPermission,
  saveConsentAccepted,
  saveLanguage,
  syncPlayerToLeaderboard,
  updatePlayerProfile,
} from './demoAuthAndLeaderboard';
import type { AuthSession, CameraPermissionState, CountryCode, PlayerStatsSnapshot } from './demoAuthAndLeaderboard';

export type Screen =
  | 'world'
  | 'cards'
  | 'scan'
  | 'spin'
  | 'social'
  | 'settings'
  | 'impact'
  | 'quests'
  | 'notifications'
  | 'travel'
  | 'account'
  | 'waste-map';

export type AuthTab = 'login' | 'register' | 'guest';

type Result = {
  state: GameState;
  mode: 'demo' | 'cloud-sandbox';
  reward?: Reward;
  verification?: { verdict: string; awardedEp: number };
};

function statsFromState(state: GameState | null): Partial<PlayerStatsSnapshot> | undefined {
  if (!state) return undefined;
  return {
    ep: state.ep,
    coins: state.coins,
    score: state.score,
    level: state.level,
    restored: state.restoredCount,
    travel: !!state.features?.stamps?.['chiang-mai'],
  };
}

function hydrateState(raw: GameState, languagePref: Language): GameState {
  return {...raw,language:languagePref};
}
type Credentials={username:string;password:string;profile?:{displayName?:string;country:CountryCode;province:string}};

type Store = {
  state: GameState | null;
  mode: 'demo' | 'cloud-sandbox';
  runtimeReady:boolean;
  screen: Screen;
  selected: Point | null;
  picked: string | null;
  moving: boolean;
  busy: boolean;
  error: string;
  mapCategory: BinCategory | null;

  // Pre-game & Local Demo Auth / Accessibility / Leaderboard state
  consentAccepted: boolean;
  cameraPermission: CameraPermissionState;
  cameraGateDone: boolean;
  session: AuthSession | null;
  authTab: AuthTab;
  languagePref: Language;
  leaderboardVersion: number;

  openWasteMap: (category?: BinCategory) => void;
  navigate: (screen: Screen) => void;
  select: (point: Point) => void;
  pick: (id: string | null, moving?: boolean) => void;
  clearError: () => void;

  acceptConsent: () => void;
  setCameraStatus: (status: CameraPermissionState, gateDone: boolean) => void;
  setLanguage: (lang: Language) => void;
  setAuthTab: (tab: AuthTab) => void;
  enterGuest: (displayName?: string) => void;
  updateSessionProfile: (updates: { displayName?: string; avatar?: number }) => void;
  logoutToGate: (tab?: AuthTab) => void;
  bumpLeaderboard: () => void;

  start: (enterCloudGuest?:boolean) => Promise<Result | null>;
  submit: (path: string, data: Record<string, unknown>) => Promise<Result | null>;
  authenticate: (action: 'register' | 'login' | 'logout', credentials?:Credentials) => Promise<boolean>;
};

class RequestError extends Error {}

async function api(path: string, data?: object): Promise<Result> {
  const current = await runtime();
  if (current.cloud) return { ...(await current.cloud.game(path, data as Record<string, unknown> | undefined)), mode: current.mode };
  let response: Response;
  try {
    response = await fetch(
      '/api/' + path,
      data === undefined
        ? undefined
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
    );
  } catch {
    throw new RequestError('OFFLINE');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.state) throw new RequestError(result?.error ?? 'SERVER_ERROR');
  return { ...result, mode: 'demo' };
}

let boot: Promise<Result | null> | undefined;
let retry: { fingerprint: string; id: string } | undefined;

export const useGame = create<Store>((set, get) => ({
  state: null,
  mode: 'demo',
  runtimeReady:false,
  screen: 'world',
  selected: null,
  picked: null,
  moving: false,
  busy: false,
  error: '',
  mapCategory: null,

  consentAccepted: getConsentAccepted(),
  cameraPermission: getCameraPermission(),
  cameraGateDone: getCameraGateDone(),
  session: null,
  authTab: 'login',
  languagePref: getSavedLanguage(),
  leaderboardVersion: 0,

  openWasteMap: category => set({ screen: 'waste-map', mapCategory: category ?? null, error: '' }),
  navigate: screen => set({ screen, error: '' }),
  select: selected => set({ selected, error: '' }),
  pick: (picked, moving = false) => set({ picked, moving, error: '' }),
  clearError: () => set({ error: '' }),

  acceptConsent: () => {
    saveConsentAccepted();
    set({ consentAccepted: true, error: '' });
  },

  setCameraStatus: (status, gateDone) => {
    saveCameraPermission(status, gateDone);
    set({ cameraPermission: status, cameraGateDone: gateDone, error: '' });
  },

  setLanguage: lang => {
    saveLanguage(lang);
    const current = get().state;
    set({
      languagePref: lang,
      state: current ? { ...current, language: lang } : current,
    });
    if (current) {
      void api('preferences', { language: lang }).catch(() => undefined);
    }
  },

  setAuthTab: tab => set({ authTab: tab }),

  enterGuest: displayName => {
    if(get().mode==='cloud-sandbox'){void get().start(true);return;}
    const stats = statsFromState(get().state);
    const session = enterAsGuest(displayName, stats);
    const current = get().state;
    set(prev => ({
      session,
      screen: 'world',
      error: '',
      state: current ? hydrateState(current, prev.languagePref) : current,
      leaderboardVersion: prev.leaderboardVersion + 1,
    }));
  },

  updateSessionProfile: updates => {
    const currentSession = get().session;
    if (!currentSession) return;
    const stats = statsFromState(get().state);
    const nextSession = updatePlayerProfile(currentSession, updates, stats);
    set(prev => ({
      session: nextSession,
      leaderboardVersion: prev.leaderboardVersion + 1,
    }));
  },

  logoutToGate: (tab = 'login') => {
    if(get().mode==='cloud-sandbox'){
      void runtime().then(r=>r.cloud?.signOut()).then(()=>set({session:null,state:null,screen:'world',authTab:tab}))
       .catch(()=>set({error:'CLOUD_UNAVAILABLE'}));
      return;
    }
    if(get().state?.account){void get().authenticate('logout').then(ok=>{if(ok)set({authTab:tab})});return;}
    const stats = statsFromState(get().state);
    logoutLocalSession(stats);
    const current = get().state;
    set(prev => ({
      session: null,
      authTab: tab,
      screen: 'world',
      selected: null,
      picked: null,
      moving: false,
      error: '',
      state: current ? hydrateState(current, prev.languagePref) : current,
      leaderboardVersion: prev.leaderboardVersion + 1,
    }));
  },

  bumpLeaderboard: () => set(prev => ({ leaderboardVersion: prev.leaderboardVersion + 1 })),

  authenticate: async (action, credentials) => {
    if (get().busy) return false;
    set({ busy: true, error: '' });
    try {
      const result = await api('account/' + action, credentials?{username:credentials.username,password:credentials.password}:{});
      retry = undefined;
      const {languagePref}=get();
      const username=result.state.account?.username;
      if(action==='register'&&username&&credentials?.profile)rememberDemoProfile({username,...credentials.profile,currentStats:statsFromState(result.state)});
      if(action==='logout')logoutLocalSession(statsFromState(get().state));
      const session=username?demoSessionFor(username,statsFromState(result.state)):null;
      set(prev=>({session,state:hydrateState(result.state,languagePref),selected:null,picked:null,moving:false,screen:'world',
       leaderboardVersion:prev.leaderboardVersion+1}));
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'SERVER_ERROR' });
      return false;
    } finally {
      set({ busy: false });
    }
  },

  start: (enterCloudGuest=false) => {
    if (boot) return boot;
    set({ busy: true, error: '' });
    boot = runtime()
      .then(async current => {
        set({mode:current.mode,runtimeReady:true});
        getRegisteredAccounts();
        if(current.cloud&&!enterCloudGuest&&!await current.cloud.hasSession()){
          set({state:null,session:null});
          return null;
        }
        const result=await api('bootstrap',{});
        const {languagePref}=get();
        const hydrated=hydrateState(result.state,languagePref);
        const local=get().session??getAuthSession();
        const cloudAccount=current.cloud?await current.cloud.account():undefined;
        const session:AuthSession|null=cloudAccount?
         (cloudAccount.isGuest?{type:'guest',guestId:cloudAccount.id,displayName:'Guest',avatar:0}:
          {type:'account',username:cloudAccount.username??cloudAccount.id,displayName:cloudAccount.username??'Online player',avatar:0}):
         (hydrated.account?demoSessionFor(hydrated.account.username,statsFromState(hydrated)):local?.type==='guest'?local:null);
        if (result.state.language !== languagePref) {
          void api('preferences', { language: languagePref }).catch(() => undefined);
        }
        if (session&&!current.cloud) {
          syncPlayerToLeaderboard(session, statsFromState(hydrated));
        }
        set(prev => ({
          state: hydrated,
          session,
          mode: result.mode,
          selected: null,
          picked: null,
          moving: false,
          leaderboardVersion: prev.leaderboardVersion + 1,
        }));
        return { ...result, state: hydrated };
      })
      .catch(error => {
        set({ error: error.message });
        return null;
      })
      .finally(() => {
        boot = undefined;
        set({ busy: false });
      });
    return boot;
  },

  submit: async (path, data) => {
    if (get().busy) return null;
    const fingerprint = JSON.stringify([path, data]);
    const requestId = retry?.fingerprint === fingerprint ? retry.id : crypto.randomUUID();
    set({ busy: true, error: '' });
    try {
      const result = await api(path, path === 'preferences' ? data : { ...data, requestId });
      retry = undefined;
      const nextLang =
        path === 'preferences' && (data.language === 'en' || data.language === 'th')
          ? (data.language as Language)
          : get().languagePref;
      if (path === 'preferences' && (data.language === 'en' || data.language === 'th')) {
        saveLanguage(nextLang);
      }
      const { session } = get();
      const hydrated = hydrateState(result.state, nextLang);
      if (session&&result.mode==='demo') {
        syncPlayerToLeaderboard(session, statsFromState(hydrated));
      }
      set(prev => ({
        state: hydrated,
        languagePref: nextLang,
        leaderboardVersion: prev.leaderboardVersion + 1,
      }));
      return { ...result, state: hydrated };
    } catch (error) {
      const code = error instanceof Error ? error.message : 'SERVER_ERROR';
      retry = code === 'OFFLINE' || code === 'SERVER_ERROR' || code === 'CLOUD_UNAVAILABLE' ? { fingerprint, id: requestId } : undefined;
      if (code === 'STALE_REVISION' || code === 'QUEST_DAY_CHANGED') {
        const fresh = await api('state').catch(() => null);
        if (fresh) {
          const { languagePref } = get();
          set({ state: hydrateState(fresh.state, languagePref) });
        }
      }
      set({ error: code });
      return null;
    } finally {
      set({ busy: false });
    }
  },
}));
