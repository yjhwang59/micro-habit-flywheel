import { Hono } from 'hono';
import {
  DEFAULT_TEMPLATES,
  PERMISSIONS,
  ROLES,
  getRoleLimits,
  getRolePermissions,
  hasPermission,
} from '../shared/rbac.js';
import {
  buildSessionCookie,
  clearSessionCookie,
  createUserSession,
  parseAdminEmails,
  pkceChallengeFromVerifier,
  randomBase64Url,
  randomHex,
  redeemInviteCode,
  resolveActorFromRequest,
  seedNewUserDefaults,
  writeAuditLog,
} from './auth.js';
import { verifyFirebaseIdToken } from './jwt.js';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_ICONS = new Set([
  'sun',
  'bike',
  'book',
  'droplets',
  'moon',
  'heart',
  'dumbbell',
  'coffee',
  'target',
  'sparkles',
]);

const app = new Hono();

const isSecureRequest = (urlStr) => urlStr.startsWith('https://');

const sanitizeReturnTo = (raw) => {
  if (!raw || typeof raw !== 'string') return '/';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/';
  return raw;
};

const mapHabitRow = (row) => ({
  id: row.client_key || row.id,
  dbId: row.id,
  title: row.title,
  trigger: row.trigger_text || '',
  fallback: row.fallback_text || '',
  xpStandard: Number(row.xp_standard) || 0,
  xpFallback: Number(row.xp_fallback) || 0,
  icon: row.icon || 'sparkles',
  sortOrder: Number(row.sort_order) || 0,
  isActive: Boolean(row.is_active),
});

const mapLogRow = (row) => {
  let statuses = {};
  try {
    statuses = JSON.parse(row.statuses_json || '{}');
  } catch {
    statuses = {};
  }
  return {
    statuses,
    reflection: {
      line1: row.reflection_line1 || '',
      line2: row.reflection_line2 || '',
      line3: row.reflection_line3 || '',
    },
    updatedAt: row.updated_at || null,
    archivedAt: row.archived_at || null,
    syncedAt: row.updated_at || null,
  };
};

// 安全標頭與角色解析中介層（僅套用於 /api/*）
app.use('/api/*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');

  if (!c.env?.DB) {
    return c.json({ error: 'DB_UNAVAILABLE', message: '尚未綁定 Cloudflare D1 資料庫。' }, 503);
  }

  const actor = await resolveActorFromRequest(c.env.DB, c.req.raw, c.env.ADMIN_EMAILS);
  c.set('actor', actor);
  await next();
});

const requirePermission = (permission) => async (c, next) => {
  const actor = c.get('actor');
  if (!actor) {
    return c.json({ error: 'AUTH_REQUIRED', message: '請先登入。' }, 401);
  }
  if (actor.status === 'suspended' || actor.role === 'suspended') {
    return c.json({ error: 'ACCOUNT_SUSPENDED', message: '此帳號已被停用，請聯繫站長。' }, 403);
  }
  if (actor.role === ROLES.GUEST && !hasPermission(ROLES.GUEST, permission)) {
    return c.json({ error: 'AUTH_REQUIRED', message: '請先使用 Google 帳號登入。' }, 401);
  }
  if (!hasPermission(actor.role, permission)) {
    return c.json({ error: 'FORBIDDEN', message: '權限不足，無法執行此操作。' }, 403);
  }
  await next();
};

// ==========================================
// 1. 認證與角色狀態 API (/api/auth/*)
// ==========================================

app.get('/api/auth/me', async (c) => {
  const actor = c.get('actor');
  const directOauth = Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET);
  const firebaseOauth = Boolean(c.env.FIREBASE_PROJECT_ID);
  const oauthConfigured = directOauth || firebaseOauth;
  const authMode = directOauth ? 'google_redirect' : firebaseOauth ? 'firebase_popup' : 'none';
  const authenticated = Boolean(actor.id && actor.user && actor.status !== 'suspended');
  const role = authenticated ? actor.role : ROLES.GUEST;

  return c.json({
    authenticated,
    suspended: actor.status === 'suspended',
    role,
    permissions: getRolePermissions(role),
    limits: getRoleLimits(role),
    oauthConfigured,
    authMode,
    user: authenticated ? actor.user : null,
  });
});

app.post('/api/auth/firebase-session', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const verifyRes = await verifyFirebaseIdToken(body.idToken, c.env.FIREBASE_PROJECT_ID, {
    fetch: c.env.JWKS_FETCH || fetch,
  });

  if (!verifyRes.ok) {
    return c.json({ error: verifyRes.error, message: verifyRes.message }, 401);
  }

  const { email, name: displayName, picture: avatarUrl } = verifyRes.claims;
  const adminEmails = parseAdminEmails(c.env.ADMIN_EMAILS);
  const isAdminEmail = adminEmails.has(email);
  const nowIso = new Date().toISOString();

  const userRow = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  let userId;
  let currentRole;
  let wakeTarget = '05:40';
  let shareStreak = false;

  if (!userRow) {
    userId = `usr_${randomHex(10)}`;
    currentRole = isAdminEmail ? ROLES.ADMIN : ROLES.MEMBER;
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, display_name, avatar_url, role, status, wake_target, share_streak, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', '05:40', 0, ?, ?)`
    )
      .bind(userId, email, displayName, avatarUrl, currentRole, nowIso, nowIso)
      .run();
    await seedNewUserDefaults(c.env.DB, userId);
  } else {
    if (userRow.status === 'suspended') {
      return c.json({ error: 'ACCOUNT_SUSPENDED', message: '此帳號已被停用，請聯繫站長。' }, 403);
    }
    userId = userRow.id;
    currentRole = isAdminEmail ? ROLES.ADMIN : userRow.role;
    wakeTarget = userRow.wake_target || '05:40';
    shareStreak = Boolean(userRow.share_streak);
    await c.env.DB.prepare(
      `UPDATE users SET display_name = ?, avatar_url = ?, role = ?, updated_at = ? WHERE id = ?`
    )
      .bind(displayName, avatarUrl, currentRole, nowIso, userId)
      .run();
  }

  let invited = false;
  let inviteError = null;
  let finalRole = currentRole;
  const rawInvite = String(body.inviteCode || '').trim().toUpperCase();
  if (rawInvite) {
    const inviteRes = await redeemInviteCode(c.env.DB, userId, currentRole, rawInvite);
    if (inviteRes.ok) {
      invited = true;
      finalRole = inviteRes.role;
    } else {
      inviteError = inviteRes.error;
    }
  }

  const { token } = await createUserSession(c.env.DB, userId);
  const secure = isSecureRequest(c.req.url);
  c.header('Set-Cookie', buildSessionCookie(token, secure));

  return c.json({
    ok: true,
    invited,
    inviteError,
    role: finalRole,
    permissions: getRolePermissions(finalRole),
    limits: getRoleLimits(finalRole),
    user: {
      id: userId,
      email,
      name: displayName,
      avatarUrl,
      role: finalRole,
      status: 'active',
      wakeTarget,
      shareStreak,
    },
  });
});

