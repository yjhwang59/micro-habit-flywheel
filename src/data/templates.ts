import type {
  BadgeConditionType,
  BadgeItem,
  Habit,
  HabitPeriod,
  RewardItem,
  ScenarioTemplate,
  UserMeta,
  VersionEntry,
} from '../types/habit';

// ==========================================
// 預設核心微習慣（晨型職場人預設組，時間統一 HH:mm）
// ==========================================
export const DEFAULT_HABITS_V2: Habit[] = [
  {
    id: 'wake_up',
    title: '05:40 起床 + 見自然光',
    anchor: '鬧鐘響時下床拉開窗簾',
    period: 'morning',
    standardDesc: '05:40 起床並拉開窗簾接觸自然光',
    fallbackDesc: '05:40～05:55 窗口內起床 + 喝杯水',
    standardXp: 30,
    fallbackXp: 15,
    linkedModule: null,
    isActive: true,
    archivedAt: null,
    order: 0,
    icon: 'sun',
  },
  {
    id: 'cycling',
    title: '上/下班騎單車 30 分鐘',
    anchor: '通勤出門穿上運動鞋的瞬間',
    period: 'day',
    standardDesc: '上/下班騎單車 30 分鐘',
    fallbackDesc: '飯後走 10 分鐘 或 原地深蹲 10 下',
    standardXp: 40,
    fallbackXp: 20,
    linkedModule: null,
    isActive: true,
    archivedAt: null,
    order: 1,
    icon: 'bike',
  },
  {
    id: 'reflection',
    title: '睡前三行反省',
    anchor: '躺上床關燈前打開飛輪筆記',
    period: 'evening',
    standardDesc: '完整寫下今日三行反省筆記',
    fallbackDesc: '只寫一句今天做得還行的事',
    standardXp: 30,
    fallbackXp: 15,
    linkedModule: 'reflection',
    isActive: true,
    archivedAt: null,
    order: 2,
    icon: 'book',
  },
];

// ==========================================
// P1 預設三大起始情境模板（供 Task 1 資料層與 Task 4 Onboarding 共用）
// ==========================================
export const SCENARIO_TEMPLATES: ScenarioTemplate[] = [
  {
    id: 'morning_pro',
    name: '晨型職場人',
    subtitle: '早起見光、通勤活動 30 分、睡前三行反省',
    wakeTargetTime: '05:40',
    habits: DEFAULT_HABITS_V2,
  },
  {
    id: 'wellness_calm',
    name: '健康減壓派',
    subtitle: '晨間喝水 300ml、飯後散步 10 分、深呼吸 3 次',
    wakeTargetTime: '07:00',
    habits: [
      {
        id: 'morning_water',
        title: '晨間喝水 300ml',
        anchor: '早上刷完牙走到廚房時',
        period: 'morning',
        standardDesc: '慢慢喝完一杯 300ml 溫開水',
        fallbackDesc: '先喝兩口水潤喉即可',
        standardXp: 30,
        fallbackXp: 15,
        linkedModule: null,
        isActive: true,
        archivedAt: null,
        order: 0,
        icon: 'sun',
      },
      {
        id: 'after_meal_walk',
        title: '飯後散步 10 分鐘',
        anchor: '午餐或晚餐放下餐具後',
        period: 'day',
        standardDesc: '離開座位輕鬆散步 10 分鐘',
        fallbackDesc: '站起來伸展筋骨 2 分鐘',
        standardXp: 35,
        fallbackXp: 15,
        linkedModule: null,
        isActive: true,
        archivedAt: null,
        order: 1,
        icon: 'bike',
      },
      {
        id: 'reflection',
        title: '深呼吸 3 次 + 睡前反省',
        anchor: '睡前放下手機準備關燈時',
        period: 'evening',
        standardDesc: '做 3 次慢深呼吸並寫下三行反省',
        fallbackDesc: '閉眼深呼吸 3 次 + 寫一句肯定自己的話',
        standardXp: 30,
        fallbackXp: 15,
        linkedModule: 'reflection',
        isActive: true,
        archivedAt: null,
        order: 2,
        icon: 'book',
      },
    ],
  },
  {
    id: 'focus_learner',
    name: '學習專注派',
    subtitle: '番茄鐘專注 25 分、閱讀 5 頁、今日一句重點筆記',
    wakeTargetTime: '06:30',
    habits: [
      {
        id: 'pomodoro_focus',
        title: '番茄鐘專注 25 分鐘',
        anchor: '打開電腦坐定後泡好第一杯飲品時',
        period: 'morning',
        standardDesc: '開啟計時器無干擾專注 25 分鐘',
        fallbackDesc: '只先專注處理手邊任務 5 分鐘',
        standardXp: 40,
        fallbackXp: 20,
        linkedModule: null,
        isActive: true,
        archivedAt: null,
        order: 0,
        icon: 'sun',
      },
      {
        id: 'daily_reading',
        title: '閱讀 5 頁好書',
        anchor: '午休或通勤拿出書本／電子書時',
        period: 'day',
        standardDesc: '閱讀實體書或文章滿 5 頁',
        fallbackDesc: '翻開書讀完 1 個段落即可',
        standardXp: 30,
        fallbackXp: 15,
        linkedModule: null,
        isActive: true,
        archivedAt: null,
        order: 1,
        icon: 'sparkles',
      },
      {
        id: 'reflection',
        title: '今日重點筆記與三行反省',
        anchor: '晚上收工闔上電腦前',
        period: 'evening',
        standardDesc: '寫下今日學習收穫與睡前三行反省',
        fallbackDesc: '只寫一句今天學到或做得還行的事',
        standardXp: 30,
        fallbackXp: 15,
        linkedModule: 'reflection',
        isActive: true,
        archivedAt: null,
        order: 2,
        icon: 'book',
      },
    ],
  },
];

