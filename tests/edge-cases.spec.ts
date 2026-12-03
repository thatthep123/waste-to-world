import { test, expect, type Page } from '@playwright/test';

function fixtureUsername(name: string) {
  return name + (test.info().project.name === 'desktop' ? '_d' : '_m');
}

async function clearAppStorage(page: Page) {
  await page.goto('/');
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.reload();
}

async function mockGetUserMedia(
  page: Page,
  mode: 'grant' | 'deny' | 'notfound' | 'missing'
) {
  await page.addInitScript((m: string) => {
    (window as unknown as { __stoppedTracksCount?: number }).__stoppedTracksCount = 0;
    if (m === 'missing') {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: undefined,
      });
      return;
    }
    const origGetUserMedia = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    const fakeMediaDevices = {
      getUserMedia: async (constraints?: MediaStreamConstraints) => {
        if (m === 'deny') {
          const err = new DOMException('Permission denied', 'NotAllowedError');
          throw err;
        }
        if (m === 'notfound') {
          const err = new DOMException('Requested device not found', 'NotFoundError');
          throw err;
        }
        if (origGetUserMedia) {
          const realStream = await origGetUserMedia(constraints ?? { video: true });
          for (const track of realStream.getTracks()) {
            const origStop = track.stop.bind(track);
            track.stop = () => {
              (window as unknown as { __stoppedTracksCount: number }).__stoppedTracksCount++;
              return origStop();
            };
          }
          return realStream;
        }
        const fakeTrack = {
          kind: 'video',
          readyState: 'live',
          stop() {
            (window as unknown as { __stoppedTracksCount: number }).__stoppedTracksCount++;
            this.readyState = 'ended';
          },
          addEventListener() {},
          removeEventListener() {},
        };
        return {
          getTracks: () => [fakeTrack],
          getVideoTracks: () => [fakeTrack],
          getAudioTracks: () => [],
        } as unknown as MediaStream;
      },
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: fakeMediaDevices,
    });
  }, mode);
}

async function passConsentAndCamera(page: Page, cameraMode: 'grant' | 'nocam' = 'grant') {
  await expect(page.getByTestId('consent-screen')).toBeVisible();
  await page.getByTestId('consent-accept-btn').click();
  await expect(page.getByTestId('camera-permission-screen')).toBeVisible();
  if (cameraMode === 'grant') {
    await page.getByTestId('camera-allow-btn').click();
  } else {
    await page.getByTestId('camera-continue-nocam-btn').click();
  }
  await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
}

async function selectCountryAndProvince(
  page: Page,
  country: 'TH' | 'US' = 'TH',
  province = country === 'TH' ? 'chiang-mai' : 'california'
) {
  await page.getByTestId(country === 'TH' ? 'register-country-th' : 'register-country-us').click();
  await page.getByTestId('register-province-select').selectOption(province);
}

async function assertAllImagesLoaded(page: Page) {
  const broken = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img')).filter(img => {
      const style = window.getComputedStyle(img);
      return style.display !== 'none' && style.visibility !== 'hidden' && img.offsetParent !== null;
    });
    await Promise.all(
      imgs.map(img =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>(resolve => {
              img.addEventListener('load', () => resolve(), { once: true });
              img.addEventListener('error', () => resolve(), { once: true });
              setTimeout(resolve, 3000);
            })
      )
    );
    return imgs
      .filter(img => !img.complete || img.naturalWidth === 0)
      .map(img => img.getAttribute('src') || img.alt || 'unknown');
  });
  expect(broken, `Broken images found: ${broken.join(', ')}`).toEqual([]);
}

async function assertNoLanguageSelect(page: Page) {
  const langSelects = await page.evaluate(() => {
    const selects = Array.from(document.querySelectorAll('select')).filter(
      sel => sel.getAttribute('data-testid') !== 'register-province-select'
    );
    return selects
      .filter(sel => {
        const text = (sel.textContent || '').toLowerCase();
        const aria = (sel.getAttribute('aria-label') || '').toLowerCase();
        const label = sel.closest('label')?.textContent?.toLowerCase() || '';
        return (
          text.includes('ไทย') ||
          text.includes('english') ||
          aria.includes('language') ||
          aria.includes('ภาษา') ||
          label.includes('language') ||
          label.includes('ภาษา')
        );
      })
      .map(sel => sel.outerHTML.slice(0, 120));
  });
  expect(langSelects, 'Language <select> dropdown must not exist').toEqual([]);
}

