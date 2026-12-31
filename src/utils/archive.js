// ==========================================
// 每日打卡紀錄存檔、JSON 備份匯出／還原與 CSV 匯出工具（V2 相容 V1）
// ==========================================
import {
  deriveRecordsFromLogs,
  migrateBadgesArray,
  migrateHabitsArray,
  migrateLogsAndExtractRecords,
  migrateRedemptionsArray,
  migrateRewardsArray,
  migrateUserMeta,
  migrateVersionsArray,
  normalizeWakeTime,
} from './migration';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const VALID_STATUSES = new Set(['standard', 'fallback', 'skipped', 'freeze_used']);

export const BACKUP_SCHEMA_VERSION = 2;

export const dateToStr = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const todayStr = () => dateToStr(new Date());

export const parseDateStr = (str) => {
  if (!DATE_KEY_RE.test(str || '')) return new Date();
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
};

export const offsetDateStr = (days, baseDateStr = null) => {
  const d = baseDateStr ? parseDateStr(baseDateStr) : new Date();
  d.setDate(d.getDate() + days);
  return dateToStr(d);
};

export const formatWeekday = (dateStr) => {
  if (!DATE_KEY_RE.test(dateStr || '')) return '';
  return WEEKDAYS_ZH[parseDateStr(dateStr).getDay()] || '';
};

export const formatClockTime = (dateObj = new Date()) => {
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  const ss = String(dateObj.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
};

export const formatSaveTime = (isoStr) => {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const datePart = dateToStr(d);
  if (datePart === todayStr()) {
    return `${hh}:${mm}:${ss}`;
  }
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${m}/${day} ${hh}:${mm}`;
};

export const formatRedeemDate = (isoOrDateStr) => {
  if (!isoOrDateStr) return '';
  if (DATE_KEY_RE.test(isoOrDateStr)) return isoOrDateStr;
  const d = new Date(isoOrDateStr);
  if (Number.isNaN(d.getTime())) return String(isoOrDateStr);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dateToStr(d)} ${hh}:${mm}`;
};

// 安全讀寫 localStorage
export const loadState = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

export const saveState = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err?.name === 'QuotaExceededError'
          ? '瀏覽器儲存空間已滿，建議先匯出 JSON 備份'
          : '無法寫入本機儲存空間',
    };
  }
};

export const EMPTY_REFLECTION = {
  line1: '',
  line2: '',
  line3: '',
  touched: '',
  wentWell: '',
  tomorrowOneThing: '',
};

export const normalizeLogEntry = (raw) => {
  const rawStatuses =
    raw && typeof raw.statuses === 'object' && raw.statuses !== null && !Array.isArray(raw.statuses)
      ? raw.statuses
      : {};
  const statuses = {};
  Object.entries(rawStatuses).forEach(([k, v]) => {
    if (VALID_STATUSES.has(v)) {
      statuses[k] = v;
    }
  });

  const records =
    raw && typeof raw.records === 'object' && raw.records !== null && !Array.isArray(raw.records)
      ? { ...raw.records }
      : {};

  const ref =
    raw && typeof raw.reflection === 'object' && raw.reflection !== null && !Array.isArray(raw.reflection)
      ? raw.reflection
      : {};

  const line1 =
    typeof ref.line1 === 'string'
      ? ref.line1
      : typeof ref.touched === 'string'
      ? ref.touched
      : '';
  const line2 =
    typeof ref.line2 === 'string'
      ? ref.line2
      : typeof ref.wentWell === 'string'
      ? ref.wentWell
      : '';
  const line3 =
    typeof ref.line3 === 'string'
      ? ref.line3
      : typeof ref.tomorrowOneThing === 'string'
      ? ref.tomorrowOneThing
      : '';

  return {
    statuses,
    records,
    reflection: {
      line1,
      line2,
      line3,
      touched: line1,
      wentWell: line2,
      tomorrowOneThing: line3,
      updatedAt: typeof ref.updatedAt === 'string' ? ref.updatedAt : null,
    },
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : null,
    archivedAt: typeof raw?.archivedAt === 'string' ? raw.archivedAt : null,
    syncedAt: typeof raw?.syncedAt === 'string' ? raw.syncedAt : null,
  };
};

export const countReflectionLines = (reflection) => {
  if (!reflection) return 0;
  let count = 0;
  if ((reflection.line1 || reflection.touched || '').trim()) count += 1;
  if ((reflection.line2 || reflection.wentWell || '').trim()) count += 1;
  if ((reflection.line3 || reflection.tomorrowOneThing || '').trim()) count += 1;
  return count;
};

export const hasReflectionText = (dayLog) => countReflectionLines(dayLog?.reflection) > 0;

export const hasLogContent = (dayLog) => {
  if (!dayLog) return false;
  const statuses = dayLog.statuses || {};
  const hasChecked = Object.values(statuses).some((s) => VALID_STATUSES.has(s));
  return hasChecked || hasReflectionText(dayLog) || Boolean(dayLog.archivedAt);
};

