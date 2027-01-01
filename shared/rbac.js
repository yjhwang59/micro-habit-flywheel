// ==========================================
// 前後端共用 RBAC 角色、權限定義、額度與預設資料
// ==========================================

export const ROLES = {
  GUEST: 'guest',
  MEMBER: 'member',
  FRIEND: 'friend',
  ADMIN: 'admin',
};

export const ROLE_LABELS = {
  guest: '訪客',
  member: '會員',
  friend: '受邀好友',
  admin: '站長',
};

export const PERMISSIONS = {
  HABIT_MANAGE_OWN: 'habit:manage:own',
  LOG_MANAGE_OWN: 'log:manage:own',
  REWARD_MANAGE_OWN: 'reward:manage:own',
  BACKUP_OWN: 'backup:export_import:own',
  TEMPLATE_READ: 'template:read',
  CLOUD_SYNC: 'cloud:sync',
  FRIEND_CIRCLE_READ: 'friend_circle:read',
  INVITE_MANAGE: 'invite:manage',
  USER_MANAGE: 'user:manage',
  TEMPLATE_MANAGE_GLOBAL: 'template:manage:global',
  VERSION_PUBLISH: 'version:publish',
  AUDIT_READ: 'audit:read',
};

export const ROLE_PERMISSIONS = {
  [ROLES.GUEST]: [
    PERMISSIONS.HABIT_MANAGE_OWN,
    PERMISSIONS.LOG_MANAGE_OWN,
    PERMISSIONS.REWARD_MANAGE_OWN,
    PERMISSIONS.BACKUP_OWN,
    PERMISSIONS.TEMPLATE_READ,
  ],
  [ROLES.MEMBER]: [
    PERMISSIONS.HABIT_MANAGE_OWN,
    PERMISSIONS.LOG_MANAGE_OWN,
    PERMISSIONS.REWARD_MANAGE_OWN,
    PERMISSIONS.BACKUP_OWN,
    PERMISSIONS.TEMPLATE_READ,
    PERMISSIONS.CLOUD_SYNC,
  ],
  [ROLES.FRIEND]: [
    PERMISSIONS.HABIT_MANAGE_OWN,
    PERMISSIONS.LOG_MANAGE_OWN,
    PERMISSIONS.REWARD_MANAGE_OWN,
    PERMISSIONS.BACKUP_OWN,
    PERMISSIONS.TEMPLATE_READ,
    PERMISSIONS.CLOUD_SYNC,
    PERMISSIONS.FRIEND_CIRCLE_READ,
  ],
  [ROLES.ADMIN]: [
    PERMISSIONS.HABIT_MANAGE_OWN,
    PERMISSIONS.LOG_MANAGE_OWN,
    PERMISSIONS.REWARD_MANAGE_OWN,
    PERMISSIONS.BACKUP_OWN,
    PERMISSIONS.TEMPLATE_READ,
    PERMISSIONS.CLOUD_SYNC,
    PERMISSIONS.FRIEND_CIRCLE_READ,
    PERMISSIONS.INVITE_MANAGE,
    PERMISSIONS.USER_MANAGE,
    PERMISSIONS.TEMPLATE_MANAGE_GLOBAL,
    PERMISSIONS.VERSION_PUBLISH,
    PERMISSIONS.AUDIT_READ,
  ],
};

export const ROLE_LIMITS = {
  [ROLES.GUEST]: { maxActiveHabits: 8 },
  [ROLES.MEMBER]: { maxActiveHabits: 10 },
  [ROLES.FRIEND]: { maxActiveHabits: 30 },
  [ROLES.ADMIN]: { maxActiveHabits: 50 },
};

export const hasPermission = (role, permission) => {
  const list = ROLE_PERMISSIONS[role] || [];
  return list.includes(permission);
};

export const getRolePermissions = (role) => [...(ROLE_PERMISSIONS[role] || [])];

export const getRoleLimits = (role) => ROLE_LIMITS[role] || ROLE_LIMITS[ROLES.GUEST];

export const HABIT_ICON_OPTIONS = [
  { id: 'sun', label: '晨光' },
  { id: 'bike', label: '單車' },
  { id: 'book', label: '閱讀反省' },
  { id: 'droplets', label: '喝水' },
  { id: 'moon', label: '睡眠' },
  { id: 'heart', label: '健康伸展' },
  { id: 'dumbbell', label: '體能' },
  { id: 'coffee', label: '專注' },
  { id: 'target', label: '目標' },
  { id: 'sparkles', label: '微習慣' },
];

