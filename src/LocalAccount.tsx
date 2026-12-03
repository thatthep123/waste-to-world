import { ArrowLeft, Leaf, LogIn, LogOut, MapPin, ShieldCheck, Sparkles, UserRound, UserRoundPlus } from 'lucide-react';
import type { GameState } from './catalog';
import { useGame } from './store';
import { formatLocation } from './demoAuthAndLeaderboard';
import { ThaiFlagCircle, UsFlagCircle } from './LanguageFlagToggle';
import { playSound } from './soundManager';

export default function LocalAccount({ game }: { game: GameState }) {
  const { session, navigate, logoutToGate } = useGame();
  const th = game.language === 'th';
  const pick = (en: string, thai: string) => (th ? thai : en);
  const isRegistered = session?.type === 'account';
  const locationText =
    isRegistered && session.country
      ? formatLocation(session.country, session.province, game.language)
      : null;

  return (
    <section className="local-account room" data-testid="account-screen">
      <div className="account-illustration">
        <img
          src="/assets/splash_bg_elephant.png"
          alt={pick('CMU Baby Elephant Mascot', 'มาสคอตน้องช้าง มช.')}
          className="account-elephant-banner"
        />
        <div className="account-avatar-badge">
          <img src="/assets/elephant_avatar.png" alt="CMU Baby Elephant" />
        </div>
      </div>

      <div className="local-account-panel">
        <button type="button" className="text-button back-btn" onClick={() => { playSound('ui_tap'); navigate('world'); }}>
          <ArrowLeft size={18} aria-hidden="true" />
          {pick('Back to World', 'กลับไปหน้าโลก')}
        </button>

        <span className={'cozy-pill ' + (isRegistered ? 'purple' : 'green')}>
          {isRegistered ? <ShieldCheck size={15} aria-hidden="true" /> : <Leaf size={15} aria-hidden="true" />}
          {isRegistered
            ? pick('Registered Member', 'บัญชีสมาชิกถาวร')
            : pick('Guest Mode', 'โหมดผู้เยี่ยมชม (Guest)')}
        </span>

        <h1>
          {isRegistered
            ? pick('Your Eco Account', 'บัญชีสมาชิกของคุณ')
            : pick('Playing as Guest', 'กำลังเข้าเล่นแบบ Guest')}
        </h1>

        <div className="account-summary-box" data-testid="account-summary">
          <div className="account-summary-row">
            <span>{pick('Display Name', 'ชื่อบนกระดานอันดับ')}</span>
            <strong data-testid="account-display-name">{session?.displayName ?? 'Guest'}</strong>
          </div>
          {isRegistered && (
            <div className="account-summary-row">
              <span>{pick('Username / Email', 'ชื่อผู้ใช้ / อีเมล')}</span>
              <strong data-testid="account-username">{session.username}</strong>
            </div>
          )}
          {isRegistered && locationText && (
            <div className="account-summary-row">
              <span>{pick('Location', 'พื้นที่ / ที่อยู่')}</span>
              <span className="account-location-badge" data-testid="account-location-badge">
                {session.country === 'US' ? <UsFlagCircle /> : <ThaiFlagCircle />}
                <MapPin size={14} aria-hidden="true" />
                <strong>{locationText}</strong>
              </span>
            </div>
          )}
          <div className="account-summary-row">
            <span>{pick('Eco Points', 'แต้ม EP สะสม')}</span>
            <strong>{game.ep} EP</strong>
          </div>
          <div className="account-summary-row">
            <span>{pick('World Level', 'เลเวลโลก')}</span>
            <strong>Lv. {game.level}</strong>
          </div>
        </div>

        {isRegistered ? (
          <div className="account-actions-stack">
            <p className="muted">
              <Sparkles size={15} aria-hidden="true" />{' '}
              {pick(
                'Your EP, 3D island, and Leaderboard rank are linked to this registered account.',
                'แต้ม EP เกาะ 3 มิติ และอันดับบนกระดานของคุณผูกกับบัญชีสมาชิกนี้เรียบร้อยแล้ว'
              )}
            </p>
            <button
              type="button"
              className="outline full-width"
              data-testid="logout-btn"
              onClick={() => {
                playSound('ui_tap');
                logoutToGate('login');
              }}
            >
              <LogOut size={18} aria-hidden="true" />
              {pick('Sign Out', 'ออกจากระบบ')}
            </button>
          </div>
        ) : (
          <div className="account-actions-stack">
            <p className="muted">
              <UserRound size={15} aria-hidden="true" />{' '}
              {pick(
                'Register a permanent account to keep all your EP & world progress. Your Guest entry on the Leaderboard will automatically be replaced by your new account name.',
                'ลงทะเบียนบัญชีสมาชิกถาวรเพื่อเก็บแต้ม EP และโลกของคุณไว้ ชื่อ Guest เดิมบนกระดานอันดับจะถูกลบและแทนที่ด้วยชื่อบัญชีใหม่อัตโนมัติ'
              )}
            </p>
            <button
              type="button"
              className="primary full-width"
              data-testid="guest-upgrade-register-btn"
              onClick={() => {
                playSound('ui_confirm');
                logoutToGate('register');
              }}
            >
              <UserRoundPlus size={18} aria-hidden="true" />
              {pick('Register Permanent Account', 'ลงทะเบียนบัญชีถาวร')}
            </button>
            <button
              type="button"
              className="outline full-width"
              data-testid="guest-switch-login-btn"
              onClick={() => {
                playSound('ui_tap');
                logoutToGate('login');
              }}
            >
              <LogIn size={18} aria-hidden="true" />
              {pick('Sign In to Existing Account', 'เข้าสู่ระบบบัญชีเดิม')}
            </button>
            <button
              type="button"
              className="outline full-width"
              data-testid="logout-btn"
              onClick={() => {
                playSound('ui_tap');
                logoutToGate('login');
              }}
            >
              <LogOut size={18} aria-hidden="true" />
              {pick('Leave Guest Session', 'ออกจากระบบ Guest')}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