export const isDayDirty = (dayLog) => {
  if (!hasLogContent(dayLog)) return false;
  if (!dayLog.archivedAt) return true;
  if (!dayLog.updatedAt) return false;
  return dayLog.updatedAt > dayLog.archivedAt;
};

export const getHabitStandardXp = (h) => Number(h?.standardXp ?? h?.xpStandard ?? 0) || 0;
export const getHabitFallbackXp = (h) => Number(h?.fallbackXp ?? h?.xpFallback ?? 0) || 0;

export const computeDayXp = (dayLog, habits) => {
  const statuses = dayLog?.statuses || {};
  return (habits || []).reduce((sum, h) => {
    if (statuses[h.id] === 'standard') return sum + getHabitStandardXp(h);
    if (statuses[h.id] === 'fallback') return sum + getHabitFallbackXp(h);
    return sum;
  }, 0);
};

// 下載檔案工具
const triggerDownload = (content, filename, mimeType) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

// 建立完整 V2 JSON 備份結構（SPEC P0-5：micro-habit-backup-YYYY-MM-DD.json）
export const buildBackupPayload = ({
  userMeta,
  logs,
  habits,
  rewards,
  badges,
  redemptions,
  versions,
  wakeTarget,
  version,
}) => {
  const cleanedLogs = {};
  Object.entries(logs || {}).forEach(([dateKey, entry]) => {
    if (DATE_KEY_RE.test(dateKey) && hasLogContent(entry)) {
      cleanedLogs[dateKey] = normalizeLogEntry(entry);
    }
  });

  const normalizedWake = normalizeWakeTime(userMeta?.wakeTargetTime || wakeTarget, '05:40');
  const { checkins, reflections } = deriveRecordsFromLogs(cleanedLogs, habits || []);

  const metaToSave = migrateUserMeta(userMeta, normalizedWake, true);

  return {
    app: 'micro-habit-flywheel',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    version: version || 'v2.0.0',
    exportedAt: new Date().toISOString(),
    data: {
      userMeta: metaToSave,
      habits: habits || [],
      logs: cleanedLogs,
      checkins,
      reflections,
      rewards: rewards || [],
      badges: badges || [],
      redemptions: redemptions || [],
      versions: versions || [],
      wakeTarget: normalizedWake,
    },
  };
};

export const exportBackupJson = (state) => {
  const payload = buildBackupPayload(state);
  const filename = `micro-habit-backup-${todayStr()}.json`;
  triggerDownload(JSON.stringify(payload, null, 2), filename, 'application/json;charset=utf-8');
  return {
    filename,
    dayCount: Object.keys(payload.data.logs).length,
    redemptionCount: payload.data.redemptions.length,
  };
};

const escapeCsvCell = (value) => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const statusToLabel = (status) => {
  if (status === 'standard') return '標準版';
  if (status === 'fallback') return '降級版';
  if (status === 'skipped') return '合理跳過';
  if (status === 'freeze_used') return '飛輪護盾';
  return '未完成';
};

export const exportLogsCsv = (logs, habits) => {
  const dateKeys = Object.keys(logs || {})
    .filter((k) => DATE_KEY_RE.test(k) && hasLogContent(logs[k]))
    .sort((a, b) => b.localeCompare(a));

  const habitCols = Array.isArray(habits) ? habits : [];

  const headers = [
    '日期',
    '星期',
    ...habitCols.map((h) => (h.isActive === false ? `${h.title}(已封存)` : h.title)),
    '當日XP',
    '1.今天讓我心裡動一下的事',
    '2.做得還行的事',
    '3.明天最想做成的一件小事',
    '存檔狀態',
    '存檔時間',
  ];

  const rows = dateKeys.map((dateKey) => {
    const entry = normalizeLogEntry(logs[dateKey]);
    const dayXp = computeDayXp(entry, habitCols);
    const archiveStatus = entry.archivedAt
      ? isDayDirty(entry)
        ? '已存檔(有未存變更)'
        : '已存檔'
      : '自動暫存';

    return [
      dateKey,
      formatWeekday(dateKey),
      ...habitCols.map((h) => statusToLabel(entry.statuses[h.id])),
      dayXp,
      entry.reflection.line1,
      entry.reflection.line2,
      entry.reflection.line3,
      archiveStatus,
      entry.archivedAt ? formatSaveTime(entry.archivedAt) : '',
    ];
  });

  const csvContent =
    '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const filename = `micro-habit-logs-${todayStr()}.csv`;
  triggerDownload(csvContent, filename, 'text/csv;charset=utf-8');
  return { filename, dayCount: dateKeys.length };
};

