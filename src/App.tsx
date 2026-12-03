import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Palette, RotateCw, X } from 'lucide-react';
import {
  Armchair,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Camera,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  Coins,
  Compass,
  Crosshair,
  Flower2,
  Globe2,
  Hammer,
  House,
  Landmark,
  Layers3,
  Leaf,
  LockKeyhole,
  LogIn,
  LogOut,
  MapPin,
  Minus,
  Mountain,
  Plus,
  RotateCcw,
  ScanLine,
  Settings2,
  Sparkles,
  Sprout,
  Ticket,
  Trees,
  UserRound,
  UsersRound,
  Volume2,
  VolumeX,
  Waves,
  Waypoints,
  Wind,
} from 'lucide-react';
import {
  getSoundSettings,
  playSound,
  playTestSound,
  preloadAudioAssets,
  setBgmEnabled,
  setMasterVolume,
  setScanDucking,
  setSfxEnabled,
  startBgm,
  subscribeSoundSettings,
  toggleAllMute,
} from './soundManager';
import type { SoundSettings } from './soundManager';
import { cardName, catalog, expansionPrices, matching, tileKey } from './catalog';
import type { Card, CardId, GameState, Language, Point, Reward } from './catalog';
import { useGame } from './store';
import CameraPreview from './CameraPreview';
import SortingGuide from './SortingGuide';
import CampusWasteMap from './CampusWasteMap';
import LocalAccount from './LocalAccount';
import CloudAccount from './CloudAccount';
import CardPreview, { ModelPreviewButton } from './CardPreview';
import type { OpenPreview } from './CardPreview';
import Impact from './Impact';
import { DailyQuests, NotificationCenter } from './DemoProgression';
import { DemoCardActions, DemoTravel } from './DemoFeatures';
import DemoSocial from './DemoSocial';
import PreGameGate from './PreGameGate';
import LanguageFlagToggle from './LanguageFlagToggle';
import { runtime } from './runtime';
import { wheelSegments } from '../shared/wheel.mjs';
import { paintOptions } from '../shared/appearance.mjs';

const World = lazy(() => import('./engine/World'));
const icons = { Armchair, Flower2, House, Landmark, Mountain, Sprout, Trees, Waves, Waypoints, Wind };
const tabs = [
  ['world', Globe2, 'World', 'โลก'],
  ['cards', Layers3, 'Cards', 'การ์ด'],
  ['scan', ScanLine, 'Scan', 'สแกน'],
  ['spin', Compass, 'Spin', 'วงล้อ'],
  ['social', UsersRound, 'Social', 'อันดับ'],
] as const;
const rarity = {
  common: ['Common', 'ทั่วไป'],
  rare: ['Rare', 'หายาก'],
  epic: ['Epic', 'มหากาพย์'],
  legendary: ['Legendary', 'ตำนาน'],
};
const wheelDetails: Record<string, { name: [string, string]; color: string; icon: LucideIcon }> = {
  coins: { name: ['Bonus EP/Coins', 'โบนัสเหรียญ'], color: '#F5C23B', icon: Coins },
  common: { name: ['Common', 'ทั่วไป'], color: '#8BC962', icon: Sprout },
  rare: { name: ['Rare', 'หายาก'], color: '#5DB7AE', icon: Leaf },
  epic: { name: ['Epic', 'มหากาพย์'], color: '#A16CC4', icon: Sparkles },
  legendary: { name: ['Legendary', 'ตำนาน'], color: '#F9DC75', icon: Trees },
  item: { name: ['Special item', 'ไอเทมพิเศษ'], color: '#E89378', icon: Ticket },
};
const wheelFill =
  'conic-gradient(' +
  wheelSegments.map(({ id, start, end }) => `${wheelDetails[id].color} ${start}% ${end}%`).join(', ') +
  ')';
const spinDuration = 1450;
const t = (language: Language, en: string, th: string) => (language === 'th' ? th : en);
const num = (n: number, language: Language) => new Intl.NumberFormat(language).format(n);
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
type AppearanceDraft = { instanceId: string; rotation: number; paint: string | null };

function useSoundSettings(): SoundSettings {
  const [settings, setSettings] = useState<SoundSettings>(() => getSoundSettings());
  useEffect(() => subscribeSoundSettings(setSettings), []);
  return settings;
}

function AppearanceEditor({
  draft,
  change,
  onSave,
  onCancel,
  lang,
  busy,
  dirty,
}: {
  draft: AppearanceDraft;
  change: (draft: AppearanceDraft) => void;
  onSave: () => void;
  onCancel: () => void;
  lang: Language;
  busy: boolean;
  dirty: boolean;
}) {
  const colors = [{ id: null, color: null, en: 'Original', th: 'สีเดิม' }, ...paintOptions];
  const selectedColor = colors.find(option => option.id === draft.paint) ?? colors[0];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="appearance-editor">
      <div className="appearance-heading">
        <strong>
          <Palette size={16} />
          {t(lang, 'Model appearance', 'ปรับแต่งโมเดล')}
        </strong>
        <button
          type="button"
          className="outline dialog-close-x"
          aria-label={t(lang, 'Cancel model edits', 'ยกเลิกการปรับแต่ง')}
          disabled={busy}
          onClick={onCancel}
        >
          <X size={18} />
        </button>
      </div>
      <fieldset className="paint-options" disabled={busy}>
        <legend>
          {t(lang, 'Model color', 'สีโมเดล')} · {t(lang, selectedColor.en, selectedColor.th)}
        </legend>
        {colors.map(option => (
          <button
            key={option.id ?? 'original'}
            className="paint-option"
            type="button"
            title={t(lang, option.en, option.th)}
            aria-pressed={draft.paint === option.id}
            aria-label={t(lang, option.en, option.th)}
            onClick={() => {
              playSound('world_paint');
              change({ ...draft, paint: option.id });
            }}
          >
            <span
              className={option.color ? 'paint-chip' : 'paint-chip paint-original'}
              style={option.color ? { backgroundColor: option.color } : undefined}
            />
            {draft.paint === option.id && <Check size={15} aria-hidden="true" />}
          </button>
        ))}
      </fieldset>
      <div className="appearance-rotation">
        <button
          type="button"
          className="outline"
          disabled={busy}
          title={t(lang, 'Rotate left 60°', 'หมุนซ้าย 60°')}
          aria-label={t(lang, 'Rotate left 60°', 'หมุนซ้าย 60°')}
          onClick={() => {
            playSound('world_rotate');
            change({ ...draft, rotation: (draft.rotation + 5) % 6 });
          }}
        >
          <RotateCcw size={17} />
        </button>
        <output aria-live="polite" aria-label={t(lang, 'Model angle', 'มุมโมเดล')}>
          {draft.rotation * 60}°
        </output>
        <button
          type="button"
          className="outline"
          disabled={busy}
          title={t(lang, 'Rotate right 60°', 'หมุนขวา 60°')}
          aria-label={t(lang, 'Rotate right 60°', 'หมุนขวา 60°')}
          onClick={() => {
            playSound('world_rotate');
            change({ ...draft, rotation: (draft.rotation + 1) % 6 });
          }}
        >
          <RotateCw size={17} />
        </button>
      </div>
      <button type="button" className="primary" disabled={busy || !dirty} onClick={onSave}>
        <Check size={17} />
        {t(lang, 'Save appearance', 'บันทึกรูปลักษณ์')}
      </button>
    </div>
  );
}

