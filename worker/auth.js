import { DEFAULT_BADGES, DEFAULT_HABITS, DEFAULT_REWARDS, ROLES } from '../shared/rbac.js';

export const SESSION_COOKIE_NAME = 'mhf_session';
const SESSION_TTL_DAYS = 30;

export const randomHex = (byteLength = 32) => {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

export const randomBase64Url = (byteLength = 32) => {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

export const sha256Hex = async (input) => {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
};

export const pkceChallengeFromVerifier = async (verifier) => {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

export const parseCookies = (cookieHeader = '') => {
  const map = {};
  if (!cookieHeader) return map;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  });
  return map;
};

export const buildSessionCookie = (token, isSecure = true) => {
  const maxAge = SESSION_TTL_DAYS * 24 * 60 * 60;
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
};

export const clearSessionCookie = (isSecure = true) => {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
};

export const parseAdminEmails = (envVar = '') =>
  new Set(
    String(envVar || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );

export const resolveActorFromRequest = async (db, request, adminEmailsEnv = '') => {
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { id: null, role: ROLES.GUEST, status: 'active', user: null, sessionId: null };
  }

  const tokenHash = await sha256Hex(rawToken);
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare(
      `SELECT
         s.id AS session_id,
         u.id, u.email, u.display_name, u.avatar_url, u.role, u.status,
         u.wake_target, u.share_streak, u.invited_by, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .bind(tokenHash, nowIso)
    .first();

  if (!row) {
    return { id: null, role: ROLES.GUEST, status: 'active', user: null, sessionId: null };
  }

  const adminEmails = parseAdminEmails(adminEmailsEnv);
  let effectiveRole = row.role;
  if (adminEmails.has(row.email.toLowerCase()) && effectiveRole !== ROLES.ADMIN) {
    effectiveRole = ROLES.ADMIN;
    await db
      .prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?')
      .bind(ROLES.ADMIN, nowIso, row.id)
      .run();
  }

  return {
    id: row.id,
    role: row.status === 'suspended' ? 'suspended' : effectiveRole,
    status: row.status,
    sessionId: row.session_id,
    user: {
      id: row.id,
      email: row.email,
      name: row.display_name,
      avatarUrl: row.avatar_url || '',
      role: effectiveRole,
      status: row.status,
      wakeTarget: row.wake_target || '05:40',
      shareStreak: Boolean(row.share_streak),
      invitedBy: row.invited_by || null,
      createdAt: row.created_at,
    },
  };
};

export const createUserSession = async (db, userId) => {
  const token = randomBase64Url(32);
  const tokenHash = await sha256Hex(token);
  const sessionId = `sess_${randomHex(12)}`;
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db
    .prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .bind(sessionId, userId, tokenHash, expires.toISOString(), now.toISOString())
    .run();

  return { token, sessionId, expiresAt: expires.toISOString() };
};

export const seedNewUserDefaults = async (db, userId) => {
  const nowIso = new Date().toISOString();
  const existingHabits = await db
    .prepare('SELECT COUNT(*) AS cnt FROM habits WHERE user_id = ?')
    .bind(userId)
    .first();

  if (!existingHabits || Number(existingHabits.cnt) === 0) {
    for (let i = 0; i < DEFAULT_HABITS.length; i += 1) {
      const h = DEFAULT_HABITS[i];
      await db
        .prepare(
          `INSERT OR IGNORE INTO habits
           (id, user_id, client_key, title, trigger_text, fallback_text, xp_standard, xp_fallback, icon, sort_order, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .bind(
          `hab_${randomHex(8)}`,
          userId,
          h.id,
          h.title,
          h.trigger,
          h.fallback,
          h.xpStandard,
          h.xpFallback,
          h.icon,
          i,
          nowIso,
          nowIso
        )
        .run();
    }
  }

  const existingRewards = await db
    .prepare('SELECT COUNT(*) AS cnt FROM rewards WHERE user_id = ?')
    .bind(userId)
    .first();

  if (!existingRewards || Number(existingRewards.cnt) === 0) {
    for (const r of DEFAULT_REWARDS) {
      await db
        .prepare(
          `INSERT INTO rewards (id, user_id, title, cost, desc_text, is_active, created_at)
           VALUES (?, ?, ?, ?, ?, 1, ?)`
        )
        .bind(`rew_${randomHex(8)}`, userId, r.title, r.cost, r.desc, nowIso)
        .run();
    }
  }

  const existingBadges = await db
    .prepare('SELECT COUNT(*) AS cnt FROM badges WHERE user_id = ?')
    .bind(userId)
    .first();

  if (!existingBadges || Number(existingBadges.cnt) === 0) {
    for (const b of DEFAULT_BADGES) {
      await db
        .prepare(
          `INSERT INTO badges (id, user_id, name, desc_text, icon, req_count, req_xp, req_level, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `bdg_${randomHex(8)}`,
          userId,
          b.name,
          b.desc,
          b.icon,
          b.reqCount ?? null,
          b.reqXp ?? null,
          b.reqLevel ?? null,
          nowIso
        )
        .run();
    }
  }
};

export const redeemInviteCode = async (db, userId, currentRole, rawCode) => {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { ok: false, error: '請輸入邀請碼' };

  const invite = await db
    .prepare('SELECT * FROM invite_codes WHERE code = ?')
    .bind(code)
    .first();

  if (!invite) return { ok: false, error: '找不到此邀請碼，請確認是否輸入正確。' };
  if (invite.revoked_at) return { ok: false, error: '此邀請碼已被撤銷。' };
  const nowIso = new Date().toISOString();
  if (invite.expires_at && invite.expires_at < nowIso) {
    return { ok: false, error: '此邀請碼已過期。' };
  }
  if (Number(invite.used_count) >= Number(invite.max_uses)) {
    return { ok: false, error: '此邀請碼已達使用上限。' };
  }

  const updateRes = await db
    .prepare(
      `UPDATE invite_codes
       SET used_count = used_count + 1
       WHERE code = ? AND used_count < max_uses AND revoked_at IS NULL`
    )
    .bind(code)
    .run();

  if ((updateRes.meta?.changes ?? 0) === 0) {
    return { ok: false, error: '此邀請碼已無法使用。' };
  }

  const nextRole = currentRole === ROLES.ADMIN ? ROLES.ADMIN : invite.target_role || ROLES.FRIEND;
  await db
    .prepare(
      `UPDATE users
       SET role = ?, invited_by = COALESCE(invited_by, ?), updated_at = ?
       WHERE id = ?`
    )
    .bind(nextRole, invite.created_by || code, nowIso, userId)
    .run();

  return { ok: true, role: nextRole, label: invite.label || '' };
};

export const writeAuditLog = async (db, { actorId, action, targetType = '', targetId = '', detail = {} }) => {
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, detail_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `aud_${randomHex(8)}`,
        actorId || null,
        action,
        targetType,
        targetId,
        JSON.stringify(detail),
        new Date().toISOString()
      )
      .run();
  } catch {
    // 稽核日誌寫入失敗不中斷主請求
  }
};
