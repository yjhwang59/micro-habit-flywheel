-- 微習慣飛輪 (Micro-Habit Flywheel) D1 多租戶 RBAC 初始資料庫結構
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'friend', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  wake_target TEXT NOT NULL DEFAULT '05:40',
  share_streak INTEGER NOT NULL DEFAULT 0,
  invited_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  invite_code TEXT NOT NULL DEFAULT '',
  return_to TEXT NOT NULL DEFAULT '/',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invite_codes (
  code TEXT PRIMARY KEY,
  target_role TEXT NOT NULL DEFAULT 'friend' CHECK (target_role IN ('member', 'friend')),
  label TEXT NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 10,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  revoked_at TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS habits (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_key TEXT NOT NULL,
  title TEXT NOT NULL,
  trigger_text TEXT NOT NULL DEFAULT '',
  fallback_text TEXT NOT NULL DEFAULT '',
  xp_standard INTEGER NOT NULL DEFAULT 30,
  xp_fallback INTEGER NOT NULL DEFAULT 15,
  icon TEXT NOT NULL DEFAULT 'sparkles',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, client_key)
);
CREATE INDEX IF NOT EXISTS idx_habits_user ON habits(user_id, sort_order);

CREATE TABLE IF NOT EXISTS daily_logs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date TEXT NOT NULL,
  statuses_json TEXT NOT NULL DEFAULT '{}',
  reflection_line1 TEXT NOT NULL DEFAULT '',
  reflection_line2 TEXT NOT NULL DEFAULT '',
  reflection_line3 TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  PRIMARY KEY (user_id, log_date)
);
CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON daily_logs(user_id, log_date DESC);

CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  cost INTEGER NOT NULL DEFAULT 100,
  desc_text TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rewards_user ON rewards(user_id);

CREATE TABLE IF NOT EXISTS badges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  desc_text TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '🏅',
  req_count INTEGER,
  req_xp INTEGER,
  req_level INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_badges_user ON badges(user_id);

CREATE TABLE IF NOT EXISTS redemptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reward_id TEXT,
  title_snapshot TEXT NOT NULL,
  cost_snapshot INTEGER NOT NULL,
  redeemed_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_redemptions_user ON redemptions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS habit_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  habits_json TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_versions (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  bump_type TEXT NOT NULL,
  note TEXT NOT NULL,
  release_date TEXT NOT NULL,
  published_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- 預設公版微習慣模板
INSERT OR IGNORE INTO habit_templates (id, name, description, category, habits_json, is_default, is_published, updated_at) VALUES
(
  'tpl_classic_flywheel',
  '經典晨曦飛輪（預設三項）',
  '低成本、可反饋、不連斷兩天的核心早起＋通勤運動＋睡前反省組合',
  'daily',
  '[{"id":"wake_up","title":"5:40 起床 + 見自然光","trigger":"鬧鐘響時下床拉開窗簾","fallback":"5:40～5:55 窗口內起床 + 喝杯水","xpStandard":30,"xpFallback":15,"icon":"sun"},{"id":"cycling","title":"上/下班騎單車 30 分鐘","trigger":"通勤預設選項","fallback":"飯後走 10 分鐘 或 原地深蹲 10 下","xpStandard":40,"xpFallback":20,"icon":"bike"},{"id":"reflection","title":"睡前三行反省","trigger":"關燈前寫下三件事","fallback":"只寫一句今天做得還行的事","xpStandard":30,"xpFallback":15,"icon":"book"}]',
  1,
  1,
  '2027-01-01T00:00:00.000Z'
),
(
  'tpl_focus_reading',
  '專注閱讀與靜心組',
  '適合想建立閱讀、喝水與數位排毒習慣的朋友',
  'mindfulness',
  '[{"id":"read_15m","title":"專注閱讀 15 分鐘","trigger":"晚餐後打開書本","fallback":"閱讀 2 頁或聽 5 分鐘有聲書","xpStandard":30,"xpFallback":15,"icon":"book"},{"id":"hydrate_2000","title":"喝足 2000ml 溫水","trigger":"桌邊隨時放滿水壺","fallback":"上午下午各喝完 1 杯水","xpStandard":25,"xpFallback":10,"icon":"droplets"},{"id":"screen_off","title":"睡前 30 分鐘遠離手機","trigger":"設定 22:30 勿擾模式","fallback":"睡前 10 分鐘不滑短影音","xpStandard":35,"xpFallback":15,"icon":"moon"}]',
  0,
  1,
  '2027-01-01T00:00:00.000Z'
),
(
  'tpl_fitness_starter',
  '輕量體能啟動組',
  '從零壓力伸展與步數開始建立運動慣性',
  'fitness',
  '[{"id":"stretch_10m","title":"晨間伸展 10 分鐘","trigger":"刷牙洗臉後展開瑜珈墊","fallback":"肩頸與背部伸展 2 分鐘","xpStandard":30,"xpFallback":15,"icon":"heart"},{"id":"walk_8000","title":"每日步行 8,000 步","trigger":"午休與下班多走一站","fallback":"飯後散步 10 分鐘","xpStandard":40,"xpFallback":20,"icon":"bike"},{"id":"core_training","title":"核心訓練 3 組","trigger":"洗澡前完成","fallback":"棒式撐體 30 秒 1 組","xpStandard":35,"xpFallback":15,"icon":"dumbbell"}]',
  0,
  1,
  '2027-01-01T00:00:00.000Z'
);

-- 預設版本時間軸
INSERT OR IGNORE INTO app_versions (id, version, bump_type, note, release_date, created_at) VALUES
('v-init-5', 'v1.4.0', 'Minor', '優化每日打卡紀錄存檔：新增明確存檔狀態與時間戳記、跨日補登與近 7 天快速切換、專屬「打卡存檔」歷史檢視分頁、JSON/CSV 備份匯出與匯入還原', '2026-12-31', 1798718400000),
('v-init-4', 'v1.3.1', 'Patch', '例行 Patch 版本更新，同步套件與預設版本號至 v1.3.1', '2026-12-31', 1798711200000),
('v-init-3', 'v1.3.0', 'Minor', '後台新增版本更新記錄 (Version Bump / Changelog) 模組，支援 Major/Minor/Patch 快速升版', '2026-12-31', 1798704000000),
('v-init-2', 'v1.2.0', 'Minor', '新增晨曦圓環 SVG Logo、遊戲化 XP 點數、獎章牆與贈品兌換商店，完整支援 RWD', '2026-12-30', 1798617600000),
('v-init-1', 'v1.0.0', 'Major', '微習慣飛輪初版上線：5:40起床、單車30分、睡前三行反省', '2026-12-29', 1798531200000);