function CardTile({
  id,
  language,
  active = false,
  disabled = false,
  info,
  onClick,
}: {
  id: CardId;
  language: Language;
  active?: boolean;
  disabled?: boolean;
  info?: string;
  onClick?: () => void;
}) {
  const [, , tier, icon] = catalog[id];
  const Icon = icons[icon];
  const body = (
    <>
      <span className="card-icon">
        <Icon size={21} strokeWidth={1.7} />
      </span>
      <span className="card-copy">
        <strong>{cardName(id, language)}</strong>
        <small>
          {rarity[tier][language === 'th' ? 1 : 0]}
          {info ? ' · ' + info : ''}
        </small>
      </span>
      {active && <Check className="card-check" size={16} />}
    </>
  );
  return onClick ? (
    <button type="button" className={'card-tile ' + tier} aria-pressed={active} disabled={disabled} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={'card-tile ' + tier + (disabled ? ' locked' : '')}>{body}</div>
  );
}

function CardList({
  game,
  limit,
  choose,
  onPreview,
}: {
  game: GameState;
  limit?: number;
  choose: (card: Card) => void;
  onPreview?: OpenPreview;
}) {
  const { picked, busy } = useGame();
  const cards = game.cards.filter(card => card.q === null);
  return cards.length ? (
    <div className={'card-list' + (onPreview ? ' preview-card-list' : '')}>
      {cards.slice(0, limit ?? cards.length).map(card => {
        const tile = (
          <CardTile
            key={card.instanceId}
            id={card.cardId}
            language={game.language}
            active={picked === card.instanceId}
            disabled={busy}
            onClick={() => choose(card)}
          />
        );
        return onPreview ? (
          <div className="model-card-row" key={card.instanceId}>
            {tile}
            <ModelPreviewButton id={card.cardId} language={game.language} onOpen={trigger => onPreview(card, trigger)} />
          </div>
        ) : (
          tile
        );
      })}
    </div>
  ) : (
    <p className="muted">
      {t(game.language, 'No cards in your bag. Spin to collect more.', 'ยังไม่มีการ์ดในกระเป๋า หมุนวงล้อเพื่อรับเพิ่ม')}
    </p>
  );
}