app.get('/api/auth/google/start', async (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  const clientSecret = c.env.GOOGLE_CLIENT_SECRET;
  const origin = c.env.APP_ORIGIN || new URL(c.req.url).origin;

  if (!clientId || !clientSecret) {
    return c.redirect(`${origin}/?auth_error=oauth_not_configured`, 302);
  }

  const inviteCode = String(c.req.query('invite') || '').trim().toUpperCase().slice(0, 64);
  const returnTo = sanitizeReturnTo(c.req.query('returnTo') || '/');

  const state = randomBase64Url(24);
  const codeVerifier = randomBase64Url(32);
  const codeChallenge = await pkceChallengeFromVerifier(codeVerifier);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

  await c.env.DB.prepare(
    `INSERT INTO oauth_states (state, code_verifier, invite_code, return_to, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(state, codeVerifier, inviteCode, returnTo, expiresAt, now.toISOString())
    .run();

  // 順便清理過期 oauth_states
  await c.env.DB.prepare('DELETE FROM oauth_states WHERE expires_at < ?').bind(now.toISOString()).run();

  const redirectUri = `${origin}/api/auth/google/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302);
});

app.get('/api/auth/google/callback', async (c) => {
  const origin = c.env.APP_ORIGIN || new URL(c.req.url).origin;
  const code = c.req.query('code');
  const state = c.req.query('state');
  const oauthErr = c.req.query('error');

  if (oauthErr || !code || !state) {
    return c.redirect(`${origin}/?auth_error=oauth_cancelled`, 302);
  }

  const nowIso = new Date().toISOString();
  const savedState = await c.env.DB.prepare(
    'SELECT * FROM oauth_states WHERE state = ? AND expires_at > ?'
  )
    .bind(state, nowIso)
    .first();

  if (!savedState) {
    return c.redirect(`${origin}/?auth_error=invalid_state`, 302);
  }

  // 一次性 state，立即作廢防止重放
  await c.env.DB.prepare('DELETE FROM oauth_states WHERE state = ?').bind(state).run();

  const redirectUri = `${origin}/api/auth/google/callback`;
  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: savedState.code_verifier,
    }),
  });

  if (!tokenResp.ok) {
    return c.redirect(`${origin}/?auth_error=token_exchange_failed`, 302);
  }

  const tokenData = await tokenResp.json();
  const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userInfoResp.ok) {
    return c.redirect(`${origin}/?auth_error=userinfo_failed`, 302);
  }

  const profile = await userInfoResp.json();
  const email = String(profile.email || '').trim().toLowerCase();
  if (!email) {
    return c.redirect(`${origin}/?auth_error=missing_email`, 302);
  }

  const displayName = String(profile.name || email.split('@')[0] || '微習慣實踐者').slice(0, 60);
  const avatarUrl = String(profile.picture || '').slice(0, 500);
  const adminEmails = parseAdminEmails(c.env.ADMIN_EMAILS);
  const isAdminEmail = adminEmails.has(email);

  let userRow = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  let userId;
  let currentRole;

  if (!userRow) {
    userId = `usr_${randomHex(10)}`;
    currentRole = isAdminEmail ? ROLES.ADMIN : ROLES.MEMBER;
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, display_name, avatar_url, role, status, wake_target, share_streak, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', '05:40', 0, ?, ?)`
    )
      .bind(userId, email, displayName, avatarUrl, currentRole, nowIso, nowIso)
      .run();
    await seedNewUserDefaults(c.env.DB, userId);
  } else {
    if (userRow.status === 'suspended') {
      return c.redirect(`${origin}/?auth_error=account_suspended`, 302);
    }
    userId = userRow.id;
    currentRole = isAdminEmail ? ROLES.ADMIN : userRow.role;
    await c.env.DB.prepare(
      `UPDATE users SET display_name = ?, avatar_url = ?, role = ?, updated_at = ? WHERE id = ?`
    )
      .bind(displayName, avatarUrl, currentRole, nowIso, userId)
      .run();
  }

  let authStatus = 'success';
  if (savedState.invite_code) {
    const inviteRes = await redeemInviteCode(c.env.DB, userId, currentRole, savedState.invite_code);
    if (inviteRes.ok) {
      authStatus = 'invited';
    }
  }

  const { token } = await createUserSession(c.env.DB, userId);
  const secure = isSecureRequest(origin);
  const targetUrl = new URL(savedState.return_to || '/', origin);
  targetUrl.searchParams.set('auth', authStatus);

  return new Response(null, {
    status: 302,
    headers: {
      Location: targetUrl.toString(),
      'Set-Cookie': buildSessionCookie(token, secure),
    },
  });
});

