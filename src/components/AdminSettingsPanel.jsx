import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Award,
  Check,
  Download,
  FileSpreadsheet,
  Gift,
  HardDrive,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BADGE_CONDITION_META, HABIT_PERIOD_META } from '../data/templates';
import { formatSaveTime, parseBackupJson } from '../utils/archive';
import { normalizeWakeTime } from '../utils/migration';

export default function AdminSettingsPanel({
  habits,
  rewards,
  badges,
  userMeta,
  lastAutoSavedAt,
  darkMode,
  card,
  subtleBg,
  subText,
  inputCls,
  onUpdateWakeTarget,
  onToggleAutoCheckReflection,
  onToggleCelebrationSound,
  onSetPauseUntil,
  onClearPause,
  onReopenOnboarding,
  onUpdateHabit,
  onAddHabit,
  onToggleArchiveHabit,
  onAddReward,
  onUpdateReward,
  onDeleteReward,
  onAddBadge,
  onUpdateBadge,
  onDeleteBadge,
  onExportJson,
  onExportCsv,
  onImportBackup,
  onResetDemoData,
}) {
  const fileInputRef = useRef(null);

  // 新增習慣表單狀態
  const [showAddHabitForm, setShowAddHabitForm] = useState(false);
  const [showArchivedHabits, setShowArchivedHabits] = useState(false);
  const [newHabitTitle, setNewHabitTitle] = useState('');
  const [newHabitAnchor, setNewHabitAnchor] = useState('');
  const [newHabitPeriod, setNewHabitPeriod] = useState('morning');
  const [newHabitStdDesc, setNewHabitStdDesc] = useState('');
  const [newHabitFbDesc, setNewHabitFbDesc] = useState('');
  const [newHabitStdXp, setNewHabitStdXp] = useState(30);
  const [newHabitFbXp, setNewHabitFbXp] = useState(15);

  // 新增贈品表單狀態
  const [newRewardName, setNewRewardName] = useState('');
  const [newRewardDesc, setNewRewardDesc] = useState('');
  const [newRewardCost, setNewRewardCost] = useState(150);

  // 新增獎章表單狀態
  const [newBadgeEmoji, setNewBadgeEmoji] = useState('🏅');
  const [newBadgeName, setNewBadgeName] = useState('');
  const [newBadgeCondition, setNewBadgeCondition] = useState('streak_days');
  const [newBadgeThreshold, setNewBadgeThreshold] = useState(7);
  const [newBadgeDesc, setNewBadgeDesc] = useState('');

  // 備份匯入與重置二次確認狀態
  const [importDraft, setImportDraft] = useState(null); // { filename, parsed }
  const [importError, setImportError] = useState('');
  const [resetConfirmStep, setResetConfirmStep] = useState(0); // 0 | 1 | 2

  const activeHabits = habits.filter((h) => h.isActive !== false);
  const archivedHabits = habits.filter((h) => h.isActive === false);

  const handleSubmitNewHabit = (e) => {
    e.preventDefault();
    if (!newHabitTitle.trim()) return;
    onAddHabit({
      title: newHabitTitle.trim(),
      anchor: newHabitAnchor.trim() || '固定時間或日常動作後立即啟動',
      period: newHabitPeriod,
      standardDesc: newHabitStdDesc.trim() || newHabitTitle.trim(),
      fallbackDesc: newHabitFbDesc.trim() || '做最小可行的 1 分鐘版本',
      standardXp: Math.max(0, Number(newHabitStdXp) || 30),
      fallbackXp: Math.max(0, Number(newHabitFbXp) || 15),
    });
    setNewHabitTitle('');
    setNewHabitAnchor('');
    setNewHabitPeriod('morning');
    setNewHabitStdDesc('');
    setNewHabitFbDesc('');
    setNewHabitStdXp(30);
    setNewHabitFbXp(15);
    setShowAddHabitForm(false);
  };

  const handleSubmitNewReward = (e) => {
    e.preventDefault();
    if (!newRewardName.trim()) return;
    onAddReward({
      name: newRewardName.trim(),
      description: newRewardDesc.trim() || '自訂獎勵項目',
      costXp: Math.max(10, Number(newRewardCost) || 100),
    });
    setNewRewardName('');
    setNewRewardDesc('');
    setNewRewardCost(150);
  };

  const handleSubmitNewBadge = (e) => {
    e.preventDefault();
    if (!newBadgeName.trim()) return;
    const thresholdNum = Math.max(1, Number(newBadgeThreshold) || 1);
    const meta = BADGE_CONDITION_META[newBadgeCondition] || BADGE_CONDITION_META.total_xp;
    onAddBadge({
      emoji: newBadgeEmoji.trim() || '🏅',
      name: newBadgeName.trim(),
      conditionType: newBadgeCondition,
      threshold: thresholdNum,
      description: newBadgeDesc.trim() || meta.formatDesc(thresholdNum),
    });
    setNewBadgeEmoji('🏅');
    setNewBadgeName('');
    setNewBadgeThreshold(7);
    setNewBadgeDesc('');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = parseBackupJson(String(reader.result || ''));
      if (!result.ok) {
        setImportError(result.error);
        setImportDraft(null);
        return;
      }
      setImportError('');
      setImportDraft({ filename: file.name, parsed: result });
    };
    reader.onerror = () => {
      setImportError('讀取備份檔案失敗，請確認檔案未損毀後再試一次。');
      setImportDraft(null);
    };
    reader.readAsText(file, 'utf-8');
  };

  const subCardCls = darkMode
    ? 'border-[#313834] bg-[#171918]/60'
    : 'border-[#E4DFD5] bg-[#FAF8F4]';

  const currentBadgeUnit = BADGE_CONDITION_META[newBadgeCondition]?.unit || 'XP';

  return (
    <div className="space-y-5">
      {/* 即時自動儲存回饋狀態列 */}
      <div
        role="status"
        aria-live="polite"
        className={`px-4 py-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs ${card}`}
      >
        <span className="inline-flex items-center gap-1.5 font-medium text-[#6B8E7B]">
          <Check className="w-4 h-4 shrink-0" />
          {lastAutoSavedAt
            ? `已自動儲存於本機 · ${lastAutoSavedAt}`
            : '所有表單變更皆會自動即時儲存於本機'}
        </span>
        <span className={subText}>修改後重新整理頁面將自動保留新設定</span>
      </div>

      {/* ==========================================
          區塊 1：微習慣目標與 XP 參數
          ========================================== */}
      <section className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${card}`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-bold text-base">微習慣目標與 XP 參數</h3>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold">
                啟用中 {activeHabits.length} 項
              </span>
            </div>
            <p className={`text-xs mt-1 ${subText}`}>
              💡 建議同時啟用 3～5 個核心習慣，成功率最高。停用習慣可選擇「封存」，不會刪除歷史打卡與累計 XP。
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddHabitForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer self-start shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showAddHabitForm ? '收起新增表單' : '新增微習慣'}
          </button>
        </div>

        {/* 全域習慣偏好（起床目標時間 + 睡前反省聯動 + 慶祝音效 + 暫停模式 + 重新執行引導） */}
        <div className={`p-3.5 rounded-xl border space-y-3.5 ${subCardCls}`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="setting-wake-time" className="block text-xs font-semibold mb-1">
                起床目標時間（格式：HH:mm）
              </label>
              <input
                id="setting-wake-time"
                type="time"
                value={normalizeWakeTime(userMeta.wakeTargetTime)}
                onChange={(e) => onUpdateWakeTarget(normalizeWakeTime(e.target.value))}
                className={`w-full sm:w-44 px-3 py-1.5 rounded-lg border text-xs font-mono outline-none ${inputCls}`}
              />
            </div>

            <div>
              <label htmlFor="setting-pause-until" className="block text-xs font-semibold mb-1">
                暫停模式截止日（旅遊／生病期間凍結連續天數）
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  id="setting-pause-until"
                  type="date"
                  value={userMeta.pauseUntil || ''}
                  onChange={(e) =>
                    e.target.value ? onSetPauseUntil(e.target.value) : onClearPause()
                  }
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono outline-none ${inputCls}`}
                />
                {userMeta.pauseUntil && (
                  <button
                    type="button"
                    onClick={onClearPause}
                    className="px-2.5 py-1.5 rounded-lg bg-[#6D8A9E]/20 text-[#5A788C] dark:text-[#9EC0D6] text-xs font-semibold cursor-pointer hover:opacity-85"
                  >
                    解除暫停
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-inherit">
            <label
              htmlFor="setting-auto-reflection"
              className="flex items-start gap-2.5 cursor-pointer select-none text-xs"
            >
              <input
                id="setting-auto-reflection"
                type="checkbox"
                checked={Boolean(userMeta.autoCheckReflection)}
                onChange={(e) => onToggleAutoCheckReflection(e.target.checked)}
                className="mt-0.5 accent-[#6B8E7B] rounded"
              />
              <span>
                <span className="font-semibold block">睡前三行反省自動聯動打卡</span>
                <span className={subText}>
                  填 1～2 行自動標記降級版，填滿 3 行標記標準版（不覆蓋已手動選的標準版）
                </span>
              </span>
            </label>

            <label
              htmlFor="setting-celebrate-sound"
              className="flex items-start gap-2.5 cursor-pointer select-none text-xs"
            >
              <input
                id="setting-celebrate-sound"
                type="checkbox"
                checked={Boolean(userMeta.celebrationSoundEnabled)}
                onChange={(e) => onToggleCelebrationSound(e.target.checked)}
                className="mt-0.5 accent-[#6B8E7B] rounded"
              />
              <span>
                <span className="font-semibold block">打卡慶祝柔和提示音（Celebrate）</span>
                <span className={subText}>
                  完成打卡時播放輕量晨曦和弦單音（預設靜音，不依賴外部音檔）
                </span>
              </span>
            </label>
          </div>

          <div className="pt-2 border-t border-inherit flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={subText}>想重新挑選「晨型職場人／健康減壓派／學習專注派」情境模板？</span>
            <button
              type="button"
              onClick={onReopenOnboarding}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold transition cursor-pointer ${card} hover:opacity-80`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#6B8E7B]" />
              重新執行 90 秒新手引導
            </button>
          </div>
        </div>

        {/* 新增微習慣表單 */}
        {showAddHabitForm && (
          <form onSubmit={handleSubmitNewHabit} className={`p-4 rounded-xl border space-y-3 ${subCardCls}`}>
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#6B8E7B] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" />
                新增核心微習慣
              </h4>
              <button
                type="button"
                onClick={() => setShowAddHabitForm(false)}
                className={`p-1 rounded-lg ${subText} hover:opacity-75 cursor-pointer`}
                aria-label="關閉新增習慣表單"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5">
                <label htmlFor="new-habit-title" className="block text-xs font-semibold mb-1">
                  習慣名稱 *
                </label>
                <input
                  id="new-habit-title"
                  type="text"
                  required
                  value={newHabitTitle}
                  onChange={(e) => setNewHabitTitle(e.target.value)}
                  placeholder="例如：晨間喝水 300ml"
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-4">
                <label htmlFor="new-habit-anchor" className="block text-xs font-semibold mb-1">
                  觸發錨點
                </label>
                <input
                  id="new-habit-anchor"
                  type="text"
                  value={newHabitAnchor}
                  onChange={(e) => setNewHabitAnchor(e.target.value)}
                  placeholder="例如：刷完牙走到廚房時"
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="new-habit-period" className="block text-xs font-semibold mb-1">
                  時段
                </label>
                <select
                  id="new-habit-period"
                  value={newHabitPeriod}
                  onChange={(e) => setNewHabitPeriod(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
                >
                  {Object.entries(HABIT_PERIOD_META).map(([key, info]) => (
                    <option key={key} value={key}>
                      {info.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="new-habit-std-desc" className="block text-xs font-semibold mb-1">
                  標準版描述
                </label>
                <input
                  id="new-habit-std-desc"
                  type="text"
                  value={newHabitStdDesc}
                  onChange={(e) => setNewHabitStdDesc(e.target.value)}
                  placeholder="例如：慢慢喝完一杯 300ml 溫開水"
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div>
                <label htmlFor="new-habit-fb-desc" className="block text-xs font-semibold mb-1">
                  降級版底線
                </label>
                <input
                  id="new-habit-fb-desc"
                  type="text"
                  value={newHabitFbDesc}
                  onChange={(e) => setNewHabitFbDesc(e.target.value)}
                  placeholder="例如：先喝兩口水潤喉即可"
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
              <div className="sm:col-span-2">
                <label htmlFor="new-habit-std-xp" className="block text-xs font-semibold mb-1">
                  標準版 XP（單位：XP）
                </label>
                <input
                  id="new-habit-std-xp"
                  type="number"
                  min={0}
                  max={500}
                  value={newHabitStdXp}
                  onChange={(e) => setNewHabitStdXp(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="new-habit-fb-xp" className="block text-xs font-semibold mb-1">
                  降級版 XP（單位：XP）
                </label>
                <input
                  id="new-habit-fb-xp"
                  type="number"
                  min={0}
                  max={500}
                  value={newHabitFbXp}
                  onChange={(e) => setNewHabitFbXp(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div className="col-span-2 sm:col-span-2 flex justify-end gap-2">
                <button
                  type="submit"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer"
                >
                  確認新增習慣
                </button>
              </div>
            </div>
          </form>
        )}

        {/* 啟用中微習慣列表（完整欄位原地編輯） */}
        <div className="space-y-3">
          {activeHabits.map((h, idx) => (
            <div key={h.id} className={`p-4 rounded-xl border space-y-3 ${subCardCls}`}>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[#6B8E7B]/15 text-[#6B8E7B]">
                    #{idx + 1} · {HABIT_PERIOD_META[h.period]?.shortLabel || '日間'}
                  </span>
                  {h.linkedModule === 'reflection' && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#D99B66]/15 text-[#D99B66] font-medium">
                      聯動睡前三行反省
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={activeHabits.length <= 1}
                  onClick={() => onToggleArchiveHabit(h.id, true)}
                  title={
                    activeHabits.length <= 1
                      ? '至少需保留 1 項啟用中的微習慣'
                      : '封存此習慣（軟刪除，保留歷史 XP）'
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    activeHabits.length <= 1
                      ? 'opacity-40 cursor-not-allowed'
                      : 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  封存習慣
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5">
                  <label htmlFor={`habit-title-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    習慣名稱
                  </label>
                  <input
                    id={`habit-title-${h.id}`}
                    type="text"
                    value={h.title}
                    onChange={(e) => onUpdateHabit(h.id, 'title', e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-lg border text-sm font-medium outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor={`habit-anchor-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    觸發錨點
                  </label>
                  <input
                    id={`habit-anchor-${h.id}`}
                    type="text"
                    value={h.anchor}
                    onChange={(e) => onUpdateHabit(h.id, 'anchor', e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor={`habit-period-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    時段
                  </label>
                  <select
                    id={`habit-period-${h.id}`}
                    value={h.period}
                    onChange={(e) => onUpdateHabit(h.id, 'period', e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  >
                    {Object.entries(HABIT_PERIOD_META).map(([key, info]) => (
                      <option key={key} value={key}>
                        {info.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label htmlFor={`habit-std-desc-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    標準版描述
                  </label>
                  <input
                    id={`habit-std-desc-${h.id}`}
                    type="text"
                    value={h.standardDesc}
                    onChange={(e) => onUpdateHabit(h.id, 'standardDesc', e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor={`habit-fb-desc-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    降級版底線
                  </label>
                  <input
                    id={`habit-fb-desc-${h.id}`}
                    type="text"
                    value={h.fallbackDesc}
                    onChange={(e) => onUpdateHabit(h.id, 'fallbackDesc', e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={`habit-std-xp-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    標準版 XP（XP）
                  </label>
                  <input
                    id={`habit-std-xp-${h.id}`}
                    type="number"
                    min={0}
                    max={500}
                    value={h.standardXp}
                    onChange={(e) => onUpdateHabit(h.id, 'standardXp', e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={`habit-fb-xp-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    降級版 XP（XP）
                  </label>
                  <input
                    id={`habit-fb-xp-${h.id}`}
                    type="number"
                    min={0}
                    max={500}
                    value={h.fallbackXp}
                    onChange={(e) => onUpdateHabit(h.id, 'fallbackXp', e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* 已封存習慣列表（可隨時復原） */}
        {archivedHabits.length > 0 && (
          <div className="pt-2 border-t border-inherit space-y-2.5">
            <button
              type="button"
              onClick={() => setShowArchivedHabits((v) => !v)}
              className={`text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${subText} hover:opacity-80`}
            >
              <Archive className="w-3.5 h-3.5" />
              {showArchivedHabits
                ? `隱藏已封存習慣 (${archivedHabits.length})`
                : `查看已封存習慣 (${archivedHabits.length})`}
            </button>

            {showArchivedHabits && (
              <div className="space-y-2">
                {archivedHabits.map((h) => (
                  <div
                    key={h.id}
                    className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${subCardCls}`}
                  >
                    <div>
                      <span className="font-semibold">{h.title}</span>
                      <span className={`ml-2 ${subText}`}>
                        （標準 {h.standardXp} XP / 降級 {h.fallbackXp} XP）
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleArchiveHabit(h.id, false)}
                      className="px-2.5 py-1 rounded-lg bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold hover:bg-[#6B8E7B]/25 transition cursor-pointer"
                    >
                      重新啟用
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ==========================================
          區塊 2：贈品商店管理（支援原地編輯）
          ========================================== */}
      <section className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${card}`}>
        <div className="flex items-center gap-2">
          <Gift className="w-5 h-5 text-[#6B8E7B]" />
          <div>
            <h3 className="font-bold text-base">贈品商店管理</h3>
            <p className={`text-xs ${subText}`}>可新增自訂犒賞項目，或直接在下方列表原地修改名稱、說明與所需 XP。</p>
          </div>
        </div>

        <form onSubmit={handleSubmitNewReward} className={`p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-3 items-end ${subCardCls}`}>
          <div className="sm:col-span-4">
            <label htmlFor="new-reward-name" className="block text-xs font-semibold mb-1">
              贈品名稱 *
            </label>
            <input
              id="new-reward-name"
              type="text"
              value={newRewardName}
              onChange={(e) => setNewRewardName(e.target.value)}
              placeholder="例如：手沖精品咖啡一杯"
              className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
            />
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="new-reward-desc" className="block text-xs font-semibold mb-1">
              簡短說明
            </label>
            <input
              id="new-reward-desc"
              type="text"
              value={newRewardDesc}
              onChange={(e) => setNewRewardDesc(e.target.value)}
              placeholder="獎勵自己的理由（選填）"
              className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="new-reward-cost" className="block text-xs font-semibold mb-1">
              消耗點數（XP）
            </label>
            <input
              id="new-reward-cost"
              type="number"
              min={10}
              step={10}
              value={newRewardCost}
              onChange={(e) => setNewRewardCost(e.target.value)}
              className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="w-full px-3 py-2 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer hover:opacity-90"
            >
              <Plus className="w-4 h-4" /> 新增贈品
            </button>
          </div>
        </form>

        {/* 原地編輯贈品列表 */}
        <div className="space-y-2.5">
          {rewards.map((r) => (
            <div
              key={r.id}
              className={`p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end ${subCardCls}`}
            >
              <div className="sm:col-span-4">
                <label htmlFor={`reward-name-${r.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                  贈品名稱
                </label>
                <input
                  id={`reward-name-${r.id}`}
                  type="text"
                  value={r.name}
                  onChange={(e) => onUpdateReward(r.id, 'name', e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-none ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-5">
                <label htmlFor={`reward-desc-${r.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                  贈品說明
                </label>
                <input
                  id={`reward-desc-${r.id}`}
                  type="text"
                  value={r.description || ''}
                  onChange={(e) => onUpdateReward(r.id, 'description', e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor={`reward-cost-${r.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                  門檻（單位：XP）
                </label>
                <input
                  id={`reward-cost-${r.id}`}
                  type="number"
                  min={10}
                  step={10}
                  value={r.costXp}
                  onChange={(e) => onUpdateReward(r.id, 'costXp', e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                />
              </div>

              <div className="sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => onDeleteReward(r.id)}
                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  title="刪除此贈品"
                  aria-label={`刪除贈品 ${r.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ==========================================
          區塊 3：獎章牆管理（支援條件類型下拉與原地編輯）
          ========================================== */}
      <section className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${card}`}>
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-[#D99B66]" />
          <div>
            <h3 className="font-bold text-base">獎章牆管理</h3>
            <p className={`text-xs ${subText}`}>
              支援五種解鎖條件（累計打卡數、累計 XP、等級、連續飛輪天數、標準版次數），可原地編輯即時生效。
            </p>
          </div>
        </div>

        {/* 新增獎章表單 */}
        <form onSubmit={handleSubmitNewBadge} className={`p-3.5 rounded-xl border space-y-3 ${subCardCls}`}>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2">
              <label htmlFor="new-badge-emoji" className="block text-xs font-semibold mb-1">
                圖示（Emoji）
              </label>
              <input
                id="new-badge-emoji"
                type="text"
                value={newBadgeEmoji}
                onChange={(e) => setNewBadgeEmoji(e.target.value)}
                placeholder="🏅"
                className={`w-full px-2.5 py-2 rounded-lg border text-xs text-center outline-none ${inputCls}`}
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="new-badge-name" className="block text-xs font-semibold mb-1">
                獎章名稱 *
              </label>
              <input
                id="new-badge-name"
                type="text"
                value={newBadgeName}
                onChange={(e) => setNewBadgeName(e.target.value)}
                placeholder="例如：七日飛輪行者"
                className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="new-badge-condition" className="block text-xs font-semibold mb-1">
                解鎖條件類型
              </label>
              <select
                id="new-badge-condition"
                value={newBadgeCondition}
                onChange={(e) => setNewBadgeCondition(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
              >
                {Object.entries(BADGE_CONDITION_META).map(([key, info]) => (
                  <option key={key} value={key}>
                    {info.label}（{info.unit}）
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="new-badge-threshold" className="block text-xs font-semibold mb-1">
                門檻數值（單位：{currentBadgeUnit}）
              </label>
              <input
                id="new-badge-threshold"
                type="number"
                min={1}
                value={newBadgeThreshold}
                onChange={(e) => setNewBadgeThreshold(e.target.value)}
                className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-9">
              <label htmlFor="new-badge-desc" className="block text-xs font-semibold mb-1">
                獎章說明（選填，留空將依條件與門檻自動產生）
              </label>
              <input
                id="new-badge-desc"
                type="text"
                value={newBadgeDesc}
                onChange={(e) => setNewBadgeDesc(e.target.value)}
                placeholder={BADGE_CONDITION_META[newBadgeCondition]?.formatDesc(Number(newBadgeThreshold) || 1)}
                className={`w-full px-3 py-2 rounded-lg border text-xs outline-none ${inputCls}`}
              />
            </div>

            <div className="sm:col-span-3">
              <button
                type="submit"
                className="w-full px-3 py-2 rounded-xl bg-[#D99B66] text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer hover:opacity-90"
              >
                <Plus className="w-4 h-4" /> 新增獎章
              </button>
            </div>
          </div>
        </form>

        {/* 原地編輯獎章列表 */}
        <div className="space-y-2.5">
          {badges.map((b) => {
            const unit = BADGE_CONDITION_META[b.conditionType]?.unit || '次';
            return (
              <div
                key={b.id}
                className={`p-3.5 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end ${subCardCls}`}
              >
                <div className="sm:col-span-1">
                  <label htmlFor={`badge-emoji-${b.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    圖示
                  </label>
                  <input
                    id={`badge-emoji-${b.id}`}
                    type="text"
                    value={b.emoji}
                    onChange={(e) => onUpdateBadge(b.id, 'emoji', e.target.value)}
                    className={`w-full px-1.5 py-1.5 rounded-lg border text-xs text-center outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor={`badge-name-${b.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    獎章名稱
                  </label>
                  <input
                    id={`badge-name-${b.id}`}
                    type="text"
                    value={b.name}
                    onChange={(e) => onUpdateBadge(b.id, 'name', e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor={`badge-cond-${b.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    條件類型
                  </label>
                  <select
                    id={`badge-cond-${b.id}`}
                    value={b.conditionType}
                    onChange={(e) => onUpdateBadge(b.id, 'conditionType', e.target.value)}
                    className={`w-full px-2 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  >
                    {Object.entries(BADGE_CONDITION_META).map(([key, info]) => (
                      <option key={key} value={key}>
                        {info.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={`badge-thresh-${b.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    門檻（{unit}）
                  </label>
                  <input
                    id={`badge-thresh-${b.id}`}
                    type="number"
                    min={1}
                    value={b.threshold}
                    onChange={(e) => onUpdateBadge(b.id, 'threshold', e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={`badge-desc-${b.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                    顯示說明
                  </label>
                  <input
                    id={`badge-desc-${b.id}`}
                    type="text"
                    value={b.description || ''}
                    onChange={(e) => onUpdateBadge(b.id, 'description', e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onDeleteBadge(b.id)}
                    className="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    title="刪除此獎章"
                    aria-label={`刪除獎章 ${b.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ==========================================
          區塊 4：資料管理（JSON 備份還原、CSV 匯出、重置示範資料）
          ========================================== */}
      <section className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${card}`}>
        <div className="flex items-center gap-2">
          <HardDrive className="w-5 h-5 text-[#6B8E7B]" />
          <div>
            <h3 className="font-bold text-base">資料管理（備份、還原與重置）</h3>
            <p className={`text-xs ${subText}`}>
              支援完整 Schema v2 JSON 備份與還原（相容舊版 v1.3.1 / v1.4.0 備份檔），以及 UTF-8 BOM 格式 CSV 匯出。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            匯出 JSON 備份
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D99B66] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer shadow-sm"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            匯出打卡紀錄 CSV
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${card} hover:opacity-80`}
          >
            <Upload className="w-3.5 h-3.5 text-[#6B8E7B]" />
            匯入 JSON 還原
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setResetConfirmStep(1)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/30 text-rose-500 text-xs font-semibold hover:bg-rose-500/10 transition cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            重置示範資料
          </button>
        </div>

        {/* 匯入錯誤訊息 */}
        {importError && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {importError}
            </span>
            <button
              type="button"
              onClick={() => setImportError('')}
              className="p-1 hover:opacity-70 cursor-pointer"
              aria-label="關閉匯入錯誤提示"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 匯入確認覆蓋對話框 */}
        {importDraft && (
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              darkMode ? 'bg-[#171918] border-[#6B8E7B]/50' : 'bg-[#FAF8F4] border-[#6B8E7B]/50'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#6B8E7B]">確認還原 JSON 備份檔案</h4>
                <p className={`text-xs mt-1 leading-relaxed ${subText}`}>
                  檔案：<span className="font-mono">{importDraft.filename}</span>（Schema v
                  {importDraft.parsed.schemaVersion}） · 含{' '}
                  <strong className="text-current">{importDraft.parsed.dayCount}</strong> 天打卡紀錄
                  {importDraft.parsed.extras?.redemptions
                    ? `、${importDraft.parsed.extras.redemptions.length} 筆兌換紀錄`
                    : ''}
                  {importDraft.parsed.exportedAt
                    ? ` · 匯出於 ${formatSaveTime(importDraft.parsed.exportedAt)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportDraft(null)}
                className={`p-1 rounded-lg ${subText} hover:opacity-70 cursor-pointer`}
                aria-label="取消匯入"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onImportBackup(importDraft.parsed, 'replace', true);
                  setImportDraft(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition cursor-pointer"
              >
                確認覆蓋並完整還原
              </button>
              <button
                type="button"
                onClick={() => {
                  onImportBackup(importDraft.parsed, 'merge', true);
                  setImportDraft(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer"
              >
                合併打卡紀錄與設定
              </button>
              <button
                type="button"
                onClick={() => setImportDraft(null)}
                className={`px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer ${subtleBg} ${subText}`}
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 重置示範資料二次確認對話框 */}
        {resetConfirmStep > 0 && (
          <div
            role="alertdialog"
            aria-labelledby="reset-dialog-title"
            className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 space-y-3"
          >
            {resetConfirmStep === 1 ? (
              <>
                <div>
                  <h4 id="reset-dialog-title" className="text-sm font-bold text-rose-500">
                    第一次確認：確定要重置本機資料嗎？
                  </h4>
                  <p className={`text-xs mt-1 ${subText}`}>
                    重置將會清空目前的打卡紀錄、三行反省、自訂習慣、獎章與贈品兌換紀錄，並恢復為預設示範狀態。建議先點擊上方「匯出 JSON 備份」。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setResetConfirmStep(2)}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition cursor-pointer"
                  >
                    下一步：進入最終確認
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetConfirmStep(0)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${subtleBg} ${subText}`}
                  >
                    取消
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <h4 id="reset-dialog-title" className="text-sm font-bold text-rose-500">
                    最終確認：此操作無法復原！
                  </h4>
                  <p className={`text-xs mt-1 ${subText}`}>
                    點擊下方紅色按鈕後，所有本機資料將立即重置為出廠預設值。
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemoData();
                      setResetConfirmStep(0);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition cursor-pointer"
                  >
                    確認重置所有本機資料
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetConfirmStep(0)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${subtleBg} ${subText}`}
                  >
                    取消保留現有資料
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
