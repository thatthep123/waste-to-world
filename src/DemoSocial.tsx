import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Compass,
  Crown,
  Download,
  Flag,
  Globe2,
  Heart,
  Leaf,
  Link2,
  MapPin,
  MoreHorizontal,
  Shield,
  Sprout,
  UserPlus,
  UserRound,
  UserRoundPlus,
  UsersRound,
  X,
} from 'lucide-react';
import type { Card, GameState, Language, Tile } from './catalog';
import { useGame } from './store';
import {
  formatLocation,
  getLeaderboard,
  isRemovedGuest,
  makeCode,
  sessionLeaderboardId,
} from './demoAuthAndLeaderboard';
import type { CountryCode, LeaderboardEntry } from './demoAuthAndLeaderboard';
import { ThaiFlagCircle, UsFlagCircle } from './LanguageFlagToggle';
import { playSound } from './soundManager';

const World = lazy(() => import('./engine/World'));
const avatarIcons = ['elephant', '🌲', '🌻', '🐝', '🦌', '🦉'] as const;

type Profile = { id: string; code: string; name: string; avatar: number };
type Visibility = 'private' | 'friends' | 'public';
type OwnProfile = Profile & { visibility: Visibility; ranked: boolean };
type Summary = Profile & {
  score: number;
  level: number;
  restored: number;
  likes: number;
  travel: boolean;
  ep?: number;
  isGuest?: boolean;
  country?: CountryCode;
  province?: string;
};
type Link = Profile & { status: 'sent' | 'received' | 'friend'; canVisit: boolean };
const boards = [
  ['global', 'Global', 'ทั่วโลก'],
  ['provincial', 'Chiang Mai', 'เชียงใหม่'],
  ['friends', 'Friends', 'เพื่อน'],
] as const;
const discoveries = [
  ['top', 'Top worlds', 'โลกคะแนนสูง'],
  ['liked', 'Most loved', 'ยอดนิยม'],
  ['newest', 'New worlds', 'โลกใหม่'],
  ['travel', 'Travel worlds', 'โลกนักเดินทาง'],
] as const;
type BoardKey = (typeof boards)[number][0];
type DiscoveryKey = (typeof discoveries)[number][0];
type Directory =
  | { profile: null }
  | {
      profile: OwnProfile;
      links: Link[];
      blocks: Profile[];
      found: Profile | null;
      boards: Record<BoardKey, Summary[]>;
      discovery: Record<DiscoveryKey, Summary[]>;
    };
type Visit = {
  world: Summary;
  own: boolean;
  liked: boolean;
  scene: { cards: Pick<Card, 'cardId' | 'q' | 'r' | 'rotation' | 'level' | 'paint'>[]; tiles: Tile[]; radius: number };
};

const title = (lang: Language, en: string, th: string) => (lang === 'th' ? th : en);
const sharedUrl = (id: string) => new URL('/?world=' + encodeURIComponent(id), window.location.origin).toString();

function AvatarBadge({ avatar, large = false }: { avatar: number; large?: boolean }) {
  const safe = avatar >= 0 && avatar < avatarIcons.length ? avatar : 0;
  const cls = 'player-avatar' + (safe === 0 ? ' elephant-avatar-slot' : '') + (large ? ' large' : '');
  if (safe === 0) {
    return (
      <span className={cls} aria-hidden="true">
        <img src="/assets/elephant_avatar.png" alt="" />
      </span>
    );
  }
  return (
    <span className={cls} aria-hidden="true">
      {avatarIcons[safe]}
    </span>
  );
}