function WorldScreen({ game }: { game: GameState }) {
  const { selected, select, picked, pick, moving, busy, submit, navigate, mode, session } = useGame();
  const [zoom, setZoom] = useState(1);
  const [reset, setReset] = useState(0);
  const [capture, setCapture] = useState<(() => Promise<Blob>) | null>(null);
  const [captureError, setCaptureError] = useState(false);
  const [draft, setDraft] = useState<AppearanceDraft | null>(null);
  const lang = game.language;
  const current = game.cards.find(c => c.q === selected?.q && c.r === selected?.r);
  const pickedCard = game.cards.find(c => c.instanceId === picked);
  const preview = draft && current?.instanceId === draft.instanceId && !pickedCard ? draft : null;
  const visualState = preview
    ? { ...game, cards: game.cards.map(card => (card.instanceId === preview.instanceId ? { ...card, ...preview } : card)) }
    : game;
  const next = expansionPrices[game.radius - 1];

  const downloadWorld = async () => {
    if (!capture) return;
    setCaptureError(false);
    try {
      const url = URL.createObjectURL(await capture());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'waste-to-world.png';
      link.click();
      playSound('world_snapshot');
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      playSound('ui_error');
      setCaptureError(true);
    }
  };
  const apply = async (action: string, instanceId?: string, target?: Point) => {
    const res = await submit('world', { revision: game.revision, action, ...(instanceId ? { instanceId } : {}), ...target });
    if (res) {
      if (action === 'place') playSound('world_place');
      else if (action === 'move') playSound('world_move');
      else if (action === 'rotate') playSound('world_rotate');
      else if (action === 'store') playSound('world_store');
      else if (action === 'expand') playSound('world_expand');
      if (action === 'move' || action === 'place' || action === 'store') pick(null);
    }
  };
  async function saveAppearance() {
    if (!preview) return;
    const result = await submit('world', { revision: game.revision, action: 'customize', ...preview });
    if (result) {
      playSound('world_paint');
      setDraft(null);
    }
  }
  const chooseTile = (p: Point) => {
    if (!matching(selected, p)) setDraft(null);
    select(p);
    if (!pickedCard || busy) return;
    if (!game.cards.some(c => c.q === p.q && c.r === p.r)) void apply(moving ? 'move' : 'place', pickedCard.instanceId, p);
  };
  const hint = pickedCard
    ? t(
        lang,
        moving ? 'Choose an empty tile to move here.' : 'Choose an empty tile to place your card.',
        moving ? 'เลือกช่องว่างเพื่อย้ายการ์ด' : 'เลือกช่องว่างเพื่อวางการ์ด'
      )
    : t(lang, 'Select a card, then an empty tile.', 'เลือกการ์ด แล้วเลือกช่องว่าง');

  return (
    <div className={'world-layout' + (preview ? ' editing-appearance' : '')} data-testid="world-screen">
      <aside className="world-summary">
        <div className="world-mascot-greeting">
          <img src="/assets/elephant_avatar.png" alt="น้องช้าง มช." />
          <div className="world-speech">
            <strong>{session?.displayName ?? t(lang, 'Eco Builder', 'นักสร้างโลก')}</strong>
            <span>
              {t(lang, 'Our campus island is getting greener! Let’s sort waste~', 'เมืองของเราน่าอยู่ขึ้นแล้ว! ไปทิ้งขยะรับ EP กันเลย~')}
            </span>
          </div>
        </div>
        <div className="section-caption">
          <Compass size={16} />
          {t(lang, 'Field journal', 'บันทึกโลก')}
        </div>
        <h1>{t(lang, 'Your little world', 'โลกใบเล็กของคุณ')}</h1>
        <p className="muted">
          {t(lang, 'Bring an empty island back to life, one hex at a time.', 'ค่อย ๆ ฟื้นฟูเกาะทีละช่องด้วยแต้ม EP')}
        </p>
        <div className="level-box">
          <span className="level-icon">
            <Sprout size={22} />
          </span>
          <span>
            {mode === 'demo' ? (
              <>
                <strong>
                  {t(lang, 'World level', 'เลเวลโลก')} {game.level}
                </strong>
                <small>
                  {t(lang, 'World score', 'คะแนนโลก')} {num(game.score, lang)}
                </small>
              </>
            ) : (
              <strong>{t(lang, 'Cloud save', 'เซฟออนไลน์')}</strong>
            )}
          </span>
        </div>
        <div className="stat-line">
          <span>{t(lang, 'Restored tiles', 'ช่องที่ฟื้นฟู')}</span>
          <strong data-testid="restored">
            {game.restoredCount} / {game.tiles.length}
          </strong>
        </div>
        <progress aria-label={t(lang, 'Restoration progress', 'ความคืบหน้าฟื้นฟู')} value={game.restoredCount} max={game.tiles.length} />
        {!game.tutorialSeen && (
          <div className="tutorial">
            <strong>
              <CircleHelp size={16} />
              {t(lang, 'First steps', 'เริ่มเล่น')}
            </strong>
            <p>
              {t(
                lang,
                'Pick a starter card and place it on the island. Visit the Eco Wheel with 30 EP when you want more cards.',
                'เลือกการ์ดเริ่มต้นแล้ววางบนเกาะ รับการ์ดเพิ่มจากวงล้อด้วย 30 EP'
              )}
            </p>
            <button type="button" className="text-button" disabled={busy} onClick={() => void submit('preferences', { tutorialSeen: true })}>
              {t(lang, 'Got it', 'เข้าใจแล้ว')} <Check size={14} />
            </button>
          </div>
        )}
        {mode === 'demo' && next && (
          <button
            type="button"
            className="outline expand"
            disabled={busy || game.level < next.level || game.coins < next.coins}
            onClick={() => void apply('expand')}
          >
            <Plus size={16} />
            {t(lang, 'Expand world', 'ขยายโลก')}{' '}
            <small>
              {t(lang, 'Lv.', 'เลเวล')} {next.level} · {num(next.coins, lang)}
            </small>
          </button>
        )}
      </aside>

      <section className="world-stage" aria-label={t(lang, '3D world', 'โลกสามมิติ')}>
        <div className="stage-top">
          <span>
            <Leaf size={16} />
            {t(lang, 'Restoration island', 'เกาะฟื้นฟู มช.')}
          </span>
          <span className="save">
            <span />
            {t(lang, 'Autosave', 'บันทึกอัตโนมัติ')}
          </span>
        </div>
        <Suspense fallback={<p className="canvas-fallback">{t(lang, 'Opening island…', 'กำลังเปิดเกาะ…')}</p>}>
          <World
            state={visualState}
            selection={selected}
            onSelect={chooseTile}
            zoom={zoom}
            reset={reset}
            setCapture={setCapture}
            fallback={t(lang, '3D is unavailable. Use Select tile to keep playing.', 'เปิดภาพ 3D ไม่ได้ คุณยังเล่นได้ผ่านเลือกช่อง')}
          />
        </Suspense>
        <div className="map-tools">
          <button type="button" title={t(lang, 'Zoom in', 'ซูมเข้า')} aria-label={t(lang, 'Zoom in', 'ซูมเข้า')} onClick={() => setZoom(z => Math.min(1.7, z + 0.15))}>
            <Plus size={18} />
          </button>
          <button type="button" title={t(lang, 'Zoom out', 'ซูมออก')} aria-label={t(lang, 'Zoom out', 'ซูมออก')} onClick={() => setZoom(z => Math.max(0.63, z - 0.15))}>
            <Minus size={18} />
          </button>
          <button
            type="button"
            title={t(lang, 'Reset view', 'คืนมุมกล้อง')}
            aria-label={t(lang, 'Reset view', 'คืนมุมกล้อง')}
            onClick={() => {
              setZoom(1);
              setReset(r => r + 1);
            }}
          >
            <Crosshair size={18} />
          </button>
          {capture && (
            <button
              type="button"
              title={t(lang, 'Download world screenshot', 'ดาวน์โหลดภาพโลก')}
              aria-label={t(lang, 'Download world screenshot', 'ดาวน์โหลดภาพโลก')}
              onClick={() => void downloadWorld()}
            >
              <Camera size={18} />
            </button>
          )}
        </div>
        <div className="stage-bottom">
          <div className="stage-hint">
            <Sprout size={16} />
            <span>{hint}</span>
            {pickedCard && (
              <button type="button" onClick={() => pick(null)}>
                {t(lang, 'Cancel', 'ยกเลิก')}
              </button>
            )}
          </div>
          <label className="tile-picker">
            <span className="sr-only">{t(lang, 'Select tile', 'เลือกช่อง')}</span>
            <select
              value={selected ? tileKey(selected.q, selected.r) : ''}
              onChange={event => {
                const [q, r] = event.target.value.split(':').map(Number);
                if (event.target.value) chooseTile({ q, r });
              }}
              disabled={busy}
            >
              <option value="">{t(lang, 'Select tile', 'เลือกช่อง')}</option>
              {game.tiles.map((tile, index) => (
                <option key={tileKey(tile.q, tile.r)} value={tileKey(tile.q, tile.r)}>
                  {t(lang, 'Tile', 'ช่อง')} {index + 1} ({tile.q}, {tile.r})
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      </section>

      <aside className="world-bag">
        {captureError && <p role="alert">{t(lang, 'Could not save the screenshot.', 'บันทึกภาพโลกไม่สำเร็จ')}</p>}
        <div className="panel-title">
          <div>
            <div className="section-caption">
              <Layers3 size={15} />
              {t(lang, 'Inventory', 'คลังการ์ด')}
            </div>
            <h2>{t(lang, 'Build with cards', 'สร้างด้วยการ์ด')}</h2>
          </div>
          <span className="count">{game.cards.filter(c => c.q === null).length}</span>
        </div>
        {current && !pickedCard && (
          <div className="selection">
            <strong>{cardName(current.cardId, lang)}</strong>
            {preview ? (
              <AppearanceEditor
                draft={preview}
                change={setDraft}
                onSave={() => void saveAppearance()}
                onCancel={() => {
                  playSound('ui_modal_close');
                  setDraft(null);
                }}
                lang={lang}
                busy={busy}
                dirty={preview.rotation !== current.rotation || preview.paint !== (current.paint ?? null)}
              />
            ) : (
              <div className="selection-actions">
                <button
                  type="button"
                  title={t(lang, 'Move card', 'ย้ายการ์ด')}
                  onClick={() => {
                    playSound('ui_tap');
                    setDraft(null);
                    pick(current.instanceId, true);
                  }}
                  disabled={busy}
                >
                  <Waypoints size={15} />
                  {t(lang, 'Move', 'ย้าย')}
                </button>
                <button type="button" title={t(lang, 'Rotate card', 'หมุนการ์ด')} onClick={() => void apply('rotate', current.instanceId)} disabled={busy}>
                  <RotateCcw size={15} />
                  {t(lang, 'Rotate', 'หมุน')}
                </button>
                <button type="button" title={t(lang, 'Store card', 'เก็บการ์ด')} onClick={() => void apply('store', current.instanceId)} disabled={busy}>
                  <ArrowDownToLine size={15} />
                  {t(lang, 'Store', 'เก็บ')}
                </button>
                {(mode === 'demo' || game.appearanceEnabled) && (
                  <button
                    type="button"
                    aria-label={t(lang, 'Customize model', 'ปรับแต่งโมเดล')}
                    onClick={() => {
                      playSound('ui_modal_open');
                      setDraft({ instanceId: current.instanceId, rotation: current.rotation, paint: current.paint ?? null });
                    }}
                    disabled={busy}
                  >
                    <Palette size={15} />
                    {t(lang, 'Customize', 'ปรับแต่ง')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {!preview && (
          <>
            <CardList
              game={game}
              limit={5}
              choose={card => {
                setDraft(null);
                pick(card.instanceId);
              }}
            />
            <button type="button" className="text-button browse" onClick={() => navigate('cards')}>
              {t(lang, 'Open collection', 'เปิดคอลเลกชัน')} <ArrowRight size={17} />
            </button>
            {(mode === 'demo' || mode === 'cloud-sandbox') && (
              <button type="button" className="text-button browse" onClick={() => navigate('travel')}>
                <Landmark size={18} />
                {t(lang, 'Chiang Mai passport', 'สมุดเดินทางเชียงใหม่')}
              </button>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

function Collection({ game }: { game: GameState }) {
  const { navigate, pick, mode } = useGame();
  const [view, setView] = useState<'bag' | 'all' | 'shop'>('bag');
  const lang = game.language;
  const [preview, setPreview] = useState<Parameters<OpenPreview>[0] | null>(null);
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const openPreview: OpenPreview = (model, trigger) => {
    previewTrigger.current = trigger;
    setPreview(model);
  };
  const closePreview = () => {
    setPreview(null);
    previewTrigger.current?.focus();
  };
  return (
    <section className="room">
      <div className="room-heading">
        <div className="section-caption">
          <Layers3 size={16} />
          {t(lang, 'Field collection', 'คอลเลกชัน')}
        </div>
        <h1>{t(lang, 'Collect & build', 'สะสมและสร้าง')}</h1>
        <div className="segmented">
          <button type="button" aria-pressed={view === 'bag'} onClick={() => { playSound('ui_switch'); setView('bag'); }}>
            {t(lang, 'Inventory', 'คลังการ์ด')}
          </button>
          <button type="button" aria-pressed={view === 'all'} onClick={() => { playSound('ui_switch'); setView('all'); }}>
            {t(lang, 'All cards', 'การ์ดทั้งหมด')}
          </button>
          {(mode === 'demo' || mode === 'cloud-sandbox') && (
            <button type="button" aria-pressed={view === 'shop'} onClick={() => { playSound('ui_switch'); setView('shop'); }}>
              {t(lang, 'Shop & upgrades', 'ร้านและอัปเกรด')}
            </button>
          )}
        </div>
      </div>
      {view === 'bag' ? (
        <>
          <CardList
            game={game}
            choose={card => {
              pick(card.instanceId);
              navigate('world');
            }}
            onPreview={openPreview}
          />
          <section className="special-items">
            <h2>{t(lang, 'Special items', 'ไอเทมพิเศษ')}</h2>
            <ul>
              <li>
                <Ticket size={17} />
                {t(lang, 'Lucky Ticket', 'ตั๋วโชคดี')} <strong>×{num(game.specialItems.ticket, lang)}</strong>
              </li>
              <li>
                <Hammer size={17} />
                {t(lang, 'Upgrade Hammer', 'ค้อนอัปเกรด')} <strong>×{num(game.specialItems.hammer, lang)}</strong>
              </li>
            </ul>
          </section>
        </>
      ) : view === 'shop' && (mode === 'demo' || mode === 'cloud-sandbox') ? (
        <DemoCardActions game={game} onPreview={openPreview} cloud={mode === 'cloud-sandbox'} />
      ) : (
        <div className="card-list collection-list preview-card-list">
          {(Object.keys(catalog) as CardId[]).map(id => {
            const owned = game.cards.filter(c => c.cardId === id).length;
            return (
              <div className="model-card-row" key={id}>
                <CardTile
                  id={id}
                  language={lang}
                  disabled={!owned}
                  info={owned ? '×' + owned : catalog[id][4] ? t(lang, 'Travel locked', 'ต้องปลดล็อกท่องเที่ยว') : t(lang, 'Undiscovered', 'ยังไม่พบ')}
                />
                <ModelPreviewButton id={id} language={lang} onOpen={trigger => openPreview({ cardId: id, level: 1, rotation: 0 }, trigger)} />
              </div>
            );
          })}
        </div>
      )}
      {preview && <CardPreview model={preview} language={lang} close={closePreview} />}
    </section>
  );
}

const describeReward = (reward: Reward, lang: Language) => {
  if (reward.kind === 'coins') return '+' + num(reward.coins ?? 0, lang) + ' ' + t(lang, 'Coins', 'เหรียญ');
  if (reward.kind === 'item') {
    const label = reward.item === 'ticket' ? t(lang, 'Lucky Ticket', 'ตั๋วโชคดี') : t(lang, 'Upgrade Hammer', 'ค้อนอัปเกรด');
    return (reward.quantity ?? 1) > 1 ? label + ' ×' + num(reward.quantity!, lang) : label;
  }
  return (reward.cardIds ?? []).map(id => cardName(id, lang)).join(' + ');
};

function Spin({ game }: { game: GameState }) {
  const { submit, busy, mode } = useGame();
  const [travel, setTravel] = useState(false);
  const travelUnlocked = mode === 'demo' && !!game.features?.stamps['chiang-mai'];
  const [rotation, setRotation] = useState(
    () => -(wheelSegments.find(s => s.id === game.history[0]?.segment)?.center ?? wheelSegments[0].center)
  );
  const [rolling, setRolling] = useState(false);
  const [reward, setReward] = useState<Reward | null>(null);
  const [revealDismissed, setRevealDismissed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const tickTimers = useRef<number[]>([]);
  const inProgress = useRef(false);
  const active = useRef(false);
  const lang = game.language;
  const selected = reward?.segment ?? (!rolling ? game.history[0]?.segment : undefined);

  const clearTickTimers = () => {
    for (const id of tickTimers.current) window.clearTimeout(id);
    tickTimers.current = [];
  };

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      window.clearTimeout(timer.current);
      clearTickTimers();
    };
  }, []);

  async function spin(ticket = false) {
    if (inProgress.current) return;
    if (!ticket && game.ep < 30) {
      playSound('ui_error');
      return;
    }
    inProgress.current = true;
    setRolling(true);
    setReward(null);
    setRevealDismissed(false);
    playSound('ui_confirm');
    const res = await submit('spin', { ...(travel ? { wheel: 'chiang-mai' } : {}), ...(ticket ? { ticket: true } : {}) });
    if (!active.current) return;
    const prize = res?.reward;
    const segment = prize && wheelSegments.find(section => section.id === prize.segment);
    const finish = () => {
      clearTickTimers();
      setReward(prize ?? null);
      setRolling(false);
      inProgress.current = false;
      if (prize) {
        if (prize.segment === 'epic' || prize.segment === 'legendary' || travel) {
          playSound('spin_win_jackpot');
          playSound('mascot_elephant_cheer');
        } else {
          playSound('spin_win_normal');
        }
      }
    };
    if (!segment) {
      finish();
      return;
    }
    const target = 360 - segment.center;
    if (reduceMotion()) {
      playSound('spin_tick');
      setRotation(target);
      finish();
      return;
    }
    // Realistic decelerating wooden peg tick sequence synchronized with wheel spin
    clearTickTimers();
    const tickScheduleMs = [60, 140, 235, 345, 475, 630, 815, 1035, 1280];
    tickTimers.current = tickScheduleMs.map(delay =>
      window.setTimeout(() => {
        if (active.current) playSound('spin_tick');
      }, delay)
    );
    setRotation(old => old + 1440 + (((target - old) % 360) + 360) % 360);
    timer.current = window.setTimeout(finish, spinDuration + 30);
  }

  return (
    <section className="room spin-room">
      <div className="room-heading">
        <div className="section-caption">
          <Compass size={16} />
          {travel ? t(lang, 'Chiang Mai wheel', 'วงล้อเชียงใหม่') : t(lang, 'Global wheel', 'วงล้อทั่วไป')}
        </div>
        <h1>{t(lang, 'Eco Wheel', 'วงล้อรักษ์โลก')}</h1>
        {travelUnlocked && (
          <div className="segmented">
            <button type="button" disabled={rolling} aria-pressed={!travel} onClick={() => setTravel(false)}>
              {t(lang, 'Global', 'ทั่วไป')}
            </button>
            <button type="button" disabled={rolling} aria-pressed={travel} onClick={() => setTravel(true)}>
              {t(lang, 'Chiang Mai', 'เชียงใหม่')}
            </button>
          </div>
        )}
      </div>
      <div className="spin-layout">
        <div className="wheel-wrap" aria-hidden="true">
          <span className="wheel-pointer" />
          <div
            className="wheel"
            data-testid="wheel-face"
            style={{ backgroundImage: wheelFill, transform: `rotate(${rotation}deg)`, transitionDuration: spinDuration + 'ms' }}
          >
            {wheelSegments.map(({ id, start, center, percent }) => {
              const Icon = wheelDetails[id].icon;
              return (
                <div key={id}>
                  <span className="wheel-divider" style={{ transform: `rotate(${start * 3.6}deg)` }} />
                  <span className="wheel-ray" style={{ transform: `rotate(${center}deg)` }}>
                    {percent >= 8 ? (
                      <span className="wheel-token" style={{ rotate: -center + 'deg' }}>
                        <Icon size={18} />
                      </span>
                    ) : (
                      <span className="wheel-dot" />
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <span className="wheel-hub">
            <Leaf size={27} />
          </span>
        </div>
        <div className="spin-actions">
          <strong>{num(game.ep, lang)} EP</strong>
          <p className="muted">{t(lang, 'Each spin costs 30 EP.', 'หมุนหนึ่งครั้งใช้ 30 EP')}</p>
          <button type="button" className="primary" disabled={game.ep < 30 || rolling || busy} onClick={() => void spin()}>
            <Compass size={20} />
            {rolling ? t(lang, 'Spinning…', 'กำลังหมุน…') : t(lang, 'Spin for 30 EP', 'หมุนด้วย 30 EP')}
          </button>
          {mode === 'demo' && game.specialItems.ticket > 0 && (
            <button type="button" className="outline" disabled={rolling || busy} onClick={() => void spin(true)}>
              <Ticket size={18} />
              {t(lang, 'Use Lucky Ticket', 'ใช้ตั๋วโชคดี')} ×{game.specialItems.ticket}
            </button>
          )}
          {game.ep < 30 && !rolling && <p className="muted">{t(lang, 'You need 30 EP to spin.', 'ต้องมี 30 EP เพื่อหมุนวงล้อ')}</p>}
          <div
            className={'reward' + (reward?.segment === 'legendary' && !revealDismissed ? ' legendary-reveal' : '')}
            aria-live="polite"
            data-testid="reward"
          >
            {reward && (
              <div className="reward-celebration-row">
                <img src="/assets/elephant_cheering.png" alt="" className="reward-mini-elephant" />
                <div>
                  <span>
                    <Sparkles size={17} />
                    {reward.segment === 'legendary' ? t(lang, 'Legendary card', 'การ์ดระดับตำนาน') : t(lang, 'You received', 'คุณได้รับ')}
                  </span>
                  <strong>{describeReward(reward, lang)}</strong>
                </div>
              </div>
            )}
          </div>
          {reward?.segment === 'legendary' && !revealDismissed && !reduceMotion() && (
            <button type="button" className="text-button" onClick={() => setRevealDismissed(true)}>
              {t(lang, 'Skip effect', 'ข้ามเอฟเฟกต์')}
            </button>
          )}
        </div>
      </div>
      <div className="wheel-odds">
        <h2>{t(lang, 'Prize odds', 'โอกาสได้รางวัล')}</h2>
        <ul className="odds">
          {wheelSegments.map(({ id, percent }) => {
            const { name, color, icon: Icon } = wheelDetails[id];
            return (
              <li key={id} data-selected={selected === id}>
                <Icon size={15} style={{ color }} aria-hidden="true" />
                {t(lang, ...name)} <strong>{percent}%</strong>
              </li>
            );
          })}
        </ul>
      </div>
      {(game.history ?? []).length > 0 && (
        <details className="history">
          <summary>{t(lang, 'Recent spins', 'ประวัติการหมุน')}</summary>
          <ul>
            {game.history.map((item, index) => (
              <li key={item.requestId ?? index}>{describeReward(item, lang)}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ScanTools({ language }: { language: Language }) {
  const openMap = useGame(state => state.openWasteMap);
  return (
    <div className="scan-tool-actions">
      <SortingGuide language={language} />
      <button type="button" className="outline scan-map-launch" onClick={() => openMap()}>
        <MapPin size={18} aria-hidden="true" />
        {t(language, 'Find a waste bin', 'หาถังขยะ')}
      </button>
    </div>
  );
}

function ScanHeading({ language, title }: { language: Language; title: string }) {
  return (
    <div className="scan-page-heading">
      <div className="scan-page-banner">
        <h1>{title}</h1>
      </div>
      <ScanTools language={language} />
    </div>
  );
}

function Scan({ game }: { game: GameState }) {
  const lang = game.language;
  const navigate = useGame(state => state.navigate);
  const [geminiDemo, setGeminiDemo] = useState<boolean>();
  useEffect(() => {
    let active = true;
    void runtime()
      .then(config => {
        if (active && config.mode === 'demo') setGeminiDemo(config.geminiDemo === true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  async function verifyDemoClip(blob: Blob) {
    const response = await fetch('/api/demo/gemini', { method: 'POST', body: blob });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'VERIFICATION_UNAVAILABLE');
    if (useGame.getState().state?.account?.username === game.account?.username) useGame.setState({ state: data.state as GameState });
    return data.verification;
  }
  return (
    <section className="room narrow scan-page" data-testid="scan-screen">
      <ScanHeading language={lang} title={t(lang, 'Scan waste for EP', 'สแกนขยะรับ EP')} />
      {geminiDemo === undefined ? (
        <p role="status">{t(lang, 'Opening scanner…', 'กำลังเปิดหน้าสแกน…')}</p>
      ) : geminiDemo && !game.account ? (
        <div className="scan-account-gate">
          <p>{t(lang, 'Sign in to scan and save your private waste history.', 'เข้าสู่ระบบก่อนสแกนและบันทึกประวัติการทิ้งขยะส่วนตัว')}</p>
          <button type="button" className="primary" onClick={() => navigate('account')}>
            <LogIn size={18} />
            {t(lang, 'Sign in or register', 'เข้าสู่ระบบหรือสมัครสมาชิก')}
          </button>
        </div>
      ) : (
        <CameraPreview language={lang} verify={geminiDemo && game.account ? verifyDemoClip : undefined} directGeminiDemo={geminiDemo} />
      )}
      {geminiDemo && game.account && (
        <p className="muted">
          {t(lang, 'Today’s EP from scans', 'EP จากการสแกนวันนี้')} {game.dailyEp} / 100 EP
        </p>
      )}
      {game.account && (
        <button type="button" className="outline waste-history-link scan-history-link" onClick={() => navigate('impact')}>
          <ClipboardList size={17} aria-hidden="true" />
          {t(lang, 'My waste history', 'ประวัติการทิ้งขยะของฉัน')}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

function Settings({ game }: { game: GameState }) {
  const { busy, mode, start, navigate, setLanguage, cameraPermission, session, logoutToGate } = useGame();
  const sound = useSoundSettings();
  const lang = game.language;
  const volumePercent = Math.round(sound.masterVolume * 100);

  return (
    <section className="room narrow" data-testid="settings-screen">
      <div className="room-heading">
        <div className="section-caption">
          <Settings2 size={16} />
          {t(lang, 'Game preferences', 'ตั้งค่าเกม')}
        </div>
        <h1>{t(lang, 'Settings', 'การตั้งค่า')}</h1>
      </div>

      <div className="settings-section-card">
        <div className="settings-label-block">
          <strong>{t(lang, 'Language', 'ภาษา')}</strong>
          <small className="muted">
            {t(lang, 'Choose Thai or English with the flag buttons below.', 'เลือกภาษาไทยหรือภาษาอังกฤษด้วยปุ่มธงวงกลมด้านล่าง')}
          </small>
        </div>
        <LanguageFlagToggle language={lang} onChange={setLanguage} disabled={busy} showLabel />
      </div>

      <div className="settings-section-card settings-sound-card" data-testid="settings-sound-card">
        <div className="settings-label-block">
          <strong>
            <Volume2 size={17} aria-hidden="true" /> {t(lang, 'Sound & Music', 'เสียงและดนตรี')}
          </strong>
          <small className="muted">
            {t(
              lang,
              'Control cozy CMU sound effects, background music, and master volume.',
              'ปรับแต่งเสียงเอฟเฟกต์ เพลงพื้นหลังล้านนา และระดับเสียงรวม'
            )}
          </small>
        </div>

        <div className="sound-controls-grid">
          <div className="sound-control-row">
            <span>{t(lang, 'Sound Effects (SFX)', 'เสียงเอฟเฟกต์ (SFX)')}</span>
            <button
              type="button"
              className={'sound-toggle-pill' + (sound.sfxEnabled ? ' active' : '')}
              aria-pressed={sound.sfxEnabled}
              data-testid="settings-sfx-toggle"
              onClick={() => {
                const next = !sound.sfxEnabled;
                setSfxEnabled(next);
                if (next) playSound('ui_switch');
              }}
            >
              {sound.sfxEnabled ? t(lang, 'ON', 'เปิด') : t(lang, 'OFF', 'ปิด')}
            </button>
          </div>

          <div className="sound-control-row">
            <span>{t(lang, 'Background Music (BGM)', 'เพลงพื้นหลัง (BGM)')}</span>
            <button
              type="button"
              className={'sound-toggle-pill' + (sound.bgmEnabled ? ' active' : '')}
              aria-pressed={sound.bgmEnabled}
              data-testid="settings-bgm-toggle"
              onClick={() => {
                const next = !sound.bgmEnabled;
                setBgmEnabled(next);
                playSound('ui_switch');
              }}
            >
              {sound.bgmEnabled ? t(lang, 'ON', 'เปิด') : t(lang, 'OFF', 'ปิด')}
            </button>
          </div>

          <label className="sound-volume-row">
            <span className="sound-volume-label">
              <span>{t(lang, 'Master Volume', 'ระดับเสียงรวม')}</span>
              <strong data-testid="settings-volume-value">{volumePercent}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={volumePercent}
              data-testid="settings-volume-slider"
              aria-label={t(lang, 'Master Volume', 'ระดับเสียงรวม')}
              onChange={e => setMasterVolume(Number(e.target.value) / 100)}
            />
          </label>

          <button
            type="button"
            className="outline full-width"
            data-testid="settings-test-sound-btn"
            onClick={() => playTestSound()}
          >
            <Volume2 size={18} aria-hidden="true" />
            {t(lang, 'Test Sound', 'ทดสอบเสียง')}
          </button>
        </div>
      </div>

      <div className="settings-section-card">
        <div className="settings-label-block">
          <strong>{t(lang, 'Camera Permission', 'สิทธิ์การใช้งานกล้อง')}</strong>
          <small className="muted" data-testid="settings-camera-status">
            {cameraPermission === 'granted'
              ? t(lang, 'Allowed — Camera ready for waste scanning', 'อนุญาตแล้ว — พร้อมใช้งานสแกนขยะ')
              : cameraPermission === 'denied'
                ? t(lang, 'Denied — Running in No-Camera Test Mode', 'ไม่ได้รับอนุญาต — กำลังใช้โหมดทดสอบไม่มีกล้อง')
                : t(lang, 'No camera detected — Running in No-Camera Test Mode', 'ไม่พบกล้อง — กำลังใช้โหมดทดสอบไม่มีกล้อง')}
          </small>
        </div>
      </div>

      <div className="settings-actions">
        <button
          type="button"
          className="outline full-width"
          onClick={() => {
            playSound('ui_tap');
            navigate('impact');
          }}
        >
          <Leaf size={17} aria-hidden="true" />
          {t(lang, 'Environmental impact', 'ผลกระทบจากการคัดแยก')}
          <ArrowRight size={16} style={{ marginLeft: 'auto' }} aria-hidden="true" />
        </button>

        {mode === 'cloud-sandbox' ? (
          <CloudAccount language={lang} onChanged={start} />
        ) : (
          <>
            <button
              type="button"
              className="outline full-width"
              onClick={() => {
                playSound('ui_tap');
                navigate('account');
              }}
            >
              <UserRound size={17} aria-hidden="true" />
              {session?.type === 'account'
                ? t(lang, `Manage account (${session.displayName})`, `จัดการบัญชี (${session.displayName})`)
                : t(lang, 'Account / Upgrade Guest', 'บัญชีผู้ใช้ / อัปเกรดบัญชี Guest')}
            </button>
            <button
              type="button"
              className="outline full-width"
              data-testid="settings-logout-btn"
              onClick={() => {
                playSound('ui_tap');
                logoutToGate('login');
              }}
            >
              <LogOut size={17} aria-hidden="true" />
              {t(lang, 'Sign out to Entry Screen', 'ออกจากระบบกลับหน้าเข้าสู่ระบบ')}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function CloudScanner({ language: lang }: { language: Language }) {
  const [verified, setVerified] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [directGemini,setDirectGemini]=useState(false);
  const { navigate, start } = useGame();
  useEffect(() => {
    let alive = true;
    void runtime()
      .then(async r => {
        if (!r.cloud) return;
        const account = await r.cloud.account();
        if (alive) {
          setVerified(account.verified && !account.isGuest);
          setEnabled(r.verificationEnabled);
          setDirectGemini(r.verificationProvider==='gemini');
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  async function verify(blob: Blob, requestId: string) {
    const current = await runtime();
    if (!current.cloud || !current.verificationEnabled) throw new Error('FEATURE_PENDING');
    const result = await current.cloud.verifyClip(blob, requestId);
    await start();
    return result;
  }
  return (
    <section className="room narrow scan-page">
      <ScanHeading language={lang} title={t(lang, 'Scan waste for EP', 'สแกนขยะรับ EP')} />
      {!enabled && (
        <p className="muted">
          {t(lang, 'AI upload and rewards are disabled in this sandbox.', 'Sandbox นี้ยังไม่เปิดส่งคลิปให้ AI และจ่าย EP จริง')}
        </p>
      )}
      {verified ? (
        <CameraPreview language={lang} verify={enabled ? verify : undefined} directGeminiDemo={directGemini} />
      ) : (
        <button type="button" className="primary" onClick={() => navigate('settings')}>
          {t(lang, 'Verify your account', 'ยืนยันบัญชีก่อนเปิดกล้อง')}
        </button>
      )}
      {verified&&<button type="button" className="outline waste-history-link scan-history-link" onClick={()=>navigate('impact')}>
        <ClipboardList size={17} aria-hidden="true"/>{t(lang,'My waste history','ประวัติการทิ้งขยะของฉัน')}<ArrowRight size={17} aria-hidden="true"/>
      </button>}
    </section>
  );
}

const errorMessages: Record<string, [string, string]> = {
  OFFLINE: ['The local server is offline. Check the server and try again.', 'ติดต่อเซิร์ฟเวอร์ในเครื่องไม่ได้ ลองใหม่เมื่อเปิดเซิร์ฟเวอร์แล้ว'],
  SERVER_ERROR: ['The server could not complete that action. Try again.', 'เซิร์ฟเวอร์ทำรายการไม่สำเร็จ ลองอีกครั้ง'],
  INSUFFICIENT_EP: ['You need 30 EP to spin.', 'ต้องมี 30 EP เพื่อหมุนวงล้อ'],
  STALE_REVISION: ['The world changed. It has been refreshed. Try again.', 'โลกมีการเปลี่ยนแปลง โหลดข้อมูลล่าสุดแล้ว ลองอีกครั้ง'],
  TILE_OCCUPIED: ['A card is already on that tile.', 'ช่องนี้มีการ์ดอยู่แล้ว'],
  UNAUTHENTICATED: ['Your guest session expired. Reload to enter again.', 'เซสชันหมดอายุ รีโหลดเพื่อเข้าเกมอีกครั้ง'],
  GUEST_SIGNUP_DISABLED: ['Guest sign-in is disabled on this Supabase project.', 'โปรเจกต์ Supabase นี้ยังปิดการเข้าแบบ Guest'],
  CLOUD_UNAVAILABLE: ['Could not reach the cloud save. Try again.', 'ติดต่อระบบบันทึกบนคลาวด์ไม่ได้ ลองอีกครั้ง'],
  SPIN_CONFIG_INVALID: ['The cloud reward configuration is invalid. No EP was spent.', 'การตั้งค่ารางวัลบนคลาวด์ผิดพลาด ระบบยังไม่หัก EP'],
  QUEST_DAY_CHANGED: ['A new day has started. Today’s quests are now shown.', 'เริ่มวันใหม่แล้ว ระบบแสดงเควสต์ของวันนี้'],
  QUEST_INCOMPLETE: ['Complete the quest before claiming its reward.', 'ทำเควสต์ให้เสร็จก่อนรับรางวัล'],
  QUEST_ALREADY_CLAIMED: ['This quest reward has already been claimed.', 'รับรางวัลเควสต์นี้แล้ว'],
  LEVEL_LOCKED: ['Reach the required world level first.', 'ต้องเพิ่มเลเวลโลกก่อน'],
  INSUFFICIENT_COINS: ['You do not have enough Coins.', 'เหรียญไม่พอ'],
  INSUFFICIENT_COPIES: ['You need more duplicate cards in your bag.', 'การ์ดซ้ำในคลังไม่พอ'],
  ITEM_REQUIRED: ['You do not own the required item.', 'ไม่มีไอเทมที่ต้องใช้'],
  DAILY_LOGIN_CLAIMED: ['You have already checked in today.', 'เช็กอินวันนี้แล้ว'],
  TRAVEL_LOCKED: ['Collect a passport stamp first.', 'สะสมตราประทับก่อนเปิดวงล้อเชียงใหม่'],
  WORLD_UNAVAILABLE: ['This world is unavailable.', 'ไม่สามารถเข้าถึงโลกนี้ได้'],
  FRIEND_LIMIT: ['One of these players has reached the 100-friend limit.', 'ผู้เล่นคนหนึ่งมีเพื่อนครบ 100 คนแล้ว'],
  FRIEND_REQUEST_EXISTS: ['A request or friendship already exists.', 'มีคำขอหรือเป็นเพื่อนกันแล้ว'],
  INVALID_APPEARANCE: ['Choose an available color and angle.', 'เลือกสีและมุมที่มีให้ในเกม'],
  INVALID_CREDENTIAL_FIELDS: ['Check the username and password requirements.', 'ตรวจรูปแบบชื่อผู้ใช้และรหัสผ่าน'],
  INVALID_LOGIN: ['The username or password is incorrect.', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'],
  USERNAME_TAKEN: ['This username is taken. Choose a different one.', 'ชื่อผู้ใช้นี้ถูกใช้แล้ว กรุณาเลือกชื่ออื่น'],
  ACCOUNT_RATE_LIMIT: ['Too many attempts. Try again in a minute.', 'ลองหลายครั้งเกินไป กรุณารอหนึ่งนาที'],
  ACCOUNT_ALREADY_LINKED: ['This session is already linked. Refresh to continue.', 'เซสชันนี้เชื่อมกับบัญชีแล้ว ลองรีเฟรชเพื่อใช้งานต่อ'],
  SIGN_IN_REQUIRED: ['Sign in to continue.', 'กรุณาเข้าสู่ระบบก่อนใช้งาน'],
};

export default function App() {
  const {
    state: game,
    mode,
    screen,
    navigate,
    start,
    busy,
    error,
    clearError,
    consentAccepted,
    cameraGateDone,
    session,
    languagePref,
    setLanguage,
  } = useGame();
  const lang = game?.language ?? languagePref;
  const unread = game?.notifications?.filter(item => !item.read).length ?? 0;
  const mapCategory = useGame(state => state.mapCategory);
  const sound = useSoundSettings();

  useEffect(() => {
    void start();
    void preloadAudioAssets();
  }, [start]);

  useEffect(() => {
    if (session && consentAccepted && cameraGateDone) {
      startBgm();
    }
  }, [session, consentAccepted, cameraGateDone]);

  useEffect(() => {
    setScanDucking(Boolean(session && screen === 'scan'));
  }, [session, screen]);

  useEffect(() => {
    if (error) playSound('ui_error');
  }, [error]);

  const loaded = !!game;
  useEffect(() => {
    if (loaded && mode === 'demo' && session && new URLSearchParams(location.search).has('world')) navigate('social');
  }, [loaded, mode, session, navigate]);

  useEffect(() => {
    if (!loaded || screen !== 'notifications') return;
    const controller = new AbortController();
    async function refreshNotifications() {
      const previous = useGame.getState();
      if (previous.busy || document.hidden) return;
      try {
        let state:GameState;
        if(mode==='cloud-sandbox') state=(await (await runtime()).cloud!.game('state')).state;
        else {
          const response = await fetch('/api/state', { signal: controller.signal });
          if (!response.ok) return;
          ({state}=await response.json()) as { state: GameState };
        }
        const latest = useGame.getState();
        if (!controller.signal.aborted && !latest.busy && latest.state === previous.state && latest.state) {
          useGame.setState({ state: { ...latest.state, notifications: state.notifications } });
        }
      } catch {
        return;
      }
    }
    void refreshNotifications();
    const timer = window.setInterval(() => void refreshNotifications(), 8000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [loaded, mode, screen]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Mandatory Pre-Game Gate: Step 1 (Consent) -> Step 2 (Camera Permission) -> Step 3 (Login/Register/Guest)
  if (!consentAccepted || !cameraGateDone || !session) {
    return <PreGameGate />;
  }

  const errorText =
    errorMessages[error]?.[lang === 'th' ? 1 : 0] ?? t(lang, 'This action is unavailable. Try again.', 'ไม่สามารถทำรายการนี้ได้ ลองอีกครั้ง');

  return (
    <div className="game-shell">
      <header className="top">
        <button type="button" className="brand" onClick={() => navigate('world')} aria-label="CMU Waste to World">
          <span className="brand-icon">
            <img src="/assets/elephant_avatar.png" alt="" />
          </span>
          <span>
            CM Waste to World
            <small>{t(lang, 'CMU Eco Island', 'เกมคัดแยกขยะ มช.')}</small>
          </span>
        </button>

        <div className="top-right">
          <button
            type="button"
            className="player-status-pill"
            data-testid="header-player-badge"
            data-session-type={session.type}
            onClick={() => navigate('account')}
          >
            <span className={'status-dot ' + (session.type === 'account' ? 'member' : 'guest')} aria-hidden="true" />
            <span>{session.displayName}</span>
            <small>{session.type === 'account' ? t(lang, 'Member', 'สมาชิก') : 'Guest'}</small>
          </button>

          {game && (
            <div className="wallet">
              <div title={t(lang, 'Eco Points (EP)', 'แต้ม Eco Points (EP)')}>
                <Leaf size={18} />
                <strong key={game.ep} data-testid="ep">
                  {num(game.ep, lang)}
                </strong>
                <small>EP</small>
              </div>
              <div title={t(lang, 'Coins', 'เหรียญ')}>
                <Coins size={18} />
                <strong key={game.coins} data-testid="coins">
                  {num(game.coins, lang)}
                </strong>
              </div>
            </div>
          )}

          <LanguageFlagToggle language={lang} onChange={setLanguage} compact />

          <button
            type="button"
            className={'gear circular-icon-btn' + (sound.muted ? ' sound-muted' : '')}
            data-testid="header-sound-toggle"
            aria-pressed={sound.muted}
            title={sound.muted ? t(lang, 'Unmute sound', 'เปิดเสียง') : t(lang, 'Mute sound', 'ปิดเสียงทั้งหมด')}
            aria-label={sound.muted ? t(lang, 'Unmute sound', 'เปิดเสียง') : t(lang, 'Mute sound', 'ปิดเสียงทั้งหมด')}
            onClick={() => {
              const wasMuted = sound.muted;
              toggleAllMute();
              if (wasMuted) playSound('ui_tap');
            }}
          >
            {sound.muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
          </button>

          {game?.dailyQuests && (mode === 'demo' || mode === 'cloud-sandbox') && (
            <>
              <button
                type="button"
                className="gear"
                title={t(lang, 'Daily quests', 'เควสต์รายวัน')}
                aria-label={t(lang, 'Daily quests', 'เควสต์รายวัน')}
                onClick={() => {
                  playSound('ui_modal_open');
                  navigate('quests');
                }}
              >
                <ClipboardList size={20} />
              </button>
              <button
                type="button"
                className="gear notification-button"
                title={t(lang, 'Notifications', 'การแจ้งเตือน')}
                aria-label={
                  unread
                    ? t(lang, `Notifications, ${unread} unread`, `การแจ้งเตือน ยังไม่อ่าน ${unread} รายการ`)
                    : t(lang, 'Notifications', 'การแจ้งเตือน')
                }
                onClick={() => {
                  playSound(unread > 0 ? 'notif_ping' : 'ui_modal_open');
                  navigate('notifications');
                }}
              >
                <Bell size={20} />
                {unread > 0 && <span aria-hidden="true">{unread}</span>}
              </button>
            </>
          )}

          {game && mode === 'demo' && (
            <button
              type="button"
              className="gear"
              data-testid="nav-account"
              aria-label={t(lang, 'My account', 'บัญชีของฉัน')}
              onClick={() => {
                playSound('ui_tap');
                navigate('account');
              }}
            >
              <UserRound size={20} />
            </button>
          )}
          <button
            type="button"
            className="gear"
            data-testid="nav-settings"
            aria-label={t(lang, 'Settings', 'การตั้งค่า')}
            onClick={() => {
              playSound('ui_tap');
              navigate('settings');
            }}
            disabled={!game}
          >
            <Settings2 size={21} />
          </button>
        </div>
      </header>

      <main>
        {error && (
          <div role="alert" className="error-bar">
            <span>{errorText}</span>
            {game && (
              <button type="button" onClick={clearError}>
                {t(lang, 'Dismiss', 'ปิด')}
              </button>
            )}
          </div>
        )}
        {!game ? (
          <section className="room narrow">
            <h1>CM Waste to World</h1>
            {busy ? (
              <p>{t(lang, 'Opening your world…', 'กำลังเปิดโลก…')}</p>
            ) : (
              <button type="button" className="primary" onClick={() => void start()}>
                {t(lang, 'Try again', 'ลองอีกครั้ง')}
              </button>
            )}
            {mode === 'cloud-sandbox' && (!busy || error) && <CloudAccount language={lang} onChanged={start} loginOnly />}
          </section>
        ) : (
          <div key={screen} className="screen-motion">
            {screen === 'world' ? (
              <WorldScreen game={game} />
            ) : screen === 'cards' ? (
              <Collection game={game} />
            ) : screen === 'scan' ? (
              mode === 'demo' ? (
                <Scan game={game} />
              ) : (
                <CloudScanner language={lang} />
              )
            ) : screen === 'waste-map' ? (
              <CampusWasteMap language={lang} initialCategory={mapCategory} onBack={() => navigate('scan')} />
            ) : screen === 'spin' ? (
              mode === 'demo' || game.spinEnabled ? (
                <Spin game={game} />
              ) : (
                <section className="room narrow">
                  <h1>{t(lang, 'Eco Wheel', 'วงล้อรักษ์โลก')}</h1>
                  <p className="muted">{t(lang, 'The cloud wheel is pending approval of the reward pool.', 'วงล้อ Cloud ยังรออนุมัติพูลรางวัล')}</p>
                </section>
              )
            ) : screen === 'settings' ? (
              <Settings game={game} />
            ) : screen === 'account' && mode === 'demo' ? (
              <LocalAccount game={game} />
            ) : screen === 'impact' ? (
              <Impact
                language={lang}
                demo={mode === 'demo'}
                signedIn={!!game.account}
                demoImpact={game.demoImpact}
                wasteHistory={game.wasteHistory}
                openSettings={() => navigate(mode === 'demo' ? 'account' : 'settings')}
              />
            ) : screen === 'quests' && (mode === 'demo' || mode === 'cloud-sandbox') ? (
              <DailyQuests game={game} cloud={mode === 'cloud-sandbox'} />
            ) : screen === 'notifications' && (mode === 'demo' || mode === 'cloud-sandbox') ? (
              <NotificationCenter game={game} />
            ) : screen === 'travel' && (mode === 'demo' || mode === 'cloud-sandbox') ? (
              <DemoTravel game={game} cloud={mode === 'cloud-sandbox'} />
            ) : screen === 'social' && mode === 'demo' ? (
              <DemoSocial game={game} />
            ) : (
              <section className="room narrow">
                <div className="room-heading">
                  <div className="section-caption">
                    <LockKeyhole size={16} />
                    Cloud Sandbox
                  </div>
                  <h1>{t(lang, 'Social', 'เพื่อน')}</h1>
                  <p className="muted">{t(lang, 'Social features are planned for a later release.', 'ระบบเพื่อนยังไม่เปิดในรุ่นนี้')}</p>
                </div>
                <button type="button" className="text-button" onClick={() => navigate('world')}>
                  {t(lang, 'Back to world', 'กลับไปที่โลก')} <ArrowUpRight size={17} />
                </button>
              </section>
            )}
          </div>
        )}
      </main>

      {game && (
        <nav className="dock" aria-label={t(lang, 'Game navigation', 'เมนูเกม')}>
          {tabs.map(([key, Icon, en, thLabel]) => (
            <button
              type="button"
              key={key}
              aria-current={screen === key ? 'page' : undefined}
              data-testid={'nav-' + key}
              onClick={() => {
                playSound('ui_switch');
                navigate(key);
              }}
            >
              <Icon size={22} />
              <span>{t(lang, en, thLabel)}</span>
            </button>
          ))}
        </nav>
      )}
      <footer>
        {mode === 'demo'
          ? t(lang, 'CMU Waste to World Demo · Progress & Leaderboard saved locally', 'CMU Waste to World Demo · ข้อมูลเกมและกระดานอันดับบันทึกไว้ในเครื่องนี้')
          : t(lang, 'Cloud Sandbox uses a separate account and save.', 'Cloud Sandbox ใช้บัญชีและเซฟแยกจาก Demo')}
      </footer>
    </div>
  );
}
