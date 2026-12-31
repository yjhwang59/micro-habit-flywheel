import type {
  BadgeConditionType,
  BadgeItem,
  CheckinRecord,
  CheckinStatus,
  DailyLogEntry,
  DailyLogsMap,
  Habit,
  HabitIconName,
  HabitPeriod,
  MigratedAppStateV2,
  MissReason,
  RedemptionRecord,
  ReflectionEntry,
  RewardItem,
  UserMeta,
  VersionEntry,
} from '../types/habit';
import {
  BADGE_CONDITION_META,
  DEFAULT_BADGES_V2,
  DEFAULT_HABITS_V2,
  DEFAULT_REWARDS_V2,
  DEFAULT_USER_META_V2,
  DEFAULT_VERSIONS_V2,
} from '../data/templates';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_CHECKIN_STATUSES = new Set<string>(['standard', 'fallback', 'skipped', 'freeze_used']);
const VALID_PERIODS = new Set<string>(['morning', 'day', 'evening']);
const VALID_CONDITION_TYPES = new Set<string>([
  'total_checkins',
  'total_xp',
  'level',
  'streak_days',
  'standard_count',
]);

// ==========================================
// 時間格式正規化：確保統一為 HH:mm（含前導零，如 05:40）
// ==========================================
export const normalizeWakeTime = (raw: unknown, fallback = '05:40'): string => {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return fallback;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return fallback;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};

// 將字串中出現的單數字時間（如 "5:40"、"5:55"）正規化補上 0（"05:40"、"05:55"）
export const normalizeTimeInText = (text: string): string => {
  if (!text) return text;
  return text.replace(/(^|[^\d:])(\d):([0-5]\d)(?!\d)/g, '$10$2:$3');
};

const safeParseJson = <T>(raw: string | null, fallback: T): T => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

// ==========================================
// 習慣結構遷移（V1 -> V2）
// ==========================================
export const migrateHabitItem = (raw: Record<string, unknown>, index: number): Habit => {
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `habit_${index + 1}`;

  let defaultPeriod: HabitPeriod = 'day';
  let defaultLinked: 'reflection' | null = null;
  let defaultIcon: HabitIconName = 'sparkles';

  if (id === 'wake_up' || index === 0) {
    defaultPeriod = 'morning';
    defaultIcon = 'sun';
  } else if (id === 'cycling') {
    defaultPeriod = 'day';
    defaultIcon = 'bike';
  } else if (id === 'reflection') {
    defaultPeriod = 'evening';
    defaultLinked = 'reflection';
    defaultIcon = 'book';
  }

  const period: HabitPeriod =
    typeof raw.period === 'string' && VALID_PERIODS.has(raw.period)
      ? (raw.period as HabitPeriod)
      : defaultPeriod;

  const rawTitle = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '未命名微習慣';
  const title = normalizeTimeInText(rawTitle);

  const anchor =
    typeof raw.anchor === 'string' && raw.anchor.trim()
      ? normalizeTimeInText(raw.anchor.trim())
      : typeof raw.trigger === 'string' && raw.trigger.trim()
      ? normalizeTimeInText(raw.trigger.trim())
      : '固定時間或日常動作後立即啟動';

  const standardDesc =
    typeof raw.standardDesc === 'string' && raw.standardDesc.trim()
      ? normalizeTimeInText(raw.standardDesc.trim())
      : title;

  const fallbackDesc =
    typeof raw.fallbackDesc === 'string' && raw.fallbackDesc.trim()
      ? normalizeTimeInText(raw.fallbackDesc.trim())
      : typeof raw.fallback === 'string' && raw.fallback.trim()
      ? normalizeTimeInText(raw.fallback.trim())
      : '做最小可行的 1 分鐘版本';

  const standardXp = Math.max(0, Number(raw.standardXp ?? raw.xpStandard ?? 30) || 0);
  const fallbackXp = Math.max(0, Number(raw.fallbackXp ?? raw.xpFallback ?? 15) || 0);

  const linkedModule: 'reflection' | null =
    raw.linkedModule === 'reflection' || id === 'reflection' ? 'reflection' : defaultLinked;

  const isActive = typeof raw.isActive === 'boolean' ? raw.isActive : true;
  const archivedAt = typeof raw.archivedAt === 'string' ? raw.archivedAt : null;
  const order = typeof raw.order === 'number' && !Number.isNaN(raw.order) ? raw.order : index;

  const icon: HabitIconName =
    raw.icon === 'sun' || raw.icon === 'bike' || raw.icon === 'book' || raw.icon === 'sparkles'
      ? raw.icon
      : linkedModule === 'reflection'
      ? 'book'
      : period === 'morning'
      ? 'sun'
      : period === 'day'
      ? 'bike'
      : defaultIcon;

  return {
    id,
    title,
    anchor,
    period,
    standardDesc,
    fallbackDesc,
    standardXp,
    fallbackXp,
    linkedModule,
    isActive,
    archivedAt,
    order,
    icon,
  };
};

