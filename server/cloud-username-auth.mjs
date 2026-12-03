import { createHash } from 'node:crypto';

const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,24}$/;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function normalizeUsername(value) {
  if (typeof value !== 'string' || !USERNAME_PATTERN.test(value.trim())) {
    const error = new Error('INVALID_CREDENTIAL_FIELDS');
    error.status = 400;
    throw error;
  }
  return value.trim().toLowerCase();
}

function aliasFor(username) {
  const digest = createHash('sha256').update(username).digest('hex');
  return `u-${digest}@accounts.waste-to-world.invalid`;
}

export function createCloudUsernameAuth({ createClient, url, publishableKey, serverKey, now = Date.now }) {
  if (!createClient || !url || !publishableKey || !serverKey) throw new Error('USERNAME_AUTH_CONFIG');
  const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
  const admin = createClient(url, serverKey, options);
  const publicClient = createClient(url, publishableKey, options);
  const attempts = new Map();

  function enforceRateLimit(key) {
    const current = now();
    let entry = attempts.get(key);
    if (!entry || current - entry.startedAt >= WINDOW_MS) entry = { startedAt: current, count: 0 };
    entry.count++;
    attempts.set(key, entry);
    if (entry.count > MAX_ATTEMPTS) {
      const error = new Error('AUTH_RATE_LIMITED');
      error.status = 429;
      throw error;
    }
    if (attempts.size > 5000) {
      for (const [candidate, item] of attempts) if (current - item.startedAt >= WINDOW_MS) attempts.delete(candidate);
    }
  }

  return {
    async authenticate({ action, username: inputUsername, password, accessToken, rateLimitKey }) {
      if (action !== 'login' && action !== 'register') {
        const error = new Error('INVALID_REQUEST'); error.status = 400; throw error;
      }
      const username = normalizeUsername(inputUsername);
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
        const error = new Error('INVALID_CREDENTIAL_FIELDS'); error.status = 400; throw error;
      }
      enforceRateLimit(`${rateLimitKey}:${username}`);
      const email = aliasFor(username);

      if (action === 'register') {
        if (accessToken) {
          const { data: current, error: currentError } = await admin.auth.getUser(accessToken);
          if (currentError || !current.user) {
            const error = new Error('AUTH_REQUIRED'); error.status = 401; throw error;
          }
          const { error: updateError } = await admin.auth.admin.updateUserById(current.user.id, {
            email,
            email_confirm: true,
            password,
            app_metadata: { ...current.user.app_metadata, username },
          });
          if (updateError) {
            const error = new Error(updateError.code === 'email_exists' ? 'USERNAME_TAKEN' : 'USERNAME_REGISTER_FAILED');
            error.status = updateError.code === 'email_exists' ? 409 : 400;
            throw error;
          }
        } else {
          const { error: createError } = await admin.auth.admin.createUser({
            email,
            email_confirm: true,
            password,
            app_metadata: { username },
          });
          if (createError) {
            const error = new Error(createError.code === 'email_exists' ? 'USERNAME_TAKEN' : 'USERNAME_REGISTER_FAILED');
            error.status = createError.code === 'email_exists' ? 409 : 400;
            throw error;
          }
        }
      }

      const { data, error: signInError } = await publicClient.auth.signInWithPassword({ email, password });
      if (signInError || !data.session) {
        const error = new Error(action === 'login' ? 'INVALID_LOGIN' : 'USERNAME_REGISTER_FAILED');
        error.status = action === 'login' ? 401 : 503;
        throw error;
      }
      if (action === 'register' && data.user?.is_anonymous === true) {
        const error = new Error('GUEST_UPGRADE_FAILED');
        error.status = 503;
        throw error;
      }
      return {
        username,
        session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
      };
    },
  };
}

export { aliasFor as usernameAuthAlias, normalizeUsername };
