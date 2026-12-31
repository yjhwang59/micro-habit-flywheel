import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Sun, Moon, Bike, BookOpen, CheckCircle2, Flame, Trophy,
  Gift, Settings, BarChart3, History, Plus, Trash2, LogIn, LogOut,
  Award, Sparkles, GitBranch, ShieldCheck, Calendar, RotateCcw,
  Cloud, HardDrive, AlertCircle, Check, Archive, Save,
  ChevronLeft, ChevronRight, Clock, X
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import { signInWithPopup, signOut as firebaseSignOut, onAuthStateChanged } from 'firebase/auth';
import { collection, addDoc, getDocs, query, orderBy, doc, setDoc, deleteDoc } from 'firebase/firestore';
import { auth, db, googleProvider, isFirebaseConfigured } from './firebase';
import ArchiveTab from './components/ArchiveTab';
import {
  dateToStr,
  todayStr,
  offsetDateStr,
  formatWeekday,
  formatSaveTime,
  loadState,
  saveState,
  EMPTY_REFLECTION,
  normalizeLogEntry,
  hasLogContent,
  hasReflectionText,
  isDayDirty,
  exportBackupJson,
  exportLogsCsv,
  mergeLogs,
} from './utils/archive';

// ==========================================
// 1. 專屬 SVG 品牌 Logo：晨曦圓環 (Dawn Ring)
// ==========================================
const BrandLogo = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="晨曦圓環 Logo">
    <defs>
      <linearGradient id="dawnGrad" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#6B8E7B" />
        <stop offset="55%" stopColor="#D99B66" />
        <stop offset="100%" stopColor="#E6B980" />
      </linearGradient>
    </defs>
    <circle
      cx="32"
      cy="32"
      r="24"
      stroke="url(#dawnGrad)"
      strokeWidth="6"
      strokeLinecap="round"
      strokeDasharray="115 36"
      transform="rotate(-40 32 32)"
    />
    <path d="M22 36 C25 27, 39 27, 42 36" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" opacity="0.8" />
    <circle cx="46" cy="18" r="5" fill="#E6B980" />
  </svg>
);

// ==========================================
// 2. 預設資料與常數
// ==========================================
const DEFAULT_HABITS = [
  {
    id: 'wake_up',
    title: '5:40 起床 + 見自然光',
    trigger: '鬧鐘響時下床拉開窗簾',
    fallback: '5:40～5:55 窗口內起床 + 喝杯水',
    xpStandard: 30,
    xpFallback: 15,
    icon: 'sun',
  },
  {
    id: 'cycling',
    title: '上/下班騎單車 30 分鐘',
    trigger: '通勤預設選項',
    fallback: '飯後走 10 分鐘 或 原地深蹲 10 下',
    xpStandard: 40,
    xpFallback: 20,
    icon: 'bike',
  },
  {
    id: 'reflection',
    title: '睡前三行反省',
    trigger: '關燈前寫下三件事',
    fallback: '只寫一句今天做得還行的事',
    xpStandard: 30,
    xpFallback: 15,
    icon: 'book',
  },
];

const DEFAULT_REWARDS = [
  { id: 'r1', title: '手沖精品咖啡一杯', cost: 150, type: 'gift', desc: '獎勵自己穩定早起的晨間儀式' },
  { id: 'r2', title: '無罪惡感追劇 1 小時', cost: 200, type: 'gift', desc: '放鬆不內耗的充電時光' },
  { id: 'r3', title: '單車周邊小升級', cost: 600, type: 'gift', desc: '購買一直想換的車燈或水壺' },
];

const DEFAULT_BADGES = [
  { id: 'b1', name: '晨光啟程者', desc: '累計完成 3 次打卡', reqCount: 3, icon: '🌅' },
  { id: 'b2', name: '不連斷守護者', desc: '累計獲得 150 XP', reqXp: 150, icon: '🛡️' },
  { id: 'b3', name: '飛輪推進器', desc: '等級達到 Lv.3', reqLevel: 3, icon: '⚙️' },
];

const DEFAULT_VERSIONS = [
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
    note: '微習慣飛輪初版上線：5:40起床、單車30分、睡前三行反省',
    date: '2026-12-29',
  },
];

// 狀態循環：none -> standard -> fallback -> none
const NEXT_STATUS = {
  none: 'standard',
  standard: 'fallback',
  fallback: 'none',
};

const LEVEL_TITLES = [
  '飛輪學徒',
  '晨光同行者',
  '穩定節奏師',
  '微習慣建築師',
  '不連斷守護者',
  '生活飛輪大師',
];

const getLevelTitle = (level) => LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)];

const getIcon = (name, cls = 'w-5 h-5') => {
  if (name === 'sun') return <Sun className={cls} />;
  if (name === 'bike') return <Bike className={cls} />;
  return <BookOpen className={cls} />;
};

const bumpSemver = (versionStr, bumpType) => {
  const clean = (versionStr || 'v1.0.0').replace(/^v/, '');
  const parts = clean.split('.').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  if (bumpType === 'Major') {
    parts[0] += 1;
    parts[1] = 0;
    parts[2] = 0;
  } else if (bumpType === 'Minor') {
    parts[1] += 1;
    parts[2] = 0;
  } else if (bumpType === 'Patch') {
    parts[2] += 1;
  }
  return `v${parts.join('.')}`;
};