export const DEFAULT_REWARDS_V2: RewardItem[] = [
  { id: 'r1', name: '手沖精品咖啡一杯', description: '獎勵自己穩定早起的晨間儀式', costXp: 150, isActive: true },
  { id: 'r2', name: '無罪惡感追劇 1 小時', description: '放鬆不內耗的充電時光', costXp: 200, isActive: true },
  { id: 'r3', name: '單車周邊小升級', description: '購買一直想換的車燈或水壺', costXp: 600, isActive: true },
];

export const DEFAULT_BADGES_V2: BadgeItem[] = [
  {
    id: 'b1',
    emoji: '🌅',
    name: '晨光啟程者',
    conditionType: 'total_checkins',
    threshold: 3,
    description: '累計完成 3 次打卡',
  },
  {
    id: 'b2',
    emoji: '🛡️',
    name: '不連斷守護者',
    conditionType: 'total_xp',
    threshold: 150,
    description: '累計獲得 150 XP',
  },
  {
    id: 'b3',
    emoji: '⚙️',
    name: '飛輪推進器',
    conditionType: 'level',
    threshold: 3,
    description: '等級達到 Lv.3',
  },
];

export const V2_CHANGELOG_NOTE =
  'v2.0.0 重大升級：新增 90 秒情境式新手引導（「承諾我的飛輪目標」）、打卡 Celebrate 即時慶祝微互動與正向短句、三態打卡（標準版／降級版／合理跳過）、2 個飛輪護盾與旅遊生病暫停模式、近 7/30/90 天飛輪熱力圖與連續 3 天阻力診斷快速微調；同步完成 URL 路由、睡前反省雙向聯動、兌換核銷紀錄、JSON/CSV 完整備份還原、PWA Manifest 與 V1→V2 無損資料遷移。';