test.describe('1. Consent Gate (Item 4a)', () => {
  test('Fresh state gates World/Login, Decline stays gated with notice, Accept advances & persists (zero console errors)', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await clearAppStorage(page);

    // Direct URL attempt with ?world= should still be gated by Consent
    await page.goto('/?world=fake-id');
    await expect(page.getByTestId('consent-screen')).toBeVisible();
    await expect(page.getByTestId('world-screen')).toHaveCount(0);
    await expect(page.getByTestId('auth-gate-screen')).toHaveCount(0);

    // Both Accept and Decline must be clearly visible
    await expect(page.getByTestId('consent-accept-btn')).toBeVisible();
    await expect(page.getByTestId('consent-decline-btn')).toBeVisible();
    await assertAllImagesLoaded(page);
    await assertNoLanguageSelect(page);

    // Decline stays gated with clear notice
    await page.getByTestId('consent-decline-btn').click();
    await expect(page.getByTestId('consent-declined-notice')).toBeVisible();
    await expect(page.getByTestId('consent-screen')).toBeVisible();
    await expect(page.getByTestId('camera-permission-screen')).toHaveCount(0);

    // Switch language on Consent screen and verify Decline notice updates in EN
    await page.getByTestId('lang-btn-en').click();
    await expect(page.getByTestId('consent-declined-notice')).toContainText(/consent is required/i);
    await page.getByTestId('lang-btn-th').click();
    await expect(page.getByTestId('consent-declined-notice')).toContainText(/ยินยอม/);

    // Accept advances to Camera Permission step
    await page.getByTestId('consent-accept-btn').click();
    await expect(page.getByTestId('camera-permission-screen')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('w2w_consent_v1'))).toBe('accepted');

    // Reload persists consent -> lands directly on Camera Permission, not Consent
    await page.reload();
    await expect(page.getByTestId('camera-permission-screen')).toBeVisible();
    await expect(page.getByTestId('consent-screen')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('2. Camera Permission Gate (Item 4b)', () => {
  test('Camera granted stops tracks, records granted, advances to Login, persists & reflects in Scan', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);

    await page.getByTestId('consent-accept-btn').click();
    await expect(page.getByTestId('camera-permission-screen')).toBeVisible();
    await assertAllImagesLoaded(page);

    await page.getByTestId('camera-allow-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();

    const state = await page.evaluate(() => ({
      perm: localStorage.getItem('w2w_camera_permission_v1'),
      done: localStorage.getItem('w2w_camera_gate_done_v1'),
      stopped: (window as unknown as { __stoppedTracksCount?: number }).__stoppedTracksCount,
    }));
    expect(state.perm).toBe('granted');
    expect(state.done).toBe('1');
    expect(state.stopped).toBeGreaterThanOrEqual(1);

    // Reload stays on Auth Gate (past Consent & Camera)
    await page.reload();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();

    // Enter Guest and verify Scan screen reflects camera granted cleanly
    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await page.getByTestId('nav-scan').click();
    await expect(page.getByTestId('scan-camera-status')).toHaveAttribute('data-camera-permission', 'granted');
    expect(errors).toEqual([]);
  });

  test('Camera denied (NotAllowedError) shows Thai/EN error, Retry + No-Camera fallback, reflects in Scan', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await mockGetUserMedia(page, 'deny');
    await clearAppStorage(page);

    await page.getByTestId('consent-accept-btn').click();
    await expect(page.getByTestId('camera-permission-screen')).toBeVisible();
    await page.getByTestId('camera-allow-btn').click();

    await expect(page.getByTestId('camera-permission-screen')).toBeVisible();
    await expect(page.getByTestId('camera-permission-error')).toBeVisible();
    await expect(page.getByTestId('camera-permission-error')).toContainText(/ไม่ได้รับอนุญาต/);
    await expect(page.getByTestId('camera-retry-btn')).toBeVisible();
    await expect(page.getByTestId('camera-continue-nocam-btn')).toBeVisible();

    await page.getByTestId('lang-btn-en').click();
    await expect(page.getByTestId('camera-permission-error')).toContainText(/denied/i);
    await page.getByTestId('lang-btn-th').click();

    await page.getByTestId('camera-continue-nocam-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('w2w_camera_permission_v1'))).toBe('denied');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await page.getByTestId('nav-scan').click();
    await expect(page.getByTestId('scan-camera-status')).toHaveAttribute('data-camera-permission', 'denied');
    await expect(page.getByTestId('scan-camera-status')).toContainText(/โหมดทดสอบไม่มีกล้อง/);
    expect(errors).toEqual([]);
  });

  test('Camera missing device (NotFoundError) shows clear feedback & fallback, reflects in Scan', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await mockGetUserMedia(page, 'notfound');
    await clearAppStorage(page);

    await page.getByTestId('consent-accept-btn').click();
    await page.getByTestId('camera-allow-btn').click();

    await expect(page.getByTestId('camera-permission-error')).toBeVisible();
    await expect(page.getByTestId('camera-permission-error')).toContainText(/ไม่พบกล้อง/);
    await expect(page.getByTestId('camera-retry-btn')).toBeVisible();
    await expect(page.getByTestId('camera-continue-nocam-btn')).toBeVisible();

    await page.getByTestId('lang-btn-en').click();
    await expect(page.getByTestId('camera-permission-error')).toContainText(/No camera detected/i);
    await page.getByTestId('lang-btn-th').click();

    await page.getByTestId('camera-continue-nocam-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('w2w_camera_permission_v1'))).toBe('unavailable');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-enter-btn').click();
    await page.getByTestId('nav-scan').click();
    await expect(page.getByTestId('scan-camera-status')).toHaveAttribute('data-camera-permission', 'unavailable');
    expect(errors).toEqual([]);
  });

  test('Missing navigator.mediaDevices handled gracefully without crash', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await mockGetUserMedia(page, 'missing');
    await clearAppStorage(page);

    await page.getByTestId('consent-accept-btn').click();
    await page.getByTestId('camera-allow-btn').click();
    await expect(page.getByTestId('camera-permission-error')).toBeVisible();
    await page.getByTestId('camera-continue-nocam-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('3. Auth Flow — Login / Register / Guest (Item 1)', () => {
  test('Full Auth edge cases: validation, registration, incorrect password, reload, Guest and logout', async ({ page }, info) => {
    const username = info.project.name === 'desktop' ? 'new_student_desktop' : 'new_student_mobile';
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      const expectedRejection = /\/api\/account\/(?:login|register)$/.test(msg.location().url)
        && /status of (?:400|401|409)\b/.test(msg.text());
      if (msg.type() === 'error' && !expectedRejection) errors.push(msg.text());
    });
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'grant');

    await expect(page.getByTestId('auth-tab-login')).toBeVisible();
    await expect(page.getByTestId('auth-tab-register')).toBeVisible();
    await expect(page.getByTestId('auth-tab-guest')).toBeVisible();
    await assertAllImagesLoaded(page);
    await assertNoLanguageSelect(page);

    // Login with empty fields -> stays on Login with error
    await page.getByTestId('login-submit-btn').click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-form')).toBeVisible();

    // Failed sign-in stays on the same form without revealing whether the account exists.
    await page.getByTestId('login-username-input').fill(username);
    await page.getByTestId('login-password-input').fill('pass1234');
    await page.getByTestId('login-submit-btn').click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await page.getByTestId('auth-tab-register').click();
    await expect(page.getByTestId('register-form')).toBeVisible();

    // Register validation edge cases:
    // 1) Empty / whitespace-only username
    await page.getByTestId('register-username-input').fill('   ');
    await page.getByTestId('register-password-input').fill('secret123');
    await selectCountryAndProvince(page, 'TH', 'chiang-mai');
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('register-error')).toBeVisible();
    await expect(page.getByTestId('register-form')).toBeVisible();

    // 2) Short password (< 8 chars)
    await page.getByTestId('register-username-input').fill(username);
    await page.getByTestId('register-password-input').fill('12345');
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('register-error')).toBeVisible();
    await expect(page.getByTestId('register-form')).toBeVisible();

    // 3) Registration establishes a server session and keeps the chosen display name.
    await page.getByTestId('register-displayname-input').fill('น้องช้าง 🐘 มช.');
    await page.getByTestId('register-password-input').fill('secret123');
    await page.getByTestId('register-submit-btn').click();

    await expect(page.getByTestId('world-screen')).toBeVisible();
    await expect(page.getByTestId('header-player-badge')).toContainText('น้องช้าง 🐘 มช.');
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-logout-btn').click();
    await expect(page.getByTestId('login-form')).toBeVisible();

    // 4) Duplicate username/email check (case-insensitive)
    await page.getByTestId('auth-tab-register').click();
    await page.getByTestId('register-username-input').fill(username.toUpperCase());
    await page.getByTestId('register-password-input').fill('another123');
    await selectCountryAndProvince(page, 'TH', 'chiang-mai');
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('register-error')).toBeVisible();
    await expect(page.getByTestId('register-form')).toBeVisible();

    // Login with registered user + WRONG password -> MUST stay on Login (NOT redirect to Register!)
    await page.getByTestId('auth-tab-login').click();
    await page.getByTestId('login-username-input').fill(username);
    await page.getByTestId('login-password-input').fill('wrongpass');
    await page.getByTestId('login-submit-btn').click();
    await expect(page.getByTestId('login-form')).toBeVisible();
    await expect(page.getByTestId('register-form')).toHaveCount(0);
    await expect(page.getByTestId('login-error')).toBeVisible();

    // Login with registered user + CORRECT password -> lands on World!
    await page.getByTestId('login-password-input').fill('secret123');
    await page.getByTestId('login-submit-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await expect(page.getByTestId('header-player-badge')).toHaveAttribute('data-session-type', 'account');
    await expect(page.getByTestId('header-player-badge')).toContainText('น้องช้าง 🐘 มช.');

    // Reload stays logged in on World
    await page.reload();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await expect(page.getByTestId('header-player-badge')).toContainText('น้องช้าง 🐘 มช.');

    // Logout from Settings -> returns to Login cleanly
    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('settings-screen')).toBeVisible();
    await page.getByTestId('settings-logout-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    await expect(page.getByTestId('login-form')).toBeVisible();

    // Guest login -> lands on World with Guest status
    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-name-input').fill('GuestTester');
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await expect(page.getByTestId('header-player-badge')).toHaveAttribute('data-session-type', 'guest');
    await expect(page.getByTestId('header-player-badge')).toContainText('GuestTester');

    // Logout from Account page -> returns to Login cleanly
    await page.getByTestId('nav-account').click();
    await expect(page.getByTestId('account-screen')).toBeVisible();
    await page.getByTestId('logout-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('4. Circular TH / US Flag Language Switcher (Item 2)', () => {
  test('Zero language <select> dropdowns; circular SVG TH & US flags toggle & persist across all screens', async ({ page }) => {
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);

    const thBtn = page.getByTestId('lang-btn-th').first();
    const enBtn = page.getByTestId('lang-btn-en').first();
    await expect(thBtn).toBeVisible();
    await expect(enBtn).toBeVisible();
    await expect(thBtn.locator('svg')).toBeVisible();
    await expect(enBtn.locator('svg')).toBeVisible();
    await expect(thBtn.locator('svg > circle')).toBeVisible();
    await expect(enBtn.locator('svg > circle')).toBeVisible();
    await expect(thBtn.locator('svg clipPath circle')).toHaveCount(1);
    await expect(enBtn.locator('svg clipPath circle')).toHaveCount(1);
    await assertNoLanguageSelect(page);

    // Default TH -> toggle to EN on Consent
    await expect(thBtn).toHaveAttribute('aria-pressed', 'true');
    await enBtn.click();
    await expect(enBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('consent-accept-btn')).toContainText('Accept');

    // Persist across reload
    await page.reload();
    await expect(page.getByTestId('lang-btn-en').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('consent-accept-btn')).toContainText('Accept');

    // Proceed to Camera & Login in EN, toggle back to TH on Login
    await page.getByTestId('consent-accept-btn').click();
    await expect(page.getByTestId('camera-allow-btn')).toContainText('Allow Camera');
    await page.getByTestId('camera-allow-btn').click();
    await expect(page.getByTestId('login-submit-btn')).toContainText('Sign In');
    await assertNoLanguageSelect(page);

    await page.getByTestId('lang-btn-th').first().click();
    await expect(page.getByTestId('login-submit-btn')).toContainText('เข้าสู่ระบบ');

    // Enter Guest -> check World, Settings, Leaderboard toggles & zero language <select>
    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await assertNoLanguageSelect(page);

    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('settings-screen')).toBeVisible();
    await assertNoLanguageSelect(page);
    await page.getByTestId('settings-screen').getByTestId('lang-btn-en').click();
    await expect(page.getByTestId('settings-screen').locator('h1')).toHaveText('Settings');

    await page.getByTestId('nav-social').click();
    await expect(page.getByTestId('social-screen')).toBeVisible();
    await expect(page.getByTestId('leaderboard-panel').locator('h2')).toContainText('Eco Leaderboard');
    await page.getByTestId('lang-btn-th').first().click();
    await expect(page.getByTestId('leaderboard-panel').locator('h2')).toContainText('กระดานอันดับรักษ์โลก');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'th');
  });
});