app.post('/api/auth/logout', async (c) => {
  const actor = c.get('actor');
  if (actor?.sessionId) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(actor.sessionId).run();
  }
  const secure = isSecureRequest(c.req.url);
  c.header('Set-Cookie', clearSessionCookie(secure));
  return c.json({ ok: true });
});

app.post('/api/auth/redeem-invite', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const res = await redeemInviteCode(c.env.DB, actor.id, actor.role, body.code);
  if (!res.ok) {
    return c.json({ error: 'INVALID_INVITE', message: res.error }, 400);
  }
  return c.json({
    ok: true,
    role: res.role,
    label: res.label,
    permissions: getRolePermissions(res.role),
    limits: getRoleLimits(res.role),
  });
});

// ==========================================
// 2. 公開唯讀 API（公版模板 & 版本時間軸）
// ==========================================

app.get('/api/templates', async (c) => {
  const rows = await c.env.DB.prepare(
    'SELECT * FROM habit_templates WHERE is_published = 1 ORDER BY is_default DESC, updated_at DESC'
  ).all();

  const items = (rows.results || []).map((r) => {
    let habits = [];
    try {
      habits = JSON.parse(r.habits_json || '[]');
    } catch {
      habits = [];
    }
    return {
      id: r.id,
      name: r.name,
      description: r.description || '',
      category: r.category || 'general',
      isDefault: Boolean(r.is_default),
      habits,
    };
  });

  return c.json({ templates: items.length > 0 ? items : DEFAULT_TEMPLATES });
});

