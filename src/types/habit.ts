// ==========================================
// 微習慣飛輪 v2.0.0 資料模型與型別規格
// 供 localStorage 與 Firebase Firestore 共用
// ==========================================

export type HabitPeriod = 'morning' | 'day' | 'evening';

export type CheckinStatus =
  | 'standard'     // 標準版（鼠尾草綠）
  | 'fallback'     // 降級版（暖橘陶土）
  | 'skipped'      // 合理跳過（霧灰，不計 XP、不中斷）
  | 'freeze_used'; // 使用飛輪護盾（淺藍灰，守住連續天數）

export type MissReason = 'tired' | 'busy' | 'forgot' | 'travel_sick' | 'other';

export type HabitIconName = 'sun' | 'bike' | 'book' | 'sparkles';

export interface Habit {
  id: string;
  title: string;                      // 例如：「05:40 起床 + 見自然光」
  anchor: string;                     // 觸發錨點：「鬧鐘響時下床拉開窗簾」
  period: HabitPeriod;                // morning | day | evening
  standardDesc: string;               // 標準版定義
  fallbackDesc: string;               // 降級版底線定義
  standardXp: number;                 // 預設 30~40
  fallbackXp: number;                 // 預設 15~20
  linkedModule?: 'reflection' | null; // 睡前三行反省聯動
  isActive: boolean;
  archivedAt?: string | null;
  order: number;
  icon?: HabitIconName;
}

export interface CheckinRecord {
  date: string;            // YYYY-MM-DD（當地時區）
  habitId: string;
  status: CheckinStatus;
  xpEarned: number;
  missReason?: MissReason;
  note?: string;
  completedAt: string;     // ISO 8601，供未來 23.5h 智慧提醒使用
}

export interface ReflectionEntry {
  date: string;             // YYYY-MM-DD
  touched: string;          // 今天讓我心裡動一下的事
  wentWell: string;         // 做得還行的事
  tomorrowOneThing: string; // 明天最想做成的一件小事
  updatedAt: string;
}

export interface RewardItem {
  id: string;
  name: string;
  description?: string;
  costXp: number;
  isActive: boolean;
}

export interface RedemptionRecord {
  id: string;
  rewardId: string;
  rewardNameSnapshot: string;
  costXp: number;
  redeemedAt: string; // ISO 8601
  claimed: boolean;   // 使用者是否已實際享受／核銷
}

export type BadgeConditionType =
  | 'total_checkins'
  | 'total_xp'
  | 'level'
  | 'streak_days'
  | 'standard_count';

export interface BadgeItem {
  id: string;
  emoji: string;
  name: string;
  conditionType: BadgeConditionType;
  threshold: number;
  description?: string;
}

export interface UserMeta {
  schemaVersion: 2;
  onboardingCompleted: boolean;
  freezesRemaining: number; // 新戶預設 2
  pauseUntil?: string | null; // YYYY-MM-DD，暫停模式截止日
  pausedDates?: string[]; // 曾處於暫停模式的日期清單，確保解除後歷史連續天數仍不斷
  shieldDismissedDate?: string | null; // 使用者選擇「重新起算」略過護盾提示的斷點日期
  streakRule: 'never_miss_twice';
  celebrationSoundEnabled: boolean;
  autoCheckReflection: boolean;
  wakeTargetTime: string; // HH:mm，固定含前導零，例如 "05:40"
}

export interface VersionEntry {
  id: string;
  version: string;
  type: 'Major' | 'Minor' | 'Patch';
  note: string;
  date: string;
  createdAt?: number;
}

// 相容既有 ArchiveTab 與 Firestore `users/{uid}/daily_logs` 的單日彙總結構
export interface DailyLogReflectionCompat {
  line1: string;
  line2: string;
  line3: string;
  touched?: string;
  wentWell?: string;
  tomorrowOneThing?: string;
  updatedAt?: string | null;
}

export interface DailyLogEntry {
  statuses: Record<string, CheckinStatus | 'none'>;
  records?: Record<string, CheckinRecord>;
  reflection: DailyLogReflectionCompat;
  updatedAt: string | null;
  archivedAt: string | null;
  syncedAt: string | null;
}

export type DailyLogsMap = Record<string, DailyLogEntry>;

export interface ScenarioTemplate {
  id: 'morning_pro' | 'wellness_calm' | 'focus_learner';
  name: string;
  subtitle: string;
  wakeTargetTime: string;
  habits: Habit[];
}

export interface MigratedAppStateV2 {
  userMeta: UserMeta;
  habits: Habit[];
  logs: DailyLogsMap;
  checkins: CheckinRecord[];
  reflections: ReflectionEntry[];
  rewards: RewardItem[];
  badges: BadgeItem[];
  redemptions: RedemptionRecord[];
  versions: VersionEntry[];
  migratedFromV1: boolean;
}

export interface AppBackupPayloadV2 {
  app: 'micro-habit-flywheel';
  schemaVersion: 2;
  version: string;
  exportedAt: string;
  data: {
    userMeta: UserMeta;
    habits: Habit[];
    logs: DailyLogsMap;
    checkins: CheckinRecord[];
    reflections: ReflectionEntry[];
    rewards: RewardItem[];
    badges: BadgeItem[];
    redemptions: RedemptionRecord[];
    versions?: VersionEntry[];
    wakeTarget: string;
  };
}
