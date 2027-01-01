-- 微習慣飛輪 v2.1.0：新增 V2 完整個人狀態同步表（保留 userMeta/護盾/暫停/獎勵等完整欄位）
CREATE TABLE IF NOT EXISTS user_state_v2 (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  state_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO app_versions (id, version, bump_type, note, release_date, created_at) VALUES
('v-init-6', 'v2.0.0', 'Major', '完成 P0 體驗修補、P1 留存引擎（90 秒新手引導、35 天熱力圖、飛輪護盾、暫停模式、獎章/贈品升級）與 V2 無損資料遷移', '2027-01-01', 1798733500000),
('v-init-7', 'v2.1.0', 'Minor', '導入前後台 RBAC 權限架構（訪客／會員／受邀好友／站長）與 Cloudflare D1 雲端同步：開放訪客免登入於「我的習慣」自訂 Habit，並新增 Google OAuth 2.0 登入、好友邀請碼、訪客資料合併與站長系統後台', '2027-01-01', 1798740000000);