test.describe('5. Leaderboard Guest -> Registered Replacement (Item 3)', () => {
  test('Core flow: Guest (ชื่อ1) completely removed & replaced by Registered (ชื่อจริง2) with EP preserved & reload persistence', async ({ page }) => {
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'grant');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-name-input').fill('ชื่อ1');
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();

    const guestEpText = await page.getByTestId('ep').textContent();

    await page.getByTestId('nav-social').click();
    await expect(page.getByTestId('leaderboard-panel')).toBeVisible();
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1"]')).toHaveAttribute('data-is-guest', 'true');

    // Upgrade via Social banner button -> Register "ชื่อจริง2" -> opens account world
    await page.getByTestId('social-upgrade-register-btn').click();
    await expect(page.getByTestId('register-form')).toBeVisible();
    await expect(page.getByTestId('guest-migration-hint')).toContainText('ชื่อ1');

    await page.getByTestId('register-username-input').fill(fixtureUsername('realuser2'));
    await page.getByTestId('register-displayname-input').fill('ชื่อจริง2');
    await page.getByTestId('register-password-input').fill('password123');
    await selectCountryAndProvince(page, 'TH', 'chiang-mai');
    await page.getByTestId('register-submit-btn').click();

    await expect(page.getByTestId('world-screen')).toBeVisible();

    expect(await page.getByTestId('ep').textContent()).toBe(guestEpText);

    await page.getByTestId('nav-social').click();
    await expect(page.getByTestId('leaderboard-panel')).toBeVisible();

    for (const boardKey of ['global', 'provincial', 'friends'] as const) {
      await page.getByTestId(`leaderboard-board-${boardKey}`).click();
      await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="leaderboard-row"][data-is-guest="true"]')).toHaveCount(0);
      const realRows = page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อจริง2"]');
      await expect(realRows).toHaveCount(1);
      await expect(realRows).toHaveAttribute('data-is-guest', 'false');
      await expect(realRows).toHaveAttribute('data-is-current', 'true');
    }

    await page.reload();
    await page.getByTestId('nav-social').click();
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อจริง2"]')).toHaveCount(1);
  });

  test('Edge case: Guest renames profile via top-right ... modal before upgrading -> neither old nor renamed Guest survives', async ({ page }) => {
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'grant');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-name-input').fill('ชื่อ1');
    await page.getByTestId('guest-enter-btn').click();
    await page.getByTestId('nav-social').click();

    // Profile editor form must be collapsed behind top-right ... button by default (#35)
    await expect(page.getByTestId('social-profile-editor-modal')).toHaveCount(0);
    await expect(page.getByTestId('profile-name-input')).toHaveCount(0);

    const profileMoreBtn = page.getByTestId('social-profile-more-btn');
    await expect(profileMoreBtn).toBeVisible();
    const moreMetrics = await profileMoreBtn.evaluate(el => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return { w: Math.round(r.width), h: Math.round(r.height), br: parseFloat(s.borderTopLeftRadius) };
    });
    expect(moreMetrics.w).toBe(48);
    expect(moreMetrics.h).toBe(48);
    expect(moreMetrics.br).toBeGreaterThanOrEqual(24);

    // Open modal -> verify close via X (48x48 circle), Esc, and backdrop click
    await profileMoreBtn.click();
    const editorModal = page.getByTestId('social-profile-editor-modal');
    await expect(editorModal).toBeVisible();
    const closeMetrics = await page.getByTestId('social-profile-editor-close').evaluate(el => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return { w: Math.round(r.width), h: Math.round(r.height), br: parseFloat(s.borderTopLeftRadius) };
    });
    expect(closeMetrics.w).toBe(48);
    expect(closeMetrics.h).toBe(48);
    expect(closeMetrics.br).toBeGreaterThanOrEqual(24);
    await page.getByTestId('social-profile-editor-close').click();
    await expect(editorModal).toHaveCount(0);

    await profileMoreBtn.click();
    await expect(editorModal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(editorModal).toHaveCount(0);

    await profileMoreBtn.click();
    await expect(editorModal).toBeVisible();
    await page.getByTestId('social-profile-editor-backdrop').click({ position: { x: 4, y: 4 } });
    await expect(editorModal).toHaveCount(0);

    // Re-open modal and rename guest profile from ชื่อ1 -> ชื่อ1_ใหม่
    await profileMoreBtn.click();
    await expect(editorModal).toBeVisible();
    await page.getByTestId('profile-name-input').fill('ชื่อ1_ใหม่');
    await page.getByTestId('profile-save-btn').click();
    await expect(editorModal).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1_ใหม่"]')).toHaveCount(1);

    await page.getByTestId('nav-account').click();
    await page.getByTestId('guest-upgrade-register-btn').click();
    await page.getByTestId('register-username-input').fill(fixtureUsername('upgraded_user'));
    await page.getByTestId('register-displayname-input').fill('ชื่อจริงหลังเปลี่ยน');
    await page.getByTestId('register-password-input').fill('password123');
    await selectCountryAndProvince(page, 'TH', 'bangkok');
    await page.getByTestId('register-submit-btn').click();

    await page.getByTestId('nav-social').click();

    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อ1_ใหม่"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-is-guest="true"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="ชื่อจริงหลังเปลี่ยน"]')).toHaveCount(1);
  });

  test('Edge case: Guest logs out first, reloads, registers & logs in; registered logout/login creates no phantom Guest', async ({ page }) => {
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'grant');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-name-input').fill('GuestLogout1');
    await page.getByTestId('guest-enter-btn').click();
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-logout-btn').click();

    await page.reload();
    await page.getByTestId('auth-tab-register').click();
    await page.getByTestId('register-username-input').fill(fixtureUsername('member_after_logout'));
    await page.getByTestId('register-displayname-input').fill('MemberClean');
    await page.getByTestId('register-password-input').fill('secret123');
    await selectCountryAndProvince(page, 'TH', 'chiang-mai');
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('world-screen')).toBeVisible();

    await page.getByTestId('nav-social').click();
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="GuestLogout1"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-is-guest="true"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="MemberClean"]')).toHaveCount(1);

    await page.getByTestId('nav-account').click();
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('login-username-input').fill(fixtureUsername('member_after_logout'));
    await page.getByTestId('login-password-input').fill('secret123');
    await page.getByTestId('login-submit-btn').click();
    await page.getByTestId('nav-social').click();

    await expect(page.locator('[data-testid="leaderboard-row"][data-is-guest="true"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="MemberClean"]')).toHaveCount(1);
  });

  test('Edge case: Guest and Registered share similar/case-different name -> Guest removed, 1 Member row remains', async ({ page }) => {
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'grant');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-name-input').fill('EcoCMU');
    await page.getByTestId('guest-enter-btn').click();

    await page.getByTestId('nav-social').click();
    await page.getByTestId('social-upgrade-register-btn').click();
    await page.getByTestId('register-username-input').fill(fixtureUsername('ecocmu'));
    await page.getByTestId('register-displayname-input').fill('EcoCMU');
    await page.getByTestId('register-password-input').fill('secret123');
    await selectCountryAndProvince(page, 'TH', 'chiang-mai');
    await page.getByTestId('register-submit-btn').click();

    await page.getByTestId('nav-social').click();

    await expect(page.locator('[data-testid="leaderboard-row"][data-is-guest="true"]')).toHaveCount(0);
    const matching = page.locator('[data-testid="leaderboard-row"][data-player-name="EcoCMU"]');
    await expect(matching).toHaveCount(1);
    await expect(matching).toHaveAttribute('data-is-guest', 'false');
  });
});

