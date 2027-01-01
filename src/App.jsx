import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Sun, Moon, Bike, BookOpen, CheckCircle2, Flame, Trophy,
  Gift, Settings, BarChart3, History, LogIn, LogOut,
  Award, Sparkles, GitBranch, ShieldCheck, Calendar,
  Cloud, HardDrive, AlertCircle, Check, Archive, Save,
  ChevronLeft, ChevronRight, Clock, X, Shield, PauseCircle,
  PlayCircle, SlidersHorizontal, SkipForward, Download,
  KeyRound, UploadCloud
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid
} from 'recharts';
import { signInWithPopup, signOut as firebaseSignOut, onAuthStateChanged } from 'firebase/auth';
import { collection, addDoc, getDocs, query, orderBy, doc, setDoc, deleteDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  isFirebaseConfigured,
  isGooglePopupReady,
  oauthFirebaseAuth,
  oauthGoogleProvider,
} from './firebase';
import ArchiveTab from './components/ArchiveTab';
import AdminSettingsPanel from './components/AdminSettingsPanel';
import AdminTab from './components/AdminTab';
import OnboardingModal from './components/OnboardingModal';
import FlywheelHeatmapCard, {
  MISS_REASON_LABEL_MAP,
  MISS_REASON_OPTIONS,
} from './components/FlywheelHeatmapCard';
import {
  PERMISSIONS,
  ROLE_LABELS,
  ROLES,
  getRoleLimits,
  hasPermission,
} from '../shared/rbac';
import { api } from './utils/api';
import {
  BADGE_CONDITION_META,
  DEFAULT_BADGES_V2,
  DEFAULT_HABITS_V2,
  DEFAULT_REWARDS_V2,
  DEFAULT_USER_META_V2,
  DEFAULT_VERSIONS_V2,
  HABIT_PERIOD_META,
} from './data/templates';
import {
  deriveRecordsFromLogs,
  migrateV1ToV2,
  normalizeTimeInText,
  normalizeWakeTime,
} from './utils/migration';
import {
  todayStr,
  offsetDateStr,
  formatWeekday,
  formatClockTime,
  formatSaveTime,
  formatRedeemDate,
  loadState,
  saveState,
  EMPTY_REFLECTION,
  normalizeLogEntry,
  countReflectionLines,
  hasLogContent,
  isDayDirty,
  exportBackupJson,
  exportLogsCsv,
  mergeLogs,
} from './utils/archive';
import { pickCelebrateQuote, playCelebrateChime } from './utils/celebrate';

// ==========================================
// v2.0.0 版本更新說明草稿（供後台「版本更新記錄」模組直接檢視與發布）
// ==========================================
export const V2_RELEASE_DRAFT_NOTE =
  'v2.0.0 重大升級：新增 90 秒情境式新手引導（「承諾我的飛輪目標」）、打卡 Celebrate 即時慶祝微互動與正向短句、三態打卡（標準版／降級版／合理跳過）、2 個飛輪護盾與旅遊生病暫停模式、近 7/30/90 天飛輪熱力圖與連續 3 天阻力診斷快速微調；同步完成 URL 路由、睡前反省雙向聯動、兌換核銷紀錄、JSON/CSV 完整備份還原、PWA Manifest 與 V1→V2 無損資料遷移。';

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
// 2. URL 路由對應（支援 /、/archive、/habits、/rewards、/admin 與瀏覽器上下頁）
// ==========================================
const TAB_TO_PATH = {
  today: '/',
  archive: '/archive',
  habits: '/habits',
  rewards: '/rewards',
  admin: '/admin',
};

