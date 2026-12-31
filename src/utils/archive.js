// ==========================================
// 每日打卡紀錄存檔、備份匯出與匯入工具
// ==========================================

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

export const BACKUP_SCHEMA_VERSION = 1;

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
      error: err?.name === 'QuotaExceededError' ? '瀏覽器儲存空間已滿，建議先匯出 JSON 備份' : '無法寫入本機儲存空間',
    };
  }
};

export const EMPTY_REFLECTION = { line1: '', line2: '', line3: '' };

export const normalizeLogEntry = (raw) => {
  const statuses =
    raw && typeof raw.statuses === 'object' && raw.statuses !== null && !Array.isArray(raw.statuses)
      ? { ...raw.statuses }
      : {};
  const ref =
    raw && typeof raw.reflection === 'object' && raw.reflection !== null && !Array.isArray(raw.reflection)
      ? raw.reflection
      : {};
  return {
    statuses,
    reflection: {
      line1: typeof ref.line1 === 'string' ? ref.line1 : '',
      line2: typeof ref.line2 === 'string' ? ref.line2 : '',
      line3: typeof ref.line3 === 'string' ? ref.line3 : '',
    },
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : null,
    archivedAt: typeof raw?.archivedAt === 'string' ? raw.archivedAt : null,
    syncedAt: typeof raw?.syncedAt === 'string' ? raw.syncedAt : null,
  };
};

export const hasReflectionText = (dayLog) => {
  if (!dayLog?.reflection) return false;
  const { line1 = '', line2 = '', line3 = '' } = dayLog.reflection;
  return Boolean(line1.trim() || line2.trim() || line3.trim());
};

export const hasLogContent = (dayLog) => {
  if (!dayLog) return false;
  const statuses = dayLog.statuses || {};
  const hasChecked = Object.values(statuses).some((s) => s === 'standard' || s === 'fallback');
  return hasChecked || hasReflectionText(dayLog) || Boolean(dayLog.archivedAt);
};

export const isDayDirty = (dayLog) => {
  if (!hasLogContent(dayLog)) return false;
  if (!dayLog.archivedAt) return true;
  if (!dayLog.updatedAt) return false;
  return dayLog.updatedAt > dayLog.archivedAt;
};

export const computeDayXp = (dayLog, habits) => {
  const statuses = dayLog?.statuses || {};
  return habits.reduce((sum, h) => {
    if (statuses[h.id] === 'standard') return sum + (Number(h.xpStandard) || 0);
    if (statuses[h.id] === 'fallback') return sum + (Number(h.xpFallback) || 0);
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

export const buildBackupPayload = ({ logs, habits, rewards, badges, redemptions, wakeTarget, version }) => {
  const cleanedLogs = {};
  Object.entries(logs || {}).forEach(([dateKey, entry]) => {
    if (DATE_KEY_RE.test(dateKey) && hasLogContent(entry)) {
      cleanedLogs[dateKey] = normalizeLogEntry(entry);
    }
  });

  return {
    app: 'micro-habit-flywheel',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    version: version || 'v1.4.0',
    exportedAt: new Date().toISOString(),
    data: {
      logs: cleanedLogs,
      habits,
      rewards,
      badges,
      redemptions,
      wakeTarget,
    },
  };
};

export const exportBackupJson = (state) => {
  const payload = buildBackupPayload(state);
  const filename = `micro-habit-flywheel-backup-${todayStr()}.json`;
  triggerDownload(JSON.stringify(payload, null, 2), filename, 'application/json;charset=utf-8');
  return { filename, dayCount: Object.keys(payload.data.logs).length };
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
  return '未完成';
};

export const exportLogsCsv = (logs, habits) => {
  const dateKeys = Object.keys(logs || {})
    .filter((k) => DATE_KEY_RE.test(k) && hasLogContent(logs[k]))
    .sort((a, b) => b.localeCompare(a));

  const headers = [
    '日期',
    '星期',
    ...habits.map((h) => h.title),
    '當日XP',
    '1.今天讓我心裡動一下的事',
    '2.做得還行的事',
    '3.明天最想做成的一件小事',
    '存檔狀態',
    '存檔時間',
  ];

  const rows = dateKeys.map((dateKey) => {
    const entry = normalizeLogEntry(logs[dateKey]);
    const dayXp = computeDayXp(entry, habits);
    const archiveStatus = entry.archivedAt
      ? isDayDirty(entry)
        ? '已存檔(有未存變更)'
        : '已存檔'
      : '自動暫存';

    return [
      dateKey,
      formatWeekday(dateKey),
      ...habits.map((h) => statusToLabel(entry.statuses[h.id])),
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

export const parseBackupJson = (jsonText) => {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 格式無效，請確認選擇正確的備份檔案。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '備份檔案內容結構不正確。' };
  }

  // 支援完整備份格式 { data: { logs, ... } } 或純 logs 物件 { "YYYY-MM-DD": {...} }
  const isWrapped = parsed.data && typeof parsed.data === 'object' && parsed.data.logs;
  const rawLogs = isWrapped ? parsed.data.logs : parsed.logs || parsed;

  if (!rawLogs || typeof rawLogs !== 'object' || Array.isArray(rawLogs)) {
    return { ok: false, error: '檔案中找不到有效的打卡紀錄資料。' };
  }

  const normalizedLogs = {};
  Object.entries(rawLogs).forEach(([dateKey, entry]) => {
    if (DATE_KEY_RE.test(dateKey) && entry && typeof entry === 'object') {
      const norm = normalizeLogEntry(entry);
      if (hasLogContent(norm)) {
        normalizedLogs[dateKey] = norm;
      }
    }
  });

  const dayCount = Object.keys(normalizedLogs).length;
  if (dayCount === 0) {
    return { ok: false, error: '檔案中沒有任何有效的每日打卡紀錄。' };
  }

  const extras = isWrapped
    ? {
        habits: Array.isArray(parsed.data.habits) && parsed.data.habits.length > 0 ? parsed.data.habits : null,
        rewards: Array.isArray(parsed.data.rewards) ? parsed.data.rewards : null,
        badges: Array.isArray(parsed.data.badges) ? parsed.data.badges : null,
        redemptions: Array.isArray(parsed.data.redemptions) ? parsed.data.redemptions : null,
        wakeTarget: typeof parsed.data.wakeTarget === 'string' ? parsed.data.wakeTarget : null,
      }
    : null;

  return {
    ok: true,
    logs: normalizedLogs,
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
      result[k] = {
        ...existing,
        statuses: { ...existing.statuses, ...incoming.statuses },
        reflection: {
          line1: incoming.reflection.line1 || existing.reflection.line1,
          line2: incoming.reflection.line2 || existing.reflection.line2,
          line3: incoming.reflection.line3 || existing.reflection.line3,
        },
        archivedAt: incoming.archivedAt || existing.archivedAt,
        updatedAt: incoming.updatedAt || existing.updatedAt,
        syncedAt: incoming.syncedAt || existing.syncedAt,
      };
    }
  });

  return result;
};