export const DEFAULT_VERSIONS_V2: VersionEntry[] = [
  {
    id: 'v-init-8',
    version: 'v2.1.1',
    type: 'Patch',
    note: '正式啟用 Google OAuth 2.0 雲端登入：串接 Google 官方簽章驗證（RS256 JWKS）與 Cloudflare D1 HttpOnly Session，免手動設定 Secret 即可跨裝置雲端同步與兌換好友邀請連結',
    date: '2027-01-01',
  },
  {
    id: 'v-init-7',
    version: 'v2.1.0',
    type: 'Minor',
    note: '導入前後台 RBAC 權限架構（訪客／會員／受邀好友／站長）與 Cloudflare D1 雲端同步：開放訪客與好友免登入於「我的習慣」自訂 Habit，並新增 Google OAuth 2.0 登入、好友邀請碼、訪客資料合併與站長系統後台',
    date: '2027-01-01',
  },
  {
    id: 'v-init-6',
    version: 'v2.0.0',
    type: 'Major',
    note: V2_CHANGELOG_NOTE,
    date: '2027-01-01',
  },
  {
    id: 'v-init-5',
    version: 'v1.4.0',
    type: 'Minor',
    note: '優化每日打卡紀錄存檔：新增明確存檔狀態與時間戳記、跨日補登與近 7 天快速切換、專屬「打卡存檔」歷史檢視分頁、JSON/CSV 備份匯出與匯入還原，以及 Firebase Firestore users/{uid}/daily_logs 雲端同步',
    date: '2026-12-31',
  },
  {
    id: 'v-init-4',
    version: 'v1.3.1',
    type: 'Patch',
    note: '例行 Patch 版本更新，同步套件與預設版本號至 v1.3.1',
    date: '2026-12-31',
  },
  {
    id: 'v-init-3',
    version: 'v1.3.0',
    type: 'Minor',
    note: '後台新增版本更新記錄 (Version Bump / Changelog) 模組，支援 Major/Minor/Patch 快速升版與 Firebase app_versions 同步',
    date: '2026-12-31',
  },
  {
    id: 'v-init-2',
    version: 'v1.2.0',
    type: 'Minor',
    note: '新增晨曦圓環 SVG Logo、遊戲化 XP 點數、獎章牆與贈品兌換商店，完整支援 RWD',
    date: '2026-12-30',
  },
  {
    id: 'v-init-1',
    version: 'v1.0.0',
    type: 'Major',
    note: '微習慣飛輪初版上線：05:40起床、單車30分、睡前三行反省',
    date: '2026-12-29',
  },
];

export const DEFAULT_USER_META_V2: UserMeta = {
  schemaVersion: 2,
  onboardingCompleted: false,
  freezesRemaining: 2,
  pauseUntil: null,
  streakRule: 'never_miss_twice',
  celebrationSoundEnabled: false,
  autoCheckReflection: true,
  wakeTargetTime: '05:40',
};

export const HABIT_PERIOD_META: Record<HabitPeriod, { label: string; shortLabel: string }> = {
  morning: { label: '晨間（Morning）', shortLabel: '晨間' },
  day: { label: '日間（Day）', shortLabel: '日間' },
  evening: { label: '晚間（Evening）', shortLabel: '晚間' },
};

export const BADGE_CONDITION_META: Record<
  BadgeConditionType,
  { label: string; unit: string; formatDesc: (threshold: number) => string }
> = {
  total_checkins: {
    label: '累計打卡數',
    unit: '次',
    formatDesc: (n) => `累計完成 ${n} 次打卡`,
  },
  total_xp: {
    label: '累計 XP',
    unit: 'XP',
    formatDesc: (n) => `累計獲得 ${n} XP`,
  },
  level: {
    label: '等級達到',
    unit: 'Lv.',
    formatDesc: (n) => `等級達到 Lv.${n}`,
  },
  streak_days: {
    label: '連續飛輪天數',
    unit: '天',
    formatDesc: (n) => `連續飛輪達到 ${n} 天`,
  },
  standard_count: {
    label: '標準版次數',
    unit: '次',
    formatDesc: (n) => `累計完成 ${n} 次標準版打卡`,
  },
};