app.get('/api/versions', async (c) => {
  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO app_versions (id, version, bump_type, note, release_date, created_at)
     VALUES ('v-init-8', 'v2.1.1', 'Patch', '正式啟用 Google OAuth 2.0 雲端登入：串接 Google 官方簽章驗證（RS256 JWKS）與 Cloudflare D1 HttpOnly Session，免手動設定 Secret 即可跨裝置雲端同步與兌換好友邀請連結', '2027-01-01', 1798787800000)`
  ).run();
  const rows = await c.env.DB.prepare(
    'SELECT id, version, bump_type AS type, note, release_date AS date, created_at AS createdAt FROM app_versions ORDER BY created_at DESC LIMIT 50'
  ).all();
  return c.json({ versions: rows.results || [] });
});

// ==========================================
// 3. 個人雲端資料 API (/api/me/*) — 嚴格限定 actor.id
// ==========================================

app.get('/api/me/v2-state', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const row = await c.env.DB.prepare(
    'SELECT state_json, updated_at FROM user_state_v2 WHERE user_id = ?'
  )
    .bind(actor.id)
    .first();

  if (!row) {
    return c.json({ state: null, updatedAt: null });
  }

  let parsed = null;
  try {
    parsed = JSON.parse(row.state_json);
  } catch {
    parsed = null;
  }
  return c.json({ state: parsed, updatedAt: row.updated_at });
});

app.put('/api/me/v2-state', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json({ error: 'VALIDATION_ERROR', message: '無效的狀態資料。' }, 400);
  }

  const habitsArr = Array.isArray(body.habits) ? body.habits : [];
  const activeCount = habitsArr.filter((h) => h && h.isActive !== false).length;
  const limits = getRoleLimits(actor.role);
  if (activeCount > limits.maxActiveHabits) {
    return c.json(
      {
        error: 'LIMIT_EXCEEDED',
        message: `目前角色最多可同時啟用 ${limits.maxActiveHabits} 個微習慣（您目前啟用了 ${activeCount} 個）。`,
      },
      403
    );
  }

  const nowIso = new Date().toISOString();
  const payload = {
    userMeta: body.userMeta || null,
    habits: habitsArr,
    logs: body.logs && typeof body.logs === 'object' ? body.logs : {},
    rewards: Array.isArray(body.rewards) ? body.rewards : [],
    badges: Array.isArray(body.badges) ? body.badges : [],
    redemptions: Array.isArray(body.redemptions) ? body.redemptions : [],
  };

  await c.env.DB.prepare(
    `INSERT INTO user_state_v2 (user_id, state_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       state_json = excluded.state_json,
       updated_at = excluded.updated_at`
  )
    .bind(actor.id, JSON.stringify(payload), nowIso)
    .run();

  // 同步摘要列至正規化 habits / daily_logs 表（供站長匿名統計，不外洩反省）
  for (let i = 0; i < habitsArr.length; i += 1) {
    const h = habitsArr[i];
    if (!h || !h.id || !String(h.title || '').trim()) continue;
    await c.env.DB.prepare(
      `INSERT INTO habits
       (id, user_id, client_key, title, trigger_text, fallback_text, xp_standard, xp_fallback, icon, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, client_key) DO UPDATE SET
         title = excluded.title,
         trigger_text = excluded.trigger_text,
         fallback_text = excluded.fallback_text,
         xp_standard = excluded.xp_standard,
         xp_fallback = excluded.xp_fallback,
         icon = excluded.icon,
         sort_order = excluded.sort_order,
         is_active = excluded.is_active,
         updated_at = excluded.updated_at`
    )
      .bind(
        `hab_${randomHex(8)}`,
        actor.id,
        String(h.id).slice(0, 64),
        String(h.title).trim().slice(0, 80),
        String(h.anchor || h.trigger || '').slice(0, 120),
        String(h.fallbackDesc || h.fallback || '').slice(0, 120),
        Math.max(0, Math.round(Number(h.standardXp ?? h.xpStandard) || 30)),
        Math.max(0, Math.round(Number(h.fallbackXp ?? h.xpFallback) || 15)),
        ALLOWED_ICONS.has(h.icon) ? h.icon : 'sparkles',
        Number(h.order ?? i),
        h.isActive === false ? 0 : 1,
        nowIso,
        nowIso
      )
      .run();
  }

  const logEntries = Object.entries(payload.logs).filter(([k]) => DATE_KEY_RE.test(k));
  for (const [dateKey, entry] of logEntries) {
    if (!entry || typeof entry !== 'object') continue;
    const ref = entry.reflection || {};
    await c.env.DB.prepare(
      `INSERT INTO daily_logs
       (user_id, log_date, statuses_json, reflection_line1, reflection_line2, reflection_line3, updated_at, archived_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, log_date) DO UPDATE SET
         statuses_json = excluded.statuses_json,
         reflection_line1 = excluded.reflection_line1,
         reflection_line2 = excluded.reflection_line2,
         reflection_line3 = excluded.reflection_line3,
         updated_at = excluded.updated_at,
         archived_at = COALESCE(excluded.archived_at, daily_logs.archived_at)`
    )
      .bind(
        actor.id,
        dateKey,
        JSON.stringify(entry.statuses || {}),
        String(ref.line1 || ref.touched || '').slice(0, 500),
        String(ref.line2 || ref.wentWell || '').slice(0, 500),
        String(ref.line3 || ref.tomorrowOneThing || '').slice(0, 500),
        entry.updatedAt || nowIso,
        entry.archivedAt || null
      )
      .run();
  }

  return c.json({ ok: true, syncedAt: nowIso });
});

app.get('/api/me/state', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const [habitsRes, logsRes, rewardsRes, badgesRes, redemptionsRes] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM habits WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC')
      .bind(actor.id)
      .all(),
    c.env.DB.prepare('SELECT * FROM daily_logs WHERE user_id = ? ORDER BY log_date DESC')
      .bind(actor.id)
      .all(),
    c.env.DB.prepare('SELECT * FROM rewards WHERE user_id = ? AND is_active = 1 ORDER BY created_at ASC')
      .bind(actor.id)
      .all(),
    c.env.DB.prepare('SELECT * FROM badges WHERE user_id = ? ORDER BY created_at ASC')
      .bind(actor.id)
      .all(),
    c.env.DB.prepare('SELECT * FROM redemptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
      .bind(actor.id)
      .all(),
  ]);

  const logs = {};
  (logsRes.results || []).forEach((row) => {
    logs[row.log_date] = mapLogRow(row);
  });

  return c.json({
    user: actor.user,
    habits: (habitsRes.results || []).map(mapHabitRow),
    logs,
    rewards: (rewardsRes.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      cost: Number(r.cost) || 0,
      type: 'gift',
      desc: r.desc_text || '',
    })),
    badges: (badgesRes.results || []).map((b) => ({
      id: b.id,
      name: b.name,
      desc: b.desc_text || '',
      icon: b.icon || '🏅',
      reqCount: b.req_count != null ? Number(b.req_count) : undefined,
      reqXp: b.req_xp != null ? Number(b.req_xp) : undefined,
      reqLevel: b.req_level != null ? Number(b.req_level) : undefined,
    })),
    redemptions: (redemptionsRes.results || []).map((r) => ({
      id: r.id,
      rewardId: r.reward_id || '',
      title: r.title_snapshot,
      cost: Number(r.cost_snapshot) || 0,
      date: r.redeemed_date,
    })),
  });
});

app.patch('/api/me/profile', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const wakeTarget =
    typeof body.wakeTarget === 'string' && /^\d{2}:\d{2}$/.test(body.wakeTarget)
      ? body.wakeTarget
      : actor.user.wakeTarget;
  const shareStreak =
    typeof body.shareStreak === 'boolean' ? (body.shareStreak ? 1 : 0) : actor.user.shareStreak ? 1 : 0;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    'UPDATE users SET wake_target = ?, share_streak = ?, updated_at = ? WHERE id = ?'
  )
    .bind(wakeTarget, shareStreak, nowIso, actor.id)
    .run();

  return c.json({ ok: true, wakeTarget, shareStreak: Boolean(shareStreak) });
});

app.post('/api/me/habits', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const title = String(body.title || '').trim().slice(0, 80);
  if (!title) {
    return c.json({ error: 'VALIDATION_ERROR', message: '請輸入微習慣名稱。' }, 400);
  }

  const limits = getRoleLimits(actor.role);
  const countRow = await c.env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM habits WHERE user_id = ? AND is_active = 1'
  )
    .bind(actor.id)
    .first();

  if (Number(countRow?.cnt || 0) >= limits.maxActiveHabits) {
    return c.json(
      {
        error: 'LIMIT_EXCEEDED',
        message: `目前角色最多可同時啟用 ${limits.maxActiveHabits} 個微習慣。`,
      },
      403
    );
  }

  const maxSortRow = await c.env.DB.prepare(
    'SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM habits WHERE user_id = ?'
  )
    .bind(actor.id)
    .first();

  const dbId = `hab_${randomHex(8)}`;
  const clientKey =
    typeof body.id === 'string' && /^[a-zA-Z0-9_-]{2,48}$/.test(body.id)
      ? body.id
      : `custom_${randomHex(6)}`;
  const triggerText = String(body.trigger || '').trim().slice(0, 120);
  const fallbackText = String(body.fallback || '').trim().slice(0, 120);
  const xpStandard = Math.max(0, Math.min(500, Math.round(Number(body.xpStandard) || 30)));
  const xpFallback = Math.max(0, Math.min(500, Math.round(Number(body.xpFallback) || 15)));
  const icon = ALLOWED_ICONS.has(body.icon) ? body.icon : 'sparkles';
  const sortOrder = Number(maxSortRow?.max_order ?? -1) + 1;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO habits
     (id, user_id, client_key, title, trigger_text, fallback_text, xp_standard, xp_fallback, icon, sort_order, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  )
    .bind(
      dbId,
      actor.id,
      clientKey,
      title,
      triggerText,
      fallbackText,
      xpStandard,
      xpFallback,
      icon,
      sortOrder,
      nowIso,
      nowIso
    )
    .run();

  return c.json(
    {
      habit: {
        id: clientKey,
        dbId,
        title,
        trigger: triggerText,
        fallback: fallbackText,
        xpStandard,
        xpFallback,
        icon,
        sortOrder,
        isActive: true,
      },
    },
    201
  );
});

app.put('/api/me/habits/reorder', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const orderedIds = Array.isArray(body.orderedIds) ? body.orderedIds : [];
  const nowIso = new Date().toISOString();

  for (let i = 0; i < orderedIds.length; i += 1) {
    const key = String(orderedIds[i] || '');
    if (!key) continue;
    await c.env.DB.prepare(
      'UPDATE habits SET sort_order = ?, updated_at = ? WHERE user_id = ? AND (client_key = ? OR id = ?)'
    )
      .bind(i, nowIso, actor.id, key, key)
      .run();
  }

  return c.json({ ok: true });
});

app.patch('/api/me/habits/:id', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const habitKey = c.req.param('id');
  const existing = await c.env.DB.prepare(
    'SELECT * FROM habits WHERE user_id = ? AND (client_key = ? OR id = ?)'
  )
    .bind(actor.id, habitKey, habitKey)
    .first();

  if (!existing) {
    return c.json({ error: 'NOT_FOUND', message: '找不到此微習慣或無存取權限。' }, 404);
  }

  const body = await c.req.json().catch(() => ({}));
  const nextActive = typeof body.isActive === 'boolean' ? (body.isActive ? 1 : 0) : existing.is_active;

  // 若是從停用恢復啟用，需檢查角色上限
  if (existing.is_active === 0 && nextActive === 1) {
    const limits = getRoleLimits(actor.role);
    const countRow = await c.env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM habits WHERE user_id = ? AND is_active = 1'
    )
      .bind(actor.id)
      .first();
    if (Number(countRow?.cnt || 0) >= limits.maxActiveHabits) {
      return c.json(
        { error: 'LIMIT_EXCEEDED', message: `目前角色最多可同時啟用 ${limits.maxActiveHabits} 個微習慣。` },
        403
      );
    }
  }

  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 80)
      : existing.title;
  const triggerText =
    typeof body.trigger === 'string' ? body.trigger.trim().slice(0, 120) : existing.trigger_text;
  const fallbackText =
    typeof body.fallback === 'string' ? body.fallback.trim().slice(0, 120) : existing.fallback_text;
  const xpStandard =
    body.xpStandard !== undefined
      ? Math.max(0, Math.min(500, Math.round(Number(body.xpStandard) || 0)))
      : existing.xp_standard;
  const xpFallback =
    body.xpFallback !== undefined
      ? Math.max(0, Math.min(500, Math.round(Number(body.xpFallback) || 0)))
      : existing.xp_fallback;
  const icon = ALLOWED_ICONS.has(body.icon) ? body.icon : existing.icon;
  const sortOrder = body.sortOrder !== undefined ? Number(body.sortOrder) || 0 : existing.sort_order;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE habits
     SET title = ?, trigger_text = ?, fallback_text = ?, xp_standard = ?, xp_fallback = ?, icon = ?, sort_order = ?, is_active = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  )
    .bind(
      title,
      triggerText,
      fallbackText,
      xpStandard,
      xpFallback,
      icon,
      sortOrder,
      nextActive,
      nowIso,
      existing.id,
      actor.id
    )
    .run();

  return c.json({
    habit: {
      id: existing.client_key,
      dbId: existing.id,
      title,
      trigger: triggerText,
      fallback: fallbackText,
      xpStandard,
      xpFallback,
      icon,
      sortOrder,
      isActive: Boolean(nextActive),
    },
  });
});

app.delete('/api/me/habits/:id', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const habitKey = c.req.param('id');
  const nowIso = new Date().toISOString();
  // 預設採軟刪除（is_active = 0），保護過去已存檔的打卡歷史統計
  const res = await c.env.DB.prepare(
    'UPDATE habits SET is_active = 0, updated_at = ? WHERE user_id = ? AND (client_key = ? OR id = ?)'
  )
    .bind(nowIso, actor.id, habitKey, habitKey)
    .run();

  if ((res.meta?.changes ?? 0) === 0) {
    return c.json({ error: 'NOT_FOUND', message: '找不到此微習慣。' }, 404);
  }
  return c.json({ ok: true, softDeleted: true });
});

app.put('/api/me/logs/:date', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const logDate = c.req.param('date');
  if (!DATE_KEY_RE.test(logDate)) {
    return c.json({ error: 'INVALID_DATE', message: '日期格式必須為 YYYY-MM-DD。' }, 400);
  }

  const body = await c.req.json().catch(() => ({}));
  const statuses =
    body.statuses && typeof body.statuses === 'object' && !Array.isArray(body.statuses)
      ? body.statuses
      : {};
  const ref = body.reflection && typeof body.reflection === 'object' ? body.reflection : {};
  const line1 = String(ref.line1 || '').slice(0, 500);
  const line2 = String(ref.line2 || '').slice(0, 500);
  const line3 = String(ref.line3 || '').slice(0, 500);
  const nowIso = new Date().toISOString();
  const updatedAt = typeof body.updatedAt === 'string' ? body.updatedAt : nowIso;
  const archivedAt = typeof body.archivedAt === 'string' ? body.archivedAt : null;

  await c.env.DB.prepare(
    `INSERT INTO daily_logs
     (user_id, log_date, statuses_json, reflection_line1, reflection_line2, reflection_line3, updated_at, archived_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, log_date) DO UPDATE SET
       statuses_json = excluded.statuses_json,
       reflection_line1 = excluded.reflection_line1,
       reflection_line2 = excluded.reflection_line2,
       reflection_line3 = excluded.reflection_line3,
       updated_at = excluded.updated_at,
       archived_at = COALESCE(excluded.archived_at, daily_logs.archived_at)`
  )
    .bind(actor.id, logDate, JSON.stringify(statuses), line1, line2, line3, updatedAt, archivedAt)
    .run();

  return c.json({
    ok: true,
    logDate,
    syncedAt: nowIso,
  });
});

app.delete('/api/me/logs/:date', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const logDate = c.req.param('date');
  if (!DATE_KEY_RE.test(logDate)) {
    return c.json({ error: 'INVALID_DATE', message: '日期格式不正確。' }, 400);
  }
  await c.env.DB.prepare('DELETE FROM daily_logs WHERE user_id = ? AND log_date = ?')
    .bind(actor.id, logDate)
    .run();
  return c.json({ ok: true });
});

app.post('/api/me/rewards', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const title = String(body.title || '').trim().slice(0, 80);
  if (!title) return c.json({ error: 'VALIDATION_ERROR', message: '請輸入贈品名稱。' }, 400);
  const cost = Math.max(10, Math.min(100000, Math.round(Number(body.cost) || 100)));
  const desc = String(body.desc || '').trim().slice(0, 150) || '自訂獎勵項目';
  const id = `rew_${randomHex(8)}`;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO rewards (id, user_id, title, cost, desc_text, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  )
    .bind(id, actor.id, title, cost, desc, nowIso)
    .run();

  return c.json({ reward: { id, title, cost, type: 'gift', desc } }, 201);
});

app.delete('/api/me/rewards/:id', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM rewards WHERE id = ? AND user_id = ?').bind(id, actor.id).run();
  return c.json({ ok: true });
});

app.post('/api/me/badges', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const name = String(body.name || '').trim().slice(0, 60);
  if (!name) return c.json({ error: 'VALIDATION_ERROR', message: '請輸入獎章名稱。' }, 400);
  const reqXp = Math.max(10, Math.min(100000, Math.round(Number(body.reqXp) || 300)));
  const desc = String(body.desc || '').trim().slice(0, 150) || `累計獲得 ${reqXp} XP`;
  const icon = String(body.icon || '🏅').slice(0, 8);
  const id = `bdg_${randomHex(8)}`;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO badges (id, user_id, name, desc_text, icon, req_xp, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(id, actor.id, name, desc, icon, reqXp, nowIso)
    .run();

  return c.json({ badge: { id, name, desc, icon, reqXp } }, 201);
});

app.delete('/api/me/badges/:id', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM badges WHERE id = ? AND user_id = ?').bind(id, actor.id).run();
  return c.json({ ok: true });
});

app.post('/api/me/redemptions', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const title = String(body.title || '').trim().slice(0, 80);
  const cost = Math.max(1, Math.round(Number(body.cost) || 0));
  const date = DATE_KEY_RE.test(body.date) ? body.date : new Date().toISOString().slice(0, 10);
  if (!title || cost <= 0) {
    return c.json({ error: 'VALIDATION_ERROR', message: '無效的兌換資料。' }, 400);
  }
  const id = `rdm_${randomHex(8)}`;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO redemptions (id, user_id, reward_id, title_snapshot, cost_snapshot, redeemed_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, actor.id, String(body.rewardId || ''), title, cost, date, nowIso)
    .run();

  return c.json({ redemption: { id, rewardId: body.rewardId || '', title, cost, date } }, 201);
});

// 訪客升級合併匯入 API（將本機 guest 的 habits + logs 安全合併至 actor.id 名下）
app.post('/api/me/import-guest', requirePermission(PERMISSIONS.CLOUD_SYNC), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const nowIso = new Date().toISOString();
  let importedHabits = 0;
  let importedLogs = 0;

  if (Array.isArray(body.habits)) {
    const limits = getRoleLimits(actor.role);
    const slice = body.habits.slice(0, limits.maxActiveHabits);
    for (let i = 0; i < slice.length; i += 1) {
      const h = slice[i];
      if (!h || !String(h.title || '').trim()) continue;
      const clientKey =
        typeof h.id === 'string' && /^[a-zA-Z0-9_-]{2,48}$/.test(h.id)
          ? h.id
          : `custom_${randomHex(6)}`;
      const icon = ALLOWED_ICONS.has(h.icon) ? h.icon : 'sparkles';
      const isActive = h.isActive === false ? 0 : 1;

      await c.env.DB.prepare(
        `INSERT INTO habits
         (id, user_id, client_key, title, trigger_text, fallback_text, xp_standard, xp_fallback, icon, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, client_key) DO UPDATE SET
           title = excluded.title,
           trigger_text = excluded.trigger_text,
           fallback_text = excluded.fallback_text,
           xp_standard = excluded.xp_standard,
           xp_fallback = excluded.xp_fallback,
           icon = excluded.icon,
           sort_order = excluded.sort_order,
           is_active = excluded.is_active,
           updated_at = excluded.updated_at`
      )
        .bind(
          `hab_${randomHex(8)}`,
          actor.id,
          clientKey,
          String(h.title).trim().slice(0, 80),
          String(h.trigger || '').trim().slice(0, 120),
          String(h.fallback || '').trim().slice(0, 120),
          Math.max(0, Math.min(500, Math.round(Number(h.xpStandard) || 30))),
          Math.max(0, Math.min(500, Math.round(Number(h.xpFallback) || 15))),
          icon,
          i,
          isActive,
          nowIso,
          nowIso
        )
        .run();
      importedHabits += 1;
    }
  }

  if (body.logs && typeof body.logs === 'object' && !Array.isArray(body.logs)) {
    const entries = Object.entries(body.logs).filter(([k]) => DATE_KEY_RE.test(k));
    for (const [dateKey, entry] of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const existing = await c.env.DB.prepare(
        'SELECT updated_at, archived_at FROM daily_logs WHERE user_id = ? AND log_date = ?'
      )
        .bind(actor.id, dateKey)
        .first();
      const incomingTs = entry.updatedAt || entry.archivedAt || nowIso;
      const existingTs = existing?.updated_at || existing?.archived_at || '';
      if (existing && existingTs >= incomingTs) continue;

      const ref = entry.reflection || {};
      await c.env.DB.prepare(
        `INSERT INTO daily_logs
         (user_id, log_date, statuses_json, reflection_line1, reflection_line2, reflection_line3, updated_at, archived_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, log_date) DO UPDATE SET
           statuses_json = excluded.statuses_json,
           reflection_line1 = excluded.reflection_line1,
           reflection_line2 = excluded.reflection_line2,
           reflection_line3 = excluded.reflection_line3,
           updated_at = excluded.updated_at,
           archived_at = COALESCE(excluded.archived_at, daily_logs.archived_at)`
      )
        .bind(
          actor.id,
          dateKey,
          JSON.stringify(entry.statuses || {}),
          String(ref.line1 || '').slice(0, 500),
          String(ref.line2 || '').slice(0, 500),
          String(ref.line3 || '').slice(0, 500),
          incomingTs,
          entry.archivedAt || null
        )
        .run();
      importedLogs += 1;
    }
  }

  if (typeof body.wakeTarget === 'string' && /^\d{2}:\d{2}$/.test(body.wakeTarget)) {
    await c.env.DB.prepare('UPDATE users SET wake_target = ?, updated_at = ? WHERE id = ?')
      .bind(body.wakeTarget, nowIso, actor.id)
      .run();
  }

  return c.json({ ok: true, importedHabits, importedLogs });
});

// ==========================================
// 4. 系統後台 API (/api/admin/*) — 嚴格僅限 admin，絕不回傳他人反省原文
// ==========================================

app.get('/api/admin/overview', requirePermission(PERMISSIONS.USER_MANAGE), async (c) => {
  const [usersAgg, habitsAgg, logsAgg] = await Promise.all([
    c.env.DB.prepare(
      `SELECT
         COUNT(*) AS totalUsers,
         SUM(CASE WHEN role = 'friend' THEN 1 ELSE 0 END) AS friendCount,
         SUM(CASE WHEN role = 'member' THEN 1 ELSE 0 END) AS memberCount,
         SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS adminCount
       FROM users`
    ).first(),
    c.env.DB.prepare('SELECT COUNT(*) AS activeHabits FROM habits WHERE is_active = 1').first(),
    c.env.DB.prepare(
      'SELECT COUNT(*) AS totalLogs, SUM(CASE WHEN archived_at IS NOT NULL THEN 1 ELSE 0 END) AS archivedLogs FROM daily_logs'
    ).first(),
  ]);

  return c.json({
    totalUsers: Number(usersAgg?.totalUsers || 0),
    friendCount: Number(usersAgg?.friendCount || 0),
    memberCount: Number(usersAgg?.memberCount || 0),
    adminCount: Number(usersAgg?.adminCount || 0),
    activeHabits: Number(habitsAgg?.activeHabits || 0),
    totalLogs: Number(logsAgg?.totalLogs || 0),
    archivedLogs: Number(logsAgg?.archivedLogs || 0),
  });
});

app.get('/api/admin/users', requirePermission(PERMISSIONS.USER_MANAGE), async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT
       u.id, u.email, u.display_name, u.avatar_url, u.role, u.status, u.invited_by, u.created_at,
       (SELECT COUNT(*) FROM habits h WHERE h.user_id = u.id AND h.is_active = 1) AS habit_count,
       (SELECT COUNT(*) FROM daily_logs d WHERE d.user_id = u.id) AS log_count
     FROM users u
     ORDER BY u.created_at DESC
     LIMIT 200`
  ).all();

  return c.json({
    users: (rows.results || []).map((u) => ({
      id: u.id,
      email: u.email,
      name: u.display_name,
      avatarUrl: u.avatar_url || '',
      role: u.role,
      status: u.status,
      invitedBy: u.invited_by || null,
      createdAt: u.created_at,
      habitCount: Number(u.habit_count || 0),
      logCount: Number(u.log_count || 0),
    })),
  });
});