export const DEFAULT_HABITS = [
  {
    id: 'wake_up',
    title: '5:40 起床 + 見自然光',
    trigger: '鬧鐘響時下床拉開窗簾',
    fallback: '5:40～5:55 窗口內起床 + 喝杯水',
    xpStandard: 30,
    xpFallback: 15,
    icon: 'sun',
    sortOrder: 0,
    isActive: true,
  },
  {
    id: 'cycling',
    title: '上/下班騎單車 30 分鐘',
    trigger: '通勤預設選項',
    fallback: '飯後走 10 分鐘 或 原地深蹲 10 下',
    xpStandard: 40,
    xpFallback: 20,
    icon: 'bike',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'reflection',
    title: '睡前三行反省',
    trigger: '關燈前寫下三件事',
    fallback: '只寫一句今天做得還行的事',
    xpStandard: 30,
    xpFallback: 15,
    icon: 'book',
    sortOrder: 2,
    isActive: true,
  },
];

export const DEFAULT_REWARDS = [
  { id: 'r1', title: '手沖精品咖啡一杯', cost: 150, type: 'gift', desc: '獎勵自己穩定早起的晨間儀式' },
  { id: 'r2', title: '無罪惡感追劇 1 小時', cost: 200, type: 'gift', desc: '放鬆不內耗的充電時光' },
  { id: 'r3', title: '單車周邊小升級', cost: 600, type: 'gift', desc: '購買一直想換的車燈或水壺' },
];

export const DEFAULT_BADGES = [
  { id: 'b1', name: '晨光啟程者', desc: '累計完成 3 次打卡', reqCount: 3, icon: '🌅' },
  { id: 'b2', name: '不連斷守護者', desc: '累計獲得 150 XP', reqXp: 150, icon: '🛡️' },
  { id: 'b3', name: '飛輪推進器', desc: '等級達到 Lv.3', reqLevel: 3, icon: '⚙️' },
];

export const DEFAULT_TEMPLATES = [
  {
    id: 'tpl_classic_flywheel',
    name: '經典晨曦飛輪（預設三項）',
    description: '低成本、可反饋、不連斷兩天的核心早起＋通勤運動＋睡前反省組合',
    category: 'daily',
    isDefault: true,
    habits: DEFAULT_HABITS,
  },
  {
    id: 'tpl_focus_reading',
    name: '專注閱讀與靜心組',
    description: '適合想建立閱讀、喝水與數位排毒習慣的朋友',
    category: 'mindfulness',
    isDefault: false,
    habits: [
      {
        id: 'read_15m',
        title: '專注閱讀 15 分鐘',
        trigger: '晚餐後打開書本',
        fallback: '閱讀 2 頁或聽 5 分鐘有聲書',
        xpStandard: 30,
        xpFallback: 15,
        icon: 'book',
      },
      {
        id: 'hydrate_2000',
        title: '喝足 2000ml 溫水',
        trigger: '桌邊隨時放滿水壺',
        fallback: '上午下午各喝完 1 杯水',
        xpStandard: 25,
        xpFallback: 10,
        icon: 'droplets',
      },
      {
        id: 'screen_off',
        title: '睡前 30 分鐘遠離手機',
        trigger: '設定 22:30 勿擾模式',
        fallback: '睡前 10 分鐘不滑短影音',
        xpStandard: 35,
        xpFallback: 15,
        icon: 'moon',
      },
    ],
  },
  {
    id: 'tpl_fitness_starter',
    name: '輕量體能啟動組',
    description: '從零壓力伸展與步數開始建立運動慣性',
    category: 'fitness',
    isDefault: false,
    habits: [
      {
        id: 'stretch_10m',
        title: '晨間伸展 10 分鐘',
        trigger: '刷牙洗臉後展開瑜珈墊',
        fallback: '肩頸與背部伸展 2 分鐘',
        xpStandard: 30,
        xpFallback: 15,
        icon: 'heart',
      },
      {
        id: 'walk_8000',
        title: '每日步行 8,000 步',
        trigger: '午休與下班多走一站',
        fallback: '飯後散步 10 分鐘',
        xpStandard: 40,
        xpFallback: 20,
        icon: 'bike',
      },
      {
        id: 'core_training',
        title: '核心訓練 3 組',
        trigger: '洗澡前完成',
        fallback: '棒式撐體 30 秒 1 組',
        xpStandard: 35,
        xpFallback: 15,
        icon: 'dumbbell',
      },
    ],
  },
];