export const migrateHabitsArray = (rawHabits: unknown): Habit[] => {
  if (!Array.isArray(rawHabits) || rawHabits.length === 0) {
    return DEFAULT_HABITS_V2.map((h) => ({ ...h }));
  }
  return rawHabits
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => migrateHabitItem(item, idx))
    .sort((a, b) => a.order - b.order);
};

// ==========================================
// 贈品與兌換紀錄遷移（V1 -> V2）
// ==========================================
export const migrateRewardsArray = (rawRewards: unknown): RewardItem[] => {
  if (!Array.isArray(rawRewards)) {
    return DEFAULT_REWARDS_V2.map((r) => ({ ...r }));
  }
  return rawRewards
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((raw, idx) => ({
      id: typeof raw.id === 'string' && raw.id ? raw.id : `reward_${idx + 1}`,
      name:
        typeof raw.name === 'string' && raw.name.trim()
          ? raw.name.trim()
          : typeof raw.title === 'string' && raw.title.trim()
          ? raw.title.trim()
          : '自訂獎勵',
      description:
        typeof raw.description === 'string'
          ? raw.description
          : typeof raw.desc === 'string'
          ? raw.desc
          : '自訂獎勵項目',
      costXp: Math.max(10, Number(raw.costXp ?? raw.cost ?? 100) || 100),
      isActive: typeof raw.isActive === 'boolean' ? raw.isActive : true,
    }));
};

export const migrateRedemptionsArray = (rawRedemptions: unknown): RedemptionRecord[] => {
  if (!Array.isArray(rawRedemptions)) return [];
  return rawRedemptions
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((raw, idx) => {
      const dateStr = typeof raw.date === 'string' && DATE_KEY_RE.test(raw.date) ? raw.date : null;
      const redeemedAt =
        typeof raw.redeemedAt === 'string' && raw.redeemedAt
          ? raw.redeemedAt
          : dateStr
          ? `${dateStr}T12:00:00.000Z`
          : new Date().toISOString();

      return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : `redeem_${idx + 1}`,
        rewardId: typeof raw.rewardId === 'string' ? raw.rewardId : '',
        rewardNameSnapshot:
          typeof raw.rewardNameSnapshot === 'string' && raw.rewardNameSnapshot.trim()
            ? raw.rewardNameSnapshot.trim()
            : typeof raw.title === 'string' && raw.title.trim()
            ? raw.title.trim()
            : '已兌換贈品',
        costXp: Math.max(0, Number(raw.costXp ?? raw.cost ?? 0) || 0),
        redeemedAt,
        claimed: typeof raw.claimed === 'boolean' ? raw.claimed : false,
      };
    })
    .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt));
};