app.patch('/api/admin/users/:id', requirePermission(PERMISSIONS.USER_MANAGE), async (c) => {
  const actor = c.get('actor');
  const targetId = c.req.param('id');
  const body = await c.req.json().catch(() => ({}));

  if (targetId === actor.id) {
    return c.json({ error: 'SELF_MODIFICATION_BLOCKED', message: '無法變更自己的管理員角色或停用自己。' }, 400);
  }

  const target = await c.env.DB.prepare('SELECT id, email, role, status FROM users WHERE id = ?')
    .bind(targetId)
    .first();
  if (!target) {
    return c.json({ error: 'NOT_FOUND', message: '找不到該使用者。' }, 404);
  }

  const allowedRoles = new Set([ROLES.MEMBER, ROLES.FRIEND, ROLES.ADMIN]);
  const allowedStatuses = new Set(['active', 'suspended']);
  const nextRole = allowedRoles.has(body.role) ? body.role : target.role;
  const nextStatus = allowedStatuses.has(body.status) ? body.status : target.status;
  const nowIso = new Date().toISOString();

  await c.env.DB.prepare('UPDATE users SET role = ?, status = ?, updated_at = ? WHERE id = ?')
    .bind(nextRole, nextStatus, nowIso, targetId)
    .run();

  // 若被停權，立即清除其所有 active session
  if (nextStatus === 'suspended') {
    await c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId).run();
  }

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'user.update',
    targetType: 'user',
    targetId,
    detail: { fromRole: target.role, toRole: nextRole, fromStatus: target.status, toStatus: nextStatus },
  });

  return c.json({ ok: true, id: targetId, role: nextRole, status: nextStatus });
});

