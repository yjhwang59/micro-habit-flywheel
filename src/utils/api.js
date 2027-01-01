// ==========================================
// Cloudflare Worker API 客戶端封裝（同網域 Cookie Session）
// ==========================================

const requestJson = async (path, options = {}) => {
  const { body, headers = {}, ...rest } = options;
  const init = {
    credentials: 'include',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...rest,
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }

  let resp;
  try {
    resp = await fetch(path, init);
  } catch {
    return { ok: false, status: 0, error: 'NETWORK_ERROR', message: '無法連線至雲端 API（目前使用本機模式）' };
  }

  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { ok: false, status: resp.status, error: 'NON_JSON', message: '本機開發環境未啟動 Worker API' };
  }

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      error: data.error || 'REQUEST_FAILED',
      message: data.message || `請求失敗 (${resp.status})`,
      data,
    };
  }
  return { ok: true, status: resp.status, data };
};

export const api = {
  // 認證與角色
  getMe: () => requestJson('/api/auth/me'),
  createFirebaseSession: (payload) =>
    requestJson('/api/auth/firebase-session', { method: 'POST', body: payload }),
  logout: () => requestJson('/api/auth/logout', { method: 'POST' }),
  redeemInvite: (code) => requestJson('/api/auth/redeem-invite', { method: 'POST', body: { code } }),
  getGoogleLoginUrl: (inviteCode = '') => {
    const params = new URLSearchParams();
    if (inviteCode) params.set('invite', inviteCode);
    const qs = params.toString();
    return `/api/auth/google/start${qs ? `?${qs}` : ''}`;
  },

  // 公開資源
  getTemplates: () => requestJson('/api/templates'),
  getVersions: () => requestJson('/api/versions'),

  // 個人雲端資料（/api/me/*）
  getMyV2State: () => requestJson('/api/me/v2-state'),
  saveMyV2State: (state) => requestJson('/api/me/v2-state', { method: 'PUT', body: state }),
  getMyState: () => requestJson('/api/me/state'),
  updateMyProfile: (payload) => requestJson('/api/me/profile', { method: 'PATCH', body: payload }),
  createHabit: (habit) => requestJson('/api/me/habits', { method: 'POST', body: habit }),
  updateHabit: (id, patch) => requestJson(`/api/me/habits/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
  deleteHabit: (id) => requestJson(`/api/me/habits/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  reorderHabits: (orderedIds) =>
    requestJson('/api/me/habits/reorder', { method: 'PUT', body: { orderedIds } }),
  saveDayLog: (dateKey, entry) =>
    requestJson(`/api/me/logs/${encodeURIComponent(dateKey)}`, { method: 'PUT', body: entry }),
  deleteDayLog: (dateKey) =>
    requestJson(`/api/me/logs/${encodeURIComponent(dateKey)}`, { method: 'DELETE' }),
  createReward: (reward) => requestJson('/api/me/rewards', { method: 'POST', body: reward }),
  deleteReward: (id) => requestJson(`/api/me/rewards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createBadge: (badge) => requestJson('/api/me/badges', { method: 'POST', body: badge }),
  deleteBadge: (id) => requestJson(`/api/me/badges/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createRedemption: (redemption) => requestJson('/api/me/redemptions', { method: 'POST', body: redemption }),
  importGuestData: (payload) => requestJson('/api/me/import-guest', { method: 'POST', body: payload }),

  // 系統後台（僅 admin）
  adminGetOverview: () => requestJson('/api/admin/overview'),
  adminGetUsers: () => requestJson('/api/admin/users'),
  adminUpdateUser: (id, patch) =>
    requestJson(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
  adminGetInvites: () => requestJson('/api/admin/invites'),
  adminCreateInvite: (payload) => requestJson('/api/admin/invites', { method: 'POST', body: payload }),
  adminRevokeInvite: (code) =>
    requestJson(`/api/admin/invites/${encodeURIComponent(code)}`, { method: 'DELETE' }),
  adminPublishVersion: (payload) => requestJson('/api/admin/versions', { method: 'POST', body: payload }),
  adminGetAuditLogs: () => requestJson('/api/admin/audit-logs'),
};