// ==========================================
// 獎章結構遷移（V1 -> V2）
// ==========================================
export const migrateBadgesArray = (rawBadges: unknown): BadgeItem[] => {
  if (!Array.isArray(rawBadges)) {
    return DEFAULT_BADGES_V2.map((b) => ({ ...b }));
  }
  return rawBadges
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((raw, idx) => {
      let conditionType: BadgeConditionType = 'total_xp';
      let threshold = 150;

      if (typeof raw.conditionType === 'string' && VALID_CONDITION_TYPES.has(raw.conditionType)) {
        conditionType = raw.conditionType as BadgeConditionType;
        threshold = Math.max(1, Number(raw.threshold ?? 1) || 1);
      } else if (raw.reqCount !== undefined || raw.id === 'b1') {
        conditionType = 'total_checkins';
        threshold = Math.max(1, Number(raw.reqCount ?? 3) || 3);
      } else if (raw.reqLevel !== undefined || raw.id === 'b3') {
        conditionType = 'level';
        threshold = Math.max(1, Number(raw.reqLevel ?? 3) || 3);
      } else if (raw.reqXp !== undefined || raw.id === 'b2') {
        conditionType = 'total_xp';
        threshold = Math.max(1, Number(raw.reqXp ?? 150) || 150);
      }

      const emoji =
        typeof raw.emoji === 'string' && raw.emoji.trim()
          ? raw.emoji.trim()
          : typeof raw.icon === 'string' && raw.icon.trim()
          ? raw.icon.trim()
          : '🏅';

      const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `自訂獎章 ${idx + 1}`;
      const description =
        typeof raw.description === 'string' && raw.description.trim()
          ? raw.description.trim()
          : typeof raw.desc === 'string' && raw.desc.trim()
          ? raw.desc.trim()
          : BADGE_CONDITION_META[conditionType].formatDesc(threshold);

      return {
        id: typeof raw.id === 'string' && raw.id ? raw.id : `badge_${idx + 1}`,
        emoji,
        name,
        conditionType,
        threshold,
        description,
      };
    });
};

// ==========================================
// 打卡紀錄與睡前反省遷移（V1 logs <-> V2 CheckinRecord[] / ReflectionEntry[]）
// ==========================================
export const computeHabitXpForStatus = (habit: Habit | undefined, status: CheckinStatus | 'none'): number => {
  if (!habit) return 0;
  if (status === 'standard') return Number(habit.standardXp) || 0;
  if (status === 'fallback') return Number(habit.fallbackXp) || 0;
  return 0;
};