function downloadCard(world: Summary) {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 540;
  const context = canvas.getContext('2d');
  if (!context) return;
  const background = context.createLinearGradient(0, 0, 1000, 540);
  background.addColorStop(0, '#EAF5DF');
  background.addColorStop(1, '#FFFDF5');
  context.fillStyle = background;
  context.fillRect(0, 0, 1000, 540);
  context.strokeStyle = '#3D7D22';
  context.lineWidth = 4;
  for (let index = 0; index < 7; index++) {
    const x = 770 + (index === 0 ? 0 : Math.cos((index * Math.PI) / 3) * 92);
    const y = 270 + (index === 0 ? 0 : Math.sin((index * Math.PI) / 3) * 92);
    context.beginPath();
    for (let corner = 0; corner < 6; corner++) {
      const point = [x + 50 * Math.cos((corner * Math.PI) / 3), y + 50 * Math.sin((corner * Math.PI) / 3)];
      if (corner === 0) context.moveTo(point[0], point[1]);
      else context.lineTo(point[0], point[1]);
    }
    context.closePath();
    context.stroke();
  }
  context.fillStyle = '#6B2D8B';
  context.font = 'bold 24px Prompt, system-ui';
  context.fillText('CMU WASTE TO WORLD  /  ECO ISLAND', 66, 130);
  context.fillStyle = '#2F261B';
  context.font = 'bold 48px Prompt, system-ui';
  context.fillText(world.name, 66, 224);
  context.fillStyle = '#3D7D22';
  context.font = 'bold 27px Prompt, system-ui';
  context.fillText(`LEVEL ${world.level}   •   ${world.ep ?? 0} EP   •   SCORE ${world.score}`, 66, 296);
  context.fillStyle = '#5C5245';
  context.fillText(`${world.restored} restored tiles`, 66, 350);
  canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'waste-to-world-share.png';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

function LeaderboardList({
  items,
  currentId,
  lang,
  onInspect,
  ranked = true,
}: {
  items: Summary[];
  currentId: string | null;
  lang: Language;
  onInspect: (world: Summary, rank: number) => void;
  ranked?: boolean;
}) {
  if (!items.length) {
    return (
      <p className="muted" data-testid="leaderboard-empty">
        {title(lang, 'No players on this board yet.', 'ยังไม่มีผู้เล่นในกระดานอันดับนี้')}
      </p>
    );
  }
  return (
    <ol className="progression-list" data-testid="leaderboard-list">
      {items.map((world, index) => {
        const isCurrent = currentId !== null && world.id === currentId;
        return (
          <li
            key={world.id}
            className={'progression-row leaderboard-row' + (isCurrent ? ' is-current-player' : '')}
            data-testid="leaderboard-row"
            data-player-name={world.name}
            data-is-guest={String(Boolean(world.isGuest))}
            data-is-current={String(isCurrent)}
          >
            <div className="leaderboard-rank-badge" aria-label={`#${index + 1}`}>
              {ranked && index < 3 ? (
                <Crown
                  className={'rank-medal rank-' + index}
                  aria-label={title(
                    lang,
                    ['Gold crown', 'Silver crown', 'Bronze crown'][index],
                    ['มงกุฎทอง', 'มงกุฎเงิน', 'มงกุฎทองแดง'][index]
                  )}
                  size={20}
                />
              ) : (
                <span>#{index + 1}</span>
              )}
            </div>
            <AvatarBadge avatar={world.avatar} />
            <div className="leaderboard-info">
              <div className="leaderboard-name-line">
                <strong data-testid="leaderboard-player-name">{world.name}</strong>
                {isCurrent && (
                  <span className="cozy-mini-pill green" data-testid="leaderboard-you-badge">
                    {title(lang, 'You', 'คุณ')}
                  </span>
                )}
                {world.isGuest && <span className="cozy-mini-pill amber">Guest</span>}
              </div>
              <p className="leaderboard-meta">
                <span>
                  <Leaf size={13} aria-hidden="true" /> {world.ep ?? 0} EP
                </span>
              </p>
            </div>
            <button
              type="button"
              className="outline leaderboard-more-btn"
              data-testid="leaderboard-more-btn"
              aria-label={title(lang, `More details for ${world.name}`, `ดูเพิ่มเติมเกี่ยวกับ ${world.name}`)}
              title={title(lang, 'View profile details', 'ดูรายละเอียดโปรไฟล์')}
              onClick={() => onInspect(world, index + 1)}
            >
              <MoreHorizontal size={20} aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ProfileDetailModal({
  target,
  isCurrent,
  lang,
  busy,
  friendRequested,
  onClose,
  onVisit,
  onAddFriend,
  onUpgradeRegister,
  onDownloadCard,
}: {
  target: { world: Summary; rank: number };
  isCurrent: boolean;
  lang: Language;
  busy: boolean;
  friendRequested: boolean;
  onClose: () => void;
  onVisit: (world: Summary) => void;
  onAddFriend: (world: Summary) => void;
  onUpgradeRegister: () => void;
  onDownloadCard: (world: Summary) => void;
}) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const { world, rank } = target;
  const locationText = formatLocation(world.country, world.province, lang);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="cozy-modal-backdrop"
      data-testid="leaderboard-profile-backdrop"
      onClick={onClose}
    >
      <div
        className="cozy-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leaderboard-profile-modal-title"
        data-testid="leaderboard-profile-modal"
        onClick={event => event.stopPropagation()}
      >
        <div className="cozy-modal-header">
          <span className="cozy-pill green">
            <Award size={15} aria-hidden="true" />
            {title(lang, `Rank #${rank}`, `อันดับ #${rank}`)}
          </span>
          <button
            ref={closeBtnRef}
            type="button"
            className="outline dialog-close-x"
            data-testid="leaderboard-profile-close"
            aria-label={title(lang, 'Close profile details', 'ปิดรายละเอียดโปรไฟล์')}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-profile-hero">
          <AvatarBadge avatar={world.avatar} large />
          <div className="modal-profile-identity">
            <h2 id="leaderboard-profile-modal-title" data-testid="modal-player-name">
              {world.name}
            </h2>
            <div className="modal-profile-badges">
              {isCurrent && (
                <span className="cozy-mini-pill green">{title(lang, 'You', 'คุณ')}</span>
              )}
              <span className={'cozy-mini-pill ' + (world.isGuest ? 'amber' : 'purple')}>
                {world.isGuest ? 'Guest' : title(lang, 'Member', 'สมาชิก')}
              </span>
            </div>
          </div>
        </div>

        <div className="modal-location-box" data-testid="modal-player-location">
          {world.country === 'US' ? (
            <UsFlagCircle />
          ) : world.country === 'TH' ? (
            <ThaiFlagCircle />
          ) : (
            <MapPin size={18} aria-hidden="true" />
          )}
          <div>
            <small>{title(lang, 'Country & Province / State', 'ประเทศและจังหวัด / รัฐ')}</small>
            <strong>
              {locationText ??
                title(lang, 'Not specified (Guest profile)', 'ยังไม่ได้ระบุพื้นที่ (โปรไฟล์ Guest)')}
            </strong>
          </div>
        </div>

        <div className="modal-stats-grid">
          <div className="modal-stat-card">
            <small>EP</small>
            <strong>{world.ep ?? 0} EP</strong>
          </div>
          <div className="modal-stat-card">
            <small>{title(lang, 'Level', 'เลเวลโลก')}</small>
            <strong>Lv. {world.level}</strong>
          </div>
          <div className="modal-stat-card">
            <small>{title(lang, 'Score', 'คะแนนโลก')}</small>
            <strong>{world.score}</strong>
          </div>
          <div className="modal-stat-card">
            <small>{title(lang, 'Likes', 'ถูกใจ')}</small>
            <strong>♥ {world.likes}</strong>
          </div>
        </div>

        <div className="modal-actions-stack">
          {isCurrent && world.isGuest ? (
            <button
              type="button"
              className="primary full-width"
              data-testid="modal-upgrade-register-btn"
              onClick={() => {
                onClose();
                onUpgradeRegister();
              }}
            >
              <UserRoundPlus size={18} aria-hidden="true" />
              {title(lang, 'Register Account & Replace Guest', 'ลงทะเบียนบัญชีถาวร (แทนที่ชื่อ Guest)')}
            </button>
          ) : isCurrent ? (
            <button
              type="button"
              className="primary full-width"
              onClick={() => onDownloadCard(world)}
            >
              <Download size={18} aria-hidden="true" />
              {title(lang, 'Download Share Card', 'ดาวน์โหลดภาพแชร์เกาะ')}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="primary full-width"
                data-testid="modal-visit-btn"
                onClick={() => onVisit(world)}
              >
                <Globe2 size={18} aria-hidden="true" />
                {title(lang, 'Visit Island', 'เยี่ยมเกาะ')}
              </button>
              <button
                type="button"
                className="outline full-width"
                disabled={busy || friendRequested}
                data-testid="modal-add-friend-btn"
                onClick={() => onAddFriend(world)}
              >
                {friendRequested ? <Check size={18} aria-hidden="true" /> : <UserPlus size={18} aria-hidden="true" />}
                {friendRequested
                  ? title(lang, 'Friend Request Sent', 'ส่งคำขอเป็นเพื่อนแล้ว')
                  : title(lang, 'Add Friend', 'เพิ่มเพื่อน')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function DemoSocial({ game }: { game: GameState }) {
  const { submit, busy, session, leaderboardVersion, updateSessionProfile, logoutToGate } = useGame();
  const lang = game.language;

  const [tab, setTab] = useState<'leaderboard' | 'friends' | 'discovery'>('leaderboard');
  const [board, setBoard] = useState<BoardKey>('global');
  const [category, setCategory] = useState<DiscoveryKey>('top');
  const [world, setWorld] = useState(() => new URLSearchParams(window.location.search).get('world'));
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [snapshot, setSnapshot] = useState<{ world: string | null; term: string; data: Directory | Visit | null }>();
  const [inspected, setInspected] = useState<{ world: Summary; rank: number } | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [requestedFriends, setRequestedFriends] = useState<Record<string, boolean>>({});
  const profileCloseBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!profileModalOpen) return;
    profileCloseBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setProfileModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profileModalOpen]);

  // Editable local profile form (works seamlessly for BOTH Guest and Registered members!)
  const [displayName, setDisplayName] = useState(session?.displayName ?? '');
  const [avatar, setAvatar] = useState(session?.avatar ?? 0);
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [ranked, setRanked] = useState(true);
  const [profileSavedNote, setProfileSavedNote] = useState('');

  useEffect(() => {
    if (session) {
      setDisplayName(session.displayName);
      setAvatar(session.avatar);
    }
  }, [session?.displayName, session?.avatar]);

  const data = snapshot?.world === world ? snapshot.data : undefined;
  const reload = () => setRefresh(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(world ? { world } : term ? { search: term } : {});
    fetch('/api/demo/social?' + params, { signal: controller.signal })
      .then(async response => (response.ok ? ((await response.json()) as Directory | Visit) : null))
      .then(value => {
        if (!controller.signal.aborted) setSnapshot({ world, term, data: value });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot({ world, term, data: null });
      });
    return () => controller.abort();
  }, [world, term, refresh]);

  const currentId = session ? sessionLeaderboardId(session) : null;
  const playerCode = useMemo(() => (currentId ? makeCode(currentId) : 'CMU00000'), [currentId]);

  const localEntries: LeaderboardEntry[] = useMemo(() => {
    void leaderboardVersion;
    void session;
    return getLeaderboard();
  }, [leaderboardVersion, session]);

  const mergedBoards = useMemo(() => {
    const backendBoards = data && 'profile' in data && data.profile ? data.boards : undefined;
    const ownBackendId = data && 'profile' in data && data.profile ? data.profile.id : null;

    const toSummary = (entry: LeaderboardEntry): Summary => ({
      id: entry.id,
      code: entry.code,
      name: entry.name,
      avatar: entry.avatar,
      score: entry.score,
      level: entry.level,
      restored: entry.restored,
      likes: entry.likes,
      travel: entry.travel,
      ep: entry.ep,
      isGuest: entry.isGuest,
      country: entry.country,
      province: entry.province,
    });

    const mergeList = (localList: LeaderboardEntry[], remoteList?: Summary[]): Summary[] => {
      const result: Summary[] = localList.map(toSummary);
      const seenNames = new Set(result.map(item => item.name.trim().toLowerCase()));
      const seenIds = new Set(result.map(item => item.id));
      for (const remote of remoteList ?? []) {
        if (ownBackendId && remote.id === ownBackendId) continue;
        if (isRemovedGuest(remote.id, remote.name)) continue;
        if (seenIds.has(remote.id) || seenNames.has(remote.name.trim().toLowerCase())) continue;
        result.push({ ...remote, isGuest: false });
        seenIds.add(remote.id);
        seenNames.add(remote.name.trim().toLowerCase());
      }
      return result.sort(
        (a, b) =>
          b.score - a.score ||
          (b.ep ?? 0) - (a.ep ?? 0) ||
          b.level - a.level ||
          b.restored - a.restored ||
          a.name.localeCompare(b.name)
      );
    };

    const globalLocal = localEntries;
    const provincialLocal = localEntries.filter(e => e.travel || e.id === currentId);
    const friendsLocal = localEntries.filter(e => e.id === currentId || e.id.startsWith('npc:'));

    return {
      global: mergeList(globalLocal, backendBoards?.global),
      provincial: mergeList(provincialLocal, backendBoards?.provincial),
      friends: mergeList(friendsLocal, backendBoards?.friends),
    };
  }, [localEntries, data, currentId]);

  const discoveryLists = useMemo(() => {
    const others = mergedBoards.global.filter(item => item.id !== currentId);
    return {
      top: others,
      liked: [...others].sort((a, b) => b.likes - a.likes),
      newest: [...others],
      travel: others.filter(item => item.travel),
    };
  }, [mergedBoards.global, currentId]);

  async function act(actionData: Record<string, unknown>) {
    const result = await submit('demo/social', actionData);
    if (result) reload();
    return result;
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) return;
    playSound('ui_confirm');
    updateSessionProfile({ displayName: cleanName, avatar });
    setProfileSavedNote(
      title(lang, `Profile updated as "${cleanName}"`, `บันทึกชื่อ "${cleanName}" บนกระดานอันดับแล้ว`)
    );
    void act({ action: 'profile', avatar: Math.min(5, Math.max(0, avatar)), visibility, ranked }).catch(() => undefined);
    setProfileModalOpen(false);
  }

  const open = (id: string) => {
    playSound('social_visit');
    setStatus('');
    setWorld(id);
  };
  const close = () => {
    playSound('ui_tap');
    if (new URLSearchParams(window.location.search).has('world')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    setStatus('');
    setWorld(null);
  };
  const targetAction = (action: string, target: string, details = {}) => act({ action, target, ...details });

  async function copy(id: string) {
    playSound('social_visit');
    try {
      await navigator.clipboard.writeText(sharedUrl(id));
      setStatus(title(lang, 'Link copied', 'คัดลอกลิงก์แล้ว'));
    } catch {
      setStatus(sharedUrl(id));
    }
  }

  function handleModalVisit(targetWorld: Summary) {
    playSound('social_visit');
    const isLocalDemoEntity =
      targetWorld.id.startsWith('npc:') || targetWorld.id.startsWith('guest:') || targetWorld.id.startsWith('acc:');
    setInspected(null);
    if (!isLocalDemoEntity) {
      open(targetWorld.id);
    } else {
      setStatus(
        title(
          lang,
          `Visited ${targetWorld.name}'s island (Lv. ${targetWorld.level} · ${targetWorld.ep ?? 0} EP)`,
          `เยี่ยมชมเกาะของ ${targetWorld.name} แล้ว (Lv. ${targetWorld.level} · ${targetWorld.ep ?? 0} EP)`
        )
      );
    }
  }

  function handleModalAddFriend(targetWorld: Summary) {
    playSound('ui_confirm');
    setRequestedFriends(prev => ({ ...prev, [targetWorld.id]: true }));
    const isRemote =
      !targetWorld.id.startsWith('npc:') && !targetWorld.id.startsWith('guest:') && !targetWorld.id.startsWith('acc:');
    if (isRemote) {
      void targetAction('request', targetWorld.id);
    }
  }

  if (data && 'world' in data) {
    return (
      <section className="room">
        <div className="room-heading">
          <div>
            <button type="button" className="text-button" onClick={close}>
              {title(lang, 'Back to community', 'กลับสู่ชุมชน')}
            </button>
            <h1>{data.world.name}</h1>
          </div>
        </div>
        <div className="visit-stage">
          <Suspense fallback={<p>{title(lang, 'Opening island…', 'กำลังเปิดเกาะ…')}</p>}>
            <World
              state={data.scene}
              selection={null}
              zoom={1}
              reset={0}
              fallback={title(lang, '3D is unavailable.', 'เปิดภาพ 3D ไม่ได้')}
            />
          </Suspense>
        </div>
        <p>
          {title(lang, 'Read-only visit', 'เยี่ยมชมแบบอ่านอย่างเดียว')} · Lv. {data.world.level} · ♥ {data.world.likes}
        </p>
        <div className="feature-actions">
          {!data.own && (
            <button
              type="button"
              className="outline"
              disabled={busy}
              aria-pressed={data.liked}
              onClick={() => void targetAction(data.liked ? 'unlike' : 'like', data.world.id)}
            >
              <Heart size={17} />
              {data.liked ? title(lang, 'Unlike', 'ยกเลิกถูกใจ') : title(lang, 'Like', 'ถูกใจ')}
            </button>
          )}
          <button type="button" className="outline" onClick={() => void copy(data.world.id)}>
            <Link2 size={17} />
            {title(lang, 'Copy world link', 'คัดลอกลิงก์โลก')}
          </button>
          <button type="button" className="outline" onClick={() => downloadCard(data.world)}>
            <Download size={17} />
            {title(lang, 'Download share card', 'ดาวน์โหลดภาพแชร์')}
          </button>
          {!data.own && (
            <>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={async () => {
                  if (await targetAction('report', data.world.id, { reason: 'inappropriate' })) {
                    setStatus(title(lang, 'Report recorded in Demo', 'บันทึกรายงานใน Demo แล้ว'));
                  }
                }}
              >
                <Flag size={17} />
                {title(lang, 'Report world', 'รายงานโลก')}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => void targetAction('block', data.world.id)}
              >
                <Shield size={17} />
                {title(lang, 'Block', 'บล็อก')}
              </button>
            </>
          )}
        </div>
        {status && <p role="status">{status}</p>}
      </section>
    );
  }

  const remoteDirectory = data && 'profile' in data && data.profile ? data : null;

  return (
    <section className="room community" data-testid="social-screen">
      <div className="room-heading social-header-row">
        <div>
          <div className="section-caption">
            <UsersRound size={17} aria-hidden="true" />
            {title(lang, 'CMU Eco Community & Leaderboard', 'ชุมชนและกระดานอันดับ มช.')}
          </div>
          <h1>{title(lang, 'Island Community', 'ชุมชนคนสร้างเกาะ')}</h1>
        </div>
        <button
          type="button"
          className="outline circular-icon-btn"
          data-testid="social-profile-more-btn"
          aria-label={title(lang, 'Leaderboard Profile', 'โปรไฟล์บนกระดานอันดับ')}
          title={title(lang, 'Leaderboard Profile', 'โปรไฟล์บนกระดานอันดับ')}
          onClick={() => {
            playSound('ui_modal_open');
            setProfileModalOpen(true);
          }}
        >
          <MoreHorizontal size={21} aria-hidden="true" />
        </button>
      </div>

      {profileSavedNote && (
        <div className="cozy-alert success" role="status" data-testid="profile-saved-note">
          <Check size={18} aria-hidden="true" />
          <span>{profileSavedNote}</span>
        </div>
      )}

      {session?.type === 'guest' && (
        <div className="cozy-alert info" data-testid="social-guest-upgrade-banner">
          <UserRoundPlus size={18} aria-hidden="true" />
          <div className="guest-upgrade-banner-copy">
            <span>
              {title(
                lang,
                `You are currently ranked as Guest ("${session.displayName}"). Register a member account to replace this Guest entry with your real name and keep all EP!`,
                `คุณกำลังติดอันดับในชื่อ Guest ("${session.displayName}") ลงทะเบียนบัญชีสมาชิกเพื่อแทนที่ชื่อ Guest นี้ด้วยชื่อบัญชีจริงพร้อมเก็บแต้ม EP ทั้งหมด!`
              )}
            </span>
            <button
              type="button"
              className="outline"
              data-testid="social-upgrade-register-btn"
              onClick={() => logoutToGate('register')}
            >
              <UserRoundPlus size={16} aria-hidden="true" />
              {title(lang, 'Register & Replace Guest', 'ลงทะเบียนแทนที่ชื่อ Guest')}
            </button>
          </div>
        </div>
      )}

      <section className="feature-panel social-share-strip">
        <div className="social-share-copy">
          <h2>
            <Globe2 size={20} aria-hidden="true" />
            {title(lang, 'Share Your Island', 'แชร์เกาะของคุณ')}
          </h2>
          <p className="muted">
            {title(
              lang,
              'Download a cozy share card or copy your island link to invite classmates.',
              'ดาวน์โหลดการ์ดแชร์เกาะหรือคัดลอกลิงก์ชวนเพื่อนมาดูเกาะของคุณ'
            )}
          </p>
        </div>
        <div className="feature-actions">
          <button
            type="button"
            className="outline"
            disabled={visibility === 'private'}
            onClick={() => void copy(remoteDirectory?.profile.id ?? currentId ?? 'island')}
          >
            <Link2 size={17} aria-hidden="true" />
            {title(lang, 'Copy world link', 'คัดลอกลิงก์โลก')}
          </button>
          <button
            type="button"
            className="outline"
            onClick={() =>
              downloadCard({
                id: currentId ?? 'me',
                code: playerCode,
                name: session?.displayName ?? 'Eco Builder',
                avatar,
                ep: game.ep,
                score: game.score,
                level: game.level,
                restored: game.restoredCount,
                likes: 0,
                travel: !!game.features?.stamps?.['chiang-mai'],
              })
            }
          >
            <Download size={17} aria-hidden="true" />
            {title(lang, 'Download share card', 'ดาวน์โหลดภาพแชร์')}
          </button>
        </div>
        {status && <p role="status">{status}</p>}
      </section>

      <div className="segmented" role="tablist">
        <button
          type="button"
          aria-pressed={tab === 'leaderboard'}
          data-testid="social-tab-leaderboard"
          onClick={() => {
            playSound('ui_switch');
            setTab('leaderboard');
            reload();
          }}
        >
          <Award size={16} aria-hidden="true" />
          {title(lang, 'Leaderboard', 'อันดับ')}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'friends'}
          data-testid="social-tab-friends"
          onClick={() => {
            playSound('ui_switch');
            setTab('friends');
          }}
        >
          <UsersRound size={16} aria-hidden="true" />
          {title(lang, 'Friends', 'เพื่อน')}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'discovery'}
          data-testid="social-tab-discovery"
          onClick={() => {
            playSound('ui_switch');
            setTab('discovery');
            reload();
          }}
        >
          <Compass size={16} aria-hidden="true" />
          {title(lang, 'Discovery', 'ค้นหาโลก')}
        </button>
      </div>

      {tab === 'leaderboard' ? (
        <section className="feature-panel" key="leaderboard" data-testid="leaderboard-panel">
          <h2>
            <Award size={20} aria-hidden="true" />
            {title(lang, 'Eco Leaderboard', 'กระดานอันดับรักษ์โลก')}
          </h2>
          <div className="segmented">
            {boards.map(([key, en, thLabel]) => (
              <button
                type="button"
                key={key}
                aria-pressed={board === key}
                data-testid={`leaderboard-board-${key}`}
                onClick={() => {
                  playSound('ui_switch');
                  setBoard(key);
                }}
              >
                {title(lang, en, thLabel)}
              </button>
            ))}
          </div>
          <LeaderboardList
            items={mergedBoards[board]}
            currentId={currentId}
            lang={lang}
            onInspect={(item, rank) => {
              playSound('ui_modal_open');
              setInspected({ world: item, rank });
            }}
            ranked
          />
          {status && <p role="status" className="profile-saved-note">{status}</p>}
        </section>
      ) : tab === 'friends' ? (
        <section className="feature-panel" key="friends">
          <form
            className="friend-search"
            onSubmit={event => {
              event.preventDefault();
              setTerm(search.trim());
              reload();
            }}
          >
            <label className="form-field">
              {title(lang, 'Find by name or friend code', 'ค้นด้วยชื่อหรือรหัสเพื่อน')}
              <input value={search} maxLength={30} onChange={event => setSearch(event.target.value)} />
            </label>
            <button type="submit" className="outline" disabled={!search.trim()}>
              {title(lang, 'Find', 'ค้นหา')}
            </button>
          </form>
          {term &&
            (snapshot?.term !== term ? (
              <p role="status">{title(lang, 'Searching…', 'กำลังค้นหา…')}</p>
            ) : remoteDirectory?.found ? (
              <p className="feature-actions">
                {remoteDirectory.found.name}
                <button
                  type="button"
                  className="outline"
                  disabled={busy || remoteDirectory.links.some(item => item.id === remoteDirectory.found?.id)}
                  onClick={() => void targetAction('request', remoteDirectory.found!.id)}
                >
                  {title(lang, 'Send request', 'ส่งคำขอ')}
                </button>
              </p>
            ) : (
              <p className="muted">{title(lang, 'Player not found', 'ไม่พบผู้เล่น')}</p>
            ))}
          <ul className="progression-list">
            {(remoteDirectory?.links ?? []).map(friend => (
              <li key={friend.id} className="progression-row link-row">
                <AvatarBadge avatar={friend.avatar} />
                <div>
                  <strong>{friend.name}</strong>
                  <small>
                    {friend.status === 'friend'
                      ? title(lang, 'Friend', 'เพื่อน')
                      : friend.status === 'sent'
                        ? title(lang, 'Request sent', 'ส่งคำขอแล้ว')
                        : title(lang, 'Incoming request', 'คำขอใหม่')}
                  </small>
                </div>
                <span className="feature-actions">
                  {friend.status === 'received' && (
                    <button type="button" className="outline" disabled={busy} onClick={() => void targetAction('accept', friend.id)}>
                      {title(lang, 'Accept', 'ยอมรับ')}
                    </button>
                  )}
                  {friend.canVisit && (
                    <button type="button" className="outline" onClick={() => open(friend.id)}>
                      {title(lang, 'Visit', 'เยี่ยมชม')}
                    </button>
                  )}
                  <button type="button" className="text-button" disabled={busy} onClick={() => void targetAction('remove', friend.id)}>
                    {friend.status === 'friend'
                      ? title(lang, 'Remove', 'ลบเพื่อน')
                      : friend.status === 'sent'
                        ? title(lang, 'Cancel', 'ยกเลิก')
                        : title(lang, 'Decline', 'ปฏิเสธ')}
                  </button>
                  <button type="button" className="text-button" disabled={busy} onClick={() => void targetAction('block', friend.id)}>
                    {title(lang, 'Block', 'บล็อก')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {(!remoteDirectory || remoteDirectory.links.length === 0) && (
            <p className="muted">
              {title(lang, 'No friend connections yet. Share your code above to connect!', 'ยังไม่มีรายการเพื่อน แชร์รหัสเพื่อนด้านบนเพื่อเชื่อมต่อกันได้เลย')}
            </p>
          )}
          {(remoteDirectory?.blocks ?? []).length > 0 && (
            <ul className="progression-list">
              {remoteDirectory!.blocks.map(player => (
                <li key={player.id} className="progression-row">
                  <span>{player.name}</span>
                  <button type="button" className="outline" disabled={busy} onClick={() => void targetAction('unblock', player.id)}>
                    {title(lang, 'Unblock', 'เลิกบล็อก')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="feature-panel" key="discovery">
          <h2>
            <Sprout size={20} aria-hidden="true" />
            {title(lang, 'Discover Islands', 'ค้นพบเกาะใหม่')}
          </h2>
          <div className="segmented">
            {discoveries.map(([key, en, thLabel]) => (
              <button type="button" key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>
                {title(lang, en, thLabel)}
              </button>
            ))}
          </div>
          <LeaderboardList
            items={discoveryLists[category]}
            currentId={currentId}
            lang={lang}
            onInspect={(item, rank) => setInspected({ world: item, rank })}
            ranked={false}
          />
        </section>
      )}

      {profileModalOpen && (
        <div
          className="cozy-modal-backdrop"
          data-testid="social-profile-editor-backdrop"
          onClick={() => {
            playSound('ui_modal_close');
            setProfileModalOpen(false);
          }}
        >
          <div
            className="cozy-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="social-profile-editor-title"
            data-testid="social-profile-editor-modal"
            onClick={event => event.stopPropagation()}
          >
            <div className="cozy-modal-header">
              <h2 id="social-profile-editor-title" className="modal-heading-inline">
                <UserRound size={20} aria-hidden="true" />
                {title(lang, 'Leaderboard Profile', 'โปรไฟล์บนกระดานอันดับ')}
              </h2>
              <button
                ref={profileCloseBtnRef}
                type="button"
                className="outline dialog-close-x"
                data-testid="social-profile-editor-close"
                aria-label={title(lang, 'Close profile editor', 'ปิดหน้าต่างแก้ไขโปรไฟล์')}
                onClick={() => {
                  playSound('ui_modal_close');
                  setProfileModalOpen(false);
                }}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form className="auth-form" onSubmit={event => void saveProfile(event)} data-testid="profile-form">
              <p className="muted">
                {title(lang, 'Friend code', 'รหัสเพื่อน')}: <strong>{remoteDirectory?.profile.code ?? playerCode}</strong>
              </p>

              <label className="form-field">
                {title(lang, 'Display Name', 'ชื่อที่แสดงบนกระดานอันดับ')}
                <input
                  type="text"
                  maxLength={32}
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder={title(lang, 'Enter your display name', 'กรอกชื่อของคุณ เช่น ชื่อ1')}
                  data-testid="profile-name-input"
                />
              </label>

              <fieldset className="avatar-options">
                <legend>{title(lang, 'Avatar', 'อวตาร')}</legend>
                {avatarIcons.map((item, index) => (
                  <button
                    type="button"
                    key={item}
                    aria-pressed={avatar === index}
                    aria-label={
                      index === 0
                        ? title(lang, 'CMU Baby Elephant', 'น้องช้าง มช.')
                        : title(lang, 'Avatar ', 'อวตาร ') + (index + 1)
                    }
                    onClick={() => setAvatar(index)}
                  >
                    {index === 0 ? (
                      <img src="/assets/elephant_avatar.png" alt="" className="avatar-option-img" />
                    ) : (
                      item
                    )}
                  </button>
                ))}
              </fieldset>

              <label className="form-field">
                {title(lang, 'Who can visit your world?', 'ใครเยี่ยมโลกคุณได้')}
                <select value={visibility} onChange={event => setVisibility(event.target.value as Visibility)}>
                  <option value="public">{title(lang, 'Everyone in CMU Demo', 'ทุกคนในชุมชน Demo นี้')}</option>
                  <option value="friends">{title(lang, 'Friends only', 'เฉพาะเพื่อน')}</option>
                  <option value="private">{title(lang, 'Only me', 'เฉพาะฉัน')}</option>
                </select>
              </label>

              <label className="rank-toggle">
                <input type="checkbox" checked={ranked} onChange={event => setRanked(event.target.checked)} />
                {title(lang, 'Participate in leaderboards', 'เข้าร่วมการจัดอันดับ')}
              </label>

              {session?.type === 'guest' && (
                <div className="cozy-alert info">
                  <UserRoundPlus size={17} aria-hidden="true" />
                  <span>
                    {title(
                      lang,
                      'Guest names are replaced automatically when you register a permanent account.',
                      'ชื่อ Guest นี้จะถูกแทนที่ด้วยชื่อสมาชิกอัตโนมัติเมื่อคุณลงทะเบียนบัญชีถาวร'
                    )}
                  </span>
                </div>
              )}

              <button
                type="submit"
                className="primary full-width"
                disabled={busy || !displayName.trim()}
                data-testid="profile-save-btn"
              >
                <Check size={17} aria-hidden="true" />
                {title(lang, 'Save Profile', 'บันทึกโปรไฟล์')}
              </button>
            </form>
          </div>
        </div>
      )}

      {inspected && (
        <ProfileDetailModal
          target={inspected}
          isCurrent={currentId !== null && inspected.world.id === currentId}
          lang={lang}
          busy={busy}
          friendRequested={!!requestedFriends[inspected.world.id]}
          onClose={() => {
            playSound('ui_modal_close');
            setInspected(null);
          }}
          onVisit={handleModalVisit}
          onAddFriend={handleModalAddFriend}
          onUpgradeRegister={() => {
            playSound('ui_confirm');
            logoutToGate('register');
          }}
          onDownloadCard={worldItem => {
            playSound('social_visit');
            downloadCard(worldItem);
          }}
        />
      )}
    </section>
  );
}
