-- 微習慣飛輪 v2.1.1：正式啟用 Google OAuth 2.0 雲端登入版本紀錄
INSERT OR IGNORE INTO app_versions (id, version, bump_type, note, release_date, created_at) VALUES
('v-init-8', 'v2.1.1', 'Patch', '正式啟用 Google OAuth 2.0 雲端登入：串接 Google 官方簽章驗證（RS256 JWKS）與 Cloudflare D1 HttpOnly Session，免手動設定 Secret 即可跨裝置雲端同步與兌換好友邀請連結', '2027-01-01', 1798787800000);