// 解析並驗證備份 JSON（自動將 V1 / V1.4 / V2 格式遷移正規化至 V2，絕不破壞現有資料）
export const parseBackupJson = (jsonText) => {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 語法無效，請確認選擇正確的備份檔案。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '備份檔案內容結構不正確（需為 JSON 物件）。' };
  }

  // 判斷是標準封裝備份 { app?, schemaVersion?, data: {...} } 或純日期 logs map
  const hasWrappedData = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data);
  const dataNode = hasWrappedData ? parsed.data : parsed;

  const hasKnownBackupKeys =
    hasWrappedData ||
    parsed.app === 'micro-habit-flywheel' ||
    'logs' in dataNode ||
    'checkins' in dataNode ||
    'habits' in dataNode ||
    Object.keys(dataNode).some((k) => DATE_KEY_RE.test(k));

  if (!hasKnownBackupKeys) {
    return {
      ok: false,
      error: '此 JSON 檔案不包含微習慣飛輪的備份欄位（缺少 data / logs / habits），已取消匯入以保護現有資料。',
    };
  }

  const rawHabits = Array.isArray(dataNode.habits) && dataNode.habits.length > 0 ? dataNode.habits : null;
  const migratedHabits = rawHabits ? migrateHabitsArray(rawHabits) : null;
  const habitsForLogCalc = migratedHabits || migrateHabitsArray(null);

  const rawLogsSource =
    dataNode.logs && typeof dataNode.logs === 'object' && !Array.isArray(dataNode.logs)
      ? dataNode.logs
      : !hasWrappedData
      ? dataNode
      : {};

  const { logs: normalizedLogs, checkins, reflections } = migrateLogsAndExtractRecords(
    rawLogsSource,
    habitsForLogCalc,
    dataNode.checkins,
    dataNode.reflections
  );

  const dayCount = Object.keys(normalizedLogs).length;

  // 若為純日期 map 但完全沒有有效日期，視為格式不符
  if (!hasWrappedData && dayCount === 0 && !rawHabits) {
    return { ok: false, error: '檔案中找不到任何有效的打卡紀錄或設定資料。' };
  }

  const extras = hasWrappedData
    ? {
        userMeta:
          dataNode.userMeta || dataNode.wakeTarget
            ? migrateUserMeta(dataNode.userMeta, dataNode.wakeTarget, true)
            : null,
        habits: migratedHabits,
        rewards: Array.isArray(dataNode.rewards) ? migrateRewardsArray(dataNode.rewards) : null,
        badges: Array.isArray(dataNode.badges) ? migrateBadgesArray(dataNode.badges) : null,
        redemptions: Array.isArray(dataNode.redemptions)
          ? migrateRedemptionsArray(dataNode.redemptions)
          : null,
        versions:
          Array.isArray(dataNode.versions) && dataNode.versions.length > 0
            ? migrateVersionsArray(dataNode.versions)
            : null,
        wakeTarget:
          typeof dataNode.userMeta?.wakeTargetTime === 'string' || typeof dataNode.wakeTarget === 'string'
            ? normalizeWakeTime(dataNode.userMeta?.wakeTargetTime || dataNode.wakeTarget, '05:40')
            : null,
      }
    : null;

  return {
    ok: true,
    schemaVersion: Number(parsed.schemaVersion || 1),
    logs: normalizedLogs,
    checkins,
    reflections,
    extras,
    dayCount,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
  };
};

const getEntryTimestamp = (entry) => entry?.updatedAt || entry?.archivedAt || '';

export const mergeLogs = (existingLogs, incomingLogs, mode = 'merge') => {
  if (mode === 'replace') {
    const replaced = {};
    Object.entries(incomingLogs || {}).forEach(([k, v]) => {
      if (DATE_KEY_RE.test(k)) replaced[k] = normalizeLogEntry(v);
    });
    return replaced;
  }

  const result = {};
  Object.entries(existingLogs || {}).forEach(([k, v]) => {
    if (DATE_KEY_RE.test(k)) result[k] = normalizeLogEntry(v);
  });

  Object.entries(incomingLogs || {}).forEach(([k, v]) => {
    if (!DATE_KEY_RE.test(k)) return;
    const incoming = normalizeLogEntry(v);
    const existing = result[k];
    if (!existing) {
      result[k] = incoming;
      return;
    }

    const existingTs = getEntryTimestamp(existing);
    const incomingTs = getEntryTimestamp(incoming);
    if (incomingTs > existingTs) {
      result[k] = incoming;
    } else if (incomingTs === existingTs) {
      const l1 = incoming.reflection.line1 || existing.reflection.line1;
      const l2 = incoming.reflection.line2 || existing.reflection.line2;
      const l3 = incoming.reflection.line3 || existing.reflection.line3;
      result[k] = {
        ...existing,
        statuses: { ...existing.statuses, ...incoming.statuses },
        records: { ...(existing.records || {}), ...(incoming.records || {}) },
        reflection: {
          line1: l1,
          line2: l2,
          line3: l3,
          touched: l1,
          wentWell: l2,
          tomorrowOneThing: l3,
          updatedAt: incoming.reflection.updatedAt || existing.reflection.updatedAt,
        },
        archivedAt: incoming.archivedAt || existing.archivedAt,
        updatedAt: incoming.updatedAt || existing.updatedAt,
        syncedAt: incoming.syncedAt || existing.syncedAt,
      };
    }
  });

  return result;
};