test.describe('6. Country & Province/State Registration + Leaderboard ... Profile Details Modal (#22 & #26)', () => {
  test('Country/Province validation, TH->US reset prevents mismatch, TH & US persist to Account & Leaderboard ... Modal', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'grant');

    await page.getByTestId('auth-tab-register').click();

    // Province select disabled before country selected
    const provSelect = page.getByTestId('register-province-select');
    await expect(provSelect).toBeDisabled();

    // Missing country -> error
    await page.getByTestId('register-username-input').fill(fixtureUsername('loc_th_user'));
    await page.getByTestId('register-displayname-input').fill('สมชาย เชียงใหม่');
    await page.getByTestId('register-password-input').fill('secret123');
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('register-error')).toBeVisible();
    await expect(page.getByTestId('register-form')).toBeVisible();

    // Select TH without province -> error
    await page.getByTestId('register-country-th').click();
    await expect(provSelect).toBeEnabled();
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('register-error')).toBeVisible();

    // Pick Chiang Mai, then switch Country TH -> US -> MUST reset province to "" so mismatch cannot submit!
    await provSelect.selectOption('chiang-mai');
    await expect(provSelect).toHaveValue('chiang-mai');
    await page.getByTestId('register-country-us').click();
    await expect(provSelect).toHaveValue('');
    // Attempting submit right after switching to US must fail with missing state error
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('register-error')).toBeVisible();

    // Complete US (California) registration
    await provSelect.selectOption('california');
    await page.getByTestId('register-username-input').fill(fixtureUsername('loc_us_user'));
    await page.getByTestId('register-displayname-input').fill('Alex CA');
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-logout-btn').click();
    await expect(page.getByTestId('login-form')).toBeVisible();

    // Also register TH (Chiang Mai) account
    await page.getByTestId('auth-tab-register').click();
    await page.getByTestId('register-username-input').fill(fixtureUsername('loc_th_user'));
    await page.getByTestId('register-displayname-input').fill('สมชาย เชียงใหม่');
    await page.getByTestId('register-password-input').fill('secret123');
    await selectCountryAndProvince(page, 'TH', 'chiang-mai');
    await page.getByTestId('register-submit-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();

    await page.getByTestId('nav-account').click();
    await expect(page.getByTestId('account-location-badge')).toBeVisible();
    await expect(page.getByTestId('account-location-badge')).toContainText('เชียงใหม่');
    await expect(page.getByTestId('account-location-badge')).toContainText('ไทย');

    // Toggle to EN -> location updates cleanly
    await page.getByTestId('lang-btn-en').first().click();
    await expect(page.getByTestId('account-location-badge')).toContainText('Chiang Mai');
    await expect(page.getByTestId('account-location-badge')).toContainText('Thailand');
    await page.getByTestId('lang-btn-th').first().click();

    // Reload -> still persisted
    await page.reload();
    await page.getByTestId('nav-account').click();
    await expect(page.getByTestId('account-location-badge')).toContainText('เชียงใหม่');

    // Sign out & sign in as US (California) user -> verify Account location badge
    await page.getByTestId('logout-btn').click();
    await page.getByTestId('login-username-input').fill(fixtureUsername('loc_us_user'));
    await page.getByTestId('login-password-input').fill('secret123');
    await page.getByTestId('login-submit-btn').click();
    await page.getByTestId('nav-account').click();
    await expect(page.getByTestId('account-location-badge')).toContainText('California');

    // Open Leaderboard -> verify ... button >=48x48, opens Profile Modal with location, closes via X / Esc / backdrop
    await page.getByTestId('nav-social').click();
    const alexRow = page.locator('[data-testid="leaderboard-row"][data-player-name="Alex CA"]');
    await expect(alexRow).toHaveCount(1);
    const moreBtn = alexRow.getByTestId('leaderboard-more-btn');
    await expect(moreBtn).toBeVisible();
    const moreBox = await moreBtn.boundingBox();
    expect(moreBox && moreBox.width >= 47.5 && moreBox.height >= 47.5, `More btn <48px: ${JSON.stringify(moreBox)}`).toBe(true);

    // 1) Open modal & verify content + close via X button (>=48x48)
    await moreBtn.click();
    const modal = page.getByTestId('leaderboard-profile-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('modal-player-name')).toHaveText('Alex CA');
    await expect(modal.getByTestId('modal-player-location')).toContainText('California');
    const closeBtn = modal.getByTestId('leaderboard-profile-close');
    const closeBox = await closeBtn.boundingBox();
    expect(closeBox && closeBox.width >= 47.5 && closeBox.height >= 47.5, `Close btn <48px: ${JSON.stringify(closeBox)}`).toBe(true);
    await closeBtn.click();
    await expect(modal).toHaveCount(0);

    // 2) Open modal on TH player row & close via Esc key
    const thRow = page.locator('[data-testid="leaderboard-row"][data-player-name="สมชาย เชียงใหม่"]');
    await thRow.getByTestId('leaderboard-more-btn').click();
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('modal-player-name')).toHaveText('สมชาย เชียงใหม่');
    await expect(modal.getByTestId('modal-player-location')).toContainText('เชียงใหม่');
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);

    // 3) Open modal & close via backdrop click
    await moreBtn.click();
    await expect(modal).toBeVisible();
    await page.getByTestId('leaderboard-profile-backdrop').click({ position: { x: 4, y: 4 } });
    await expect(modal).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('Leaderboard ... Profile Modal works for Guest row (shows upgrade CTA) and after upgrading to Registered', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'grant');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-name-input').fill('GuestModal1');
    await page.getByTestId('guest-enter-btn').click();

    await page.getByTestId('nav-social').click();
    const guestRow = page.locator('[data-testid="leaderboard-row"][data-player-name="GuestModal1"]');
    await guestRow.getByTestId('leaderboard-more-btn').click();

    const modal = page.getByTestId('leaderboard-profile-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('modal-player-name')).toHaveText('GuestModal1');
    await expect(modal.getByTestId('modal-upgrade-register-btn')).toBeVisible();

    // Click upgrade right from modal -> Register -> World
    await modal.getByTestId('modal-upgrade-register-btn').click();
    await expect(page.getByTestId('register-form')).toBeVisible();
    await page.getByTestId('register-username-input').fill(fixtureUsername('modal_upgraded'));
    await page.getByTestId('register-displayname-input').fill('UpgradedHero');
    await page.getByTestId('register-password-input').fill('secret123');
    await selectCountryAndProvince(page, 'TH', 'phuket');
    await page.getByTestId('register-submit-btn').click();

    await page.getByTestId('nav-social').click();

    await expect(page.locator('[data-testid="leaderboard-row"][data-player-name="GuestModal1"]')).toHaveCount(0);
    const upgradedRow = page.locator('[data-testid="leaderboard-row"][data-player-name="UpgradedHero"]');
    await expect(upgradedRow).toHaveCount(1);
    await upgradedRow.getByTestId('leaderboard-more-btn').click();
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('modal-player-name')).toHaveText('UpgradedHero');
    await expect(modal.getByTestId('modal-player-location')).toContainText('ภูเก็ต');
    await expect(modal.getByTestId('modal-upgrade-register-btn')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('7. WCAG AA Contrast, >=48px Touch Targets, Esc Modals & Visual Sanity (#16)', () => {
  test('Primary CTA WCAG AA contrast (>=4.5:1), >=48px button hit areas, Esc closes dialogs, 4-bin icons+text', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);

    async function checkTouchTargetsAndContrast(screenName: string) {
      const report = await page.evaluate(() => {
        function parseRgb(str: string): [number, number, number] | null {
          const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          return m ? [+m[1], +m[2], +m[3]] : null;
        }
        function luminance([r, g, b]: [number, number, number]) {
          const a = [r, g, b].map(v => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
          });
          return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
        }
        function contrast(c1: [number, number, number], c2: [number, number, number]) {
          const l1 = luminance(c1);
          const l2 = luminance(c2);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        }

        const smallButtons: Array<{ text: string; w: number; h: number }> = [];
        const lowContrastPrimary: Array<{ text: string; ratio: number; fg: string; bg: string }> = [];

        const buttons = Array.from(document.querySelectorAll('button')).filter(b => {
          const st = window.getComputedStyle(b);
          const rect = b.getBoundingClientRect();
          return st.display !== 'none' && st.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
        });

        for (const btn of buttons) {
          const rect = btn.getBoundingClientRect();
          const label = (btn.textContent?.trim() || btn.getAttribute('aria-label') || btn.getAttribute('data-testid') || 'button').slice(0, 40);
          if (rect.width < 47.5 || rect.height < 47.5) {
            smallButtons.push({ text: label, w: Math.round(rect.width), h: Math.round(rect.height) });
          }
          if (btn.classList.contains('primary') && !btn.disabled) {
            const st = window.getComputedStyle(btn);
            const fg = parseRgb(st.color);
            const bg = parseRgb(st.backgroundColor);
            if (fg && bg) {
              const ratio = Number(contrast(fg, bg).toFixed(2));
              if (ratio < 4.5) {
                lowContrastPrimary.push({ text: label, ratio, fg: st.color, bg: st.backgroundColor });
              }
            }
          }
        }
        return { smallButtons, lowContrastPrimary, buttonCount: buttons.length };
      });
      expect(report.lowContrastPrimary, `[${screenName}] Primary CTA contrast < 4.5:1: ${JSON.stringify(report.lowContrastPrimary)}`).toEqual([]);
      expect(report.smallButtons, `[${screenName}] Buttons smaller than 48x48px: ${JSON.stringify(report.smallButtons)}`).toEqual([]);
    }

    await expect(page.getByTestId('consent-screen')).toBeVisible();
    await checkTouchTargetsAndContrast('Consent');

    await page.getByTestId('consent-accept-btn').click();
    await expect(page.getByTestId('camera-permission-screen')).toBeVisible();
    await checkTouchTargetsAndContrast('CameraGate');

    await page.getByTestId('camera-allow-btn').click();
    await expect(page.getByTestId('auth-gate-screen')).toBeVisible();
    await checkTouchTargetsAndContrast('AuthGate-Login');

    // Also audit Register tab (with Country buttons)
    await page.getByTestId('auth-tab-register').click();
    await checkTouchTargetsAndContrast('AuthGate-Register');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();
    await assertAllImagesLoaded(page);
    await checkTouchTargetsAndContrast('World');

    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('settings-screen')).toBeVisible();
    await checkTouchTargetsAndContrast('Settings');

    await page.getByTestId('nav-scan').click();
    await page.getByRole('button', { name: /คู่มือแยกขยะ|Waste sorting guide/i }).click();
    const guideDialog = page.getByRole('dialog');
    await expect(guideDialog).toBeVisible();
    // #34: Sorting Guide X close button must be an exact 48x48 circle (never stretched!)
    const guideClose = page.getByTestId('sorting-guide-close');
    await expect(guideClose).toBeVisible();
    const guideCloseBox = await guideClose.evaluate(el => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return { w: Math.round(r.width), h: Math.round(r.height), br: parseFloat(s.borderTopLeftRadius) };
    });
    expect(guideCloseBox.w, `SortingGuide X stretched width: ${guideCloseBox.w}`).toBe(48);
    expect(guideCloseBox.h, `SortingGuide X stretched height: ${guideCloseBox.h}`).toBe(48);
    expect(guideCloseBox.br, `SortingGuide X not circular: ${guideCloseBox.br}`).toBeGreaterThanOrEqual(24);
    await expect(guideDialog.locator('svg').first()).toBeVisible();
    await expect(guideDialog).toContainText(/ถังสีเขียว|Green bin/);
    await expect(guideDialog).toContainText(/ถังสีเหลือง|Yellow bin/);
    await expect(guideDialog).toContainText(/ถังสีน้ำเงิน|Blue bin/);
    await expect(guideDialog).toContainText(/ถังสีแดง|Red bin/);
    await page.keyboard.press('Escape');
    await expect(guideDialog).not.toBeVisible();

    await page.getByTestId('nav-cards').click();
    await page.locator('button[aria-label*="3D"], button[aria-label*="ตัวอย่าง"]').first().click();
    const cardDialog = page.getByRole('dialog');
    await expect(cardDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(cardDialog).not.toBeVisible();

    await page.getByTestId('nav-social').click();
    await expect(page.getByTestId('social-screen')).toBeVisible();
    await assertAllImagesLoaded(page);
    await checkTouchTargetsAndContrast('Social');

    // Open ... modal and audit buttons inside modal too
    await page.getByTestId('leaderboard-more-btn').first().click();
    await expect(page.getByTestId('leaderboard-profile-modal')).toBeVisible();
    await checkTouchTargetsAndContrast('Social-ProfileModal');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });
});