export const migrateLogsAndExtractRecords = (
  rawLogs: unknown,
  habits: Habit[],
  rawCheckins?: unknown,
  rawReflections?: unknown
): {
  logs: DailyLogsMap;
  checkins: CheckinRecord[];
  reflections: ReflectionEntry[];
} => {
  const habitMap = new Map<string, Habit>(habits.map((h) => [h.id, h]));
  const logs: DailyLogsMap = {};

  // 1. 先從既有 mhf_logs (YYYY-MM-DD map) 讀取
  if (rawLogs && typeof rawLogs === 'object' && !Array.isArray(rawLogs)) {
    Object.entries(rawLogs as Record<string, unknown>).forEach(([dateKey, rawEntry]) => {
      if (!DATE_KEY_RE.test(dateKey) || !rawEntry || typeof rawEntry !== 'object') return;
      const entryObj = rawEntry as Record<string, unknown>;
      const rawStatuses =
        entryObj.statuses && typeof entryObj.statuses === 'object' && !Array.isArray(entryObj.statuses)
          ? (entryObj.statuses as Record<string, unknown>)
          : {};
      const rawRecords =
        entryObj.records && typeof entryObj.records === 'object' && !Array.isArray(entryObj.records)
          ? (entryObj.records as Record<string, Record<string, unknown>>)
          : {};
      const rawRef =
        entryObj.reflection && typeof entryObj.reflection === 'object' && !Array.isArray(entryObj.reflection)
          ? (entryObj.reflection as Record<string, unknown>)
          : {};

      const updatedAt =
        typeof entryObj.updatedAt === 'string'
          ? entryObj.updatedAt
          : typeof entryObj.archivedAt === 'string'
          ? entryObj.archivedAt
          : `${dateKey}T12:00:00.000Z`;
      const archivedAt = typeof entryObj.archivedAt === 'string' ? entryObj.archivedAt : null;
      const syncedAt = typeof entryObj.syncedAt === 'string' ? entryObj.syncedAt : null;

      const statuses: Record<string, CheckinStatus | 'none'> = {};
      const records: Record<string, CheckinRecord> = {};

      Object.entries(rawStatuses).forEach(([habitId, st]) => {
        if (typeof st === 'string' && VALID_CHECKIN_STATUSES.has(st)) {
          const validSt = st as CheckinStatus;
          statuses[habitId] = validSt;
          const existingRec = rawRecords[habitId];
          const habit = habitMap.get(habitId);
          records[habitId] = {
            date: dateKey,
            habitId,
            status: validSt,
            xpEarned:
              typeof existingRec?.xpEarned === 'number'
                ? existingRec.xpEarned
                : computeHabitXpForStatus(habit, validSt),
            ...(typeof existingRec?.missReason === 'string'
              ? { missReason: existingRec.missReason as MissReason }
              : {}),
            ...(typeof existingRec?.note === 'string' ? { note: existingRec.note } : {}),
            completedAt:
              typeof existingRec?.completedAt === 'string' ? existingRec.completedAt : updatedAt,
          };
        }
      });

      const line1 =
        typeof rawRef.touched === 'string' && rawRef.touched
          ? rawRef.touched
          : typeof rawRef.line1 === 'string'
          ? rawRef.line1
          : '';
      const line2 =
        typeof rawRef.wentWell === 'string' && rawRef.wentWell
          ? rawRef.wentWell
          : typeof rawRef.line2 === 'string'
          ? rawRef.line2
          : '';
      const line3 =
        typeof rawRef.tomorrowOneThing === 'string' && rawRef.tomorrowOneThing
          ? rawRef.tomorrowOneThing
          : typeof rawRef.line3 === 'string'
          ? rawRef.line3
          : '';

      const hasAnyData =
        Object.keys(statuses).length > 0 ||
        Boolean(line1.trim() || line2.trim() || line3.trim()) ||
        Boolean(archivedAt);

      if (hasAnyData) {
        logs[dateKey] = {
          statuses,
          records,
          reflection: {
            line1,
            line2,
            line3,
            touched: line1,
            wentWell: line2,
            tomorrowOneThing: line3,
            updatedAt: typeof rawRef.updatedAt === 'string' ? rawRef.updatedAt : updatedAt,
          },
          updatedAt: typeof entryObj.updatedAt === 'string' ? entryObj.updatedAt : null,
          archivedAt,
          syncedAt,
        };
      }
    });
  }

  // 2. 若額外傳入獨立 CheckinRecord[]（如 V2 JSON 備份），補入 logs
  if (Array.isArray(rawCheckins)) {
    rawCheckins.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const rec = item as Record<string, unknown>;
      const dateKey = typeof rec.date === 'string' ? rec.date : '';
      const habitId = typeof rec.habitId === 'string' ? rec.habitId : '';
      const status = typeof rec.status === 'string' && VALID_CHECKIN_STATUSES.has(rec.status)
        ? (rec.status as CheckinStatus)
        : null;
      if (!DATE_KEY_RE.test(dateKey) || !habitId || !status) return;

      const completedAt =
        typeof rec.completedAt === 'string' ? rec.completedAt : `${dateKey}T12:00:00.000Z`;
      const existingDay: DailyLogEntry = logs[dateKey] || {
        statuses: {},
        records: {},
        reflection: { line1: '', line2: '', line3: '', touched: '', wentWell: '', tomorrowOneThing: '' },
        updatedAt: completedAt,
        archivedAt: null,
        syncedAt: null,
      };

      if (!existingDay.statuses[habitId]) {
        const habit = habitMap.get(habitId);
        existingDay.statuses[habitId] = status;
        existingDay.records = existingDay.records || {};
        existingDay.records[habitId] = {
          date: dateKey,
          habitId,
          status,
          xpEarned:
            typeof rec.xpEarned === 'number' ? rec.xpEarned : computeHabitXpForStatus(habit, status),
          ...(typeof rec.missReason === 'string' ? { missReason: rec.missReason as MissReason } : {}),
          ...(typeof rec.note === 'string' ? { note: rec.note } : {}),
          completedAt,
        };
        logs[dateKey] = existingDay;
      }
    });
  }

  // 3. 若額外傳入獨立 ReflectionEntry[]，補入 logs
  if (Array.isArray(rawReflections)) {
    rawReflections.forEach((item) => {
      if (!item || typeof item !== 'object') return;
      const ref = item as Record<string, unknown>;
      const dateKey = typeof ref.date === 'string' ? ref.date : '';
      if (!DATE_KEY_RE.test(dateKey)) return;
      const touched = typeof ref.touched === 'string' ? ref.touched : '';
      const wentWell = typeof ref.wentWell === 'string' ? ref.wentWell : '';
      const tomorrowOneThing = typeof ref.tomorrowOneThing === 'string' ? ref.tomorrowOneThing : '';
      if (!touched.trim() && !wentWell.trim() && !tomorrowOneThing.trim()) return;

      const updatedAt = typeof ref.updatedAt === 'string' ? ref.updatedAt : `${dateKey}T22:00:00.000Z`;
      const existingDay: DailyLogEntry = logs[dateKey] || {
        statuses: {},
        records: {},
        reflection: { line1: '', line2: '', line3: '' },
        updatedAt,
        archivedAt: null,
        syncedAt: null,
      };

      if (
        !existingDay.reflection.line1 &&
        !existingDay.reflection.line2 &&
        !existingDay.reflection.line3
      ) {
        existingDay.reflection = {
          line1: touched,
          line2: wentWell,
          line3: tomorrowOneThing,
          touched,
          wentWell,
          tomorrowOneThing,
          updatedAt,
        };
        logs[dateKey] = existingDay;
      }
    });
  }

  // 4. 由正規化 logs 衍生標準 CheckinRecord[] 與 ReflectionEntry[]
  const { checkins, reflections } = deriveRecordsFromLogs(logs, habits);
  return { logs, checkins, reflections };
};

