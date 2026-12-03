import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Leaf,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  UserRound,
  UserRoundPlus,
  Video,
} from 'lucide-react';
import CloudAccount from './CloudAccount';
import LanguageFlagToggle, { ThaiFlagCircle, UsFlagCircle } from './LanguageFlagToggle';
import { useGame } from './store';
import type { AuthTab } from './store';
import {
  PROVINCES_BY_COUNTRY,
  getPendingGuestMigration,
  findProvinceOption,
} from './demoAuthAndLeaderboard';
import type { CountryCode } from './demoAuthAndLeaderboard';
import { playSound, startBgm } from './soundManager';

export default function PreGameGate() {
  const {
    consentAccepted,
    cameraPermission,
    cameraGateDone,
    languagePref: lang,
    authTab,
    mode,
    runtimeReady,
    busy,
    error,
    start,
    authenticate,
    acceptConsent,
    setCameraStatus,
    setLanguage,
    setAuthTab,
    enterGuest,
  } = useGame();

  const th = lang === 'th';
  const t = (en: string, thai: string) => (th ? thai : en);

  // Step 1: Consent state
  const [consentDeclined, setConsentDeclined] = useState(false);

  // Step 2: Camera permission state
  const [cameraChecking, setCameraChecking] = useState(false);
  const [cameraAttempted, setCameraAttempted] = useState(
    cameraPermission === 'denied' || cameraPermission === 'unavailable'
  );

  // Step 3: Auth gate state
  const [tab, setTab] = useState<AuthTab>(authTab);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [registerUsername, setRegisterUsername] = useState('');
  const [registerDisplayName, setRegisterDisplayName] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerCountry, setRegisterCountry] = useState<CountryCode | ''>('');
  const [registerProvince, setRegisterProvince] = useState('');
  const [guestName, setGuestName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    setTab(authTab);
  }, [authTab]);

  const pendingGuest = getPendingGuestMigration();

  function switchTab(next: AuthTab) {
    playSound('ui_switch');
    setTab(next);
    setAuthTab(next);
    setAuthError('');
    setShowPassword(false);
  }

  async function requestCameraPermission() {
    setCameraChecking(true);
    setCameraAttempted(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      playSound('ui_error');
      setCameraStatus('unavailable', false);
      setCameraChecking(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      // Release camera immediately so indicator turns off until Scan screen
      stream.getTracks().forEach(track => track.stop());
      playSound('ui_confirm');
      setCameraStatus('granted', true);
    } catch (err) {
      playSound('ui_error');
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
        setCameraStatus('unavailable', false);
      } else {
        setCameraStatus('denied', false);
      }
    } finally {
      setCameraChecking(false);
    }
  }

  function handleContinueNoCamera() {
    playSound('ui_tap');
    const status = cameraPermission === 'unknown' ? 'unavailable' : cameraPermission;
    setCameraStatus(status, true);
  }

  async function handleLoginSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError('');
    if(await authenticate('login',{username:loginUsername.trim(),password:loginPassword})){
      playSound('account_welcome');
      startBgm();
    }else setAuthError(t('Sign-in failed. Check the username and password.','เข้าสู่ระบบไม่สำเร็จ ตรวจชื่อผู้ใช้และรหัสผ่าน'));
  }

  function handleSelectCountry(next: CountryCode) {
    playSound('ui_switch');
    if (next !== registerCountry) {
      setRegisterCountry(next);
      setRegisterProvince('');
      setAuthError('');
    }
  }

  async function handleRegisterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError('');
    const username=registerUsername.trim();
    if(!/^[a-zA-Z0-9_]{3,24}$/.test(username)||registerPassword.length<8||registerPassword.length>128){
      setAuthError(t('Use 3–24 English letters, digits or underscores, and a password of 8–128 characters.','ชื่อผู้ใช้ 3–24 ตัว ใช้อักษรอังกฤษ ตัวเลข หรือขีดล่าง และรหัสผ่าน 8–128 ตัว'));
      return;
    }
    const province=registerCountry&&findProvinceOption(registerCountry,registerProvince);
    if(!registerCountry||!province){
      setAuthError(t('Choose a country and province or state.','เลือกประเทศและจังหวัดหรือรัฐ'));
      return;
    }
    if(await authenticate('register',{username,password:registerPassword,profile:{displayName:registerDisplayName,country:registerCountry,province:province.code}})){
      playSound('account_welcome');
      startBgm();
    }else setAuthError(useGame.getState().error==='USERNAME_TAKEN'
      ?t('This username is already taken.','ชื่อผู้ใช้นี้ถูกใช้แล้ว')
      :t('Registration failed. Try again shortly.','สมัครไม่สำเร็จ ลองใหม่อีกครั้ง'));
  }

  function handleGuestSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    playSound('ui_confirm');
    playSound('account_welcome');
    startBgm();
    enterGuest(guestName.trim() || undefined);
  }

  // ==================== STEP 1: DATA COLLECTION CONSENT ====================
  if (!consentAccepted) {
    return (
      <div className="pregame-shell" data-testid="consent-screen">
        <header className="pregame-topbar">
          <div className="pregame-brand">
            <img src="/assets/elephant_avatar.png" alt="CMU Baby Elephant" className="pregame-brand-avatar" />
            <div>
              <strong>CMU Waste to World</strong>
              <small>{t('Step 1 of 2 · Privacy & Data Consent', 'ขั้นตอนที่ 1 จาก 2 · ความเป็นส่วนตัวและการเก็บข้อมูล')}</small>
            </div>
          </div>
          <LanguageFlagToggle language={lang} onChange={setLanguage} />
        </header>

        <main className="pregame-card consent-card">
          <div className="pregame-mascot-row">
            <img src="/assets/elephant_avatar.png" alt="น้องช้าง มช." className="pregame-mascot-circle" />
            <div className="pregame-speech-bubble">
              {t(
                'Sawasdee! Before we build a greener CMU together, let me explain what data we store.',
                'สวัสดีครับ! ก่อนเริ่มสร้างเมืองสีเขียว มช. ด้วยกัน ขอแจ้งรายละเอียดข้อมูลที่แอปจัดเก็บนะครับ'
              )}
            </div>
          </div>

          <div className="pregame-heading">
            <span className="cozy-pill purple">
              <ShieldCheck size={15} aria-hidden="true" />
              {t('Data Collection Consent', 'ขออนุญาตเก็บข้อมูล')}
            </span>
            <h1>{t('Your Privacy Matters', 'ขอความยินยอมในการเก็บข้อมูล')}</h1>
            <p className="muted">
              {t(
                'CMU Waste to World stores only the information needed to track your eco-sorting progress and reward EP:',
                'เกม CMU Waste to World จะจัดเก็บข้อมูลที่จำเป็นเพื่อบันทึกความคืบหน้าและมอบแต้ม EP ดังนี้:'
              )}
            </p>
          </div>

          <ul className="consent-list">
            <li>
              <span className="consent-icon"><UserRound size={18} aria-hidden="true" /></span>
              <div>
                <strong>{t('Account & Profile Information', 'บัญชีผู้ใช้และโปรไฟล์')}</strong>
                <p>{t('Username, display name, avatar, and leaderboard rank.', 'ชื่อผู้ใช้ ชื่อแสดงบนกระดานอันดับ อวตาร และสถานะบัญชี')}</p>
              </div>
            </li>
            <li>
              <span className="consent-icon"><Database size={18} aria-hidden="true" /></span>
              <div>
                <strong>{t('Waste Sorting History & EP Progress', 'ประวัติการคัดแยกขยะและแต้ม EP')}</strong>
                <p>{t('Eco Points (EP), 3D island progress, cards, and sorting impact.', 'คะแนน EP ความคืบหน้าเกาะ 3 มิติ การ์ด และสถิติการคัดแยกขยะ')}</p>
              </div>
            </li>
            <li>
              <span className="consent-icon"><Video size={18} aria-hidden="true" /></span>
              <div>
                <strong>{t('Waste Scan Clips for AI Verification', 'วิดีโอสแกนขยะเพื่อตรวจสอบด้วย AI')}</strong>
                <p>{t('Short 5–15 second sorting clips used only to verify waste category and bin.', 'คลิปคัดแยกขยะสั้น ๆ 5–15 วินาทีเพื่อตรวจสอบความถูกต้องด้วย AI เท่านั้น')}</p>
              </div>
            </li>
          </ul>

          {consentDeclined && (
            <div className="cozy-alert error" role="alert" data-testid="consent-declined-notice">
              <TriangleAlert size={18} aria-hidden="true" />
              <span>
                {t(
                  'Data collection consent is required to play CMU Waste to World and save your EP progress. Please accept when you are ready to continue.',
                  'ขออภัย จำเป็นต้องยินยอมการเก็บข้อมูลเพื่อเข้าเล่นเกม CMU Waste to World และบันทึกแต้ม EP ของคุณ หากพร้อมแล้วสามารถกดยินยอมเพื่อดำเนินการต่อได้ครับ'
                )}
              </span>
            </div>
          )}

          <div className="pregame-thumb-actions">
            <button
              type="button"
              className="primary full-width"
              data-testid="consent-accept-btn"
              onClick={() => {
                playSound('ui_confirm');
                setConsentDeclined(false);
                acceptConsent();
              }}
            >
              <CheckCircle2 size={19} aria-hidden="true" />
              {t('Accept & Continue', 'ยินยอมและดำเนินการต่อ')}
            </button>
            <button
              type="button"
              className="outline full-width"
              data-testid="consent-decline-btn"
              onClick={() => {
                playSound('ui_error');
                setConsentDeclined(true);
              }}
            >
              {t('Decline', 'ไม่ยินยอม')}
            </button>
          </div>
        </main>
      </div>
    );
  }

  // ==================== STEP 2: CAMERA PERMISSION ====================
  if (!cameraGateDone) {
    const failedCamera = cameraAttempted && (cameraPermission === 'denied' || cameraPermission === 'unavailable');
    return (
      <div className="pregame-shell" data-testid="camera-permission-screen">
        <header className="pregame-topbar">
          <div className="pregame-brand">
            <img src="/assets/elephant_avatar.png" alt="CMU Baby Elephant" className="pregame-brand-avatar" />
            <div>
              <strong>CMU Waste to World</strong>
              <small>{t('Step 2 of 2 · Camera Permission', 'ขั้นตอนที่ 2 จาก 2 · ขออนุญาตใช้กล้อง')}</small>
            </div>
          </div>
          <LanguageFlagToggle language={lang} onChange={setLanguage} />
        </header>

        <main className="pregame-card camera-gate-card">
          <div className="pregame-mascot-row">
            <img src="/assets/elephant_avatar.png" alt="น้องช้าง มช." className="pregame-mascot-circle" />
            <div className="pregame-speech-bubble">
              {t(
                'We use the camera when you scan waste disposal to earn EP! Camera stays off until you open Scan.',
                'แอปขอใช้กล้องเฉพาะตอนที่คุณกดสแกนขยะเพื่อรับแต้ม EP เท่านั้น และจะปิดกล้องทันทีเมื่อไม่ได้ใช้งานครับ'
              )}
            </div>
          </div>

          <div className="pregame-heading">
            <span className="cozy-pill green">
              <Camera size={15} aria-hidden="true" />
              {t('Camera Permission', 'ขออนุญาตใช้กล้อง')}
            </span>
            <h1>{t('Allow Camera for Waste Scanning', 'เปิดสิทธิ์กล้องสำหรับสแกนขยะ')}</h1>
            <p className="muted">
              {t(
                'Grant camera access so you can record 5–15s waste sorting clips and earn Eco Points (EP). You can still explore the demo without a camera.',
                'อนุญาตใช้กล้องเพื่อถ่ายคลิปคัดแยกขยะ 5–15 วินาทีรับแต้ม EP (หากอุปกรณ์ไม่มีกล้อง สามารถเข้าเล่นในโหมดทดสอบไม่มีกล้องได้)'
              )}
            </p>
          </div>

          <div className="camera-gate-visual">
            <img src="/assets/scan_camera_scene.png" alt={t('Waste scanning camera preview', 'ภาพตัวอย่างการสแกนขยะด้วยกล้อง')} />
          </div>

          {failedCamera && (
            <div className="cozy-alert warning" role="alert" data-testid="camera-permission-error">
              <TriangleAlert size={18} aria-hidden="true" />
              <div>
                <strong>
                  {cameraPermission === 'unavailable'
                    ? t('No camera detected on this device.', 'ไม่พบกล้องบนอุปกรณ์นี้')
                    : t('Camera permission was denied.', 'ไม่ได้รับอนุญาตให้ใช้กล้อง')}
                </strong>
                <p>
                  {t(
                    'You can enable camera access later via your browser address bar lock icon → Site Settings → Camera, or continue now in No-Camera Test Mode.',
                    'คุณสามารถเปิดสิทธิ์กล้องภายหลังได้ที่ไอคอนรูปกุญแจบนแถบ URL ของเบราว์เซอร์ → การตั้งค่าเว็บไซต์ → กล้อง หรือเลือกเข้าเล่นในโหมดทดสอบไม่มีกล้องได้ทันที'
                  )}
                </p>
              </div>
            </div>
          )}

          <div className="pregame-thumb-actions">
            {failedCamera ? (
              <button
                type="button"
                className="primary full-width"
                disabled={cameraChecking}
                data-testid="camera-retry-btn"
                onClick={() => void requestCameraPermission()}
              >
                <RefreshCw size={18} aria-hidden="true" />
                {cameraChecking
                  ? t('Requesting camera…', 'กำลังขออนุญาตใช้กล้อง…')
                  : t('Try Again', 'ลองขออนุญาตอีกครั้ง')}
              </button>
            ) : (
              <button
                type="button"
                className="primary full-width"
                disabled={cameraChecking}
                data-testid="camera-allow-btn"
                onClick={() => void requestCameraPermission()}
              >
                <Camera size={19} aria-hidden="true" />
                {cameraChecking
                  ? t('Requesting camera…', 'กำลังขออนุญาตใช้กล้อง…')
                  : t('Allow Camera Access', 'อนุญาตใช้กล้อง')}
              </button>
            )}

            <button
              type="button"
              className="outline full-width"
              disabled={cameraChecking}
              data-testid="camera-continue-nocam-btn"
              onClick={handleContinueNoCamera}
            >
              {t('Continue (No-Camera Test Mode)', 'ดำเนินการต่อ (โหมดทดสอบไม่มีกล้อง)')}
            </button>
          </div>
        </main>
      </div>
    );
  }

  if(!runtimeReady)return <section className="room narrow">
    <p role="status">{error?t('Could not open the server.','เปิดเซิร์ฟเวอร์ไม่ได้'):t('Opening Waste to World…','กำลังเปิด Waste to World…')}</p>
    {error&&<button className="outline" onClick={()=>void start()}>{t('Try again','ลองอีกครั้ง')}</button>}
  </section>;

  if(mode==='cloud-sandbox')return (
    <div className="pregame-shell auth-shell" data-testid="auth-gate-screen">
      <header className="pregame-topbar">
        <div className="pregame-brand">
          <img src="/assets/elephant_avatar.png" alt="CMU Baby Elephant" className="pregame-brand-avatar" />
          <div>
            <strong>CMU Waste to World</strong>
            <small>{t('Chiang Mai University Eco Game', 'เกมคัดแยกขยะสร้างเมือง มช.')}</small>
          </div>
        </div>
        <LanguageFlagToggle language={lang} onChange={setLanguage}/>
      </header>

      <main className="auth-hero-layout">
        <section className="auth-splash-card" aria-label={t('CMU Waste to World Mascot', 'มาสคอตน้องช้าง มช.')}>
          <img src="/assets/splash_bg_elephant.png"
            alt={t('CMU Baby Elephant in Chiang Mai meadow', 'น้องช้าง มช. หน้าดอยสุเทพ')}
            className="auth-splash-image" />
          <div className="auth-splash-overlay">
            <span className="cozy-pill purple"><Sparkles size={14} aria-hidden="true" />CMU Eco Campus</span>
            <h1 className="auth-splash-title">CM Waste to World</h1>
            <p className="auth-splash-subtitle">
              {t('Sort waste accurately, earn EP, and grow our cozy Chiang Mai island!',
                'ทิ้งขยะให้ถูกที่ สะสม EP สร้างเมืองให้น่าอยู่ไปด้วยกัน!')}
            </p>
          </div>
        </section>

        <section className="pregame-card auth-form-card cloud-auth-card">
          <CloudAccount language={lang} onChanged={start} loginOnly onGuest={()=>enterGuest()}/>
          {error&&<div className="cozy-alert error" role="alert">{error==='GUEST_SIGNUP_DISABLED'
            ?t('Guest sign-in is disabled on this Supabase project.','โปรเจกต์นี้ยังไม่เปิด Guest')
            :t('Could not open your online save. Try again.','เปิดเซฟออนไลน์ไม่ได้ ลองอีกครั้ง')}</div>}
        </section>
      </main>
    </div>
  );

  // ==================== STEP 3: PRE-GAME ENTRY GATE (LOGIN / REGISTER / GUEST) ====================
  return (
    <div className="pregame-shell auth-shell" data-testid="auth-gate-screen">
      <header className="pregame-topbar">
        <div className="pregame-brand">
          <img src="/assets/elephant_avatar.png" alt="CMU Baby Elephant" className="pregame-brand-avatar" />
          <div>
            <strong>CMU Waste to World</strong>
            <small>{t('Chiang Mai University Eco Game', 'เกมคัดแยกขยะสร้างเมือง มช.')}</small>
          </div>
        </div>
        <LanguageFlagToggle language={lang} onChange={setLanguage} />
      </header>

      <main className="auth-hero-layout">
        <section className="auth-splash-card" aria-label={t('CMU Waste to World Mascot', 'มาสคอตน้องช้าง มช.')}>
          <img
            src="/assets/splash_bg_elephant.png"
            alt={t('CMU Baby Elephant in Chiang Mai meadow', 'น้องช้าง มช. หน้าดอยสุเทพ')}
            className="auth-splash-image"
          />
          <div className="auth-splash-overlay">
            <span className="cozy-pill purple">
              <Sparkles size={14} aria-hidden="true" />
              CMU Eco Campus
            </span>
            <h1 className="auth-splash-title">CM Waste to World</h1>
            <p className="auth-splash-subtitle">
              {t(
                'Sort waste accurately, earn EP, and grow our cozy Chiang Mai island!',
                'ทิ้งขยะให้ถูกที่ สะสม EP สร้างเมืองให้น่าอยู่ไปด้วยกัน!'
              )}
            </p>
          </div>
        </section>

        <section className="pregame-card auth-form-card">
          <div className="auth-mode-tabs" role="tablist" aria-label={t('Entry options', 'ตัวเลือกเข้าเกม')}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              className={tab === 'login' ? 'active' : ''}
              data-testid="auth-tab-login"
              onClick={() => switchTab('login')}
            >
              <LogIn size={17} aria-hidden="true" />
              {t('Login', 'เข้าสู่ระบบ')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              className={tab === 'register' ? 'active' : ''}
              data-testid="auth-tab-register"
              onClick={() => switchTab('register')}
            >
              <UserRoundPlus size={17} aria-hidden="true" />
              {t('Register', 'ลงทะเบียน')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'guest'}
              className={tab === 'guest' ? 'active' : ''}
              data-testid="auth-tab-guest"
              onClick={() => switchTab('guest')}
            >
              <Leaf size={17} aria-hidden="true" />
              {t('Guest', 'เล่นแบบ Guest')}
            </button>
          </div>

          {authError && (
            <div
              className="cozy-alert error"
              role="alert"
              data-testid={tab === 'login' ? 'login-error' : 'register-error'}
            >
              <TriangleAlert size={18} aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          {tab === 'login' && (
            <form className="auth-form" noValidate onSubmit={handleLoginSubmit} data-testid="login-form">
              <h2>{t('Welcome back!', 'ยินดีต้อนรับกลับ!')}</h2>
              <p className="muted">
                {t(
                  'Sign in to enter your 3D Eco World and track your EP.',
                  'เข้าสู่ระบบเพื่อเข้าสู่โลก 3 มิติและสะสมแต้ม EP ของคุณ'
                )}
              </p>

              <label className="form-field">
                {t('Username', 'ชื่อผู้ใช้')}
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  placeholder={t('e.g. student@cmu.ac.th or eco_player', 'เช่น student@cmu.ac.th หรือ ชื่อผู้ใช้')}
                  value={loginUsername}
                  onChange={e => setLoginUsername(e.target.value)}
                  data-testid="login-username-input"
                />
              </label>

              <label className="form-field">
                {t('Password', 'รหัสผ่าน')}
                <div className="password-input-wrap">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    placeholder={t('Enter your password', 'กรอกรหัสผ่าน')}
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    data-testid="login-password-input"
                  />
                  <button
                    type="button"
                    className="icon-toggle-btn"
                    aria-label={showPassword ? t('Hide password', 'ซ่อนรหัสผ่าน') : t('Show password', 'แสดงรหัสผ่าน')}
                    onClick={() => setShowPassword(v => !v)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>

              <div className="pregame-thumb-actions">
                <button type="submit" className="primary full-width" disabled={busy} data-testid="login-submit-btn">
                  <LogIn size={19} aria-hidden="true" />
                  {t('Sign In & Enter World', 'เข้าสู่ระบบเพื่อเริ่มเกม')}
                </button>
                <button
                  type="button"
                  className="outline full-width"
                  data-testid="guest-quick-btn"
                  onClick={() => switchTab('guest')}
                >
                  <Leaf size={18} aria-hidden="true" />
                  {t('Play as Guest', 'เข้าเล่นแบบ Guest')}
                </button>
              </div>
            </form>
          )}

          {tab === 'register' && (
            <form className="auth-form" noValidate onSubmit={handleRegisterSubmit} data-testid="register-form">
              <h2>{t('Create Eco Account', 'ลงทะเบียนบัญชีใหม่')}</h2>
              <p className="muted">
                {t(
                  'Create a Demo account to save your world.',
                  'ลงทะเบียนบัญชีสมาชิก แล้วเข้าสู่ระบบเพื่อบันทึกโลกและอันดับของคุณ'
                )}
              </p>

              {pendingGuest && (
                <div className="cozy-alert info" data-testid="guest-migration-hint">
                  <UserRoundPlus size={17} aria-hidden="true" />
                  <span>
                    {t(
                      `Your Guest progress ("${pendingGuest.guestName}") will carry over and replace the Guest row on the Leaderboard.`,
                      `ข้อมูลจาก Guest ("${pendingGuest.guestName}") จะถูกโอนย้ายและแทนที่ชื่อ Guest เดิมบนกระดานอันดับโดยอัตโนมัติ`
                    )}
                  </span>
                </div>
              )}

              <label className="form-field">
                {t('Username', 'ชื่อผู้ใช้')}
                <input
                  type="text"
                  name="username"
                  autoComplete="username"
                  placeholder={t('e.g. somchai_cmu or name@cmu.ac.th', 'เช่น somchai_cmu หรือ อีเมลของคุณ')}
                  value={registerUsername}
                  onChange={e => setRegisterUsername(e.target.value)}
                  data-testid="register-username-input"
                />
              </label>

              <label className="form-field">
                {t('Display Name on Leaderboard (optional)', 'ชื่อที่แสดงบนกระดานอันดับ (ไม่บังคับ)')}
                <input
                  type="text"
                  name="displayName"
                  placeholder={t('Leave blank to use your username', 'เว้นว่างเพื่อใช้ชื่อผู้ใช้ของคุณ')}
                  value={registerDisplayName}
                  onChange={e => setRegisterDisplayName(e.target.value)}
                  data-testid="register-displayname-input"
                />
              </label>

              <label className="form-field">
                {t('Password (at least 6 characters)', 'รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)')}
                <div className="password-input-wrap">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="new-password"
                    placeholder={t('At least 6 characters', 'อย่างน้อย 6 ตัวอักษร')}
                    value={registerPassword}
                    onChange={e => setRegisterPassword(e.target.value)}
                    data-testid="register-password-input"
                  />
                  <button
                    type="button"
                    className="icon-toggle-btn"
                    aria-label={showPassword ? t('Hide password', 'ซ่อนรหัสผ่าน') : t('Show password', 'แสดงรหัสผ่าน')}
                    onClick={() => setShowPassword(v => !v)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>

              <fieldset className="country-fieldset">
                <legend>{t('Country', 'ประเทศ')}</legend>
                <div className="country-picker-grid" role="group" aria-label={t('Select country', 'เลือกประเทศ')}>
                  <button
                    type="button"
                    className={'country-option-btn' + (registerCountry === 'TH' ? ' active' : '')}
                    aria-pressed={registerCountry === 'TH'}
                    data-testid="register-country-th"
                    onClick={() => handleSelectCountry('TH')}
                  >
                    <ThaiFlagCircle />
                    <span>{t('Thailand', 'ไทย')}</span>
                  </button>
                  <button
                    type="button"
                    className={'country-option-btn' + (registerCountry === 'US' ? ' active' : '')}
                    aria-pressed={registerCountry === 'US'}
                    data-testid="register-country-us"
                    onClick={() => handleSelectCountry('US')}
                  >
                    <UsFlagCircle />
                    <span>{t('United States', 'สหรัฐอเมริกา')}</span>
                  </button>
                </div>
              </fieldset>

              <label className="form-field">
                {registerCountry === 'US'
                  ? t('State', 'รัฐ (State)')
                  : t('Province / State', 'จังหวัด / รัฐ')}
                <select
                  name="province"
                  value={registerProvince}
                  disabled={!registerCountry}
                  onChange={e => setRegisterProvince(e.target.value)}
                  data-testid="register-province-select"
                >
                  <option value="">
                    {!registerCountry
                      ? t('Select a country first…', 'กรุณาเลือกประเทศก่อน…')
                      : registerCountry === 'US'
                        ? t('Select a state…', 'เลือกรัฐของคุณ…')
                        : t('Select a province…', 'เลือกจังหวัดของคุณ…')}
                  </option>
                  {registerCountry &&
                    PROVINCES_BY_COUNTRY[registerCountry].map(opt => (
                      <option key={opt.code} value={opt.code}>
                        {th ? opt.th : opt.en}
                      </option>
                    ))}
                </select>
              </label>

              <div className="pregame-thumb-actions">
                <button type="submit" className="primary full-width" disabled={busy} data-testid="register-submit-btn">
                  <UserRoundPlus size={19} aria-hidden="true" />
                  {t('Register Account', 'ลงทะเบียน')}
                </button>
                <button
                  type="button"
                  className="outline full-width"
                  onClick={() => switchTab('login')}
                >
                  {t('Already have an account? Sign in', 'มีบัญชีแล้ว? กลับไปเข้าสู่ระบบ')}
                </button>
              </div>
            </form>
          )}

          {tab === 'guest' && (
            <form className="auth-form" noValidate onSubmit={handleGuestSubmit} data-testid="guest-form">
              <h2>{t('Try as Guest', 'เข้าเล่นแบบ Guest')}</h2>
              <p className="muted">
                {t(
                  'Jump right into your 3D island! You can register a permanent account later and your EP & leaderboard spot will transfer automatically.',
                  'เข้าเล่นเกาะ 3 มิติได้ทันที! หากลงทะเบียนบัญชีสมาชิกภายหลัง แต้ม EP และชื่อบนกระดานอันดับจะถูกแทนที่และโอนย้ายให้อัตโนมัติ'
                )}
              </p>

              <label className="form-field">
                {t('Guest Display Name (optional)', 'ชื่อเล่น Guest บนกระดานอันดับ (ไม่บังคับ)')}
                <input
                  type="text"
                  name="guestName"
                  placeholder={t('e.g. ชื่อ1 or Guest Player', 'เช่น ชื่อ1 (เว้นว่างเพื่อสุ่มชื่อ)')}
                  value={guestName}
                  onChange={e => setGuestName(e.target.value)}
                  data-testid="guest-name-input"
                />
              </label>

              <div className="pregame-thumb-actions">
                <button type="submit" className="primary full-width" disabled={busy} data-testid="guest-enter-btn">
                  <Leaf size={19} aria-hidden="true" />
                  {t('Enter World as Guest', 'เข้าเล่นแบบ Guest')}
                </button>
                <button
                  type="button"
                  className="outline full-width"
                  onClick={() => switchTab('register')}
                >
                  {t('Or create a permanent account', 'หรือลงทะเบียนบัญชีถาวร')}
                </button>
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