const parseRouteFromLocation = () => {
  if (typeof window === 'undefined') return { tab: 'today', normalizedPath: '/' };
  const rawHash = window.location.hash.replace(/^#/, '');
  const candidate = rawHash.startsWith('/') ? rawHash : window.location.pathname;
  const clean = candidate.replace(/\/+$/, '') || '/';

  if (clean === '/habits' || clean === '/settings') return { tab: 'habits', normalizedPath: '/habits' };
  if (clean === '/rewards') return { tab: 'rewards', normalizedPath: '/rewards' };
  if (clean === '/admin' || clean.startsWith('/admin/')) return { tab: 'admin', normalizedPath: '/admin' };
  if (clean === '/archive') return { tab: 'archive', normalizedPath: '/archive' };
  return { tab: 'today', normalizedPath: '/' };
};

// 狀態循環：none -> standard -> fallback -> none
const NEXT_STATUS = {
  none: 'standard',
  standard: 'fallback',
  fallback: 'none',
  skipped: 'standard',
  freeze_used: 'standard',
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
  if (name === 'sparkles') return <Sparkles className={cls} />;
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

const formatHabitDisplayTitle = (habit, wakeTargetTime) => {
  const normalizedWake = normalizeWakeTime(wakeTargetTime);
  if (habit.id === 'wake_up') {
    const stripped = habit.title.replace(/^\d{1,2}:\d{2}\s*/, '');
    return `${normalizedWake} ${stripped || '起床 + 見自然光'}`;
  }
  return normalizeTimeInText(habit.title);
};

// 列舉起訖日期之間的所有 YYYY-MM-DD（最多 180 天保護）
const enumerateDateRange = (startStr, endStr) => {
  const dates = [];
  if (!startStr || !endStr || endStr < startStr) return dates;
  let cursor = startStr;
  let guard = 0;
  while (cursor <= endStr && guard < 180) {
    dates.push(cursor);
    cursor = offsetDateStr(1, cursor);
    guard += 1;
  }
  return dates;
};

// ==========================================
// 3. 主應用程式 App
// ==========================================
export default function App() {
  // 啟動時先執行一次無損遷移 migrateV1ToV2()
  const bootStateRef = useRef(null);
  if (!bootStateRef.current) {
    bootStateRef.current = migrateV1ToV2();
  }
  const boot = bootStateRef.current;

  // 主題與 URL 路由導覽
  const [darkMode, setDarkMode] = useState(() => loadState('mhf_dark', false));
  const [activeTab, setActiveTab] = useState(() => parseRouteFromLocation().tab); // today | archive | habits | rewards | admin
  const [habitsSubTab, setHabitsSubTab] = useState('settings'); // settings | dashboard
  const [adminSubTab, setAdminSubTab] = useState('dashboard'); // dashboard | settings | changelog

  // Cloudflare Worker RBAC 認證狀態（guest | member | friend | admin）
  const [cfRole, setCfRole] = useState(ROLES.GUEST);
  const [cfUser, setCfUser] = useState(null);
  const [cfOauthConfigured, setCfOauthConfigured] = useState(false);
  const [cfAuthMode, setCfAuthMode] = useState('none');
  const [cfSigningIn, setCfSigningIn] = useState(false);
  const [cfApiAvailable, setCfApiAvailable] = useState(false);
  const [cfStateLoaded, setCfStateLoaded] = useState(false);
  const [pendingInvite, setPendingInvite] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const [redeemingInvite, setRedeemingInvite] = useState(false);
  const [guestMigrationBanner, setGuestMigrationBanner] = useState(null);
  const [migratingGuest, setMigratingGuest] = useState(false);
  const d1SyncTimerRef = useRef(null);

  // 相容原有 Firebase Auth 狀態（選用）
  const [user, setUser] = useState(() => loadState('mhf_user', null));
  const [authLoading, setAuthLoading] = useState(false);

  const isCloudD1Mode = Boolean(cfUser && hasPermission(cfRole, PERMISSIONS.CLOUD_SYNC));
  const isAdminRole = hasPermission(cfRole, PERMISSIONS.USER_MANAGE);
  const roleLimits = getRoleLimits(cfRole);

  // V2 核心資料（Local-First，自動同步至 localStorage）
  const [userMeta, setUserMeta] = useState(() => boot.userMeta);
  const [habits, setHabits] = useState(() => boot.habits);
  const [logs, setLogs] = useState(() => boot.logs);
  const [rewards, setRewards] = useState(() => boot.rewards);
  const [badges, setBadges] = useState(() => boot.badges);
  const [redemptions, setRedemptions] = useState(() => boot.redemptions);
  const [versions, setVersions] = useState(() => boot.versions);
  const [versionSyncMode, setVersionSyncMode] = useState(isFirebaseConfigured ? 'firebase' : 'local');
  const [logSyncMode, setLogSyncMode] = useState(isFirebaseConfigured ? 'firebase' : 'local');

  // 新手引導手動觸發開關
  const [manualOnboardingOpen, setManualOnboardingOpen] = useState(false);

  // 打卡慶祝動畫與卡片快速微調／跳過選單狀態
  const [celebrationAnim, setCelebrationAnim] = useState(null); // { habitId, variant, seq }
  const [skipPickerHabitId, setSkipPickerHabitId] = useState(null);
  const [quickEditHabitId, setQuickEditHabitId] = useState(null);

  // 打卡日期與存檔同步狀態
  const [selectedDate, setSelectedDate] = useState(() => todayStr());
  const [storageError, setStorageError] = useState(null);
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [isSyncingLogs, setIsSyncingLogs] = useState(false);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState('');

  // UI 互動與 v2.0.0 版本升版說明草稿
  const [xpToast, setXpToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [bumpNote, setBumpNote] = useState(() => {
    const topVer = (boot.versions?.[0]?.version || 'v1.4.0').replace(/^v/, '');
    return topVer.startsWith('1.') ? V2_RELEASE_DRAFT_NOTE : '';
  });

  const wakeTarget = normalizeWakeTime(userMeta.wakeTargetTime);

  const navigateToTab = useCallback((nextTab) => {
    const targetPath = TAB_TO_PATH[nextTab] || '/';
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const currentClean = window.location.pathname.replace(/\/+$/, '') || '/';
      if (currentClean !== targetPath || window.location.hash) {
        window.history.pushState({ tab: nextTab }, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const { tab, normalizedPath } = parseRouteFromLocation();
    if (window.location.hash.startsWith('#/')) {
      window.history.replaceState({ tab }, '', normalizedPath);
    }
    const handlePopState = () => {
      setActiveTab(parseRouteFromLocation().tab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const persistLocal = useCallback((key, val) => {
    const res = saveState(key, val);
    if (!res.ok) {
      setStorageError(res.error);
    }
  }, []);

  const markAutoSaved = useCallback(() => {
    setLastAutoSavedAt(formatClockTime(new Date()));
  }, []);

  // 安全同步儲存 localStorage
  useEffect(() => persistLocal('mhf_dark', darkMode), [darkMode, persistLocal]);
  useEffect(() => persistLocal('mhf_user', user), [user, persistLocal]);
  useEffect(() => {
    persistLocal('mhf_meta', userMeta);
    persistLocal('mhf_wake_target', normalizeWakeTime(userMeta.wakeTargetTime));
  }, [userMeta, persistLocal]);
  useEffect(() => persistLocal('mhf_habits', habits), [habits, persistLocal]);
  useEffect(() => {
    persistLocal('mhf_logs', logs);
    const { checkins, reflections } = deriveRecordsFromLogs(logs, habits);
    persistLocal('mhf_checkins', checkins);
    persistLocal('mhf_reflections', reflections);
  }, [logs, habits, persistLocal]);
  useEffect(() => persistLocal('mhf_rewards', rewards), [rewards, persistLocal]);
  useEffect(() => persistLocal('mhf_badges', badges), [badges, persistLocal]);
  useEffect(() => persistLocal('mhf_redemptions', redemptions), [redemptions, persistLocal]);
  useEffect(() => persistLocal('mhf_versions', versions), [versions, persistLocal]);

  // Firebase Auth 監聽
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return undefined;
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
    if (!isFirebaseConfigured || !db) return undefined;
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
    if (!isFirebaseConfigured || !db || user?.mode !== 'firebase' || !user?.uid) return undefined;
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

  const showToast = useCallback((msg, duration = 2400) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setXpToast(msg);
    toastTimerRef.current = setTimeout(() => {
      setXpToast(null);
      toastTimerRef.current = null;
    }, duration);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (d1SyncTimerRef.current) clearTimeout(d1SyncTimerRef.current);
  }, []);

  // Cloudflare Worker RBAC 啟動驗證、?invite= 處理與 Cloudflare D1 雲端狀態載入
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const inviteFromUrl = (params.get('invite') || '').trim().toUpperCase();
    const authParam = params.get('auth');
    const authError = params.get('auth_error');

    if (inviteFromUrl) {
      setPendingInvite(inviteFromUrl);
      setInviteInput(inviteFromUrl);
    }

    if (authParam || authError) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('auth');
      cleanUrl.searchParams.delete('auth_error');
      if (authParam === 'invited') cleanUrl.searchParams.delete('invite');
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
    }

    (async () => {
      const [meRes, verRes] = await Promise.all([api.getMe(), api.getVersions()]);
      if (!active) return;

      if (verRes.ok && Array.isArray(verRes.data?.versions) && verRes.data.versions.length > 0) {
        setVersions(verRes.data.versions);
        setVersionSyncMode('d1');
      }

      if (meRes.ok) {
        setCfApiAvailable(true);
        const mode = meRes.data.authMode || 'none';
        setCfAuthMode(mode);
        setCfOauthConfigured(
          Boolean(meRes.data.oauthConfigured) && (mode !== 'firebase_popup' || isGooglePopupReady)
        );

        if (meRes.data.suspended) {
          setCfRole(ROLES.GUEST);
          setCfUser(null);
          showToast('此帳號已被停用，目前為本機訪客模式', 3500);
        } else if (meRes.data.authenticated && meRes.data.user) {
          setCfRole(meRes.data.role || ROLES.MEMBER);
          setCfUser(meRes.data.user);
          setLogSyncMode('d1');

          const v2Res = await api.getMyV2State();
          if (active && v2Res.ok) {
            if (v2Res.data?.state) {
              const s = v2Res.data.state;
              if (s.userMeta) setUserMeta((prev) => ({ ...prev, ...s.userMeta }));
              if (Array.isArray(s.habits) && s.habits.length > 0) setHabits(s.habits);
              if (s.logs && typeof s.logs === 'object') setLogs(s.logs);
              if (Array.isArray(s.rewards)) setRewards(s.rewards);
              if (Array.isArray(s.badges)) setBadges(s.badges);
              if (Array.isArray(s.redemptions)) setRedemptions(s.redemptions);

              // 若本機仍有未合併的訪客打卡紀錄，提示一鍵合併
              const localLogs = loadState('mhf_logs', {});
              const localDays = Object.entries(localLogs || {}).filter(
                ([k, v]) => hasLogContent(v) && !s.logs?.[k]
              ).length;
              const dismissed = loadState(`mhf_guest_migrated_${meRes.data.user.id}`, false);
              if (!dismissed && localDays > 0) {
                setGuestMigrationBanner({ dayCount: localDays });
              }
            }
            setCfStateLoaded(true);
          }

          if (authParam === 'invited') {
            showToast('歡迎加入！已以好友邀請碼升級並啟用 Cloudflare D1 雲端同步', 3200);
          } else if (authParam === 'success') {
            showToast(`歡迎回來，${meRes.data.user.name}！`, 2400);
          }
        } else {
          setCfRole(ROLES.GUEST);
          setCfUser(null);
        }
      } else {
        setCfApiAvailable(false);
        setCfRole(ROLES.GUEST);
        setCfUser(null);
      }

      if (authError) {
        const errorMap = {
          oauth_not_configured: '站長尚未設定 Google OAuth 金鑰，目前可先以訪客本機模式完整使用',
          oauth_cancelled: '已取消 Google 登入',
          invalid_state: '登入驗證已逾時，請再試一次',
          account_suspended: '此帳號已被停用，請聯繫站長',
        };
        showToast(errorMap[authError] || '登入失敗，請稍後再試', 3500);
      }
    })();

    return () => {
      active = false;
    };
  }, [showToast]);

  // 登入 Cloudflare D1 模式後，防抖動自動同步 V2 完整個人狀態至 /api/me/v2-state
  useEffect(() => {
    if (!isCloudD1Mode || !cfStateLoaded) return undefined;
    if (d1SyncTimerRef.current) clearTimeout(d1SyncTimerRef.current);
    d1SyncTimerRef.current = setTimeout(() => {
      api.saveMyV2State({ userMeta, habits, logs, rewards, badges, redemptions }).then((res) => {
        if (res.ok) {
          setLogSyncMode('d1');
        }
      });
    }, 900);
    return () => {
      if (d1SyncTimerRef.current) clearTimeout(d1SyncTimerRef.current);
    };
  }, [isCloudD1Mode, cfStateLoaded, userMeta, habits, logs, rewards, badges, redemptions]);

  const currentDate = todayStr();
  const yesterdayDate = offsetDateStr(-1);
  const twoDaysAgoDate = offsetDateStr(-2);
  const isViewingToday = selectedDate === currentDate;

  const isPausedNow = Boolean(userMeta.pauseUntil && userMeta.pauseUntil >= currentDate);

  const pausedDatesSet = useMemo(() => {
    const set = new Set(Array.isArray(userMeta.pausedDates) ? userMeta.pausedDates : []);
    if (userMeta.pauseUntil && userMeta.pauseUntil >= currentDate) {
      enumerateDateRange(currentDate, userMeta.pauseUntil).forEach((d) => set.add(d));
    }
    return set;
  }, [userMeta.pausedDates, userMeta.pauseUntil, currentDate]);

  const activeHabits = useMemo(
    () => habits.filter((h) => h.isActive !== false).sort((a, b) => a.order - b.order),
    [habits]
  );

  const activeLog = useMemo(
    () => normalizeLogEntry(logs[selectedDate]),
    [logs, selectedDate]
  );

  // ==========================================
  // 4. 數據、不連斷飛輪、護盾觸發與阻力診斷計算
  // ==========================================
  const stats = useMemo(() => {
    let totalXp = 0;
    let totalCheckins = 0;
    let standardCount = 0;
    let fallbackCount = 0;
    let recordedDaysCount = 0;
    let archivedDaysCount = 0;
    let earliestLogDate = null;

    const habitMap = new Map(habits.map((h) => [h.id, h]));

    Object.entries(logs).forEach(([dateKey, day]) => {
      if (hasLogContent(day)) {
        recordedDaysCount += 1;
        if (!earliestLogDate || dateKey < earliestLogDate) {
          earliestLogDate = dateKey;
        }
      }
      if (day?.archivedAt) archivedDaysCount += 1;
      const statuses = day?.statuses || {};
      Object.entries(statuses).forEach(([habitId, s]) => {
        const h = habitMap.get(habitId);
        const recXp = day?.records?.[habitId]?.xpEarned;
        if (s === 'standard') {
          totalXp += typeof recXp === 'number' ? recXp : Number(h?.standardXp ?? 30) || 0;
          totalCheckins += 1;
          standardCount += 1;
        } else if (s === 'fallback') {
          totalXp += typeof recXp === 'number' ? recXp : Number(h?.fallbackXp ?? 15) || 0;
          totalCheckins += 1;
          fallbackCount += 1;
        }
      });
    });

    const spentXp = redemptions.reduce((sum, r) => sum + (Number(r.costXp) || 0), 0);
    const availableXp = Math.max(0, totalXp - spentXp);
    const level = Math.floor(totalXp / 200) + 1;
    const levelProgress = totalXp % 200;

    const selectedStatuses = logs[selectedDate]?.statuses || {};
    const selectedDoneCount = activeHabits.filter((h) => {
      const st = selectedStatuses[h.id];
      return st === 'standard' || st === 'fallback' || st === 'skipped' || st === 'freeze_used';
    }).length;

    // 判斷某日狀態：'active'（有標準/降級/護盾） | 'neutral'（暫停模式或啟用習慣皆合理跳過） | 'missed'
    const classifyDay = (dateKey) => {
      const st = logs[dateKey]?.statuses || {};
      const hasActiveDone = Object.values(st).some(
        (s) => s === 'standard' || s === 'fallback' || s === 'freeze_used'
      );
      if (hasActiveDone) return 'active';

      const hasSkip = Object.values(st).some((s) => s === 'skipped');
      if (pausedDatesSet.has(dateKey) || hasSkip) return 'neutral';
      return 'missed';
    };

    const yClass = classifyDay(yesterdayDate);
    const missedYesterdayAll =
      !isPausedNow &&
      yClass === 'missed' &&
      recordedDaysCount > 0 &&
      Boolean(earliestLogDate && earliestLogDate < currentDate);

    // 計算「不連斷兩天」連續天數
    const computeStreakFrom = (startOffset, pretendYesterdayFrozen = false) => {
      let streak = 0;
      let allowedGap = true;
      for (let i = startOffset; i < 120; i++) {
        const k = offsetDateStr(-i);
        const cls = pretendYesterdayFrozen && k === yesterdayDate ? 'active' : classifyDay(k);
        if (cls === 'active') {
          streak += 1;
          allowedGap = true;
        } else if (cls === 'neutral') {
          continue;
        } else if (i === 0) {
          continue;
        } else if (allowedGap) {
          allowedGap = false;
        } else {
          break;
        }
      }
      return streak;
    };

    const flywheelStreak = computeStreakFrom(0, false);

    // P1-2 自動護盾偵測：若因連續兩天未完成而使原本 > 0 的連續天數歸零，提示是否用 1 個護盾守住
    let shieldRescueStreak = 0;
    if (
      !isPausedNow &&
      userMeta.freezesRemaining > 0 &&
      userMeta.shieldDismissedDate !== yesterdayDate &&
      flywheelStreak === 0 &&
      classifyDay(yesterdayDate) === 'missed' &&
      classifyDay(twoDaysAgoDate) === 'missed'
    ) {
      const rescued = computeStreakFrom(0, true);
      // 扣除 pretend 昨天那 1 天，若原本就有累積飛輪天數 (> 0)，代表確實因連斷兩天即將歸零
      const priorStreak = Math.max(0, rescued - 1);
      if (priorStreak > 0) {
        shieldRescueStreak = priorStreak;
      }
    }

    // P1-4 阻力診斷規則引擎：某啟用中習慣連續 3 天為 fallback、skipped 或未打卡
    const resistanceHabitIds = new Set();
    if (!isPausedNow) {
      const past3Window = [offsetDateStr(-3), offsetDateStr(-2), offsetDateStr(-1)];
      const todayIncludedWindow = [offsetDateStr(-2), offsetDateStr(-1), currentDate];

      activeHabits.forEach((h) => {
        const checkWindow = (win, requireTodayExplicit) => {
          if (win.some((d) => pausedDatesSet.has(d))) return false;
          if (requireTodayExplicit) {
            const todaySt = logs[currentDate]?.statuses?.[h.id] || 'none';
            if (todaySt !== 'fallback' && todaySt !== 'skipped') return false;
          }

          const allNonStandard = win.every((d) => {
            const st = logs[d]?.statuses?.[h.id] || 'none';
            return st === 'fallback' || st === 'skipped' || st === 'none';
          });
          if (!allNonStandard) return false;

          // 確保使用者已開始使用滿 3 天，或這 3 天皆明確標記了降級／跳過（避免新用戶第 1 天誤報）
          const allExplicitFbOrSkip = win.every((d) => {
            const st = logs[d]?.statuses?.[h.id];
            return st === 'fallback' || st === 'skipped';
          });
          const hasHistoryBeforeWindow = Boolean(earliestLogDate && earliestLogDate <= win[0]);
          return allExplicitFbOrSkip || hasHistoryBeforeWindow;
        };

        if (checkWindow(past3Window, false) || checkWindow(todayIncludedWindow, true)) {
          resistanceHabitIds.add(h.id);
        }
      });
    }

    // 近 14 天 XP 飛輪統計數據
    const chartData = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const dayEntry = logs[key];
      const dayStatuses = dayEntry?.statuses || {};
      let dayXp = 0;
      Object.entries(dayStatuses).forEach(([habitId, s]) => {
        const h = habitMap.get(habitId);
        const recXp = dayEntry?.records?.[habitId]?.xpEarned;
        if (s === 'standard') dayXp += typeof recXp === 'number' ? recXp : Number(h?.standardXp ?? 30) || 0;
        if (s === 'fallback') dayXp += typeof recXp === 'number' ? recXp : Number(h?.fallbackXp ?? 15) || 0;
      });
      chartData.push({
        date: `${d.getMonth() + 1}/${d.getDate()}`,
        xp: dayXp,
      });
    }

    const totalPossibleToday = activeHabits.length || 1;
    const completionRate = Math.min(100, Math.round((selectedDoneCount / totalPossibleToday) * 100));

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
      shieldRescueStreak,
      resistanceHabitIds,
      chartData,
    };
  }, [
    logs,
    habits,
    activeHabits,
    redemptions,
    pausedDatesSet,
    isPausedNow,
    userMeta.freezesRemaining,
    userMeta.shieldDismissedDate,
    currentDate,
    selectedDate,
    yesterdayDate,
    twoDaysAgoDate,
  ]);

  // 觸發 Celebrate 動畫與選用音效
  const triggerCelebration = (habitId, variant) => {
    setCelebrationAnim((prev) => ({
      habitId,
      variant,
      seq: (prev?.seq || 0) + 1,
    }));
    if (userMeta.celebrationSoundEnabled) {
      playCelebrateChime(variant);
    }
  };

  // 設定習慣打卡狀態（支援 standard / fallback / skipped / freeze_used / none）
  const setHabitStatus = (habit, next, options = {}) => {
    const { missReason = undefined, silentToast = false } = options;
    const prev = activeLog.statuses?.[habit.id] || 'none';
    const prevReason = activeLog.records?.[habit.id]?.missReason;
    if (prev === next && prevReason === missReason) return;

    const xpOf = (s) =>
      s === 'standard' ? Number(habit.standardXp) || 0 : s === 'fallback' ? Number(habit.fallbackXp) || 0 : 0;

    const nowIso = new Date().toISOString();
    setLogs((prevLogs) => {
      const base = normalizeLogEntry(prevLogs[selectedDate]);
      const nextStatuses = { ...base.statuses };
      const nextRecords = { ...(base.records || {}) };

      if (next === 'none') {
        delete nextStatuses[habit.id];
        delete nextRecords[habit.id];
      } else {
        nextStatuses[habit.id] = next;
        nextRecords[habit.id] = {
          date: selectedDate,
          habitId: habit.id,
          status: next,
          xpEarned: xpOf(next),
          ...(missReason ? { missReason } : {}),
          completedAt: nowIso,
        };
      }

      return {
        ...prevLogs,
        [selectedDate]: {
          ...base,
          statuses: nextStatuses,
          records: nextRecords,
          updatedAt: nowIso,
        },
      };
    });

    if (next === 'standard' || next === 'fallback') {
      triggerCelebration(habit.id, next);
      setSkipPickerHabitId((curr) => (curr === habit.id ? null : curr));
    }

    if (silentToast) return;

    if (next === 'skipped') {
      const reasonText = missReason ? `（${MISS_REASON_LABEL_MAP[missReason]}）` : '';
      showToast(`已標記今天合理跳過${reasonText} · 飛輪不中斷`, 2200);
      return;
    }

    const diff = xpOf(next) - xpOf(prev);
    if (diff > 0) {
      showToast(`+${diff} XP · ${pickCelebrateQuote()}`, 2500);
    } else if (diff < 0) {
      showToast(`${diff} XP`, 1500);
    }
  };

  // 循環切換習慣狀態
  const toggleHabit = (habit) => {
    const prev = activeLog.statuses?.[habit.id] || 'none';
    setHabitStatus(habit, NEXT_STATUS[prev] || 'standard');
  };

  // P1-2：使用 1 個飛輪護盾守護昨日斷點
  const handleUseFlywheelShield = () => {
    if (userMeta.freezesRemaining <= 0) return;
    const targetHabit = activeHabits[0] || habits[0];
    if (!targetHabit) return;

    const nowIso = new Date().toISOString();
    setLogs((prevLogs) => {
      const base = normalizeLogEntry(prevLogs[yesterdayDate]);
      return {
        ...prevLogs,
        [yesterdayDate]: {
          ...base,
          statuses: {
            ...base.statuses,
            [targetHabit.id]: 'freeze_used',
          },
          records: {
            ...(base.records || {}),
            [targetHabit.id]: {
              date: yesterdayDate,
              habitId: targetHabit.id,
              status: 'freeze_used',
              xpEarned: 0,
              note: '使用飛輪護盾守護連續天數',
              completedAt: nowIso,
            },
          },
          updatedAt: nowIso,
        },
      };
    });

    setUserMeta((prev) => ({
      ...prev,
      freezesRemaining: Math.max(0, (prev.freezesRemaining || 0) - 1),
      shieldDismissedDate: null,
    }));

    if (userMeta.celebrationSoundEnabled) {
      playCelebrateChime('standard');
    }
    showToast('🛡️ 已使用 1 個飛輪護盾，成功守住連續飛輪天數！', 2600);
  };

  const handleDismissFlywheelShield = () => {
    setUserMeta((prev) => ({
      ...prev,
      shieldDismissedDate: yesterdayDate,
    }));
    showToast('已溫柔重新起算飛輪，今天從一個小動作重新開始吧！', 2400);
  };

  // P1-2：暫停模式設定與手動解除
  const handleSetPauseUntil = (untilDate) => {
    if (!untilDate || untilDate < currentDate) return;
    const range = enumerateDateRange(currentDate, untilDate);
    setUserMeta((prev) => {
      const mergedDates = Array.from(new Set([...(prev.pausedDates || []), ...range])).sort();
      return {
        ...prev,
        pauseUntil: untilDate,
        pausedDates: mergedDates,
      };
    });
    markAutoSaved();
    showToast(`已開啟休息暫停模式至 ${untilDate}，期間不會中斷飛輪`, 2600);
  };

  const handleClearPause = () => {
    setUserMeta((prev) => ({
      ...prev,
      pauseUntil: null,
      // 保留今日以前已實際休息的日期，僅移除未來尚未發生的暫停日
      pausedDates: (prev.pausedDates || []).filter((d) => d <= currentDate),
    }));
    markAutoSaved();
    showToast('已解除暫停模式，歡迎回來繼續轉動飛輪！', 2200);
  };

  // P1-4：熱力圖過去日期單鍵標記漏打原因
  const handleQuickMarkMissReason = (targetDate, reasonId) => {
    const nowIso = new Date().toISOString();
    setLogs((prevLogs) => {
      const base = normalizeLogEntry(prevLogs[targetDate]);
      const nextStatuses = { ...base.statuses };
      const nextRecords = { ...(base.records || {}) };

      activeHabits.forEach((h) => {
        const curr = nextStatuses[h.id];
        if (curr !== 'standard' && curr !== 'fallback' && curr !== 'freeze_used') {
          nextStatuses[h.id] = 'skipped';
          nextRecords[h.id] = {
            date: targetDate,
            habitId: h.id,
            status: 'skipped',
            xpEarned: 0,
            missReason: reasonId,
            completedAt: nowIso,
          };
        }
      });

      return {
        ...prevLogs,
        [targetDate]: {
          ...base,
          statuses: nextStatuses,
          records: nextRecords,
          updatedAt: nowIso,
        },
      };
    });

    showToast(`已為 ${targetDate} 標記原因：${MISS_REASON_LABEL_MAP[reasonId]}`, 2000);
  };

  // P1-1：Onboarding 完成承諾與跳過
  const handleSkipOnboarding = () => {
    setUserMeta((prev) => ({
      ...prev,
      onboardingCompleted: true,
      freezesRemaining: Math.max(prev.freezesRemaining ?? 2, 2),
    }));
    setManualOnboardingOpen(false);
    showToast('隨時可從「今日打卡」直接開始，或至後台調整微習慣配方');
  };

  const handleCommitOnboarding = ({ wakeTargetTime, habits: committedHabits }) => {
    setHabits(committedHabits);
    setUserMeta((prev) => ({
      ...prev,
      onboardingCompleted: true,
      freezesRemaining: Math.max(prev.freezesRemaining ?? 2, 2),
      wakeTargetTime: normalizeWakeTime(wakeTargetTime),
    }));
    setManualOnboardingOpen(false);
    navigateToTab('today');
    if (userMeta.celebrationSoundEnabled) {
      playCelebrateChime('standard');
    }
    showToast('🎉 已承諾飛輪目標！獲得 2 個飛輪護盾 🛡️', 2800);
  };

  const reflectionHabit = useMemo(
    () =>
      activeHabits.find((h) => h.linkedModule === 'reflection' || h.id === 'reflection') ||
      habits.find((h) => h.linkedModule === 'reflection' || h.id === 'reflection') ||
      null,
    [activeHabits, habits]
  );

  // 更新睡前三行反省（P0-2）
  const updateReflection = (field, value) => {
    const nowIso = new Date().toISOString();
    setLogs((prevLogs) => {
      const base = normalizeLogEntry(prevLogs[selectedDate]);
      const nextReflection = {
        ...EMPTY_REFLECTION,
        ...base.reflection,
        [field]: value,
      };
      nextReflection.touched = nextReflection.line1;
      nextReflection.wentWell = nextReflection.line2;
      nextReflection.tomorrowOneThing = nextReflection.line3;
      nextReflection.updatedAt = nowIso;

      const nextStatuses = { ...base.statuses };
      const nextRecords = { ...(base.records || {}) };

      if (userMeta.autoCheckReflection && reflectionHabit && reflectionHabit.isActive !== false) {
        const filled = countReflectionLines(nextReflection);
        const currentSt = nextStatuses[reflectionHabit.id] || 'none';

        if (filled === 3 && currentSt !== 'standard') {
          nextStatuses[reflectionHabit.id] = 'standard';
          nextRecords[reflectionHabit.id] = {
            date: selectedDate,
            habitId: reflectionHabit.id,
            status: 'standard',
            xpEarned: Number(reflectionHabit.standardXp) || 30,
            completedAt: nowIso,
          };
        } else if (filled >= 1 && filled < 3 && currentSt === 'none') {
          nextStatuses[reflectionHabit.id] = 'fallback';
          nextRecords[reflectionHabit.id] = {
            date: selectedDate,
            habitId: reflectionHabit.id,
            status: 'fallback',
            xpEarned: Number(reflectionHabit.fallbackXp) || 15,
            completedAt: nowIso,
          };
        }
      }

      return {
        ...prevLogs,
        [selectedDate]: {
          ...base,
          statuses: nextStatuses,
          records: nextRecords,
          reflection: nextReflection,
          updatedAt: nowIso,
        },
      };
    });
  };

  // 明確存檔指定日期的打卡紀錄
  const persistDayLogArchive = async (targetDate, overrideEntry = null, customToastMsg = null) => {
    const base = overrideEntry || normalizeLogEntry(logs[targetDate]);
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

    if (isCloudD1Mode) {
      const res = await api.saveMyV2State({ userMeta, habits, logs: nextLogs, rewards, badges, redemptions });
      setIsSavingLog(false);
      if (res.ok) {
        const syncedAt = res.data.syncedAt || nowIso;
        setLogs((prev) => ({
          ...prev,
          [targetDate]: {
            ...normalizeLogEntry(prev[targetDate]),
            archivedAt: nowIso,
            updatedAt: nowIso,
            syncedAt,
          },
        }));
        setLogSyncMode('d1');
        showToast(customToastMsg || `已存檔並同步 Cloudflare D1：${targetDate}`, 2200);
      } else {
        showToast(customToastMsg || `已存檔於本機：${targetDate}（${res.message || '雲端暫無法連線'}）`, 2400);
      }
      return;
    }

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
        showToast(customToastMsg || `已存檔並同步雲端：${targetDate}`, 2200);
      } catch {
        setLogSyncMode('local');
        showToast(customToastMsg || `已存檔於本機：${targetDate}（雲端暫無法連線）`, 2400);
      } finally {
        setIsSavingLog(false);
      }
      return;
    }

    setIsSavingLog(false);
    showToast(customToastMsg || `已存檔 ${targetDate} 打卡紀錄`, 2000);
  };

  // P0-2 主按鈕：「儲存並完成今日反省打卡」
  const handleSaveAndCheckReflection = async () => {
    const base = normalizeLogEntry(logs[selectedDate]);
    const filledCount = countReflectionLines(base.reflection);

    if (filledCount === 0) {
      showToast('請至少填寫 1 行反省筆記，即可一鍵完成反省打卡', 2400);
      return;
    }

    const nowIso = new Date().toISOString();
    const targetStatus = filledCount >= 3 ? 'standard' : 'fallback';
    const nextStatuses = { ...base.statuses };
    const nextRecords = { ...(base.records || {}) };

    let earnedXpText = '';
    if (reflectionHabit) {
      const xpEarned =
        targetStatus === 'standard'
          ? Number(reflectionHabit.standardXp) || 30
          : Number(reflectionHabit.fallbackXp) || 15;
      nextStatuses[reflectionHabit.id] = targetStatus;
      nextRecords[reflectionHabit.id] = {
        date: selectedDate,
        habitId: reflectionHabit.id,
        status: targetStatus,
        xpEarned,
        completedAt: nowIso,
      };
      triggerCelebration(reflectionHabit.id, targetStatus);
      earnedXpText =
        targetStatus === 'standard'
          ? `（標準版 +${xpEarned} XP）`
          : `（降級版 +${xpEarned} XP）`;
    }

    const updatedEntry = {
      ...base,
      statuses: nextStatuses,
      records: nextRecords,
      reflection: {
        ...base.reflection,
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
      archivedAt: nowIso,
    };

    await persistDayLogArchive(
      selectedDate,
      updatedEntry,
      `已儲存並完成反省打卡${earnedXpText} · ${pickCelebrateQuote()}`
    );
  };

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
        // 忽略雲端刪除錯誤
      }
    }
    showToast(`已刪除 ${dateKey} 打卡紀錄`, 1800);
  };

  // 匯出 JSON / CSV 與匯入還原（P0-5）
  const handleExportJson = () => {
    const { filename, dayCount } = exportBackupJson({
      userMeta,
      logs,
      habits,
      rewards,
      badges,
      redemptions,
      versions,
      wakeTarget,
      version: versions[0]?.version || 'v2.0.0',
    });
    showToast(`已匯出 ${filename}（含 ${dayCount} 天紀錄）`, 2400);
  };

  const handleExportCsv = () => {
    const { dayCount } = exportLogsCsv(logs, habits);
    showToast(`已匯出打卡紀錄 CSV（共 ${dayCount} 天紀錄）`, 2200);
  };

  const handleImportBackup = (parsed, mode, includeSettings) => {
    setLogs((prev) => mergeLogs(prev, parsed.logs, mode));
    if (includeSettings && parsed.extras) {
      if (parsed.extras.userMeta) setUserMeta(parsed.extras.userMeta);
      else if (parsed.extras.wakeTarget) {
        setUserMeta((prev) => ({ ...prev, wakeTargetTime: normalizeWakeTime(parsed.extras.wakeTarget) }));
      }
      if (parsed.extras.habits) setHabits(parsed.extras.habits);
      if (parsed.extras.rewards) setRewards(parsed.extras.rewards);
      if (parsed.extras.badges) setBadges(parsed.extras.badges);
      if (parsed.extras.redemptions) setRedemptions(parsed.extras.redemptions);
      if (parsed.extras.versions) setVersions(parsed.extras.versions);
    }
    markAutoSaved();
    showToast(
      mode === 'replace'
        ? `已完整還原備份資料（${parsed.dayCount} 天打卡紀錄）`
        : `已合併匯入備份資料（${parsed.dayCount} 天打卡紀錄）`,
      2400
    );
  };

  const handleResetDemoData = () => {
    setUserMeta({ ...DEFAULT_USER_META_V2, onboardingCompleted: true });
    setHabits(DEFAULT_HABITS_V2.map((h) => ({ ...h })));
    setLogs({});
    setRewards(DEFAULT_REWARDS_V2.map((r) => ({ ...r })));
    setBadges(DEFAULT_BADGES_V2.map((b) => ({ ...b })));
    setRedemptions([]);
    setVersions(DEFAULT_VERSIONS_V2.map((v) => ({ ...v })));
    setSelectedDate(todayStr());
    markAutoSaved();
    showToast('已重置為預設示範資料', 2200);
  };

  const handleEditDateFromArchive = (dateKey) => {
    setSelectedDate(dateKey);
    navigateToTab('today');
  };

  // 兌換贈品與切換「待享用 / 已核銷」（P0-6）
  const redeemReward = (reward) => {
    if (stats.availableXp < reward.costXp) return;
    const record = {
      id: Date.now().toString(),
      rewardId: reward.id,
      rewardNameSnapshot: reward.name,
      costXp: Number(reward.costXp),
      redeemedAt: new Date().toISOString(),
      claimed: false,
    };
    setRedemptions((prev) => [record, ...prev]);
    showToast(`已兌換：${reward.name}（-${reward.costXp} XP）`, 2200);
  };

  const toggleRedemptionClaimed = (redemptionId) => {
    let nextState = false;
    setRedemptions((prev) =>
      prev.map((r) => {
        if (r.id !== redemptionId) return r;
        nextState = !r.claimed;
        return { ...r, claimed: nextState };
      })
    );
    showToast(nextState ? '已標記為「已核銷」' : '已改回「待享用」', 1800);
  };

  // ==========================================
  // 後台設定異動處理
  // ==========================================
  const handleUpdateWakeTarget = (nextTime) => {
    const normalized = normalizeWakeTime(nextTime);
    setUserMeta((prev) => ({ ...prev, wakeTargetTime: normalized }));
    markAutoSaved();
  };

  const handleToggleAutoCheckReflection = (enabled) => {
    setUserMeta((prev) => ({ ...prev, autoCheckReflection: Boolean(enabled) }));
    markAutoSaved();
  };

  const handleToggleCelebrationSound = (enabled) => {
    setUserMeta((prev) => ({ ...prev, celebrationSoundEnabled: Boolean(enabled) }));
    if (enabled) playCelebrateChime('standard');
    markAutoSaved();
  };

  const handleUpdateHabit = (id, field, value) => {
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== id) return h;
        if (field === 'standardXp' || field === 'fallbackXp') {
          return { ...h, [field]: Math.max(0, Number(value) || 0) };
        }
        return { ...h, [field]: typeof value === 'string' ? normalizeTimeInText(value) : value };
      })
    );
    markAutoSaved();
  };

  const handleAddHabit = (draft) => {
    if (activeHabits.length >= roleLimits.maxActiveHabits) {
      showToast(`目前角色（${ROLE_LABELS[cfRole] || '訪客'}）最多可同時啟用 ${roleLimits.maxActiveHabits} 項微習慣`, 2600);
      return;
    }
    const nextHabit = {
      id: `habit_${Date.now()}`,
      title: normalizeTimeInText(draft.title),
      anchor: normalizeTimeInText(draft.anchor),
      period: draft.period || 'morning',
      standardDesc: normalizeTimeInText(draft.standardDesc),
      fallbackDesc: normalizeTimeInText(draft.fallbackDesc),
      standardXp: draft.standardXp,
      fallbackXp: draft.fallbackXp,
      linkedModule: null,
      isActive: true,
      archivedAt: null,
      order: habits.length,
      icon: draft.period === 'morning' ? 'sun' : draft.period === 'day' ? 'bike' : 'sparkles',
    };
    setHabits((prev) => [...prev, nextHabit]);
    markAutoSaved();
    showToast(`已新增微習慣：${nextHabit.title}`);
  };

  const handleToggleArchiveHabit = (id, archive) => {
    if (!archive && activeHabits.length >= roleLimits.maxActiveHabits) {
      showToast(`已達目前角色啟用上限（${roleLimits.maxActiveHabits} 項），請先封存其他習慣`, 2600);
      return;
    }
    setHabits((prev) =>
      prev.map((h) =>
        h.id === id
          ? {
              ...h,
              isActive: !archive,
              archivedAt: archive ? new Date().toISOString() : null,
            }
          : h
      )
    );
    markAutoSaved();
    showToast(archive ? '已封存微習慣（歷史 XP 已保留）' : '已重新啟用微習慣');
  };

  const handleAddReward = (draft) => {
    setRewards((prev) => [
      ...prev,
      {
        id: `r_${Date.now()}`,
        name: draft.name,
        description: draft.description,
        costXp: draft.costXp,
        isActive: true,
      },
    ]);
    markAutoSaved();
    showToast('已新增贈品項目');
  };

  const handleUpdateReward = (id, field, value) => {
    setRewards((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              [field]: field === 'costXp' ? Math.max(10, Number(value) || 10) : value,
            }
          : r
      )
    );
    markAutoSaved();
  };

  const handleDeleteReward = (id) => {
    setRewards((prev) => prev.filter((r) => r.id !== id));
    markAutoSaved();
    showToast('已刪除贈品項目');
  };

  const handleAddBadge = (draft) => {
    setBadges((prev) => [
      ...prev,
      {
        id: `b_${Date.now()}`,
        emoji: draft.emoji,
        name: draft.name,
        conditionType: draft.conditionType,
        threshold: draft.threshold,
        description: draft.description,
      },
    ]);
    markAutoSaved();
    showToast(`已新增獎章：${draft.name}`);
  };

  const handleUpdateBadge = (id, field, value) => {
    setBadges((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        if (field === 'threshold') {
          const nextThreshold = Math.max(1, Number(value) || 1);
          const autoDesc = BADGE_CONDITION_META[b.conditionType]?.formatDesc(nextThreshold);
          const wasAuto = b.description === BADGE_CONDITION_META[b.conditionType]?.formatDesc(b.threshold);
          return {
            ...b,
            threshold: nextThreshold,
            description: wasAuto ? autoDesc : b.description,
          };
        }
        if (field === 'conditionType') {
          const nextCond = value;
          return {
            ...b,
            conditionType: nextCond,
            description: BADGE_CONDITION_META[nextCond]?.formatDesc(b.threshold) || b.description,
          };
        }
        return { ...b, [field]: value };
      })
    );
    markAutoSaved();
  };

  const handleDeleteBadge = (id) => {
    setBadges((prev) => prev.filter((b) => b.id !== id));
    markAutoSaved();
    showToast('已刪除獎章');
  };

  // 後台版本更新 (Version Bump)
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
    if (isCloudD1Mode) {
      await api.logout();
      setCfUser(null);
      setCfRole(ROLES.GUEST);
      setCfStateLoaded(false);
      setGuestMigrationBanner(null);
      setLogSyncMode('local');
      if (activeTab === 'admin') navigateToTab('today');
      showToast('已登出並切回本機訪客模式');
      return;
    }
    if (isFirebaseConfigured && auth && user?.mode === 'firebase') {
      try {
        await firebaseSignOut(auth);
      } catch {
        // 忽略登出錯誤
      }
    }
    setUser(null);
  };

  const handleCfGoogleLogin = async () => {
    const inviteCode = (pendingInvite || inviteInput.trim()).toUpperCase();

    if (cfAuthMode === 'google_redirect') {
      window.location.href = api.getGoogleLoginUrl(inviteCode);
      return;
    }

    if (!isGooglePopupReady || !oauthFirebaseAuth || !oauthGoogleProvider) {
      showToast('Google 登入設定尚未就緒，請重新整理頁面後再試', 2600);
      return;
    }

    setCfSigningIn(true);
    try {
      const cred = await signInWithPopup(oauthFirebaseAuth, oauthGoogleProvider);
      const idToken = await cred.user.getIdToken();
      const sessRes = await api.createFirebaseSession({ idToken, inviteCode });

      // 換發 Cloudflare Worker HttpOnly Session 後即可清除前端暫存憑證
      firebaseSignOut(oauthFirebaseAuth).catch(() => {});

      if (!sessRes.ok) {
        showToast(sessRes.message || 'Google 雲端登入驗證失敗', 2800);
        return;
      }

      const nextRole = sessRes.data.role || ROLES.MEMBER;
      const nextUser = sessRes.data.user;
      setCfRole(nextRole);
      setCfUser(nextUser);
      setLogSyncMode('d1');

      if (sessRes.data.invited) {
        setPendingInvite('');
        setInviteInput('');
      }

      const v2Res = await api.getMyV2State();
      if (v2Res.ok) {
        if (v2Res.data?.state) {
          const s = v2Res.data.state;
          if (s.userMeta) setUserMeta((prev) => ({ ...prev, ...s.userMeta }));
          if (Array.isArray(s.habits) && s.habits.length > 0) setHabits(s.habits);
          if (s.logs && typeof s.logs === 'object') setLogs(s.logs);
          if (Array.isArray(s.rewards)) setRewards(s.rewards);
          if (Array.isArray(s.badges)) setBadges(s.badges);
          if (Array.isArray(s.redemptions)) setRedemptions(s.redemptions);

          const localLogs = loadState('mhf_logs', {});
          const localDays = Object.entries(localLogs || {}).filter(
            ([k, v]) => hasLogContent(v) && !s.logs?.[k]
          ).length;
          const dismissed = loadState(`mhf_guest_migrated_${nextUser.id}`, false);
          if (!dismissed && localDays > 0) {
            setGuestMigrationBanner({ dayCount: localDays });
          }
        } else {
          // 首次登入雲端：自動將本機目前設定與打卡紀錄無損同步備份至 Cloudflare D1
          await api.saveMyV2State({ userMeta, habits, logs, rewards, badges, redemptions });
          saveState(`mhf_guest_migrated_${nextUser.id}`, true);
        }
        setCfStateLoaded(true);
      }

      if (sessRes.data.invited) {
        showToast('歡迎加入！已以好友邀請碼升級並啟用 Cloudflare D1 雲端同步', 3200);
      } else if (sessRes.data.inviteError) {
        showToast(`登入成功（邀請碼未套用：${sessRes.data.inviteError}）`, 3200);
      } else {
        showToast(`歡迎回來，${nextUser.name}！已啟用 Cloudflare D1 雲端同步`, 2600);
      }
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast('已取消 Google 登入', 2000);
      } else if (code === 'auth/popup-blocked') {
        showToast('瀏覽器阻擋了 Google 登入視窗，請允許彈跳視窗後再試一次', 3200);
      } else if (code === 'auth/unauthorized-domain') {
        showToast('網域授權剛生效中，請稍候約 60 秒並重新整理頁面再試', 3400);
      } else {
        showToast('Google 登入失敗，請稍後再試', 2600);
      }
    } finally {
      setCfSigningIn(false);
    }
  };

  const handleRedeemInvite = async (e) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    setRedeemingInvite(true);
    const res = await api.redeemInvite(inviteInput.trim());
    setRedeemingInvite(false);
    if (!res.ok) {
      showToast(res.message || '邀請碼無效', 2600);
      return;
    }
    setCfRole(res.data.role);
    setCfUser((prev) => (prev ? { ...prev, role: res.data.role } : prev));
    setInviteInput('');
    setPendingInvite('');
    showToast(`升級成功！您現在已是「${ROLE_LABELS[res.data.role]}」`, 2600);
  };

  const handleMigrateGuestToCloud = async () => {
    if (!isCloudD1Mode || !cfUser) return;
    setMigratingGuest(true);
    const localLogs = loadState('mhf_logs', {});
    const mergedLogs = mergeLogs(logs, localLogs, 'merge');
    setLogs(mergedLogs);
    const res = await api.saveMyV2State({
      userMeta,
      habits,
      logs: mergedLogs,
      rewards,
      badges,
      redemptions,
    });
    setMigratingGuest(false);
    if (res.ok) {
      saveState(`mhf_guest_migrated_${cfUser.id}`, true);
      setGuestMigrationBanner(null);
      showToast('已成功將本機訪客紀錄合併同步至 Cloudflare D1！', 2800);
    } else {
      showToast(res.message || '合併同步失敗，請稍後重試', 2600);
    }
  };

  const handleDismissGuestMigration = () => {
    if (cfUser?.id) saveState(`mhf_guest_migrated_${cfUser.id}`, true);
    setGuestMigrationBanner(null);
  };

  // 獎章解鎖判定（P0-4）
  const isBadgeUnlocked = (b) => {
    const target = Math.max(1, Number(b.threshold) || 1);
    switch (b.conditionType) {
      case 'total_checkins':
        return stats.totalCheckins >= target;
      case 'total_xp':
        return stats.totalXp >= target;
      case 'level':
        return stats.level >= target;
      case 'streak_days':
        return stats.flywheelStreak >= target;
      case 'standard_count':
        return stats.standardCount >= target;
      default:
        return false;
    }
  };

  // 主題樣式 Token (日系莫蘭迪 & 護眼夜間)
  const theme = darkMode ? 'bg-[#171918] text-[#E6E2DC]' : 'bg-[#F5F2EB] text-[#2D312E]';
  const card = darkMode ? 'bg-[#212523] border-[#313834]' : 'bg-[#FFFFFF] border-[#E4DFD5]';
  const subtleBg = darkMode ? 'bg-[#2A302C]' : 'bg-[#EFECE4]';
  const subText = darkMode ? 'text-[#9BA39D]' : 'text-[#6B706C]';
  const inputCls = darkMode
    ? 'bg-[#171918] border-[#39423D] text-[#E6E2DC] placeholder-[#6B736E] focus:border-[#6B8E7B]'
    : 'bg-[#FAF8F4] border-[#DCD6C9] text-[#2D312E] placeholder-[#9BA09B] focus:border-[#6B8E7B]';

  const latestVersion = versions[0]?.version || 'v2.1.0';

  // RBAC 導覽列：所有角色（含訪客與好友）皆可直接進入「我的習慣」；「系統後台」僅限站長 (admin)
  const navItems = [
    { id: 'today', label: '今日打卡', icon: CheckCircle2 },
    { id: 'archive', label: '打卡存檔', icon: Archive, badge: stats.recordedDaysCount },
    { id: 'habits', label: '我的習慣', icon: SlidersHorizontal },
    { id: 'rewards', label: '獎章與兌換', icon: Trophy },
    ...(isAdminRole ? [{ id: 'admin', label: '系統後台', icon: ShieldCheck }] : []),
  ];

  const reflectionValues = activeLog.reflection || EMPTY_REFLECTION;
  const filledReflectionLines = countReflectionLines(reflectionValues);
  const reflectionStatus = reflectionHabit ? activeLog.statuses?.[reflectionHabit.id] || 'none' : 'none';
  const activeDayHasContent = hasLogContent(activeLog);
  const activeDayDirty = isDayDirty(activeLog);

  const shouldShowOnboarding = !userMeta.onboardingCompleted || manualOnboardingOpen;

  const handleStepDate = (delta) => {
    const next = offsetDateStr(delta, selectedDate);
    if (next <= currentDate) {
      setSelectedDate(next);
    }
  };

  return (
    <div className={`${darkMode ? 'dark' : ''} min-h-screen transition-colors duration-300 ${theme} flex flex-col md:flex-row overflow-x-hidden`}>
      {/* P1-1：90 秒新手引導（Onboarding） */}
      {shouldShowOnboarding && (
        <OnboardingModal
          darkMode={darkMode}
          card={card}
          subtleBg={subtleBg}
          subText={subText}
          inputCls={inputCls}
          onSkip={handleSkipOnboarding}
          onCommit={handleCommitOnboarding}
        />
      )}

      {/* P0-3：Toast 定位於桌面底部中央、行動端底部導覽列上方，絕不遮擋右上角帳號卡與主要操作按鈕 */}
      {xpToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed z-50 left-1/2 -translate-x-1/2 bottom-20 md:bottom-6 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-full bg-[#6B8E7B] text-white text-xs sm:text-sm font-semibold shadow-lg flex items-center gap-1.5"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span className="truncate">{xpToast}</span>
        </div>
      )}

      {/* ==========================================
          桌機版左側固定導覽欄 (RWD: md 以上顯示)
          ========================================== */}
      <aside className={`hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r ${card}`}>
        <div className="p-5 flex items-center gap-3 border-b border-inherit">
          <BrandLogo className="w-10 h-10 text-[#6B8E7B] shrink-0" />
          <div className="min-w-0">
            <h1 className="font-bold text-base tracking-tight truncate">微習慣飛輪</h1>
            <p className={`text-xs truncate ${subText}`}>每天小一點，飛輪不斷電</p>
          </div>
        </div>

        {/* 等級與飛輪護盾資訊卡 */}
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
            <p className="text-[11px] font-medium text-[#D99B66] flex items-center gap-1">
              <span className="inline-flex items-center gap-0.5">
                <Flame className="w-3 h-3" /> {stats.flywheelStreak} 天
              </span>
              <span>·</span>
              <span title="飛輪護盾剩餘數量" className="text-[#5A788C] dark:text-[#9EC0D6] font-semibold">
                🛡️ {userMeta.freezesRemaining}
              </span>
            </p>
          </div>
        </div>

        {/* 導覽選單 */}
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto" aria-label="主導覽選單">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToTab(item.id)}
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

        {/* 底部 RBAC 帳號身分、雲端同步與護眼切換 */}
        <div className="p-4 border-t border-inherit space-y-2.5">
          {cfUser ? (
            <div className={`p-3 rounded-xl border space-y-2 ${darkMode ? 'bg-[#171918]/70 border-[#313834]' : 'bg-[#FAF8F4] border-[#E4DFD5]'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold truncate">{cfUser.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold shrink-0">
                      {ROLE_LABELS[cfRole] || cfRole}
                    </span>
                  </div>
                  <p className={`text-[11px] truncate ${subText}`}>{cfUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="登出"
                  aria-label="登出帳號"
                  className={`p-1.5 rounded-lg transition cursor-pointer shrink-0 ${subtleBg} hover:opacity-80`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
              {cfRole === ROLES.MEMBER && (
                <form onSubmit={handleRedeemInvite} className="flex items-center gap-1">
                  <input
                    type="text"
                    value={inviteInput}
                    onChange={(e) => setInviteInput(e.target.value)}
                    placeholder="輸入好友邀請碼"
                    aria-label="輸入好友邀請碼"
                    className={`min-w-0 flex-1 px-2 py-1 rounded-lg border text-[11px] outline-none ${inputCls}`}
                  />
                  <button
                    type="submit"
                    disabled={redeemingInvite || !inviteInput.trim()}
                    className="px-2 py-1 rounded-lg bg-[#D99B66] text-white text-[11px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50"
                  >
                    升級
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className={`p-3 rounded-xl border space-y-2 ${darkMode ? 'bg-[#171918]/70 border-[#313834]' : 'bg-[#FAF8F4] border-[#E4DFD5]'}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5 text-[#D99B66]" /> 訪客模式
                </span>
                <span className={`text-[10px] ${subText}`}>本機存檔 · {latestVersion}</span>
              </div>
              {cfOauthConfigured ? (
                <button
                  type="button"
                  disabled={cfSigningIn}
                  onClick={handleCfGoogleLogin}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {cfSigningIn ? 'Google 登入中...' : 'Google 登入同步雲端'}
                </button>
              ) : (
                <p className={`text-[11px] leading-snug ${subText}`}>
                  免登入即可自訂習慣；{cfApiAvailable ? '待設定 Google OAuth 後啟用雲端同步。' : '資料安全存於本機。'}
                </p>
              )}
            </div>
          )}

          {!isCloudD1Mode && stats.recordedDaysCount > 0 && (
            <button
              type="button"
              onClick={handleExportJson}
              className={`w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer ${subtleBg} ${subText} hover:opacity-85`}
              title="本機模式建議定期下載 JSON 備份"
            >
              <Download className="w-3 h-3 text-[#D99B66]" />
              快速下載 JSON 備份
            </button>
          )}

          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className={`w-full flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm transition cursor-pointer ${card} hover:opacity-80`}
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
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo className="w-8 h-8 text-[#6B8E7B] shrink-0" />
          <div className="min-w-0">
            <div className="font-bold text-sm leading-tight truncate flex items-center gap-1.5">
              <span>微習慣飛輪</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold">
                {ROLE_LABELS[cfRole] || '訪客'}
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#6D8A9E]/15 text-[#5A788C] dark:text-[#9EC0D6] font-semibold">
                🛡️ {userMeta.freezesRemaining}
              </span>
            </div>
            <div className={`text-[11px] truncate ${subText}`}>
              每天小一點，飛輪不斷電 · Lv.{stats.level} ({stats.availableXp} XP)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!cfUser && cfOauthConfigured && (
            <button
              type="button"
              disabled={cfSigningIn}
              onClick={handleCfGoogleLogin}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5" />
              {cfSigningIn ? '登入中' : '登入'}
            </button>
          )}
          {cfUser && (
            <button
              type="button"
              onClick={handleLogout}
              aria-label="登出帳號"
              className={`p-2 rounded-xl border transition cursor-pointer ${card}`}
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            aria-label="切換護眼模式"
            className={`p-2 rounded-xl border transition cursor-pointer ${card}`}
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#6B8E7B]" />}
          </button>
        </div>
      </header>

      {/* ==========================================
          主內容區
          ========================================== */}
      <main className="flex-1 md:ml-64 pb-24 md:pb-12 min-w-0">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {/* 收到好友邀請碼提示列 */}
          {pendingInvite && !cfUser && (
            <div className="p-4 rounded-2xl bg-[#6B8E7B]/15 border border-[#6B8E7B]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm">
              <span className="flex items-center gap-2 font-medium text-[#6B8E7B]">
                <KeyRound className="w-4 h-4 shrink-0" />
                您收到好友邀請碼 <strong className="font-mono">{pendingInvite}</strong>！
                {cfOauthConfigured
                  ? '以 Google 登入即可立即升級為「受邀好友」並開啟 Cloudflare D1 雲端同步。'
                  : '您可先於「我的習慣」自訂習慣，待 Google OAuth 啟用後即可完成雲端綁定。'}
              </span>
              {cfOauthConfigured && (
                <button
                  type="button"
                  onClick={handleCfGoogleLogin}
                  className="px-3.5 py-2 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer shrink-0"
                >
                  使用 Google 接受邀請
                </button>
              )}
            </div>
          )}

          {/* 本機訪客資料合併至 Cloudflare D1 提示列 */}
          {guestMigrationBanner && isCloudD1Mode && (
            <div className="p-4 rounded-2xl bg-[#D99B66]/15 border border-[#D99B66]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm">
              <span className="flex items-center gap-2 font-medium">
                <UploadCloud className="w-4 h-4 text-[#D99B66] shrink-0" />
                偵測到本機尚有 <strong>{guestMigrationBanner.dayCount}</strong> 天訪客打卡紀錄，是否合併匯入 Cloudflare D1 雲端帳號？
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={migratingGuest}
                  onClick={handleMigrateGuestToCloud}
                  className="px-3.5 py-1.5 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  {migratingGuest ? '匯入中...' : '合併匯入雲端'}
                </button>
                <button
                  type="button"
                  onClick={handleDismissGuestMigration}
                  className={`px-3 py-1.5 rounded-xl text-xs cursor-pointer ${subtleBg} ${subText}`}
                >
                  略過
                </button>
              </div>
            </div>
          )}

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
              分頁 1：今日打卡 (/)
              ---------------------------------------- */}
          {activeTab === 'today' && (
            <>
              {/* P1-2：自動飛輪護盾提示橫幅（當連續兩天未完成即將歸零且 freezesRemaining > 0 時顯示） */}
              {stats.shieldRescueStreak > 0 && (
                <section
                  role="region"
                  aria-label="飛輪護盾守護提示"
                  className="p-4 sm:p-5 rounded-2xl border border-[#6D8A9E]/40 bg-[#6D8A9E]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-[#6D8A9E] text-white shrink-0">
                      <Shield className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm sm:text-base">
                        要用 1 個飛輪護盾守住目前的 {stats.shieldRescueStreak} 天飛輪嗎？
                      </h3>
                      <p className={`text-xs mt-0.5 leading-relaxed ${subText}`}>
                        目前剩餘 {userMeta.freezesRemaining} 個護盾。使用後將為昨日補上護盾凍結紀錄，連續天數立即恢復不斷！
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={handleUseFlywheelShield}
                      className="px-4 py-2 rounded-xl bg-[#6D8A9E] text-white text-xs font-bold hover:opacity-90 transition cursor-pointer shadow-xs"
                    >
                      使用護盾（剩 {userMeta.freezesRemaining}）
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissFlywheelShield}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${subtleBg} ${subText} hover:opacity-80`}
                    >
                      重新起算
                    </button>
                  </div>
                </section>
              )}

              {/* P1-2：暫停模式（Pause Mode）柔和休息卡片 */}
              {isPausedNow && (
                <section className="p-4 sm:p-5 rounded-2xl border border-[#6D8A9E]/35 bg-[#6D8A9E]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-[#6D8A9E]/20 text-[#5A788C] dark:text-[#9EC0D6] shrink-0">
                      <PauseCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm">
                        好好休息充電中 · 飛輪暫停至 {userMeta.pauseUntil}
                      </h3>
                      <p className={`text-xs mt-0.5 leading-relaxed ${subText}`}>
                        旅遊或生病休息也是長久習慣的一部分。暫停期間不計算漏打、不扣減你的 {stats.flywheelStreak} 天連續飛輪；若想隨時打卡也完全沒問題。
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearPause}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6D8A9E] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer self-start sm:self-auto shrink-0"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    手動解除暫停
                  </button>
                </section>
              )}

              {/* 頂部問候、日期切換與當日進度 */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-2 min-w-0">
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
                        <Calendar className="w-3.5 h-3.5 text-[#6B8E7B] shrink-0" />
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

                    <span className={`text-xs font-mono ${subText}`}>· 起床目標 {wakeTarget}</span>
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                    {isViewingToday ? '今天，讓飛輪輕輕轉動' : `${selectedDate} 打卡補登與回顧`}
                  </h2>
                </div>

                <div className={`px-4 py-2.5 rounded-2xl border flex items-center gap-3 self-start sm:self-auto shrink-0 ${card}`}>
                  <div className="text-right">
                    <div className={`text-[11px] ${subText}`}>{isViewingToday ? '今日完成率' : '當日完成率'}</div>
                    <div className="text-lg font-bold text-[#6B8E7B]">
                      {stats.selectedDoneCount} / {activeHabits.length} ({stats.completionRate}%)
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
                    正在檢視 / 補登 {selectedDate}（{formatWeekday(selectedDate)}）的打卡紀錄，修改後會自動儲存於本機。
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

              {/* P1-4：7 / 30 / 90 天飛輪熱力圖與漏打原因標記 */}
              <FlywheelHeatmapCard
                logs={logs}
                activeHabits={activeHabits}
                currentDate={currentDate}
                selectedDate={selectedDate}
                flywheelStreak={stats.flywheelStreak}
                freezesRemaining={userMeta.freezesRemaining}
                missedYesterdayAll={stats.missedYesterdayAll}
                isPausedNow={isPausedNow}
                pauseUntil={userMeta.pauseUntil}
                pausedDatesSet={pausedDatesSet}
                darkMode={darkMode}
                card={card}
                subtleBg={subtleBg}
                subText={subText}
                inputCls={inputCls}
                onSelectDate={setSelectedDate}
                onQuickMarkMissReason={handleQuickMarkMissReason}
                onSetPauseUntil={handleSetPauseUntil}
                onClearPause={handleClearPause}
              />

              {/* 每日微習慣打卡列表（含三態打卡、Celebrate 動畫與連續 3 天阻力診斷快速微調） */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="font-bold text-base">每日微習慣</h3>
                  <span className={`text-xs ${subText}`}>支援標準版／降級版／今天跳過（不計 XP、不中斷飛輪）</span>
                </div>

                <div className="space-y-3">
                  {activeHabits.map((habit) => {
                    const status = activeLog.statuses?.[habit.id] || 'none';
                    const rec = activeLog.records?.[habit.id];
                    const isStd = status === 'standard';
                    const isFb = status === 'fallback';
                    const isSkipped = status === 'skipped';
                    const isFrozen = status === 'freeze_used';
                    const displayTitle = formatHabitDisplayTitle(habit, wakeTarget);
                    const periodBadge = HABIT_PERIOD_META[habit.period]?.shortLabel;
                    const hasResistance = stats.resistanceHabitIds.has(habit.id);
                    const isSkipMenuOpen = skipPickerHabitId === habit.id;
                    const isQuickEditOpen = quickEditHabitId === habit.id;

                    const animClass =
                      celebrationAnim?.habitId === habit.id
                        ? celebrationAnim.variant === 'standard'
                          ? 'mhf-celebrate-standard'
                          : 'mhf-celebrate-fallback'
                        : '';

                    return (
                      <div
                        key={`${habit.id}-${celebrationAnim?.habitId === habit.id ? celebrationAnim.seq : 0}`}
                        className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3 ${card} ${animClass} ${
                          isStd
                            ? 'ring-2 ring-[#6B8E7B]/50'
                            : isFb
                            ? 'ring-2 ring-[#D99B66]/50'
                            : isFrozen
                            ? 'ring-1 ring-[#6D8A9E]/50'
                            : isSkipped
                            ? 'ring-1 ring-[#8E9691]/45'
                            : ''
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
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
                                  : isFrozen
                                  ? 'bg-[#6D8A9E] text-white'
                                  : isSkipped
                                  ? 'bg-[#8E9691]/30 text-[#616863] dark:text-[#C8D0CB]'
                                  : `${subtleBg} text-[#6B8E7B]`
                              }`}
                            >
                              {getIcon(habit.icon)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                {periodBadge && (
                                  <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${subtleBg} ${subText}`}>
                                    {periodBadge}
                                  </span>
                                )}
                                <h4 className="font-semibold text-sm sm:text-base break-words">
                                  {displayTitle}
                                </h4>
                                {isStd && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold">
                                    標準版 +{habit.standardXp} XP
                                  </span>
                                )}
                                {isFb && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#D99B66]/15 text-[#D99B66] font-semibold">
                                    降級版 +{habit.fallbackXp} XP
                                  </span>
                                )}
                                {isSkipped && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#8E9691]/20 text-[#616863] dark:text-[#C8D0CB] font-semibold">
                                    合理跳過{rec?.missReason ? ` · ${MISS_REASON_LABEL_MAP[rec.missReason]}` : ''}
                                  </span>
                                )}
                                {isFrozen && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#6D8A9E]/20 text-[#5A788C] dark:text-[#9EC0D6] font-semibold">
                                    🛡️ 護盾守護
                                  </span>
                                )}
                              </div>
                              <p className={`text-xs mt-1 break-words ${subText}`}>
                                錨點：{habit.anchor}
                              </p>
                              <p className={`text-xs mt-0.5 break-words ${subText}`}>
                                降級底線：{habit.fallbackDesc}
                              </p>
                            </div>
                          </div>

                          {/* 三態打卡操作列（標準版 / 降級版 / 今天跳過） */}
                          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                            <button
                              type="button"
                              onClick={() => setHabitStatus(habit, isStd ? 'none' : 'standard')}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${
                                isStd
                                  ? 'bg-[#6B8E7B] text-white shadow-xs'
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
                                  ? 'bg-[#D99B66] text-white shadow-xs'
                                  : `${subtleBg} ${subText} hover:opacity-80`
                              }`}
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              降級版
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isSkipped && !isSkipMenuOpen) {
                                  setSkipPickerHabitId(habit.id);
                                } else if (isSkipMenuOpen) {
                                  setSkipPickerHabitId(null);
                                } else {
                                  setHabitStatus(habit, 'skipped');
                                  setSkipPickerHabitId(habit.id);
                                }
                              }}
                              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer flex items-center gap-1 ${
                                isSkipped
                                  ? 'bg-[#8E9691] text-white'
                                  : `border ${card} ${subText} hover:opacity-80`
                              }`}
                              title="合理跳過（不計 XP、不中斷飛輪）"
                            >
                              <SkipForward className="w-3 h-3" />
                              {isSkipped ? '已跳過' : '今天跳過'}
                            </button>
                          </div>
                        </div>

                        {/* 「今天跳過」選填原因摺疊列 */}
                        {isSkipMenuOpen && (
                          <div
                            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                              darkMode ? 'bg-[#171918]/70 border-[#39423D]' : 'bg-[#FAF8F4] border-[#E4DFD5]'
                            }`}
                          >
                            <span className={subText}>選填跳過原因（幫助日後回顧阻力）：</span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {MISS_REASON_OPTIONS.map((r) => (
                                <button
                                  key={r.id}
                                  type="button"
                                  onClick={() => {
                                    setHabitStatus(habit, 'skipped', { missReason: r.id });
                                    setSkipPickerHabitId(null);
                                  }}
                                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                                    rec?.missReason === r.id
                                      ? 'bg-[#8E9691] text-white border-transparent'
                                      : `${card} hover:opacity-80`
                                  }`}
                                >
                                  {r.label}
                                </button>
                              ))}
                              {isSkipped && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHabitStatus(habit, 'none', { silentToast: true });
                                    setSkipPickerHabitId(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg text-rose-500 hover:bg-rose-500/10 font-medium cursor-pointer"
                                >
                                  取消跳過
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* P1-4：連續 3 天未達標阻力診斷溫和提示 + 一鍵開啟快速微調 */}
                        {hasResistance && (
                          <div className="p-3.5 rounded-xl bg-[#D99B66]/12 border border-[#D99B66]/30 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                              <p className="leading-relaxed font-medium">
                                💡 這件事最近阻力好像有點大？要不要把標準版再縮小一半，或調整觸發錨點？
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickEditHabitId(isQuickEditOpen ? null : habit.id)
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D99B66] text-white font-semibold hover:opacity-90 transition cursor-pointer self-start sm:self-auto shrink-0"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                {isQuickEditOpen ? '收起快速編輯' : '快速微調此習慣'}
                              </button>
                            </div>

                            {isQuickEditOpen && (
                              <div
                                className={`p-3 rounded-xl border grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs ${
                                  darkMode ? 'bg-[#171918]/80 border-[#39423D]' : 'bg-white border-[#E4DFD5]'
                                }`}
                              >
                                <div>
                                  <label
                                    htmlFor={`qe-title-${habit.id}`}
                                    className={`block text-[11px] font-semibold mb-1 ${subText}`}
                                  >
                                    標準版目標（建議縮小一半）
                                  </label>
                                  <input
                                    id={`qe-title-${habit.id}`}
                                    type="text"
                                    value={habit.title}
                                    onChange={(e) => handleUpdateHabit(habit.id, 'title', e.target.value)}
                                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor={`qe-anchor-${habit.id}`}
                                    className={`block text-[11px] font-semibold mb-1 ${subText}`}
                                  >
                                    觸發錨點
                                  </label>
                                  <input
                                    id={`qe-anchor-${habit.id}`}
                                    type="text"
                                    value={habit.anchor}
                                    onChange={(e) => handleUpdateHabit(habit.id, 'anchor', e.target.value)}
                                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor={`qe-fb-${habit.id}`}
                                    className={`block text-[11px] font-semibold mb-1 ${subText}`}
                                  >
                                    降級版底線
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      id={`qe-fb-${habit.id}`}
                                      type="text"
                                      value={habit.fallbackDesc}
                                      onChange={(e) =>
                                        handleUpdateHabit(habit.id, 'fallbackDesc', e.target.value)
                                      }
                                      className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setQuickEditHabitId(null);
                                        showToast('已自動儲存微調後的習慣配方');
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#6B8E7B] text-white font-semibold shrink-0 cursor-pointer"
                                    >
                                      完成
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* P0-2：睡前三行反省 ↔ 打卡雙向聯動 */}
              <section className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${card}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-[#6B8E7B]/15 text-[#6B8E7B] shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm sm:text-base">睡前三行反省</h3>
                      <p className={`text-xs ${subText}`}>
                        已填 {filledReflectionLines} / 3 行 · 填寫 1～2 行可完成降級版，填滿 3 行完成標準版打卡
                      </p>
                    </div>
                  </div>

                  {reflectionHabit && (
                    <span
                      className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-semibold self-start sm:self-auto ${
                        reflectionStatus === 'standard'
                          ? 'bg-[#6B8E7B]/15 text-[#6B8E7B]'
                          : reflectionStatus === 'fallback'
                          ? 'bg-[#D99B66]/15 text-[#D99B66]'
                          : `${subtleBg} ${subText}`
                      }`}
                    >
                      {reflectionStatus === 'standard'
                        ? `✓ 已完成標準版 (+${reflectionHabit.standardXp} XP)`
                        : reflectionStatus === 'fallback'
                        ? `✓ 已完成降級版 (+${reflectionHabit.fallbackXp} XP)`
                        : userMeta.autoCheckReflection
                        ? '輸入後自動聯動打卡'
                        : '尚未完成反省打卡'}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {[
                    {
                      id: 'reflection-line1',
                      key: 'line1',
                      label: '1. 今天讓我心裡動一下的事',
                      placeholder: '一抹晨光、一句溫暖的話、或一個小小的驚喜...',
                    },
                    {
                      id: 'reflection-line2',
                      key: 'line2',
                      label: '2. 做得還行的事',
                      placeholder: '就算只是沒連斷兩天，也值得肯定自己...',
                    },
                    {
                      id: 'reflection-line3',
                      key: 'line3',
                      label: '3. 明天最想做成的一件小事',
                      placeholder: '寫得具體又簡單，明天就能輕鬆啟動...',
                    },
                  ].map((item) => (
                    <div key={item.key}>
                      <label htmlFor={item.id} className="block text-xs font-semibold mb-1.5">
                        {item.label}
                      </label>
                      <input
                        id={item.id}
                        type="text"
                        value={reflectionValues[item.key] || ''}
                        onChange={(e) => updateReflection(item.key, e.target.value)}
                        placeholder={item.placeholder}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none transition ${inputCls}`}
                      />
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-inherit flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className={`text-xs ${subText}`}>
                    {filledReflectionLines >= 3
                      ? '✨ 三行皆已填寫，點擊按鈕將以「標準版」完成反省打卡並存檔'
                      : filledReflectionLines >= 1
                      ? '🌱 已填寫部分內容，點擊按鈕將以「降級版」完成反省打卡並存檔'
                      : '輸入任一行內容後，即可直接在此完成今日反省打卡'}
                  </span>

                  <button
                    type="button"
                    onClick={handleSaveAndCheckReflection}
                    disabled={isSavingLog}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer shrink-0 ${
                      filledReflectionLines >= 3
                        ? 'bg-[#6B8E7B] text-white hover:opacity-90 shadow-sm'
                        : filledReflectionLines >= 1
                        ? 'bg-[#D99B66] text-white hover:opacity-90 shadow-sm'
                        : `${subtleBg} ${subText} hover:opacity-80`
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isViewingToday ? '儲存並完成今日反省打卡' : `儲存並完成 ${selectedDate} 反省打卡`}
                  </button>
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
                            ? '有未存檔的新變更（已自動暫存）'
                            : '已自動儲存於本機 · 可正式封存本日紀錄'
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
                    onClick={() => persistDayLogArchive(selectedDate)}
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
                    onClick={() => navigateToTab('archive')}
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
              分頁 2：每日打卡存檔 (/archive)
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
                navigateToTab('today');
              }}
            />
          )}

          {/* ----------------------------------------
              分頁 3：獎章與兌換 (/rewards)
              ---------------------------------------- */}
          {activeTab === 'rewards' && (
            <>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">獎章與兌換</h2>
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
                    <p className={`text-[11px] ${subText}`}>歷史累積（兌換不扣減）</p>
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
                        <div className="text-3xl shrink-0">{b.emoji}</div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-semibold text-sm truncate">{b.name}</h4>
                            {unlocked && <Check className="w-3.5 h-3.5 text-[#6B8E7B] shrink-0" />}
                          </div>
                          <p className={`text-xs mt-0.5 break-words ${subText}`}>
                            {b.description || BADGE_CONDITION_META[b.conditionType]?.formatDesc(b.threshold)}
                          </p>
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
                  {rewards
                    .filter((r) => r.isActive !== false)
                    .map((reward) => {
                      const canAfford = stats.availableXp >= reward.costXp;
                      return (
                        <div key={reward.id} className={`p-4 rounded-2xl border flex flex-col justify-between gap-4 ${card}`}>
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-semibold text-sm break-words">{reward.name}</h4>
                              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#D99B66]/15 text-[#D99B66] shrink-0">
                                {reward.costXp} XP
                              </span>
                            </div>
                            <p className={`text-xs mt-1.5 break-words ${subText}`}>{reward.description}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => redeemReward(reward)}
                            disabled={!canAfford}
                            className={`w-full py-2 rounded-xl text-xs font-semibold transition ${
                              canAfford
                                ? 'bg-[#6B8E7B] text-white hover:opacity-90 cursor-pointer'
                                : `${subtleBg} ${subText} cursor-not-allowed`
                            }`}
                          >
                            {canAfford ? '立即兌換' : `還差 ${reward.costXp - stats.availableXp} XP`}
                          </button>
                        </div>
                      );
                    })}
                </div>
              </section>

              {/* P0-6：兌換紀錄 */}
              <section className={`p-5 rounded-2xl border space-y-3 ${card}`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="font-bold text-base flex items-center gap-2">
                    <History className="w-4 h-4 text-[#6B8E7B]" />
                    兌換紀錄
                  </h3>
                  {redemptions.length > 0 && (
                    <span className={`text-xs ${subText}`}>
                      點擊右側狀態標籤可切換「待享用／已核銷」
                    </span>
                  )}
                </div>

                {redemptions.length === 0 ? (
                  <p className={`text-xs py-4 text-center ${subText}`}>
                    目前尚無兌換紀錄。累積足夠可用 XP 後，就能在上方商店犒賞自己！
                  </p>
                ) : (
                  <div className="divide-y divide-inherit">
                    {redemptions.map((r) => (
                      <div
                        key={r.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                      >
                        <div className="min-w-0">
                          <span className={`font-medium break-words ${r.claimed ? 'line-through opacity-75' : ''}`}>
                            {r.rewardNameSnapshot}
                          </span>
                          <div className={`text-xs mt-0.5 ${subText}`}>
                            消耗 {r.costXp} XP · 兌換於 {formatRedeemDate(r.redeemedAt)}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleRedemptionClaimed(r.id)}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                              r.claimed
                                ? 'bg-[#6B8E7B]/15 text-[#6B8E7B] hover:bg-[#6B8E7B]/25'
                                : 'bg-[#D99B66]/20 text-[#D99B66] hover:bg-[#D99B66]/30'
                            }`}
                          >
                            {r.claimed ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                已核銷
                              </>
                            ) : (
                              '待享用'
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ----------------------------------------
              分頁 4：我的習慣與設定 (/habits) — 全角色免登入開放！
              ---------------------------------------- */}
          {activeTab === 'habits' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">我的習慣與設定</h2>
                  <p className={`text-sm mt-1 ${subText}`}>
                    訪客與好友皆可自由新增、調整與封存自己的微習慣、設定獎勵與檢視個人 14 天飛輪曲線。
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full self-start sm:self-auto ${subtleBg} ${subText}`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#6B8E7B]" />
                  {ROLE_LABELS[cfRole] || '訪客'}額度：已啟用 {activeHabits.length} / {roleLimits.maxActiveHabits} 項
                </span>
              </div>

              <div className={`inline-flex flex-wrap p-1 rounded-xl border gap-1 ${card}`}>
                {[
                  { id: 'settings', label: '習慣與獎勵設定', icon: Settings },
                  { id: 'dashboard', label: '個人 14 天曲線', icon: BarChart3 },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = habitsSubTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setHabitsSubTab(t.id)}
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

              {habitsSubTab === 'settings' && (
                <AdminSettingsPanel
                  habits={habits}
                  rewards={rewards}
                  badges={badges}
                  userMeta={userMeta}
                  lastAutoSavedAt={lastAutoSavedAt}
                  darkMode={darkMode}
                  card={card}
                  subtleBg={subtleBg}
                  subText={subText}
                  inputCls={inputCls}
                  onUpdateWakeTarget={handleUpdateWakeTarget}
                  onToggleAutoCheckReflection={handleToggleAutoCheckReflection}
                  onToggleCelebrationSound={handleToggleCelebrationSound}
                  onSetPauseUntil={handleSetPauseUntil}
                  onClearPause={handleClearPause}
                  onReopenOnboarding={() => setManualOnboardingOpen(true)}
                  onUpdateHabit={handleUpdateHabit}
                  onAddHabit={handleAddHabit}
                  onToggleArchiveHabit={handleToggleArchiveHabit}
                  onAddReward={handleAddReward}
                  onUpdateReward={handleUpdateReward}
                  onDeleteReward={handleDeleteReward}
                  onAddBadge={handleAddBadge}
                  onUpdateBadge={handleUpdateBadge}
                  onDeleteBadge={handleDeleteBadge}
                  onExportJson={handleExportJson}
                  onExportCsv={handleExportCsv}
                  onImportBackup={handleImportBackup}
                  onResetDemoData={handleResetDemoData}
                />
              )}

              {habitsSubTab === 'dashboard' && (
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
                      <p className={`text-xs ${subText}`}>飛輪護盾</p>
                      <p className="text-2xl font-bold mt-1 text-[#6D8A9E]">🛡️ {userMeta.freezesRemaining}</p>
                    </div>
                  </div>

                  <div className={`p-5 rounded-2xl border ${card}`}>
                    <h3 className="font-bold text-sm mb-4">近 14 天個人 XP 飛輪統計</h3>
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
            </>
          )}

          {/* ----------------------------------------
              分頁 5：系統後台 (/admin) — 嚴格 RBAC 限制僅 admin 存取
              ---------------------------------------- */}
          {activeTab === 'admin' && (
            isAdminRole ? (
              <AdminTab
                currentUser={cfUser}
                versions={versions}
                latestVersion={latestVersion}
                currentDate={currentDate}
                darkMode={darkMode}
                card={card}
                subtleBg={subtleBg}
                subText={subText}
                inputCls={inputCls}
                onVersionPublished={(entry) => setVersions((prev) => [entry, ...prev])}
                onToast={showToast}
              />
            ) : (
              <section className={`p-8 sm:p-12 rounded-2xl border text-center space-y-4 ${card}`}>
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#6B8E7B]/15 text-[#6B8E7B] flex items-center justify-center">
                  <ShieldCheck className="w-7 h-7" />
                </div>
                <div className="max-w-md mx-auto">
                  <h3 className="text-lg font-bold">系統後台僅限站長存取</h3>
                  <p className={`text-xs sm:text-sm mt-1.5 leading-relaxed ${subText}`}>
                    若您要新增或調整自己的微習慣、獎勵與 14 天曲線，無需管理員權限，請直接前往「我的習慣」分頁即可立即使用。
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigateToTab('habits')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6B8E7B] text-white text-sm font-semibold hover:opacity-90 transition cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    前往「我的習慣」
                  </button>
                  {!cfUser && cfOauthConfigured && (
                    <button
                      type="button"
                      onClick={handleCfGoogleLogin}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border text-sm font-semibold transition cursor-pointer ${card} hover:opacity-80`}
                    >
                      <LogIn className="w-4 h-4 text-[#6B8E7B]" />
                      以站長 Google 帳號登入
                    </button>
                  )}
                </div>
              </section>
            )
          )}
        </div>
      </main>

      {/* ==========================================
          手機版底部固定導覽列 (RWD: md 以下顯示)
          ========================================== */}
      <nav
        aria-label="行動版底部導覽列"
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-md grid ${
          isAdminRole ? 'grid-cols-5' : 'grid-cols-4'
        } pb-[env(safe-area-inset-bottom)] ${
          darkMode ? 'bg-[#212523]/95 border-[#313834]' : 'bg-white/95 border-[#E4DFD5]'
        }`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateToTab(item.id)}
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
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