export const deriveRecordsFromLogs = (
  logs: DailyLogsMap,
  habits: Habit[]
): { checkins: CheckinRecord[]; reflections: ReflectionEntry[] } => {
  const habitMap = new Map<string, Habit>(habits.map((h) => [h.id, h]));
  const checkins: CheckinRecord[] = [];
  const reflections: ReflectionEntry[] = [];

  Object.keys(logs)
    .filter((k) => DATE_KEY_RE.test(k))
    .sort((a, b) => b.localeCompare(a))
    .forEach((dateKey) => {
      const day = logs[dateKey];
      if (!day) return;

      Object.entries(day.statuses || {}).forEach(([habitId, st]) => {
        if (!VALID_CHECKIN_STATUSES.has(st)) return;
        const validSt = st as CheckinStatus;
        const savedRec = day.records?.[habitId];
        const habit = habitMap.get(habitId);
        checkins.push({
          date: dateKey,
          habitId,
          status: validSt,
          xpEarned:
            typeof savedRec?.xpEarned === 'number'
              ? savedRec.xpEarned
              : computeHabitXpForStatus(habit, validSt),
          ...(savedRec?.missReason ? { missReason: savedRec.missReason } : {}),
          ...(savedRec?.note ? { note: savedRec.note } : {}),
          completedAt:
            savedRec?.completedAt || day.updatedAt || day.archivedAt || `${dateKey}T12:00:00.000Z`,
        });
      });

      const r = day.reflection;
      if (r && (r.line1?.trim() || r.line2?.trim() || r.line3?.trim())) {
        reflections.push({
          date: dateKey,
          touched: r.line1 || r.touched || '',
          wentWell: r.line2 || r.wentWell || '',
          tomorrowOneThing: r.line3 || r.tomorrowOneThing || '',
          updatedAt: r.updatedAt || day.updatedAt || day.archivedAt || `${dateKey}T22:00:00.000Z`,
        });
      }
    });

  return { checkins, reflections };
};

