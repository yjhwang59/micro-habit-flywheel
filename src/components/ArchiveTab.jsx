import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  Edit3,
  FileSpreadsheet,
  HardDrive,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import {
  computeDayXp,
  formatSaveTime,
  formatWeekday,
  hasLogContent,
  hasReflectionText,
  isDayDirty,
  normalizeLogEntry,
  parseBackupJson,
} from '../utils/archive';

export default function ArchiveTab({
  logs,
  habits,
  currentDate,
  wakeTarget,
  darkMode,
  card,
  subtleBg,
  subText,
  inputCls,
  user,
  isFirebaseConfigured,
  logSyncMode,
  isSyncingLogs,
  onEditDate,
  onDeleteDate,
  onExportJson,
  onExportCsv,
  onImportConfirm,
  onSyncAllToCloud,
  onGoToday,
}) {
  const fileInputRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // all | archived | full | reflection
  const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);
  const [importDraft, setImportDraft] = useState(null); // { filename, parsed }
  const [importError, setImportError] = useState('');
  const [includeSettings, setIncludeSettings] = useState(true);

  const activeHabits = useMemo(
    () => habits.filter((h) => h.isActive !== false),
    [habits]
  );

  // 整理所有有效日期紀錄（由新到舊）
  const entries = useMemo(() => {
    return Object.entries(logs || {})
      .filter(([, raw]) => hasLogContent(raw))
      .map(([dateKey, raw]) => {
        const entry = normalizeLogEntry(raw);
        const doneCount = activeHabits.filter((h) => {
          const s = entry.statuses[h.id];
          return s === 'standard' || s === 'fallback' || s === 'skipped' || s === 'freeze_used';
        }).length;
        const xp = computeDayXp(entry, habits);
        const hasRef = hasReflectionText(entry);
        const dirty = isDayDirty(entry);
        return {
          dateKey,
          weekday: formatWeekday(dateKey),
          entry,
          doneCount,
          isFull: activeHabits.length > 0 && doneCount >= activeHabits.length,
          xp,
          hasRef,
          dirty,
        };
      })
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [logs, habits, activeHabits]);

  const summary = useMemo(() => {
    const totalDays = entries.length;
    const archivedDays = entries.filter((e) => Boolean(e.entry.archivedAt)).length;
    const reflectionDays = entries.filter((e) => e.hasRef).length;
    const totalXp = entries.reduce((sum, e) => sum + e.xp, 0);
    return { totalDays, archivedDays, reflectionDays, totalXp };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterMode === 'archived' && (!item.entry.archivedAt || item.dirty)) return false;
      if (filterMode === 'full' && !item.isFull) return false;
      if (filterMode === 'reflection' && !item.hasRef) return false;

      if (!q) return true;
      const haystack = [
        item.dateKey,
        item.weekday,
        item.entry.reflection.line1,
        item.entry.reflection.line2,
        item.entry.reflection.line3,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, searchQuery, filterMode]);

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
      setIncludeSettings(true);
      setImportDraft({ filename: file.name, parsed: result });
    };
    reader.onerror = () => {
      setImportError('讀取檔案失敗，請再試一次。');
      setImportDraft(null);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleApplyImport = (mode) => {
    if (!importDraft?.parsed) return;
    onImportConfirm(importDraft.parsed, mode, includeSettings);
    setImportDraft(null);
    setImportError('');
  };

  const canCloudSync = isFirebaseConfigured && user?.mode === 'firebase';

  return (
    <>
      {/* 標題與儲存模式狀態 */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">每日打卡存檔</h2>
          <p className={`text-sm mt-1 ${subText}`}>
            回顧歷史打卡與睡前三行反省、補登過去日期，或匯出備份檔案保存。
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full self-start sm:self-auto ${subtleBg} ${subText}`}
        >
          {logSyncMode === 'd1' ? (
            <>
              <Cloud className="w-3.5 h-3.5 text-[#6B8E7B]" />
              Cloudflare D1 雲端同步
            </>
          ) : logSyncMode === 'firebase' && canCloudSync ? (
            <>
              <Cloud className="w-3.5 h-3.5 text-[#6B8E7B]" />
              雲端 + 本機雙重存檔
            </>
          ) : (
            <>
              <HardDrive className="w-3.5 h-3.5 text-[#D99B66]" />
              本機存檔（建議定期匯出備份）
            </>
          )}
        </span>
      </div>

      {/* 統計總覽 + 備份 / 還原操作卡 */}
      <section className={`p-5 rounded-2xl border space-y-4 ${card}`}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`p-3.5 rounded-xl ${subtleBg}`}>
            <p className={`text-[11px] ${subText}`}>已正式存檔</p>
            <p className="text-xl font-bold text-[#6B8E7B] mt-0.5">
              {summary.archivedDays}
              <span className={`text-xs font-normal ml-1 ${subText}`}>/ {summary.totalDays} 天</span>
            </p>
          </div>
          <div className={`p-3.5 rounded-xl ${subtleBg}`}>
            <p className={`text-[11px] ${subText}`}>反省筆記天數</p>
            <p className="text-xl font-bold mt-0.5">{summary.reflectionDays} 天</p>
          </div>
          <div className={`p-3.5 rounded-xl ${subtleBg}`}>
            <p className={`text-[11px] ${subText}`}>紀錄累計 XP</p>
            <p className="text-xl font-bold text-[#D99B66] mt-0.5">{summary.totalXp}</p>
          </div>
          <div className={`p-3.5 rounded-xl ${subtleBg}`}>
            <p className={`text-[11px] ${subText}`}>備份建議</p>
            <p className="text-xs font-semibold mt-1.5 leading-snug">
              可隨時匯出 JSON / CSV 備份保存
            </p>
          </div>
        </div>

        {/* 檔案存檔與雲端同步工具列 */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition bg-[#6B8E7B] text-white hover:opacity-90 cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            匯出 JSON 備份
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            disabled={summary.totalDays === 0}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              summary.totalDays > 0
                ? 'bg-[#D99B66] text-white hover:opacity-90 cursor-pointer shadow-sm'
                : `${subtleBg} ${subText} cursor-not-allowed opacity-60`
            }`}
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

          {canCloudSync && (
            <button
              type="button"
              onClick={onSyncAllToCloud}
              disabled={isSyncingLogs}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${card} hover:opacity-80`}
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#6B8E7B] ${isSyncingLogs ? 'animate-spin' : ''}`} />
              {isSyncingLogs ? '雲端同步中...' : '同步雲端紀錄'}
            </button>
          )}
        </div>

        {/* 匯入錯誤訊息 */}
        {importError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {importError}
            </span>
            <button
              type="button"
              onClick={() => setImportError('')}
              className="p-1 hover:opacity-70 cursor-pointer"
              aria-label="關閉錯誤提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 匯入預覽確認區 */}
        {importDraft && (
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              darkMode ? 'bg-[#171918] border-[#6B8E7B]/40' : 'bg-[#FAF8F4] border-[#6B8E7B]/40'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#6B8E7B]">準備匯入備份檔案</h4>
                <p className={`text-xs mt-0.5 ${subText}`}>
                  檔案：<span className="font-mono">{importDraft.filename}</span> · 共偵測到{' '}
                  <strong className="text-current">{importDraft.parsed.dayCount}</strong> 天打卡紀錄
                  {importDraft.parsed.exportedAt ? `（匯出時間 ${formatSaveTime(importDraft.parsed.exportedAt)}）` : ''}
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

            {importDraft.parsed.extras && (
              <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSettings}
                  onChange={(e) => setIncludeSettings(e.target.checked)}
                  className="accent-[#6B8E7B] rounded"
                />
                <span>同時還原備份中的習慣目標、獎章、贈品與兌換紀錄</span>
              </label>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleApplyImport('merge')}
                className="px-3.5 py-1.5 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer"
              >
                合併匯入（保留較新紀錄）
              </button>
              <button
                type="button"
                onClick={() => handleApplyImport('replace')}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600/90 text-white text-xs font-semibold hover:bg-rose-600 transition cursor-pointer"
              >
                完整覆蓋還原
              </button>
              <button
                type="button"
                onClick={() => setImportDraft(null)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${subtleBg} ${subText}`}
              >
                取消
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 搜尋與篩選列 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <label htmlFor="archive-search-input" className="sr-only">
            搜尋打卡存檔日期或反省筆記
          </label>
          <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${subText}`} />
          <input
            id="archive-search-input"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜尋日期（如 2026-12）或反省筆記內容..."
            className={`w-full pl-9 pr-8 py-2 rounded-xl border text-xs sm:text-sm outline-none transition ${inputCls}`}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="清除搜尋"
              className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 ${subText} hover:opacity-80 cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'all', label: `全部 (${entries.length})` },
            { id: 'archived', label: '已正式存檔' },
            { id: 'full', label: '全數完成' },
            { id: 'reflection', label: '含反省筆記' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                filterMode === f.id
                  ? 'bg-[#6B8E7B] text-white shadow-sm'
                  : `${subtleBg} ${subText} hover:opacity-80`
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 每日存檔卡片時間軸 */}
      {filteredEntries.length === 0 ? (
        <section className={`p-10 rounded-2xl border text-center space-y-3 ${card}`}>
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#6B8E7B]/15 text-[#6B8E7B] flex items-center justify-center">
            <Archive className="w-6 h-6" />
          </div>
          {entries.length === 0 ? (
            <>
              <h3 className="font-bold text-base">還沒有任何打卡存檔</h3>
              <p className={`text-xs max-w-sm mx-auto leading-relaxed ${subText}`}>
                回到「今日打卡」勾選完成的微習慣並點擊「儲存今日紀錄」，就能在這裡隨時回顧每天的成長與三行反省。
              </p>
              <button
                type="button"
                onClick={onGoToday}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#6B8E7B] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer"
              >
                前往今日打卡
              </button>
            </>
          ) : (
            <>
              <h3 className="font-bold text-base">找不到符合條件的存檔紀錄</h3>
              <p className={`text-xs ${subText}`}>試試看更換搜尋關鍵字或切換篩選條件。</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setFilterMode('all');
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${subtleBg}`}
              >
                清除篩選條件
              </button>
            </>
          )}
        </section>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map(({ dateKey, weekday, entry, doneCount, xp, hasRef, dirty }) => {
            const isConfirming = confirmDeleteKey === dateKey;
            const displayHabits = habits.filter(
              (h) => h.isActive !== false || Boolean(entry.statuses[h.id])
            );

            return (
              <article key={dateKey} className={`p-4 sm:p-5 rounded-2xl border space-y-3.5 transition ${card}`}>
                {/* 頂部資訊與操作列 */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-bold font-mono text-sm sm:text-base">
                      <Calendar className="w-4 h-4 text-[#6B8E7B]" />
                      {dateKey}
                    </span>
                    <span className={`text-xs ${subText}`}>{weekday}</span>
                    {dateKey === currentDate && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold">
                        今天
                      </span>
                    )}
                    {entry.archivedAt && !dirty ? (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-medium">
                        <Check className="w-3 h-3" />
                        已存檔 {formatSaveTime(entry.archivedAt)}
                      </span>
                    ) : entry.archivedAt && dirty ? (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#D99B66]/15 text-[#D99B66] font-medium">
                        有未存檔變更
                      </span>
                    ) : (
                      <span className={`text-[11px] px-2 py-0.5 rounded-full ${subtleBg} ${subText}`}>
                        自動暫存
                      </span>
                    )}
                    {entry.syncedAt && (
                      <span
                        title={`雲端同步於 ${formatSaveTime(entry.syncedAt)}`}
                        className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-[#6B8E7B]/10 text-[#6B8E7B]"
                      >
                        <Cloud className="w-3 h-3" />
                        雲端
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#D99B66]/15 text-[#D99B66]">
                      +{xp} XP · {doneCount}/{activeHabits.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEditDate(dateKey)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${subtleBg} hover:opacity-80`}
                      title="切換到此日期編輯或補登"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#6B8E7B]" />
                      編輯
                    </button>
                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteDate(dateKey);
                            setConfirmDeleteKey(null);
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer hover:bg-rose-700"
                        >
                          確認刪除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          className={`px-2 py-1 rounded-lg text-[11px] cursor-pointer ${subtleBg} ${subText}`}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(dateKey)}
                        className="p-1.5 rounded-lg text-rose-500/80 hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                        title="刪除此日紀錄"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* 習慣完成狀態膠囊 */}
                <div className="flex flex-wrap gap-2">
                  {displayHabits.map((h) => {
                    const st = entry.statuses[h.id] || 'none';
                    const title = h.id === 'wake_up' ? `${wakeTarget} 起床 + 見自然光` : h.title;
                    if (st === 'standard') {
                      return (
                        <span
                          key={h.id}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-xl bg-[#6B8E7B]/15 text-[#6B8E7B] font-medium"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          {title} · 標準版
                        </span>
                      );
                    }
                    if (st === 'fallback') {
                      return (
                        <span
                          key={h.id}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-xl bg-[#D99B66]/15 text-[#D99B66] font-medium"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          {title} · 降級版
                        </span>
                      );
                    }
                    if (st === 'skipped' || st === 'freeze_used') {
                      return (
                        <span
                          key={h.id}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-xl bg-slate-500/15 text-slate-500 font-medium"
                        >
                          {st === 'freeze_used' ? '🛡️ 護盾' : '⏸ 跳過'} · {title}
                        </span>
                      );
                    }
                    return (
                      <span
                        key={h.id}
                        className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-xl ${subtleBg} ${subText} opacity-75`}
                      >
                        ○ {title}
                      </span>
                    );
                  })}
                </div>

                {/* 睡前三行反省預覽 */}
                {hasRef && (
                  <div
                    className={`p-3.5 rounded-xl text-xs space-y-1.5 ${
                      darkMode ? 'bg-[#171918]/70' : 'bg-[#FAF8F4]'
                    }`}
                  >
                    <div className="font-semibold flex items-center gap-1.5 text-[#6B8E7B]">
                      <BookOpen className="w-3.5 h-3.5" />
                      睡前三行反省
                    </div>
                    {entry.reflection.line1.trim() && (
                      <p className="leading-relaxed">
                        <span className={subText}>心裡動一下：</span>
                        {entry.reflection.line1}
                      </p>
                    )}
                    {entry.reflection.line2.trim() && (
                      <p className="leading-relaxed">
                        <span className={subText}>做得還行：</span>
                        {entry.reflection.line2}
                      </p>
                    )}
                    {entry.reflection.line3.trim() && (
                      <p className="leading-relaxed">
                        <span className={subText}>明天小事：</span>
                        {entry.reflection.line3}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