// ==========================================
// 3. 主應用程式 App
// ==========================================
export default function App() {
  // 主題與導覽
  const [darkMode, setDarkMode] = useState(() => loadState('mhf_dark', false));
  const [activeTab, setActiveTab] = useState('today'); // today | archive | rewards | admin
  const [adminSubTab, setAdminSubTab] = useState('dashboard'); // dashboard | settings | changelog

  // 登入狀態（Firebase Auth 或 Demo 模式）
  const [user, setUser] = useState(() => loadState('mhf_user', null));
  const [authLoading, setAuthLoading] = useState(false);

  // 核心資料（自動同步至 localStorage）
  const [habits, setHabits] = useState(() => loadState('mhf_habits', DEFAULT_HABITS));
  const [logs, setLogs] = useState(() => loadState('mhf_logs', {}));
  const [rewards, setRewards] = useState(() => loadState('mhf_rewards', DEFAULT_REWARDS));
  const [badges, setBadges] = useState(() => loadState('mhf_badges', DEFAULT_BADGES));
  const [redemptions, setRedemptions] = useState(() => loadState('mhf_redemptions', []));
  const [versions, setVersions] = useState(() => loadState('mhf_versions', DEFAULT_VERSIONS));
  const [versionSyncMode, setVersionSyncMode] = useState(isFirebaseConfigured ? 'firebase' : 'local');
  const [logSyncMode, setLogSyncMode] = useState(isFirebaseConfigured ? 'firebase' : 'local');

  // 打卡日期與存檔同步狀態
  const [selectedDate, setSelectedDate] = useState(() => todayStr());
  const [storageError, setStorageError] = useState(null);
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [isSyncingLogs, setIsSyncingLogs] = useState(false);

  // UI 互動狀態
  const [xpToast, setXpToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [newRewardTitle, setNewRewardTitle] = useState('');
  const [newRewardCost, setNewRewardCost] = useState(100);
  const [newRewardDesc, setNewRewardDesc] = useState('');
  const [newBadgeName, setNewBadgeName] = useState('');
  const [newBadgeDesc, setNewBadgeDesc] = useState('');
  const [newBadgeIcon, setNewBadgeIcon] = useState('🏅');
  const [newBadgeReqXp, setNewBadgeReqXp] = useState(300);
  const [bumpNote, setBumpNote] = useState('');
  const [wakeTarget, setWakeTarget] = useState(() => loadState('mhf_wake_target', '05:40'));

  const persistLocal = (key, val) => {
    const res = saveState(key, val);
    if (!res.ok) {
      setStorageError(res.error);
    }
  };

  // 安全同步儲存 localStorage
  useEffect(() => persistLocal('mhf_dark', darkMode), [darkMode]);
  useEffect(() => persistLocal('mhf_user', user), [user]);
  useEffect(() => persistLocal('mhf_habits', habits), [habits]);
  useEffect(() => persistLocal('mhf_logs', logs), [logs]);
  useEffect(() => persistLocal('mhf_rewards', rewards), [rewards]);
  useEffect(() => persistLocal('mhf_badges', badges), [badges]);
  useEffect(() => persistLocal('mhf_redemptions', redemptions), [redemptions]);
  useEffect(() => persistLocal('mhf_versions', versions), [versions]);
  useEffect(() => persistLocal('mhf_wake_target', wakeTarget), [wakeTarget]);

  // Firebase Auth 監聽
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setUser({
          uid: fbUser.uid,
          name: fbUser.displayName || '微習慣實踐者',
          email: fbUser.email || '',
          photoURL: fbUser.photoURL || '',
          mode: 'firebase',
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // 嘗試從 Firestore `app_versions` 載入歷史版本
  useEffect(() => {
    if (!isFirebaseConfigured || !db) return;
    let active = true;
    (async () => {
      try {
        const q = query(collection(db, 'app_versions'), orderBy('createdAt', 'desc'));
        const snap = await getDocs(q);
        if (!active) return;
        if (!snap.empty) {
          const remoteVersions = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
          setVersions(remoteVersions);
          setVersionSyncMode('firebase');
        }
      } catch {
        if (active) setVersionSyncMode('local');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // 當以 Firebase Google 帳號登入時，載入並合併雲端每日打卡存檔 `users/{uid}/daily_logs`
  useEffect(() => {
    if (!isFirebaseConfigured || !db || user?.mode !== 'firebase' || !user?.uid) return;
    let active = true;
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'users', user.uid, 'daily_logs'));
        if (!active) return;
        const remoteLogs = {};
        snap.docs.forEach((docSnap) => {
          remoteLogs[docSnap.id] = normalizeLogEntry(docSnap.data());
        });
        if (Object.keys(remoteLogs).length > 0) {
          setLogs((prev) => mergeLogs(prev, remoteLogs, 'merge'));
        }
        setLogSyncMode('firebase');
      } catch {
        if (active) setLogSyncMode('local');
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.uid, user?.mode]);

  const showToast = (msg, duration = 2000) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setXpToast(msg);
    toastTimerRef.current = setTimeout(() => {
      setXpToast(null);
      toastTimerRef.current = null;
    }, duration);
  };

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  const currentDate = todayStr();
  const yesterdayDate = offsetDateStr(-1);
  const twoDaysAgoDate = offsetDateStr(-2);
  const isViewingToday = selectedDate === currentDate;

  const activeLog = useMemo(
    () => normalizeLogEntry(logs[selectedDate]),
    [logs, selectedDate]
  );

  // ==========================================
  // 4. 數據與遊戲化計算 (XP / Level / 不連斷飛輪 / 圖表)
  // ==========================================
  const stats = useMemo(() => {
    let totalXp = 0;
    let totalCheckins = 0;
    let standardCount = 0;
    let fallbackCount = 0;
    let recordedDaysCount = 0;
    let archivedDaysCount = 0;

    Object.values(logs).forEach((day) => {
      if (hasLogContent(day)) recordedDaysCount += 1;
      if (day?.archivedAt) archivedDaysCount += 1;
      const statuses = day?.statuses || {};
      habits.forEach((h) => {
        const s = statuses[h.id];
        if (s === 'standard') {
          totalXp += Number(h.xpStandard) || 0;
          totalCheckins += 1;
          standardCount += 1;
        } else if (s === 'fallback') {
          totalXp += Number(h.xpFallback) || 0;
          totalCheckins += 1;
          fallbackCount += 1;
        }
      });
    });

    const spentXp = redemptions.reduce((sum, r) => sum + (Number(r.cost) || 0), 0);
    const availableXp = Math.max(0, totalXp - spentXp);
    const level = Math.floor(totalXp / 200) + 1;
    const levelProgress = totalXp % 200;

    // 判斷目前檢視日期已完成數量
    const selectedStatuses = logs[selectedDate]?.statuses || {};
    const selectedDoneCount = habits.filter(
      (h) => selectedStatuses[h.id] === 'standard' || selectedStatuses[h.id] === 'fallback'
    ).length;

    // 「不連斷兩天」飛輪偵測
    const yStatuses = logs[yesterdayDate]?.statuses || {};
    const yDoneCount = habits.filter(
      (h) => yStatuses[h.id] === 'standard' || yStatuses[h.id] === 'fallback'
    ).length;
    const missedHabitsYesterday = habits.filter(
      (h) => yStatuses[h.id] !== 'standard' && yStatuses[h.id] !== 'fallback'
    );
    const missedYesterdayAll =
      yDoneCount === 0 &&
      Object.keys(logs).length > 0 &&
      Boolean(logs[twoDaysAgoDate] || Object.keys(logs).some((k) => k < currentDate && hasLogContent(logs[k])));

    // 計算「不連斷」飛輪連續天數（每天至少完成 1 項標準版或降級版）
    let flywheelStreak = 0;
    let allowedGap = true;
    for (let i = 0; i < 60; i++) {
      const k = offsetDateStr(-i);
      const st = logs[k]?.statuses || {};
      const done = habits.some((h) => st[h.id] === 'standard' || st[h.id] === 'fallback');
      if (done) {
        flywheelStreak += 1;
        allowedGap = true;
      } else if (i === 0) {
        // 今天尚未完成不中斷
        continue;
      } else if (allowedGap) {
        // 允許單日斷點（只要不連斷兩天）
        allowedGap = false;
      } else {
        break;
      }
    }

    // 近 7 天每日狀態點
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = dateToStr(d);
      const st = logs[key]?.statuses || {};
      const hasStd = habits.some((h) => st[h.id] === 'standard');
      const hasFb = habits.some((h) => st[h.id] === 'fallback');
      const doneCount = habits.filter((h) => st[h.id] === 'standard' || st[h.id] === 'fallback').length;
      last7Days.push({
        key,
        label: i === 0 ? '今' : `${d.getMonth() + 1}/${d.getDate()}`,
        state: doneCount === habits.length && habits.length > 0 ? 'full' : hasStd || hasFb ? 'partial' : 'none',
        doneCount,
        archived: Boolean(logs[key]?.archivedAt),
      });
    }

    // 近 14 天執行圖表數據
    const chartData = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = dateToStr(d);
      const dayLog = logs[key]?.statuses || {};
      let dayXp = 0;
      habits.forEach((h) => {
        if (dayLog[h.id] === 'standard') dayXp += Number(h.xpStandard) || 0;
        if (dayLog[h.id] === 'fallback') dayXp += Number(h.xpFallback) || 0;
      });
      chartData.push({
        date: `${d.getMonth() + 1}/${d.getDate()}`,
        xp: dayXp,
      });
    }

    const totalPossibleToday = habits.length || 1;
    const completionRate = Math.round((selectedDoneCount / totalPossibleToday) * 100);

    return {
      totalXp,
      availableXp,
      spentXp,
      totalCheckins,
      standardCount,
      fallbackCount,
      recordedDaysCount,
      archivedDaysCount,
      level,
      levelProgress,
      selectedDoneCount,
      completionRate,
      flywheelStreak,
      missedYesterdayAll,
      missedHabitsYesterday,
      last7Days,
      chartData,
    };
  }, [logs, habits, redemptions, currentDate, selectedDate, yesterdayDate, twoDaysAgoDate]);

  // 設定習慣狀態（支援直接選擇 標準 / 降級 / 清除，並修復閉包舊狀態問題）
  const setHabitStatus = (habit, next) => {
    const prev = activeLog.statuses?.[habit.id] || 'none';
    if (prev === next) return;

    const nowIso = new Date().toISOString();
    setLogs((prevLogs) => {
      const base = normalizeLogEntry(prevLogs[selectedDate]);
      return {
        ...prevLogs,
        [selectedDate]: {
          ...base,
          statuses: {
            ...base.statuses,
            [habit.id]: next,
          },
          updatedAt: nowIso,
        },
      };
    });

    const xpOf = (s) => (s === 'standard' ? Number(habit.xpStandard) : s === 'fallback' ? Number(habit.xpFallback) : 0);
    const diff = xpOf(next) - xpOf(prev);
    if (diff !== 0) {
      showToast(diff > 0 ? `+${diff} XP` : `${diff} XP`, 1500);
    }
  };

  // 循環切換習慣狀態
  const toggleHabit = (habit) => {
    const prev = activeLog.statuses?.[habit.id] || 'none';
    setHabitStatus(habit, NEXT_STATUS[prev]);
  };

  // 更新睡前三行反省
  const updateReflection = (field, value) => {
    const nowIso = new Date().toISOString();
    setLogs((prevLogs) => {
      const base = normalizeLogEntry(prevLogs[selectedDate]);
      return {
        ...prevLogs,
        [selectedDate]: {
          ...base,
          reflection: {
            ...EMPTY_REFLECTION,
            ...base.reflection,
            [field]: value,
          },
          updatedAt: nowIso,
        },
      };
    });
  };

  // 明確存檔指定日期的打卡紀錄（寫入本機 + 雲端 Firestore 同步）
  const handleSaveDayLog = async (targetDate = selectedDate) => {
    const base = normalizeLogEntry(logs[targetDate]);
    if (!hasLogContent(base)) {
      showToast('請先勾選至少一項微習慣或填寫反省再存檔', 2400);
      return;
    }

    setIsSavingLog(true);
    const nowIso = new Date().toISOString();
    const archivedEntry = {
      ...base,
      archivedAt: nowIso,
      updatedAt: nowIso,
    };

    const nextLogs = { ...logs, [targetDate]: archivedEntry };
    setLogs(nextLogs);
    const localRes = saveState('mhf_logs', nextLogs);
    if (!localRes.ok) {
      setStorageError(localRes.error);
      setIsSavingLog(false);
      showToast(localRes.error, 2600);
      return;
    }
    setStorageError(null);

    if (isFirebaseConfigured && db && user?.mode === 'firebase' && user?.uid) {
      try {
        const syncedEntry = { ...archivedEntry, syncedAt: nowIso };
        await setDoc(doc(db, 'users', user.uid, 'daily_logs', targetDate), syncedEntry, { merge: true });
        setLogs((prev) => ({
          ...prev,
          [targetDate]: {
            ...normalizeLogEntry(prev[targetDate]),
            archivedAt: nowIso,
            updatedAt: nowIso,
            syncedAt: nowIso,
          },
        }));
        setLogSyncMode('firebase');
        showToast(`已存檔並同步雲端：${targetDate}`, 2200);
      } catch {
        setLogSyncMode('local');
        showToast(`已存檔於本機：${targetDate}（雲端暫無法連線）`, 2400);
      } finally {
        setIsSavingLog(false);
      }
      return;
    }

    setIsSavingLog(false);
    showToast(`已存檔 ${targetDate} 打卡紀錄`, 2000);
  };

  // 手動將全部打卡紀錄與雲端 Firestore 雙向同步
  const handleSyncAllLogsToCloud = async () => {
    if (!isFirebaseConfigured || !db || user?.mode !== 'firebase' || !user?.uid) return;
    setIsSyncingLogs(true);
    try {
      const snap = await getDocs(collection(db, 'users', user.uid, 'daily_logs'));
      const remoteLogs = {};
      snap.docs.forEach((docSnap) => {
        remoteLogs[docSnap.id] = normalizeLogEntry(docSnap.data());
      });
      const merged = mergeLogs(logs, remoteLogs, 'merge');
      const nowIso = new Date().toISOString();
      const validEntries = Object.entries(merged).filter(([, v]) => hasLogContent(v));

      await Promise.all(
        validEntries.map(([dateKey, entry]) =>
          setDoc(
            doc(db, 'users', user.uid, 'daily_logs', dateKey),
            { ...entry, syncedAt: nowIso },
            { merge: true }
          )
        )
      );

      const syncedMap = {};
      validEntries.forEach(([dateKey, entry]) => {
        syncedMap[dateKey] = { ...entry, syncedAt: nowIso };
      });
      setLogs(syncedMap);
      setLogSyncMode('firebase');
      showToast(`已同步 ${validEntries.length} 天打卡紀錄至雲端`, 2200);
    } catch {
      setLogSyncMode('local');
      showToast('雲端同步失敗，本機存檔不受影響', 2400);
    } finally {
      setIsSyncingLogs(false);
    }
  };

  // 刪除指定日期打卡存檔
  const handleDeleteDayLog = async (dateKey) => {
    setLogs((prev) => {
      const next = { ...prev };
      delete next[dateKey];
      return next;
    });
    if (isFirebaseConfigured && db && user?.mode === 'firebase' && user?.uid) {
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'daily_logs', dateKey));
      } catch {
        // 忽略雲端刪除錯誤，不影響本機移除
      }
    }
    showToast(`已刪除 ${dateKey} 打卡紀錄`, 1800);
  };

  // 匯出 JSON / CSV 與匯入還原
  const handleExportJson = () => {
    const { dayCount } = exportBackupJson({
      logs,
      habits,
      rewards,
      badges,
      redemptions,
      wakeTarget,
      version: versions[0]?.version || 'v1.4.0',
    });
    showToast(`已匯出 JSON 備份（共 ${dayCount} 天紀錄）`, 2200);
  };

  const handleExportCsv = () => {
    const { dayCount } = exportLogsCsv(logs, habits);
    showToast(`已匯出 CSV 試算表（共 ${dayCount} 天紀錄）`, 2200);
  };

  const handleImportBackup = (parsed, mode, includeSettings) => {
    setLogs((prev) => mergeLogs(prev, parsed.logs, mode));
    if (includeSettings && parsed.extras) {
      if (parsed.extras.habits) setHabits(parsed.extras.habits);
      if (parsed.extras.rewards) setRewards(parsed.extras.rewards);
      if (parsed.extras.badges) setBadges(parsed.extras.badges);
      if (parsed.extras.redemptions) setRedemptions(parsed.extras.redemptions);
      if (parsed.extras.wakeTarget) setWakeTarget(parsed.extras.wakeTarget);
    }
    showToast(
      mode === 'replace'
        ? `已覆蓋還原 ${parsed.dayCount} 天打卡紀錄`
        : `已合併匯入 ${parsed.dayCount} 天打卡紀錄`,
      2400
    );
  };

  // 從歷史存檔跳轉至指定日期編輯/補登
  const handleEditDateFromArchive = (dateKey) => {
    setSelectedDate(dateKey);
    setActiveTab('today');
  };

  // 兌換贈品
  const redeemReward = (reward) => {
    if (stats.availableXp < reward.cost) return;
    setRedemptions((prev) => [
      {
        id: Date.now().toString(),
        rewardId: reward.id,
        title: reward.title,
        cost: Number(reward.cost),
        date: currentDate,
      },
      ...prev,
    ]);
    showToast(`已兌換：${reward.title}`, 2200);
  };

  // 後台修改習慣參數
  const handleUpdateHabit = (id, field, value) => {
    setHabits((prev) =>
      prev.map((h) =>
        h.id === id
          ? {
              ...h,
              [field]: field === 'xpStandard' || field === 'xpFallback' ? Math.max(0, Number(value) || 0) : value,
            }
          : h
      )
    );
  };

  // 後台新增 / 刪除獎勵
  const handleAddReward = (e) => {
    e.preventDefault();
    if (!newRewardTitle.trim()) return;
    setRewards((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        title: newRewardTitle.trim(),
        cost: Math.max(10, Number(newRewardCost) || 100),
        type: 'gift',
        desc: newRewardDesc.trim() || '自訂獎勵項目',
      },
    ]);
    setNewRewardTitle('');
    setNewRewardCost(100);
    setNewRewardDesc('');
    showToast('已新增贈品項目');
  };

  const handleDeleteReward = (id) => {
    setRewards((prev) => prev.filter((r) => r.id !== id));
  };

  // 後台新增 / 刪除獎章
  const handleAddBadge = (e) => {
    e.preventDefault();
    if (!newBadgeName.trim()) return;
    setBadges((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        name: newBadgeName.trim(),
        desc: newBadgeDesc.trim() || `累計獲得 ${Number(newBadgeReqXp) || 300} XP`,
        reqXp: Number(newBadgeReqXp) || 300,
        icon: newBadgeIcon || '🏅',
      },
    ]);
    setNewBadgeName('');
    setNewBadgeDesc('');
    setNewBadgeReqXp(300);
    showToast('已新增獎章');
  };

  const handleDeleteBadge = (id) => {
    setBadges((prev) => prev.filter((b) => b.id !== id));
  };

  // 後台版本更新 (Version Bump) — 優先寫入 Firestore app_versions，否則備援至 localStorage
  const handleBumpVersion = async (bumpType) => {
    const nextVer = bumpSemver(versions[0]?.version || 'v1.0.0', bumpType);
    if (!nextVer) return;

    const newEntry = {
      id: Date.now().toString(),
      version: nextVer,
      type: bumpType,
      note: bumpNote.trim() || `例行 ${bumpType} 版本更新`,
      date: currentDate,
      createdAt: Date.now(),
    };

    if (isFirebaseConfigured && db && user?.mode === 'firebase') {
      try {
        const docRef = await addDoc(collection(db, 'app_versions'), newEntry);
        setVersions((prev) => [{ ...newEntry, id: docRef.id }, ...prev]);
        setVersionSyncMode('firebase');
        showToast(`已同步至雲端：${nextVer}`);
        setBumpNote('');
        return;
      } catch {
        setVersionSyncMode('local');
      }
    }

    setVersions((prev) => [newEntry, ...prev]);
    showToast(`已更新版本：${nextVer}（本機儲存）`);
    setBumpNote('');
  };

  // Google 登入（Firebase Auth 優先，無設定時切換 Demo 模式）
  const handleGoogleLogin = async () => {
    if (isFirebaseConfigured && auth && googleProvider) {
      try {
        setAuthLoading(true);
        const result = await signInWithPopup(auth, googleProvider);
        const fbUser = result.user;
        setUser({
          uid: fbUser.uid,
          name: fbUser.displayName || '微習慣實踐者',
          email: fbUser.email || '',
          photoURL: fbUser.photoURL || '',
          mode: 'firebase',
        });
        showToast('Google 帳號登入成功');
      } catch {
        showToast('登入取消或失敗，可先使用示範模式');
      } finally {
        setAuthLoading(false);
      }
      return;
    }

    setUser({
      name: '微習慣實踐者',
      email: 'owner@micro-habit.app',
      mode: 'demo',
    });
    showToast('已以示範模式登入後台');
  };

  const handleLogout = async () => {
    if (isFirebaseConfigured && auth && user?.mode === 'firebase') {
      try {
        await firebaseSignOut(auth);
      } catch {
        // ignore sign out error
      }
    }
    setUser(null);
  };

  // 獎章解鎖判定
  const isBadgeUnlocked = (b) => {
    if (b.reqCount && stats.totalCheckins >= b.reqCount) return true;
    if (b.reqXp && stats.totalXp >= b.reqXp) return true;
    if (b.reqLevel && stats.level >= b.reqLevel) return true;
    return false;
  };

  // 主題樣式 Token (日系莫蘭迪 & 護眼夜間)
  const theme = darkMode ? 'bg-[#171918] text-[#E6E2DC]' : 'bg-[#F5F2EB] text-[#2D312E]';
  const card = darkMode ? 'bg-[#212523] border-[#313834]' : 'bg-[#FFFFFF] border-[#E4DFD5]';
  const subtleBg = darkMode ? 'bg-[#2A302C]' : 'bg-[#EFECE4]';
  const subText = darkMode ? 'text-[#9BA39D]' : 'text-[#6B706C]';
  const inputCls = darkMode
    ? 'bg-[#171918] border-[#39423D] text-[#E6E2DC] placeholder-[#6B736E] focus:border-[#6B8E7B]'
    : 'bg-[#FAF8F4] border-[#DCD6C9] text-[#2D312E] placeholder-[#9BA09B] focus:border-[#6B8E7B]';

  const latestVersion = versions[0]?.version || 'v1.4.0';

  const navItems = [
    { id: 'today', label: '今日打卡', icon: CheckCircle2 },
    { id: 'archive', label: '打卡存檔', icon: Archive, badge: stats.recordedDaysCount },
    { id: 'rewards', label: '獎章與兌換', icon: Trophy },
    { id: 'admin', label: '後台管理', icon: Settings },
  ];

  const reflectionValues = activeLog.reflection || EMPTY_REFLECTION;
  const activeDayHasContent = hasLogContent(activeLog);
  const activeDayDirty = isDayDirty(activeLog);
  const reflectionHabit = habits.find((h) => h.id === 'reflection');
  const shouldRemindReflectionCheck =
    Boolean(reflectionHabit) &&
    hasReflectionText(activeLog) &&
    (activeLog.statuses?.[reflectionHabit.id] || 'none') === 'none';

  const handleStepDate = (delta) => {
    const next = offsetDateStr(delta, selectedDate);
    if (next <= currentDate) {
      setSelectedDate(next);
    }
  };

  return (
    <div className={`min-h-screen transition-colors duration-300 ${theme} flex flex-col md:flex-row`}>
      {/* 浮動 XP 提示 */}
      {xpToast && (
        <div className="fixed top-6 right-6 z-50 px-4 py-2 rounded-full bg-[#6B8E7B] text-white text-sm font-semibold shadow-lg flex items-center gap-1.5">
          <Sparkles className="w-4 h-4" />
          {xpToast}
        </div>
      )}

      {/* ==========================================
          桌機版左側固定導覽欄 (RWD: md 以上顯示)
          ========================================== */}
      <aside className={`hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r ${card}`}>
        <div className="p-6 flex items-center gap-3 border-b border-inherit">
          <BrandLogo className="w-10 h-10 text-[#6B8E7B] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-bold text-base tracking-tight truncate">微習慣飛輪</h1>
            <p className={`text-xs truncate ${subText}`}>{latestVersion} · 低成本可反饋</p>
          </div>
        </div>

        {/* 等級資訊卡 */}
        <div className="p-4 mx-4 mt-4 rounded-2xl bg-[#6B8E7B]/10 border border-[#6B8E7B]/20">
          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
            <span className="text-[#6B8E7B]">Lv.{stats.level} {getLevelTitle(stats.level)}</span>
            <span>{stats.availableXp} XP</span>
          </div>
          <div className={`w-full h-2 rounded-full overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-black/10'}`}>
            <div
              className="h-full bg-[#6B8E7B] transition-all duration-500 rounded-full"
              style={{ width: `${(stats.levelProgress / 200) * 100}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-1.5">
            <p className={`text-[11px] ${subText}`}>再獲 {200 - stats.levelProgress} XP 升級</p>
            <p className="text-[11px] font-medium text-[#D99B66] flex items-center gap-0.5">
              <Flame className="w-3 h-3" /> {stats.flywheelStreak} 天飛輪
            </p>
          </div>
        </div>

        {/* 導覽選單 */}
        <nav className="flex-1 p-4 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[#6B8E7B] text-white shadow-sm'
                    : `${darkMode ? 'hover:bg-white/5' : 'hover:bg-black/5'} ${subText}`
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge > 0 && (
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                      active ? 'bg-white/20 text-white' : `${subtleBg} ${subText}`
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* 底部護眼切換 */}
        <div className="p-4 border-t border-inherit space-y-2">
          <button
            onClick={() => setDarkMode(!darkMode)}
            className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-sm transition cursor-pointer ${card} hover:opacity-80`}
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#6B8E7B]" />}
            {darkMode ? '日間柔和模式' : '夜間護眼模式'}
          </button>
        </div>
      </aside>

      {/* ==========================================
          手機版頂部列 (RWD: md 以下顯示)
          ========================================== */}
      <header
        className={`md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b backdrop-blur-md ${
          darkMode ? 'bg-[#212523]/95 border-[#313834]' : 'bg-white/95 border-[#E4DFD5]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          <BrandLogo className="w-8 h-8 text-[#6B8E7B]" />
          <div>
            <div className="font-bold text-sm leading-tight">微習慣飛輪</div>
            <div className={`text-[11px] ${subText}`}>
              Lv.{stats.level} · {stats.availableXp} XP · {latestVersion}
            </div>
          </div>
        </div>
        <button
          onClick={() => setDarkMode(!darkMode)}
          aria-label="切換護眼模式"
          className={`p-2 rounded-xl border transition cursor-pointer ${card}`}
        >
          {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#6B8E7B]" />}
        </button>
      </header>

      {/* ==========================================
          主內容區
          ========================================== */}
      <main className="flex-1 md:ml-64 pb-24 md:pb-12">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* 本機儲存空間異常提示 */}
          {storageError && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs sm:text-sm flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {storageError}
              </span>
              <button
                type="button"
                onClick={() => setStorageError(null)}
                className="p-1 hover:opacity-70 cursor-pointer"
                aria-label="關閉儲存空間警告"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ----------------------------------------
              分頁 1：今日打卡 (Today)
              ---------------------------------------- */}
          {activeTab === 'today' && (
            <>
              {/* 頂部問候、日期切換與當日進度 */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2">
                  {/* 日期切換器（支援補登與回顧過去日期） */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className={`inline-flex items-center rounded-xl border p-0.5 ${card}`}>
                      <button
                        type="button"
                        onClick={() => handleStepDate(-1)}
                        aria-label="前一天"
                        title="前一天"
                        className={`p-1.5 rounded-lg transition cursor-pointer ${darkMode ? 'hover:bg-white/10' : 'hover:bg-black/5'}`}
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <label className="inline-flex items-center gap-1.5 px-2 text-xs font-medium cursor-pointer">
                        <Calendar className="w-3.5 h-3.5 text-[#6B8E7B]" />
                        <input
                          type="date"
                          value={selectedDate}
                          max={currentDate}
                          onChange={(e) => {
                            if (e.target.value && e.target.value <= currentDate) {
                              setSelectedDate(e.target.value);
                            }
                          }}
                          aria-label="選擇打卡日期"
                          className="bg-transparent outline-none font-mono text-xs cursor-pointer"
                        />
                        <span className={subText}>{formatWeekday(selectedDate)}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleStepDate(1)}
                        disabled={isViewingToday}
                        aria-label="後一天"
                        title="後一天"
                        className={`p-1.5 rounded-lg transition ${
                          isViewingToday
                            ? 'opacity-30 cursor-not-allowed'
                            : `cursor-pointer ${darkMode ? 'hover:bg-white/10' : 'hover:bg-black/5'}`
                        }`}
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {!isViewingToday && (
                      <button
                        type="button"
                        onClick={() => setSelectedDate(currentDate)}
                        className="px-2.5 py-1 rounded-xl bg-[#6B8E7B]/15 text-[#6B8E7B] text-xs font-semibold hover:bg-[#6B8E7B]/25 transition cursor-pointer"
                      >
                        回到今天
                      </button>
                    )}

                    <span className={`text-xs ${subText}`}>· 起床目標 {wakeTarget}</span>
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                    {isViewingToday ? '今天，讓飛輪輕輕轉動' : `${selectedDate} 打卡補登與回顧`}
                  </h2>
                </div>

                <div className={`px-4 py-2.5 rounded-2xl border flex items-center gap-3 self-start sm:self-auto ${card}`}>
                  <div className="text-right">
                    <div className={`text-[11px] ${subText}`}>{isViewingToday ? '今日完成率' : '當日完成率'}</div>
                    <div className="text-lg font-bold text-[#6B8E7B]">
                      {stats.selectedDoneCount} / {habits.length} ({stats.completionRate}%)
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] flex items-center justify-center font-bold text-sm">
                    <Flame className="w-5 h-5" />
                  </div>
                </div>
              </div>

              {/* 檢視過去日期提示列 */}
              {!isViewingToday && (
                <div className="px-4 py-3 rounded-2xl bg-[#D99B66]/15 border border-[#D99B66]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#D99B66]">
                    正在檢視 / 補登 {selectedDate}（{formatWeekday(selectedDate)}）的打卡紀錄，修改後請點擊下方「儲存此日紀錄」。
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(currentDate)}
                    className="px-3 py-1 rounded-lg bg-[#D99B66] text-white font-semibold hover:opacity-90 transition cursor-pointer"
                  >
                    切回今日
                  </button>
                </div>
              )}

              {/* 「不連斷兩天」回饋飛輪提示卡 */}
              <section className={`p-4 sm:p-5 rounded-2xl border ${card}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`p-2 rounded-xl shrink-0 ${
                        stats.missedYesterdayAll
                          ? 'bg-[#D99B66]/20 text-[#D99B66]'
                          : 'bg-[#6B8E7B]/15 text-[#6B8E7B]'
                      }`}
                    >
                      <RotateCcw className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2">
                        不連斷兩天 · 回饋飛輪
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[#D99B66]/15 text-[#D99B66]">
                          連續 {stats.flywheelStreak} 天
                        </span>
                      </h3>
                      <p className={`text-xs mt-1 leading-relaxed ${subText}`}>
                        {stats.missedYesterdayAll
                          ? '昨天不小心停了一天沒關係！今天只要完成任何一項「降級版」就能守住飛輪不中斷。'
                          : '狀態好就做標準版，太累就切換降級版——點擊右側日期方塊可快速回顧或補登。'}
                      </p>
                    </div>
                  </div>
                  {/* 近 7 天迷你狀態軌跡（可點擊切換日期） */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {stats.last7Days.map((d) => {
                      const isSelected = d.key === selectedDate;
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => setSelectedDate(d.key)}
                          title={`${d.key}：完成 ${d.doneCount} 項${d.archived ? '（已存檔）' : ''}，點擊檢視`}
                          className="flex flex-col items-center gap-1 cursor-pointer group"
                        >
                          <div
                            className={`relative w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold transition ${
                              d.state === 'full'
                                ? 'bg-[#6B8E7B] text-white'
                                : d.state === 'partial'
                                ? 'bg-[#D99B66]/80 text-white'
                                : `${subtleBg} ${subText}`
                            } ${isSelected ? 'ring-2 ring-offset-1 ring-[#6B8E7B]' : 'group-hover:opacity-85'}`}
                          >
                            {d.state === 'full' ? '✓' : d.state === 'partial' ? '•' : ''}
                            {d.archived && (
                              <span
                                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-white"
                                aria-label="已存檔"
                              />
                            )}
                          </div>
                          <span className={`text-[10px] ${isSelected ? 'font-bold text-[#6B8E7B]' : subText}`}>
                            {d.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 每日微習慣打卡列表 */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base">每日微習慣</h3>
                  <span className={`text-xs ${subText}`}>點擊卡片循環切換，或直接選擇版本</span>
                </div>

                <div className="space-y-3">
                  {habits.map((habit) => {
                    const status = activeLog.statuses?.[habit.id] || 'none';
                    const isStd = status === 'standard';
                    const isFb = status === 'fallback';
                    const displayTitle = habit.id === 'wake_up' ? `${wakeTarget} 起床 + 見自然光` : habit.title;

                    return (
                      <div
                        key={habit.id}
                        className={`p-4 sm:p-5 rounded-2xl border transition-all ${card} ${
                          isStd
                            ? 'ring-2 ring-[#6B8E7B]/50'
                            : isFb
                            ? 'ring-2 ring-[#D99B66]/50'
                            : ''
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div
                            onClick={() => toggleHabit(habit)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => e.key === 'Enter' && toggleHabit(habit)}
                            className="flex items-start gap-3.5 cursor-pointer flex-1 min-w-0"
                          >
                            <div
                              className={`p-2.5 rounded-xl shrink-0 transition ${
                                isStd
                                  ? 'bg-[#6B8E7B] text-white'
                                  : isFb
                                  ? 'bg-[#D99B66] text-white'
                                  : `${subtleBg} text-[#6B8E7B]`
                              }`}
                            >
                              {getIcon(habit.icon)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className={`font-semibold text-sm sm:text-base ${status !== 'none' ? 'opacity-90' : ''}`}>
                                  {displayTitle}
                                </h4>
                                {isStd && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold">
                                    標準版 +{habit.xpStandard} XP
                                  </span>
                                )}
                                {isFb && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#D99B66]/15 text-[#D99B66] font-semibold">
                                    降級版 +{habit.xpFallback} XP
                                  </span>
                                )}
                              </div>
                              <p className={`text-xs mt-1 ${subText}`}>
                                觸發：{habit.trigger}
                              </p>
                              <p className={`text-xs mt-0.5 ${subText}`}>
                                降級版：{habit.fallback}
                              </p>
                            </div>
                          </div>

                          {/* 標準版 / 降級版 / 未完成 直接切換按鈕 */}
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setHabitStatus(habit, isStd ? 'none' : 'standard')}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${
                                isStd
                                  ? 'bg-[#6B8E7B] text-white shadow-sm'
                                  : `${subtleBg} ${subText} hover:opacity-80`
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              標準版
                            </button>
                            <button
                              type="button"
                              onClick={() => setHabitStatus(habit, isFb ? 'none' : 'fallback')}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${
                                isFb
                                  ? 'bg-[#D99B66] text-white shadow-sm'
                                  : `${subtleBg} ${subText} hover:opacity-80`
                              }`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              降級版
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 睡前三行反省 */}
              <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-[#6B8E7B]/15 text-[#6B8E7B]">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm sm:text-base">睡前三行反省</h3>
                      <p className={`text-xs ${subText}`}>輸入即時暫存於本機 · 完成後點擊下方按鈕正式存檔</p>
                    </div>
                  </div>
                  {shouldRemindReflectionCheck && (
                    <button
                      type="button"
                      onClick={() => setHabitStatus(reflectionHabit, 'standard')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#6B8E7B]/15 text-[#6B8E7B] text-xs font-semibold hover:bg-[#6B8E7B]/25 transition cursor-pointer self-start sm:self-auto"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      一鍵勾選「睡前三行反省」+{reflectionHabit.xpStandard} XP
                    </button>
                  )}
                </div>
                <div className="space-y-3">
                  {[
                    { key: 'line1', label: '1. 今天讓我心裡動一下的事', placeholder: '一抹晨光、一句溫暖的話、或一個小小的驚喜...' },
                    { key: 'line2', label: '2. 做得還行的事', placeholder: '就算只是沒連斷兩天，也值得肯定自己...' },
                    { key: 'line3', label: '3. 明天最想做成的一件小事', placeholder: '寫得具體又簡單，明天就能輕鬆啟動...' },
                  ].map((item) => (
                    <div key={item.key}>
                      <label className="block text-xs font-semibold mb-1.5">{item.label}</label>
                      <input
                        type="text"
                        value={reflectionValues[item.key] || ''}
                        onChange={(e) => updateReflection(item.key, e.target.value)}
                        placeholder={item.placeholder}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputCls}`}
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* 每日打卡存檔操作列 */}
              <section className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${card}`}>
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2.5 rounded-xl shrink-0 ${
                      activeLog.archivedAt && !activeDayDirty
                        ? 'bg-[#6B8E7B]/15 text-[#6B8E7B]'
                        : activeDayDirty
                        ? 'bg-[#D99B66]/20 text-[#D99B66]'
                        : `${subtleBg} ${subText}`
                    }`}
                  >
                    {activeLog.archivedAt && !activeDayDirty ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <Clock className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-sm">
                        {activeLog.archivedAt && !activeDayDirty
                          ? `${selectedDate} 打卡紀錄已存檔`
                          : activeDayDirty
                          ? activeLog.archivedAt
                            ? '有未存檔的新變更'
                            : '草稿已自動暫存 · 尚未正式存檔'
                          : '尚無打卡內容'}
                      </h3>
                      {activeLog.syncedAt && !activeDayDirty && (
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold">
                          <Cloud className="w-3 h-3" /> 雲端已同步
                        </span>
                      )}
                    </div>
                    <p className={`text-xs mt-0.5 ${subText}`}>
                      {activeLog.archivedAt
                        ? `上次存檔時間：${formatSaveTime(activeLog.archivedAt)}（${
                            user?.mode === 'firebase' && isFirebaseConfigured ? '本機 + Firestore 雲端' : '本機儲存'
                          }）`
                        : '點擊右側存檔按鈕即可封存本日紀錄，並可於「打卡存檔」頁回顧與匯出備份。'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleSaveDayLog(selectedDate)}
                    disabled={isSavingLog || !activeDayHasContent}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition ${
                      !activeDayHasContent
                        ? `${subtleBg} ${subText} cursor-not-allowed opacity-60`
                        : activeDayDirty || !activeLog.archivedAt
                        ? 'bg-[#6B8E7B] text-white hover:opacity-90 cursor-pointer shadow-sm'
                        : 'bg-[#6B8E7B]/15 text-[#6B8E7B] hover:bg-[#6B8E7B]/25 cursor-pointer'
                    }`}
                  >
                    <Save className="w-4 h-4" />
                    {isSavingLog
                      ? '存檔中...'
                      : activeLog.archivedAt && !activeDayDirty
                      ? '已存檔 · 更新存檔'
                      : isViewingToday
                      ? '儲存今日紀錄'
                      : '儲存此日紀錄'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('archive')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition cursor-pointer ${card} hover:opacity-80`}
                  >
                    <Archive className="w-4 h-4 text-[#6B8E7B]" />
                    查看存檔 ({stats.recordedDaysCount})
                  </button>
                </div>
              </section>
            </>
          )}

          {/* ----------------------------------------
              分頁 2：每日打卡存檔 (Archive)
              ---------------------------------------- */}
          {activeTab === 'archive' && (
            <ArchiveTab
              logs={logs}
              habits={habits}
              currentDate={currentDate}
              wakeTarget={wakeTarget}
              darkMode={darkMode}
              card={card}
              subtleBg={subtleBg}
              subText={subText}
              inputCls={inputCls}
              user={user}
              isFirebaseConfigured={isFirebaseConfigured}
              logSyncMode={logSyncMode}
              isSyncingLogs={isSyncingLogs}
              onEditDate={handleEditDateFromArchive}
              onDeleteDate={handleDeleteDayLog}
              onExportJson={handleExportJson}
              onExportCsv={handleExportCsv}
              onImportConfirm={handleImportBackup}
              onSyncAllToCloud={handleSyncAllLogsToCloud}
              onGoToday={() => {
                setSelectedDate(currentDate);
                setActiveTab('today');
              }}
            />
          )}

          {/* ----------------------------------------
              分頁 2：獎章與兌換 (Rewards)
              ---------------------------------------- */}
          {activeTab === 'rewards' && (
            <>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">獎章與贈品兌換</h2>
                <p className={`text-sm mt-1 ${subText}`}>把每天的微小進步，轉化為看得見的正向回饋。</p>
              </div>

              {/* 等級與 XP 總覽卡 */}
              <section className={`p-5 sm:p-6 rounded-2xl border ${card}`}>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-5">
                  <div>
                    <p className={`text-xs ${subText}`}>目前等級</p>
                    <p className="text-2xl font-bold text-[#6B8E7B] mt-0.5">Lv.{stats.level}</p>
                    <p className={`text-[11px] ${subText}`}>{getLevelTitle(stats.level)}</p>
                  </div>
                  <div>
                    <p className={`text-xs ${subText}`}>可用 XP</p>
                    <p className="text-2xl font-bold text-[#D99B66] mt-0.5">{stats.availableXp}</p>
                    <p className={`text-[11px] ${subText}`}>可兌換贈品</p>
                  </div>
                  <div>
                    <p className={`text-xs ${subText}`}>累計總 XP</p>
                    <p className="text-2xl font-bold mt-0.5">{stats.totalXp}</p>
                    <p className={`text-[11px] ${subText}`}>歷史累積</p>
                  </div>
                  <div>
                    <p className={`text-xs ${subText}`}>累計打卡</p>
                    <p className="text-2xl font-bold mt-0.5">{stats.totalCheckins}</p>
                    <p className={`text-[11px] ${subText}`}>標準 {stats.standardCount} / 降級 {stats.fallbackCount}</p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span>升級進度條</span>
                    <span>{stats.levelProgress} / 200 XP</span>
                  </div>
                  <div className={`w-full h-3 rounded-full overflow-hidden ${darkMode ? 'bg-white/10' : 'bg-black/10'}`}>
                    <div
                      className="h-full bg-gradient-to-r from-[#6B8E7B] to-[#D99B66] transition-all duration-500 rounded-full"
                      style={{ width: `${(stats.levelProgress / 200) * 100}%` }}
                    />
                  </div>
                </div>
              </section>

              {/* 獎章牆 */}
              <section className="space-y-3">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#D99B66]" />
                  獎章牆
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {badges.map((b) => {
                    const unlocked = isBadgeUnlocked(b);
                    return (
                      <div
                        key={b.id}
                        className={`p-4 rounded-2xl border flex items-center gap-3.5 transition ${card} ${
                          unlocked ? 'ring-1 ring-[#D99B66]/50' : 'opacity-60 grayscale'
                        }`}
                      >
                        <div className="text-3xl shrink-0">{b.icon}</div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-semibold text-sm truncate">{b.name}</h4>
                            {unlocked && <Check className="w-3.5 h-3.5 text-[#6B8E7B] shrink-0" />}
                          </div>
                          <p className={`text-xs mt-0.5 ${subText}`}>{b.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 贈品兌換商店 */}
              <section className="space-y-3">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Gift className="w-5 h-5 text-[#6B8E7B]" />
                  贈品兌換商店
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {rewards.map((reward) => {
                    const canAfford = stats.availableXp >= reward.cost;
                    return (
                      <div key={reward.id} className={`p-4 rounded-2xl border flex flex-col justify-between gap-4 ${card}`}>
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-semibold text-sm">{reward.title}</h4>
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#D99B66]/15 text-[#D99B66] shrink-0">
                              {reward.cost} XP
                            </span>
                          </div>
                          <p className={`text-xs mt-1.5 ${subText}`}>{reward.desc}</p>
                        </div>
                        <button
                          onClick={() => redeemReward(reward)}
                          disabled={!canAfford}
                          className={`w-full py-2 rounded-xl text-xs font-semibold transition ${
                            canAfford
                              ? 'bg-[#6B8E7B] text-white hover:opacity-90 cursor-pointer'
                              : `${subtleBg} ${subText} cursor-not-allowed`
                          }`}
                        >
                          {canAfford ? '立即兌換' : `還差 ${reward.cost - stats.availableXp} XP`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* 兌換紀錄 */}
              {redemptions.length > 0 && (
                <section className={`p-5 rounded-2xl border space-y-3 ${card}`}>
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <History className="w-4 h-4 text-[#6B8E7B]" />
                    最近兌換紀錄
                  </h3>
                  <div className="divide-y divide-inherit">
                    {redemptions.slice(0, 10).map((r) => (
                      <div key={r.id} className="py-2.5 flex items-center justify-between text-sm">
                        <span>{r.title}</span>
                        <span className={`text-xs ${subText}`}>
                          -{r.cost} XP · {r.date}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {/* ----------------------------------------
              分頁 3：後台管理 (Admin)
              ---------------------------------------- */}
          {activeTab === 'admin' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">後台管理中心</h2>
                  <p className={`text-sm mt-1 ${subText}`}>儀表板數據、習慣與獎勵設定，以及版本更新記錄。</p>
                </div>
                {user ? (
                  <div className={`px-3.5 py-2 rounded-xl border flex items-center gap-3 ${card}`}>
                    <div className="text-right">
                      <div className="text-xs font-semibold flex items-center justify-end gap-1.5">
                        {user.name}
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                            user.mode === 'firebase'
                              ? 'bg-[#6B8E7B]/15 text-[#6B8E7B]'
                              : 'bg-[#D99B66]/15 text-[#D99B66]'
                          }`}
                        >
                          {user.mode === 'firebase' ? 'Google 雲端' : 'Demo'}
                        </span>
                      </div>
                      <div className={`text-[11px] ${subText}`}>{user.email}</div>
                    </div>
                    <button
                      onClick={handleLogout}
                      title="登出"
                      className={`p-2 rounded-lg transition cursor-pointer ${subtleBg} hover:opacity-80`}
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                ) : null}
              </div>

              {!user ? (
                <section className={`p-8 sm:p-12 rounded-2xl border text-center space-y-4 ${card}`}>
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-[#6B8E7B]/15 text-[#6B8E7B] flex items-center justify-center">
                    <ShieldCheck className="w-7 h-7" />
                  </div>
                  <div className="max-w-md mx-auto">
                    <h3 className="text-lg font-bold">登入以管理微習慣飛輪</h3>
                    <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${subText}`}>
                      {isFirebaseConfigured
                        ? '已偵測到 Firebase 設定，點擊下方按鈕以 Google 帳號安全登入並同步雲端資料。'
                        : '目前尚未設定 Firebase .env，可使用本機示範模式體驗完整後台管理、參數設定與版本更新記錄。'}
                    </p>
                  </div>
                  <button
                    onClick={handleGoogleLogin}
                    disabled={authLoading}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6B8E7B] text-white text-sm font-semibold hover:opacity-90 transition cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    {authLoading ? '登入中...' : isFirebaseConfigured ? '使用 Google 帳號登入' : '以 Google 示範帳號登入'}
                  </button>
                </section>
              ) : (
                <>
                  {/* 後台子分頁切換 */}
                  <div className={`inline-flex p-1 rounded-xl border ${card}`}>
                    {[
                      { id: 'dashboard', label: '數據儀表板', icon: BarChart3 },
                      { id: 'settings', label: '參數與獎勵', icon: Settings },
                      { id: 'changelog', label: '版本更新記錄', icon: GitBranch },
                    ].map((t) => {
                      const Icon = t.icon;
                      const active = adminSubTab === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => setAdminSubTab(t.id)}
                          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer ${
                            active ? 'bg-[#6B8E7B] text-white' : `${subText} hover:opacity-80`
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* 子分頁 1：微習慣儀表板 */}
                  {adminSubTab === 'dashboard' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className={`p-4 rounded-2xl border ${card}`}>
                          <p className={`text-xs ${subText}`}>累計總 XP</p>
                          <p className="text-2xl font-bold mt-1 text-[#6B8E7B]">{stats.totalXp}</p>
                        </div>
                        <div className={`p-4 rounded-2xl border ${card}`}>
                          <p className={`text-xs ${subText}`}>總打卡次數</p>
                          <p className="text-2xl font-bold mt-1">{stats.totalCheckins}</p>
                        </div>
                        <div className={`p-4 rounded-2xl border ${card}`}>
                          <p className={`text-xs ${subText}`}>不連斷天數</p>
                          <p className="text-2xl font-bold mt-1 text-[#D99B66]">{stats.flywheelStreak}</p>
                        </div>
                        <div className={`p-4 rounded-2xl border ${card}`}>
                          <p className={`text-xs ${subText}`}>已兌換次數</p>
                          <p className="text-2xl font-bold mt-1">{redemptions.length}</p>
                        </div>
                      </div>

                      <div className={`p-5 rounded-2xl border ${card}`}>
                        <h3 className="font-bold text-sm mb-4">近 14 天 XP 飛輪曲線</h3>
                        <div className="h-64 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={stats.chartData}>
                              <CartesianGrid strokeDasharray="3 3" stroke={darkMode ? '#313834' : '#E4DFD5'} vertical={false} />
                              <XAxis dataKey="date" tick={{ fontSize: 11, fill: darkMode ? '#9BA39D' : '#6B706C' }} />
                              <YAxis tick={{ fontSize: 11, fill: darkMode ? '#9BA39D' : '#6B706C' }} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: darkMode ? '#212523' : '#FFFFFF',
                                  borderColor: darkMode ? '#313834' : '#E4DFD5',
                                  borderRadius: '12px',
                                  fontSize: '12px',
                                }}
                              />
                              <Bar dataKey="xp" name="獲得 XP" fill="#6B8E7B" radius={[6, 6, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 子分頁 2：參數與獎勵設定 */}
                  {adminSubTab === 'settings' && (
                    <div className="space-y-5">
                      {/* 習慣目標設定 */}
                      <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <h3 className="font-bold text-base">微習慣目標與 XP 參數</h3>
                          <div className="flex items-center gap-2 text-xs">
                            <span className={subText}>起床目標時間：</span>
                            <input
                              type="time"
                              value={wakeTarget}
                              onChange={(e) => setWakeTarget(e.target.value)}
                              className={`px-2.5 py-1 rounded-lg border text-xs outline-none ${inputCls}`}
                            />
                          </div>
                        </div>
                        <div className="space-y-3">
                          {habits.map((h) => (
                            <div key={h.id} className={`p-4 rounded-xl border space-y-2.5 ${darkMode ? 'border-[#313834] bg-[#171918]/50' : 'border-[#E4DFD5] bg-[#FAF8F4]'}`}>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <input
                                  type="text"
                                  value={h.title}
                                  onChange={(e) => handleUpdateHabit(h.id, 'title', e.target.value)}
                                  className={`px-3 py-1.5 rounded-lg border text-sm font-medium outline-none ${inputCls}`}
                                  placeholder="習慣名稱"
                                />
                                <input
                                  type="text"
                                  value={h.fallback}
                                  onChange={(e) => handleUpdateHabit(h.id, 'fallback', e.target.value)}
                                  className={`px-3 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                                  placeholder="降級版說明"
                                />
                              </div>
                              <div className="flex items-center gap-4 text-xs">
                                <label className="flex items-center gap-1.5">
                                  <span className={subText}>標準版 XP：</span>
                                  <input
                                    type="number"
                                    value={h.xpStandard}
                                    onChange={(e) => handleUpdateHabit(h.id, 'xpStandard', e.target.value)}
                                    className={`w-16 px-2 py-1 rounded-lg border text-xs outline-none ${inputCls}`}
                                  />
                                </label>
                                <label className="flex items-center gap-1.5">
                                  <span className={subText}>降級版 XP：</span>
                                  <input
                                    type="number"
                                    value={h.xpFallback}
                                    onChange={(e) => handleUpdateHabit(h.id, 'xpFallback', e.target.value)}
                                    className={`w-16 px-2 py-1 rounded-lg border text-xs outline-none ${inputCls}`}
                                  />
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>

                      {/* 贈品管理 */}
                      <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
                        <h3 className="font-bold text-base">贈品商店管理</h3>
                        <form onSubmit={handleAddReward} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <input
                            type="text"
                            value={newRewardTitle}
                            onChange={(e) => setNewRewardTitle(e.target.value)}
                            placeholder="贈品名稱"
                            className={`sm:col-span-4 px-3 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
                          />
                          <input
                            type="text"
                            value={newRewardDesc}
                            onChange={(e) => setNewRewardDesc(e.target.value)}
                            placeholder="簡短說明（選填）"
                            className={`sm:col-span-4 px-3 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
                          />
                          <input
                            type="number"
                            value={newRewardCost}
                            onChange={(e) => setNewRewardCost(e.target.value)}
                            min={10}
                            className={`sm:col-span-2 px-3 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
                          />
                          <button
                            type="submit"
                            className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#6B8E7B] text-white text-sm font-semibold flex items-center justify-center gap-1 cursor-pointer hover:opacity-90"
                          >
                            <Plus className="w-4 h-4" /> 新增
                          </button>
                        </form>
                        <div className="divide-y divide-inherit">
                          {rewards.map((r) => (
                            <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                              <div>
                                <span className="font-medium">{r.title}</span>
                                <span className={`ml-2 text-xs ${subText}`}>{r.cost} XP</span>
                              </div>
                              <button
                                onClick={() => handleDeleteReward(r.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                title="刪除贈品"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>

                      {/* 獎章管理 */}
                      <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
                        <h3 className="font-bold text-base">獎章牆管理</h3>
                        <form onSubmit={handleAddBadge} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <input
                            type="text"
                            value={newBadgeIcon}
                            onChange={(e) => setNewBadgeIcon(e.target.value)}
                            placeholder="圖示"
                            className={`sm:col-span-2 px-3 py-2 rounded-xl border text-sm text-center outline-none ${inputCls}`}
                          />
                          <input
                            type="text"
                            value={newBadgeName}
                            onChange={(e) => setNewBadgeName(e.target.value)}
                            placeholder="獎章名稱"
                            className={`sm:col-span-4 px-3 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
                          />
                          <input
                            type="number"
                            value={newBadgeReqXp}
                            onChange={(e) => setNewBadgeReqXp(e.target.value)}
                            placeholder="所需 XP"
                            className={`sm:col-span-3 px-3 py-2 rounded-xl border text-sm outline-none ${inputCls}`}
                          />
                          <button
                            type="submit"
                            className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#D99B66] text-white text-sm font-semibold flex items-center justify-center gap-1 cursor-pointer hover:opacity-90"
                          >
                            <Plus className="w-4 h-4" /> 新增獎章
                          </button>
                        </form>
                        <div className="divide-y divide-inherit">
                          {badges.map((b) => (
                            <div key={b.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                              <div className="flex items-center gap-2">
                                <span>{b.icon}</span>
                                <span className="font-medium">{b.name}</span>
                                <span className={`text-xs ${subText}`}>{b.desc}</span>
                              </div>
                              <button
                                onClick={() => handleDeleteBadge(b.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                title="刪除獎章"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>
                  )}

                  {/* 子分頁 3：版本更新記錄 (Version Bump / Changelog) */}
                  {adminSubTab === 'changelog' && (
                    <div className="space-y-5">
                      <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-base flex items-center gap-2">
                              版本更新發布 (Version Bump)
                              <span className="text-xs px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B]">
                                目前 {latestVersion}
                              </span>
                            </h3>
                            <p className={`text-xs mt-1 ${subText}`}>
                              填寫更新說明後，點擊 Major / Minor / Patch 即可快速升版並寫入時間軸。
                            </p>
                          </div>
                          <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full ${subtleBg} ${subText}`}>
                            {versionSyncMode === 'firebase' ? (
                              <>
                                <Cloud className="w-3.5 h-3.5 text-[#6B8E7B]" /> Firestore app_versions
                              </>
                            ) : (
                              <>
                                <HardDrive className="w-3.5 h-3.5 text-[#D99B66]" /> localStorage 備援
                              </>
                            )}
                          </span>
                        </div>

                        <textarea
                          rows={2}
                          value={bumpNote}
                          onChange={(e) => setBumpNote(e.target.value)}
                          placeholder="請輸入這次版本的更新內容（例如：優化不連斷飛輪提示、調整贈品兌換介面）..."
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none resize-none ${inputCls}`}
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {[
                            { type: 'Major', desc: '重大架構改版', cls: 'bg-rose-600/90 hover:bg-rose-600 text-white' },
                            { type: 'Minor', desc: '新增功能模組', cls: 'bg-[#6B8E7B] hover:opacity-90 text-white' },
                            { type: 'Patch', desc: '修復與微調', cls: 'bg-[#D99B66] hover:opacity-90 text-white' },
                          ].map((btn) => (
                            <button
                              key={btn.type}
                              onClick={() => handleBumpVersion(btn.type)}
                              className={`p-3 rounded-xl text-left transition cursor-pointer ${btn.cls}`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-sm">{btn.type} 升版</span>
                                <span className="text-xs opacity-90 font-mono">{bumpSemver(latestVersion, btn.type)}</span>
                              </div>
                              <p className="text-[11px] opacity-85 mt-0.5">{btn.desc}</p>
                            </button>
                          ))}
                        </div>
                      </section>

                      {/* 歷史版本時間軸 */}
                      <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
                        <h3 className="font-bold text-base flex items-center gap-2">
                          <History className="w-4 h-4 text-[#6B8E7B]" />
                          歷史版本時間軸
                        </h3>
                        <div className="relative pl-5 space-y-5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[#6B8E7B]/25">
                          {versions.map((v, idx) => (
                            <div key={v.id} className="relative">
                              <span
                                className={`absolute -left-5 top-1.5 w-3.5 h-3.5 rounded-full border-2 ${
                                  idx === 0
                                    ? 'bg-[#6B8E7B] border-[#6B8E7B]'
                                    : `${darkMode ? 'bg-[#212523]' : 'bg-white'} border-[#6B8E7B]/60`
                                }`}
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold font-mono text-sm">{v.version}</span>
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                    v.type === 'Major'
                                      ? 'bg-rose-500/15 text-rose-500'
                                      : v.type === 'Minor'
                                      ? 'bg-[#6B8E7B]/15 text-[#6B8E7B]'
                                      : 'bg-[#D99B66]/15 text-[#D99B66]'
                                  }`}
                                >
                                  {v.type}
                                </span>
                                <span className={`text-xs ${subText}`}>{v.date}</span>
                              </div>
                              <p className={`text-sm mt-1 leading-relaxed ${subText}`}>{v.note}</p>
                            </div>
                          ))}
                        </div>
                      </section>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>

      {/* ==========================================
          手機版底部固定導覽列 (RWD: md 以下顯示)
          ========================================== */}
      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-md grid grid-cols-4 ${
          darkMode ? 'bg-[#212523]/95 border-[#313834]' : 'bg-white/95 border-[#E4DFD5]'
        }`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`relative py-2.5 flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition cursor-pointer ${
                active ? 'text-[#6B8E7B]' : subText
              }`}
            >
              <span className="relative">
                <Icon className="w-5 h-5" />
                {item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#6B8E7B] text-white text-[9px] font-bold flex items-center justify-center">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
