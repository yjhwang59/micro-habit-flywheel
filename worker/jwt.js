// ==========================================
// Cloudflare Workers 原生 Web Crypto RS256 OIDC ID Token 驗證
// 支援 Firebase Auth ID Token (Google Sign-In) 公鑰簽章驗證（零 Client Secret）
// ==========================================

const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const jwksCache = new Map();

const base64UrlToBytes = (b64url) => {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const decodeJsonSegment = (segment) => {
  const bytes = base64UrlToBytes(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text);
};

const parseMaxAgeSeconds = (cacheControl = '') => {
  const match = /max-age=(\d+)/i.exec(cacheControl);
  return match ? Math.max(60, Math.min(86400, Number(match[1]) || 3600)) : 3600;
};

const getPublicJwk = async (jwksUrl, kid, customFetch = fetch) => {
  const now = Date.now();
  const cached = jwksCache.get(jwksUrl);
  if (cached && cached.expiresAt > now) {
    const found = cached.keys.find((k) => k.kid === kid && k.kty === 'RSA');
    if (found) return found;
  }

  const resp = await customFetch(jwksUrl);
  if (!resp.ok) {
    throw new Error(`無法取得 Google 公鑰憑證 (${resp.status})`);
  }
  const ttlSec = parseMaxAgeSeconds(resp.headers.get('cache-control') || '');
  const data = await resp.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  jwksCache.set(jwksUrl, {
    keys,
    expiresAt: now + ttlSec * 1000,
  });

  return keys.find((k) => k.kid === kid && k.kty === 'RSA') || null;
};

export const verifyFirebaseIdToken = async (idToken, firebaseProjectId, options = {}) => {
  if (!firebaseProjectId || typeof firebaseProjectId !== 'string') {
    return { ok: false, error: 'FIREBASE_NOT_CONFIGURED', message: '伺服器尚未設定 Firebase 專案識別碼。' };
  }
  if (!idToken || typeof idToken !== 'string') {
    return { ok: false, error: 'MISSING_TOKEN', message: '缺少 Google 登入驗證權杖。' };
  }

  const parts = idToken.split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'MALFORMED_TOKEN', message: '登入權杖格式不正確。' };
  }

  let header;
  let payload;
  try {
    header = decodeJsonSegment(parts[0]);
    payload = decodeJsonSegment(parts[1]);
  } catch {
    return { ok: false, error: 'MALFORMED_TOKEN', message: '無法解析登入權杖內容。' };
  }

  if (header?.alg !== 'RS256' || !header?.kid) {
    return { ok: false, error: 'INVALID_ALG', message: '不支援的權杖簽章演算法。' };
  }

  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${firebaseProjectId}`;

  if (payload?.aud !== firebaseProjectId) {
    return { ok: false, error: 'INVALID_AUD', message: '登入權杖專案對象不符。' };
  }
  if (payload?.iss !== expectedIss) {
    return { ok: false, error: 'INVALID_ISS', message: '登入權杖簽發者不符。' };
  }
  if (typeof payload?.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) {
    return { ok: false, error: 'INVALID_SUB', message: '登入權杖缺少有效使用者識別碼。' };
  }
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) {
    return { ok: false, error: 'TOKEN_EXPIRED', message: '登入權杖已過期，請重新登入。' };
  }
  if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 60) {
    return { ok: false, error: 'INVALID_IAT', message: '登入權杖簽發時間異常。' };
  }
  if (payload?.auth_time != null && (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 60)) {
    return { ok: false, error: 'INVALID_AUTH_TIME', message: '登入驗證時間異常。' };
  }

  const jwksUrl = options.jwksUrl || FIREBASE_JWKS_URL;
  let jwk;
  try {
    jwk = await getPublicJwk(jwksUrl, header.kid, options.fetch || fetch);
  } catch {
    return { ok: false, error: 'JWKS_FETCH_FAILED', message: '暫時無法連線至 Google 公鑰伺服器驗證身分。' };
  }

  if (!jwk) {
    return { ok: false, error: 'UNKNOWN_KID', message: '找不到對應的 Google 公鑰憑證。' };
  }

  let verified = false;
  try {
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'RSA',
        n: jwk.n,
        e: jwk.e,
        alg: 'RS256',
        ext: true,
      },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sigBytes = base64UrlToBytes(parts[2]);
    verified = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, signedData);
  } catch {
    verified = false;
  }

  if (!verified) {
    return { ok: false, error: 'INVALID_SIGNATURE', message: '登入權杖數位簽章驗證失敗。' };
  }

  const email = String(payload.email || '').trim().toLowerCase();
  if (!email || payload.email_verified !== true) {
    return { ok: false, error: 'UNVERIFIED_EMAIL', message: '此 Google 帳號未包含已驗證的電子郵件。' };
  }

  return {
    ok: true,
    claims: {
      uid: payload.sub,
      email,
      name: String(payload.name || email.split('@')[0] || '微習慣實踐者').slice(0, 60),
      picture: String(payload.picture || '').slice(0, 500),
    },
  };
};