export const migrateVersionsArray = (rawVersions: unknown): VersionEntry[] => {
  if (!Array.isArray(rawVersions) || rawVersions.length === 0) {
    return DEFAULT_VERSIONS_V2.map((v) => ({ ...v }));
  }
  const list: VersionEntry[] = rawVersions
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((v, idx) => ({
      id: typeof v.id === 'string' && v.id ? v.id : `v-${idx}`,
      version: typeof v.version === 'string' ? v.version : 'v2.0.0',
      type: v.type === 'Major' || v.type === 'Minor' || v.type === 'Patch' ? v.type : 'Patch',
      note: typeof v.note === 'string' ? normalizeTimeInText(v.note) : '',
      date: typeof v.date === 'string' ? v.date : '2027-01-01',
      ...(typeof v.createdAt === 'number' ? { createdAt: v.createdAt } : {}),
    }));

  // 若既有本機版本列表尚未包含最新預設主版本（如 v2.0.0），自動補入時間軸頂端並完整保留舊紀錄
  const latestDefault = DEFAULT_VERSIONS_V2[0];
  if (latestDefault && !list.some((item) => item.version === latestDefault.version)) {
    return [{ ...latestDefault }, ...list];
  }
  return list;
};

export const migrateUserMeta = (
  rawMeta: unknown,
  legacyWakeTarget: unknown,
  hasExistingUserData: boolean
): UserMeta => {
  const obj =
    rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
      ? (rawMeta as Record<string, unknown>)
      : {};

  const wakeSource = typeof obj.wakeTargetTime === 'string' ? obj.wakeTargetTime : legacyWakeTarget;
  const wakeTargetTime = normalizeWakeTime(wakeSource, DEFAULT_USER_META_V2.wakeTargetTime);

  const onboardingCompleted =
    typeof obj.onboardingCompleted === 'boolean'
      ? obj.onboardingCompleted
      : hasExistingUserData
      ? true
      : false;

  const freezesRemaining =
    typeof obj.freezesRemaining === 'number' && !Number.isNaN(obj.freezesRemaining)
      ? Math.max(0, Math.floor(obj.freezesRemaining))
      : 2;

  return {
    schemaVersion: 2,
    onboardingCompleted,
    freezesRemaining,
    pauseUntil: typeof obj.pauseUntil === 'string' ? obj.pauseUntil : null,
    pausedDates: Array.isArray(obj.pausedDates)
      ? obj.pausedDates.filter((d): d is string => typeof d === 'string' && DATE_KEY_RE.test(d))
      : [],
    shieldDismissedDate:
      typeof obj.shieldDismissedDate === 'string' ? obj.shieldDismissedDate : null,
    streakRule: 'never_miss_twice',
    celebrationSoundEnabled:
      typeof obj.celebrationSoundEnabled === 'boolean' ? obj.celebrationSoundEnabled : false,
    autoCheckReflection:
      typeof obj.autoCheckReflection === 'boolean' ? obj.autoCheckReflection : true,
    wakeTargetTime,
  };
};