app.get('/api/admin/invites', requirePermission(PERMISSIONS.INVITE_MANAGE), async (c) => {
  const rows = await c.env.DB.prepare(
    'SELECT * FROM invite_codes ORDER BY created_at DESC LIMIT 100'
  ).all();
  return c.json({ invites: rows.results || [] });
});

app.post('/api/admin/invites', requirePermission(PERMISSIONS.INVITE_MANAGE), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const customCode = String(body.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  const code = customCode.length >= 4 ? customCode : `FLY-${randomHex(3).toUpperCase()}`;
  const targetRole = body.targetRole === ROLES.MEMBER ? ROLES.MEMBER : ROLES.FRIEND;
  const label = String(body.label || '').trim().slice(0, 80) || '好友邀請碼';
  const maxUses = Math.max(1, Math.min(500, Math.round(Number(body.maxUses) || 10)));
  const expiresDays = body.expiresDays ? Math.max(1, Math.min(365, Math.round(Number(body.expiresDays)))) : null;
  const now = new Date();
  const expiresAt = expiresDays ? new Date(now.getTime() + expiresDays * 86400000).toISOString() : null;

  await c.env.DB.prepare(
    `INSERT INTO invite_codes (code, target_role, label, max_uses, used_count, expires_at, created_by, created_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
  )
    .bind(code, targetRole, label, maxUses, expiresAt, actor.id, now.toISOString())
    .run();

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'invite.create',
    targetType: 'invite_code',
    targetId: code,
    detail: { targetRole, label, maxUses, expiresAt },
  });

  return c.json(
    {
      invite: {
        code,
        target_role: targetRole,
        label,
        max_uses: maxUses,
        used_count: 0,
        expires_at: expiresAt,
        revoked_at: null,
        created_at: now.toISOString(),
      },
    },
    201
  );
});

app.delete('/api/admin/invites/:code', requirePermission(PERMISSIONS.INVITE_MANAGE), async (c) => {
  const actor = c.get('actor');
  const code = c.req.param('code').toUpperCase();
  const nowIso = new Date().toISOString();
  await c.env.DB.prepare('UPDATE invite_codes SET revoked_at = ? WHERE code = ?').bind(nowIso, code).run();
  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'invite.revoke',
    targetType: 'invite_code',
    targetId: code,
  });
  return c.json({ ok: true });
});

app.post('/api/admin/versions', requirePermission(PERMISSIONS.VERSION_PUBLISH), async (c) => {
  const actor = c.get('actor');
  const body = await c.req.json().catch(() => ({}));
  const version = String(body.version || '').trim().slice(0, 32);
  const bumpType = ['Major', 'Minor', 'Patch'].includes(body.type) ? body.type : 'Patch';
  const note = String(body.note || '').trim().slice(0, 500) || `例行 ${bumpType} 版本更新`;
  const releaseDate = DATE_KEY_RE.test(body.date) ? body.date : new Date().toISOString().slice(0, 10);
  if (!version) return c.json({ error: 'VALIDATION_ERROR', message: '請提供版本號。' }, 400);

  const id = `ver_${randomHex(6)}`;
  const createdAt = Date.now();
  await c.env.DB.prepare(
    `INSERT INTO app_versions (id, version, bump_type, note, release_date, published_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, version, bumpType, note, releaseDate, actor.id, createdAt)
    .run();

  await writeAuditLog(c.env.DB, {
    actorId: actor.id,
    action: 'version.publish',
    targetType: 'app_version',
    targetId: version,
    detail: { bumpType, note },
  });

  return c.json({ entry: { id, version, type: bumpType, note, date: releaseDate, createdAt } }, 201);
});

app.get('/api/admin/audit-logs', requirePermission(PERMISSIONS.AUDIT_READ), async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT a.*, u.email AS actor_email, u.display_name AS actor_name
     FROM audit_logs a
     LEFT JOIN users u ON u.id = a.actor_id
     ORDER BY a.created_at DESC
     LIMIT 50`
  ).all();
  return c.json({ logs: rows.results || [] });
});

// 未知 API 路由一律回傳 JSON 404
app.all('/api/*', (c) => c.json({ error: 'NOT_FOUND', message: 'API 端點不存在。' }, 404));

// 非 API 請求交由 Cloudflare Workers Static Assets 處理（支援 SPA fallback）
app.all('*', async (c) => {
  if (c.env?.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text('Not Found', 404);
});

export { app };
export default app;