test.describe('8. Hybrid Sound System, Audio Assets, Settings & Scan Ducking (#40-#44)', () => {
  test('All 12 WAV assets return HTTP 200 audio/wav; Settings/Header mute persist; Scan BGM ducks; telemetry logs all interactions', async ({ page, request }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // 1. Verify all 12 studio WAV files serve HTTP 200 with audio/wav MIME
    const wavFiles = [
      'bgm_cozy_cmu.wav',
      'mascot_elephant_cheer.wav',
      'passport_stamp.wav',
      'reward_ep_gain.wav',
      'spin_win_jackpot.wav',
      'spin_tick.wav',
      'world_place.wav',
      'world_expand.wav',
      'world_snapshot.wav',
      'card_upgrade.wav',
      'quest_claim.wav',
      'account_welcome.wav',
    ];
    for (const file of wavFiles) {
      const res = await request.get(`/audio/${file}`);
      expect(res.status(), `/audio/${file} HTTP status`).toBe(200);
      expect(res.headers()['content-type'] ?? '', `/audio/${file} Content-Type`).toContain('audio/wav');
    }

    await mockGetUserMedia(page, 'grant');
    await clearAppStorage(page);

    // 2. Pre-game sound telemetry: Decline -> ui_error, Language switch -> ui_switch, Accept -> ui_confirm
    await page.getByTestId('consent-decline-btn').click();
    await page.getByTestId('lang-btn-en').click();
    await page.getByTestId('lang-btn-th').click();
    await page.getByTestId('consent-accept-btn').click();
    await page.getByTestId('camera-allow-btn').click();
    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();

    const pregameSounds = await page.evaluate(() => {
      const log = (window as unknown as { __W2W_SOUND_LOG__?: { played: Array<{ id: string; source: string }> } }).__W2W_SOUND_LOG__;
      return (log?.played ?? []).map(p => p.id);
    });
    expect(pregameSounds).toContain('ui_error');
    expect(pregameSounds).toContain('ui_switch');
    expect(pregameSounds).toContain('ui_confirm');
    expect(pregameSounds).toContain('account_welcome');

    // 3. Header quick-mute button is exact 48x48 circle & toggles mute cleanly
    const headerMute = page.getByTestId('header-sound-toggle');
    await expect(headerMute).toBeVisible();
    const muteMetrics = await headerMute.evaluate(el => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return { w: Math.round(r.width), h: Math.round(r.height), br: parseFloat(s.borderTopLeftRadius) };
    });
    expect(muteMetrics.w).toBe(48);
    expect(muteMetrics.h).toBe(48);
    expect(muteMetrics.br).toBeGreaterThanOrEqual(24);

    await headerMute.click();
    await expect(headerMute).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => ({
      sfx: localStorage.getItem('w2w_sfx_enabled_v1'),
      bgm: localStorage.getItem('w2w_bgm_enabled_v1'),
    }))).toEqual({ sfx: 'false', bgm: 'false' });

    // Unmute again
    await headerMute.click();
    await expect(headerMute).toHaveAttribute('aria-pressed', 'false');

    // 4. Settings Sound & Music card controls (>=48px), volume slider, Test Sound & reload persistence
    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('settings-sound-card')).toBeVisible();

    const sfxBtn = page.getByTestId('settings-sfx-toggle');
    const bgmBtn = page.getByTestId('settings-bgm-toggle');
    const testBtn = page.getByTestId('settings-test-sound-btn');
    const slider = page.getByTestId('settings-volume-slider');

    for (const btn of [sfxBtn, bgmBtn, testBtn]) {
      const box = await btn.boundingBox();
      expect(box && box.height >= 47.5 && box.width >= 47.5, 'Settings sound button <48px').toBe(true);
    }

    // Adjust volume slider to 40% & verify display + persistence
    await slider.fill('40');
    await slider.dispatchEvent('input');
    await expect(page.getByTestId('settings-volume-value')).toContainText('40%');

    // Click Test Sound -> logs sound play
    const beforeTestCount = await page.evaluate(() => (window as unknown as { __W2W_SOUND_LOG__?: { played: unknown[] } }).__W2W_SOUND_LOG__?.played.length ?? 0);
    await testBtn.click();
    const afterTestCount = await page.evaluate(() => (window as unknown as { __W2W_SOUND_LOG__?: { played: unknown[] } }).__W2W_SOUND_LOG__?.played.length ?? 0);
    expect(afterTestCount).toBeGreaterThan(beforeTestCount);

    // Toggle SFX off -> reload -> confirm SFX=false & Volume=40% persisted
    await sfxBtn.click();
    await expect(sfxBtn).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await page.getByTestId('nav-settings').click();
    await expect(page.getByTestId('settings-sfx-toggle')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('settings-volume-value')).toContainText('40%');

    // Re-enable SFX for feature sound tests
    await page.getByTestId('settings-sfx-toggle').click();
    await expect(page.getByTestId('settings-sfx-toggle')).toHaveAttribute('aria-pressed', 'true');

    // 5. Scan BGM ducking + Sorting Guide modal open/close + Bin Finder map_pin_tap
    await page.getByTestId('nav-scan').click();
    await expect.poll(() =>
      page.evaluate(() => (window as unknown as { __W2W_SOUND_LOG__?: { bgmDucked?: boolean } }).__W2W_SOUND_LOG__?.bgmDucked)
    ).toBe(true);

    await page.getByRole('button', { name: /คู่มือแยกขยะ|Waste sorting guide/i }).click();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /หาถังขยะ|Find a waste bin/i }).click();
    await page.getByRole('button', { name: /ศูนย์อาหาร มช\.|CMU Food Center/i }).click();

    // Leaving Scan un-ducks BGM
    await page.getByTestId('nav-cards').click();
    await expect.poll(() =>
      page.evaluate(() => (window as unknown as { __W2W_SOUND_LOG__?: { bgmDucked?: boolean } }).__W2W_SOUND_LOG__?.bgmDucked)
    ).toBe(false);

    // Card 3D preview sound
    await page.locator('button[aria-label*="3D"], button[aria-label*="ตัวอย่าง"]').first().click();
    await page.keyboard.press('Escape');

    // Spin Wheel tick + win sound
    await page.getByTestId('nav-spin').click();
    await page.getByRole('button', { name: /หมุนด้วย 30 EP|Spin for 30 EP/i }).first().click();
    await expect.poll(
      () =>
        page.evaluate(() => {
          const log = (window as unknown as { __W2W_SOUND_LOG__?: { played: Array<{ id: string }> } }).__W2W_SOUND_LOG__;
          return (log?.played ?? []).some(p => p.id === 'spin_win_normal' || p.id === 'spin_win_jackpot');
        }),
      { timeout: 6000 }
    ).toBe(true);

    const featureSounds = await page.evaluate(() => {
      const log = (window as unknown as { __W2W_SOUND_LOG__?: { played: Array<{ id: string }> } }).__W2W_SOUND_LOG__;
      return (log?.played ?? []).map(p => p.id);
    });
    expect(featureSounds).toContain('ui_modal_open');
    expect(featureSounds).toContain('ui_modal_close');
    expect(featureSounds).toContain('map_pin_tap');
    expect(featureSounds).toContain('card_preview');
    expect(featureSounds).toContain('spin_tick');
    expect(errors).toEqual([]);
  });

  test('Audio resilience: missing AudioContext never crashes or throws errors across the app', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined });
      Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined });
    });
    await mockGetUserMedia(page, 'missing');
    await clearAppStorage(page);
    await passConsentAndCamera(page, 'nocam');

    await page.getByTestId('auth-tab-guest').click();
    await page.getByTestId('guest-enter-btn').click();
    await expect(page.getByTestId('world-screen')).toBeVisible();

    await page.getByTestId('header-sound-toggle').click();
    await page.getByTestId('header-sound-toggle').click();
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('settings-test-sound-btn').click();
    await page.getByTestId('nav-scan').click();
    await page.getByTestId('nav-social').click();
    await page.getByTestId('leaderboard-more-btn').first().click();
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });
});