// ==========================================
// 主遷移函式：migrateV1ToV2()
// 安全無損升級本機 localStorage，並保留原始快照備份
// ==========================================
export function migrateV1ToV2(): MigratedAppStateV2 {
  try {
    const rawMetaStr = localStorage.getItem('mhf_meta');
    const rawHabitsStr = localStorage.getItem('mhf_habits');
    const rawLogsStr = localStorage.getItem('mhf_logs');
    const rawRewardsStr = localStorage.getItem('mhf_rewards');
    const rawBadgesStr = localStorage.getItem('mhf_badges');
    const rawRedemptionsStr = localStorage.getItem('mhf_redemptions');
    const rawVersionsStr = localStorage.getItem('mhf_versions');
    const rawWakeStr = localStorage.getItem('mhf_wake_target');
    const rawCheckinsStr = localStorage.getItem('mhf_checkins');
    const rawReflectionsStr = localStorage.getItem('mhf_reflections');

    const rawMeta = safeParseJson<Record<string, unknown> | null>(rawMetaStr, null);
    const currentSchema = Number(rawMeta?.schemaVersion || 0);

    const hasLegacyData = Boolean(
      rawHabitsStr ||
        rawLogsStr ||
        rawRewardsStr ||
        rawBadgesStr ||
        rawRedemptionsStr ||
        rawWakeStr
    );

    const needsMigration = currentSchema < 2;

    // 若首次從 V1 升級至 V2，先將原始 V1 字串快照留存於 mhf_v1_snapshot（絕不覆蓋既有備份）
    if (needsMigration && hasLegacyData && !localStorage.getItem('mhf_v1_snapshot')) {
      try {
        localStorage.setItem(
          'mhf_v1_snapshot',
          JSON.stringify({
            snapshotAt: new Date().toISOString(),
            mhf_habits: rawHabitsStr,
            mhf_logs: rawLogsStr,
            mhf_rewards: rawRewardsStr,
            mhf_badges: rawBadgesStr,
            mhf_redemptions: rawRedemptionsStr,
            mhf_versions: rawVersionsStr,
            mhf_wake_target: rawWakeStr,
          })
        );
      } catch {
        // 若儲存空間不足，略過額外快照，不阻斷主遷移流程
      }
    }

    const legacyWake = safeParseJson<unknown>(rawWakeStr, '05:40');
    const userMeta = migrateUserMeta(rawMeta, legacyWake, hasLegacyData);
    const habits = migrateHabitsArray(safeParseJson<unknown>(rawHabitsStr, null));
    const rewards = migrateRewardsArray(safeParseJson<unknown>(rawRewardsStr, null));
    const badges = migrateBadgesArray(safeParseJson<unknown>(rawBadgesStr, null));
    const redemptions = migrateRedemptionsArray(safeParseJson<unknown>(rawRedemptionsStr, null));
    const versions = migrateVersionsArray(safeParseJson<unknown>(rawVersionsStr, null));

    const { logs, checkins, reflections } = migrateLogsAndExtractRecords(
      safeParseJson<unknown>(rawLogsStr, null),
      habits,
      safeParseJson<unknown>(rawCheckinsStr, null),
      safeParseJson<unknown>(rawReflectionsStr, null)
    );

    // 若為升級或尚未寫入 V2 schema，將正規化後的 V2 結構回寫至 localStorage
    if (needsMigration) {
      try {
        localStorage.setItem('mhf_meta', JSON.stringify(userMeta));
        localStorage.setItem('mhf_wake_target', JSON.stringify(userMeta.wakeTargetTime));
        localStorage.setItem('mhf_habits', JSON.stringify(habits));
        localStorage.setItem('mhf_logs', JSON.stringify(logs));
        localStorage.setItem('mhf_checkins', JSON.stringify(checkins));
        localStorage.setItem('mhf_reflections', JSON.stringify(reflections));
        localStorage.setItem('mhf_rewards', JSON.stringify(rewards));
        localStorage.setItem('mhf_badges', JSON.stringify(badges));
        localStorage.setItem('mhf_redemptions', JSON.stringify(redemptions));
        localStorage.setItem('mhf_versions', JSON.stringify(versions));
      } catch {
        // 交由 App 層 storageError 提示處理
      }
    }

    return {
      userMeta,
      habits,
      logs,
      checkins,
      reflections,
      rewards,
      badges,
      redemptions,
      versions,
      migratedFromV1: needsMigration && hasLegacyData,
    };
  } catch {
    // 終極防呆：任何異常皆不崩潰
    return {
      userMeta: { ...DEFAULT_USER_META_V2 },
      habits: DEFAULT_HABITS_V2.map((h) => ({ ...h })),
      logs: {},
      checkins: [],
      reflections: [],
      rewards: DEFAULT_REWARDS_V2.map((r) => ({ ...r })),
      badges: DEFAULT_BADGES_V2.map((b) => ({ ...b })),
      redemptions: [],
      versions: DEFAULT_VERSIONS_V2.map((v) => ({ ...v })),
      migratedFromV1: false,
    };
  }
}
