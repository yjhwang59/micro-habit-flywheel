import React, { useMemo, useState } from 'react';
import { Calendar, PauseCircle, PlayCircle, RotateCcw, Shield, Tag } from 'lucide-react';
import { dateToStr, formatWeekday, offsetDateStr } from '../utils/archive';

export const MISS_REASON_OPTIONS = [
  { id: 'tired', label: '太累' },
  { id: 'busy', label: '加班/忙碌' },
  { id: 'forgot', label: '忘記提醒' },
  { id: 'travel_sick', label: '旅遊/生病' },
];

export const MISS_REASON_LABEL_MAP = {
  tired: '太累',
  busy: '加班/忙碌',
  forgot: '忘記提醒',
  travel_sick: '旅遊/生病',
  other: '其他原因',
};

export default function FlywheelHeatmapCard({
  logs,
  activeHabits,
  currentDate,
  selectedDate,
  flywheelStreak,
  freezesRemaining,
  missedYesterdayAll,
  isPausedNow,
  pauseUntil,
  pausedDatesSet,
  darkMode,
  card,
  subtleBg,
  subText,
  inputCls,
  onSelectDate,
  onQuickMarkMissReason,
  onSetPauseUntil,
  onClearPause,
}) {
  const [rangeDays, setRangeDays] = useState(7); // 7 | 30 | 90
  const [showPausePopover, setShowPausePopover] = useState(false);
  const [pauseDateInput, setPauseDateInput] = useState(() => pauseUntil || offsetDateStr(3));

  const heatmapCells = useMemo(() => {
    const cells = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = dateToStr(d);
      const dayEntry = logs[key];
      const st = dayEntry?.statuses || {};
      const recs = dayEntry?.records || {};

      let stdCount = 0;
      let fbCount = 0;
      let skipCount = 0;
      let freezeCount = 0;
      let firstReason = null;

      activeHabits.forEach((h) => {
        const s = st[h.id];
        if (s === 'standard') stdCount += 1;
        else if (s === 'fallback') fbCount += 1;
        else if (s === 'skipped') skipCount += 1;
        else if (s === 'freeze_used') freezeCount += 1;

        if (!firstReason && recs[h.id]?.missReason) {
          firstReason = recs[h.id].missReason;
        }
      });

      // 若當日有任何紀錄（包含非 active 習慣使用過護盾）也納入判斷
      if (freezeCount === 0 && Object.values(st).some((v) => v === 'freeze_used')) {
        freezeCount = 1;
      }

      const isPausedDay = pausedDatesSet.has(key) || (pauseUntil && key >= currentDate && key <= pauseUntil);

      let tone = 'none'; // standard | fallback | freeze | skipped | none
      if (stdCount > 0 && stdCount >= fbCount && stdCount + fbCount > 0) {
        tone = 'standard';
      } else if (fbCount > 0) {
        tone = 'fallback';
      } else if (freezeCount > 0) {
        tone = 'freeze';
      } else if (skipCount > 0 || isPausedDay) {
        tone = 'skipped';
      }

      cells.push({
        key,
        isToday: i === 0,
        shortLabel: i === 0 ? '今' : `${d.getMonth() + 1}/${d.getDate()}`,
        dayNum: d.getDate(),
        tone,
        doneCount: stdCount + fbCount,
        archived: Boolean(dayEntry?.archivedAt),
        missReason: firstReason,
        isPausedDay,
      });
    }
    return cells;
  }, [rangeDays, logs, activeHabits, pausedDatesSet, pauseUntil, currentDate]);

  const selectedCell = useMemo(
    () => heatmapCells.find((c) => c.key === selectedDate) || null,
    [heatmapCells, selectedDate]
  );

  const getCellStyle = (tone) => {
    if (tone === 'standard') return 'bg-[#6B8E7B] text-white border-transparent';
    if (tone === 'fallback') return 'bg-[#D99B66] text-white border-transparent';
    if (tone === 'freeze') return 'bg-[#6D8A9E] text-white border-transparent';
    if (tone === 'skipped') {
      return darkMode
        ? 'bg-[#6E7772] text-[#E6E2DC] border-transparent'
        : 'bg-[#9BA39E] text-white border-transparent';
    }
    return darkMode
      ? 'bg-[#171918]/70 border-[#39423D] text-[#9BA39D]'
      : 'bg-[#FAF8F4] border-[#DCD6C9] text-[#6B706C]';
  };

  const handleConfirmPause = (e) => {
    e.preventDefault();
    if (!pauseDateInput || pauseDateInput < currentDate) return;
    onSetPauseUntil(pauseDateInput);
    setShowPausePopover(false);
  };

  return (
    <section className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${card}`}>
      {/* 頂部標題、護盾數、暫停按鈕與 7/30/90 天切換 */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`p-2 rounded-xl shrink-0 ${
              missedYesterdayAll
                ? 'bg-[#D99B66]/20 text-[#D99B66]'
                : 'bg-[#6B8E7B]/15 text-[#6B8E7B]'
            }`}
          >
            <RotateCcw className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-sm flex items-center gap-1.5 flex-wrap">
              <span>不連斷兩天 · 回饋飛輪</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#D99B66]/15 text-[#D99B66] font-bold">
                連續 {flywheelStreak} 天
              </span>
              <span
                title="飛輪護盾：在連續漏打時保護飛輪不歸零"
                className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[#6D8A9E]/15 text-[#5A788C] dark:text-[#9EC0D6] font-semibold"
              >
                <Shield className="w-3 h-3" /> {freezesRemaining}
              </span>
            </h3>
            <p className={`text-xs mt-1 leading-relaxed ${subText}`}>
              {isPausedNow
                ? `目前處於暫停休息模式（至 ${pauseUntil}），期間空白天數不會中斷飛輪。`
                : missedYesterdayAll
                ? '昨天停了一天沒關係！今天完成任一項「降級版」或「合理跳過」就能守住飛輪。'
                : '點擊下方任意日期方塊可補登打卡，或單鍵標記過去未完成的原因。'}
            </p>
          </div>
        </div>

        {/* 視圖切換與暫停模式開關 */}
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <div className={`inline-flex p-0.5 rounded-xl border ${subtleBg}`}>
            {[
              { days: 7, label: '近 7 天' },
              { days: 30, label: '近 30 天' },
              { days: 90, label: '近 90 天' },
            ].map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setRangeDays(opt.days)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  rangeDays === opt.days
                    ? 'bg-[#6B8E7B] text-white shadow-xs'
                    : `${subText} hover:opacity-80`
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => (isPausedNow ? onClearPause() : setShowPausePopover((v) => !v))}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
              isPausedNow
                ? 'bg-[#6D8A9E]/20 border-[#6D8A9E]/40 text-[#5A788C] dark:text-[#9EC0D6]'
                : `${card} ${subText} hover:opacity-80`
            }`}
          >
            {isPausedNow ? (
              <>
                <PlayCircle className="w-3.5 h-3.5" />
                解除暫停
              </>
            ) : (
              <>
                <PauseCircle className="w-3.5 h-3.5" />
                休息暫停
              </>
            )}
          </button>
        </div>
      </div>

      {/* 暫停模式設定面板 */}
      {showPausePopover && !isPausedNow && (
        <form
          onSubmit={handleConfirmPause}
          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-end justify-between gap-3 ${
            darkMode ? 'bg-[#171918]/80 border-[#39423D]' : 'bg-[#FAF8F4] border-[#E4DFD5]'
          }`}
        >
          <div className="flex-1">
            <label htmlFor="flywheel-pause-until" className="block text-xs font-semibold mb-1">
              旅遊／生病暫停模式截止日期（期間不計漏打、不扣連續天數）
            </label>
            <input
              id="flywheel-pause-until"
              type="date"
              min={currentDate}
              value={pauseDateInput}
              onChange={(e) => setPauseDateInput(e.target.value)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-mono outline-none ${inputCls}`}
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-xl bg-[#6D8A9E] text-white text-xs font-semibold hover:opacity-90 transition cursor-pointer"
            >
              開啟暫停模式
            </button>
            <button
              type="button"
              onClick={() => setShowPausePopover(false)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${subtleBg} ${subText}`}
            >
              取消
            </button>
          </div>
        </form>
      )}

      {/* 熱力圖網格（7 / 30 / 90 天，375px 手機無水平捲軸溢位） */}
      {rangeDays === 7 ? (
        <div className="grid grid-cols-7 gap-1.5">
          {heatmapCells.map((c) => {
            const isSelected = c.key === selectedDate;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => onSelectDate(c.key)}
                title={`${c.key}：完成 ${c.doneCount} 項${
                  c.missReason ? `（原因：${MISS_REASON_LABEL_MAP[c.missReason]}）` : ''
                }`}
                className="flex flex-col items-center gap-1 cursor-pointer group min-w-0"
              >
                <div
                  className={`relative w-full max-w-[44px] h-9 rounded-xl border flex items-center justify-center text-xs font-bold transition ${getCellStyle(
                    c.tone
                  )} ${isSelected ? 'ring-2 ring-offset-1 ring-[#6B8E7B]' : 'group-hover:opacity-85'}`}
                >
                  {c.tone === 'standard'
                    ? '✓'
                    : c.tone === 'fallback'
                    ? '•'
                    : c.tone === 'freeze'
                    ? '🛡️'
                    : c.tone === 'skipped'
                    ? '–'
                    : ''}
                  {c.archived && (
                    <span
                      className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-white"
                      aria-label="已存檔"
                    />
                  )}
                </div>
                <span className={`text-[10px] truncate ${isSelected ? 'font-bold text-[#6B8E7B]' : subText}`}>
                  {c.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div
          className={
            rangeDays === 30
              ? 'grid grid-cols-10 sm:grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5'
              : 'grid grid-cols-10 sm:grid-cols-[repeat(15,minmax(0,1fr))] md:grid-cols-[repeat(18,minmax(0,1fr))] gap-1'
          }
        >
          {heatmapCells.map((c) => {
            const isSelected = c.key === selectedDate;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => onSelectDate(c.key)}
                aria-label={`${c.key} 打卡狀態`}
                title={`${c.key}（${formatWeekday(c.key)}）：完成 ${c.doneCount} 項${
                  c.missReason ? ` · ${MISS_REASON_LABEL_MAP[c.missReason]}` : ''
                }`}
                className={`aspect-square rounded-md border flex items-center justify-center text-[10px] font-mono font-semibold transition cursor-pointer ${getCellStyle(
                  c.tone
                )} ${isSelected ? 'ring-2 ring-offset-1 ring-[#6B8E7B]' : 'hover:opacity-85'}`}
              >
                {rangeDays === 30 ? c.dayNum : c.isToday ? '今' : ''}
              </button>
            );
          })}
        </div>
      )}

      {/* 色彩圖例 */}
      <div className={`flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] ${subText}`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#6B8E7B]" /> 標準版
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#D99B66]" /> 降級版
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#9BA39E]" /> 合理跳過／暫停
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#6D8A9E]" /> 飛輪護盾
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className={`w-2.5 h-2.5 rounded-xs border ${
                darkMode ? 'border-[#39423D] bg-[#171918]' : 'border-[#DCD6C9] bg-[#FAF8F4]'
              }`}
            />{' '}
            未打卡
          </span>
        </div>
        <span>點擊方塊可補登或標記漏打原因</span>
      </div>

      {/* 點擊過去日期方塊時的單鍵漏打原因與補登面板 */}
      {selectedDate < currentDate && (
        <div
          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
            darkMode ? 'bg-[#171918]/80 border-[#39423D]' : 'bg-[#FAF8F4] border-[#E4DFD5]'
          }`}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <Calendar className="w-3.5 h-3.5 text-[#6B8E7B] shrink-0" />
            <span className="font-bold font-mono">
              {selectedDate}（{formatWeekday(selectedDate)}）
            </span>
            {selectedCell?.missReason && (
              <span className="px-2 py-0.5 rounded-full bg-[#8E9691]/20 font-semibold">
                已標記：{MISS_REASON_LABEL_MAP[selectedCell.missReason]}
              </span>
            )}
            <span className={subText}>可直接在下方習慣卡補登，或單鍵記錄未完成原因：</span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {MISS_REASON_OPTIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onQuickMarkMissReason(selectedDate, r.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium transition cursor-pointer ${
                  selectedCell?.missReason === r.id
                    ? 'bg-[#6D8A9E] text-white border-transparent'
                    : `${card} hover:opacity-80`
                }`}
              >
                <Tag className="w-3 h-3" />
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
