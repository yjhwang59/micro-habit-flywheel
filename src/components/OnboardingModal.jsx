import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Shield, Sparkles, Sun, Bike, BookOpen } from 'lucide-react';
import { HABIT_PERIOD_META, SCENARIO_TEMPLATES } from '../data/templates';
import { normalizeTimeInText, normalizeWakeTime } from '../utils/migration';

const CUSTOM_TEMPLATE = {
  id: 'custom',
  name: '自訂專屬組合',
  subtitle: '依你的作息自由設定晨間、日間、晚間 3 個微習慣配方',
  wakeTargetTime: '06:30',
  habits: [
    {
      id: 'wake_up',
      title: '06:30 起床 + 喝杯溫水',
      anchor: '鬧鐘響起坐起身時',
      period: 'morning',
      standardDesc: '06:30 起床拉開窗簾並喝一杯溫水',
      fallbackDesc: '起床後先喝兩口水即可',
      standardXp: 30,
      fallbackXp: 15,
      linkedModule: null,
      isActive: true,
      archivedAt: null,
      order: 0,
      icon: 'sun',
    },
    {
      id: 'day_move',
      title: '日常身體活動 15 分鐘',
      anchor: '午餐或下班離開座位時',
      period: 'day',
      standardDesc: '快走、騎車或伸展活動 15 分鐘',
      fallbackDesc: '原地深蹲 10 下或伸展 2 分鐘',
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
      title: '睡前三行反省',
      anchor: '躺上床準備關燈前',
      period: 'evening',
      standardDesc: '寫下今日三行反省筆記',
      fallbackDesc: '只寫一句今天做得還行的事',
      standardXp: 30,
      fallbackXp: 15,
      linkedModule: 'reflection',
      isActive: true,
      archivedAt: null,
      order: 2,
      icon: 'book',
    },
  ],
};

const ALL_TEMPLATES = [...SCENARIO_TEMPLATES, CUSTOM_TEMPLATE];

const getPeriodIcon = (period) => {
  if (period === 'morning') return <Sun className="w-4 h-4 text-[#6B8E7B]" />;
  if (period === 'day') return <Bike className="w-4 h-4 text-[#D99B66]" />;
  return <BookOpen className="w-4 h-4 text-[#6B8E7B]" />;
};

export default function OnboardingModal({
  darkMode,
  card,
  subtleBg,
  subText,
  inputCls,
  onSkip,
  onCommit,
}) {
  const [step, setStep] = useState(1); // 1 | 2 | 3
  const [selectedTemplateId, setSelectedTemplateId] = useState('morning_pro');
  const [wakeTime, setWakeTime] = useState('05:40');
  const [draftHabits, setDraftHabits] = useState(() =>
    SCENARIO_TEMPLATES[0].habits.map((h) => ({ ...h }))
  );

  const handleSelectTemplate = (tpl) => {
    setSelectedTemplateId(tpl.id);
    setWakeTime(normalizeWakeTime(tpl.wakeTargetTime));
    setDraftHabits(tpl.habits.map((h) => ({ ...h })));
  };

  const handleUpdateDraft = (id, field, value) => {
    setDraftHabits((prev) =>
      prev.map((h) => {
        if (h.id !== id) return h;
        const cleaned = normalizeTimeInText(value);
        if (field === 'title') {
          return { ...h, title: cleaned, standardDesc: cleaned };
        }
        return { ...h, [field]: cleaned };
      })
    );
  };

  const handleFinalCommit = () => {
    const normalizedWake = normalizeWakeTime(wakeTime);
    const finalizedHabits = draftHabits.map((h, idx) => {
      const title = h.title.trim() || `微習慣 ${idx + 1}`;
      return {
        ...h,
        title: normalizeTimeInText(title),
        anchor: normalizeTimeInText(h.anchor.trim() || '日常固定動作後立即啟動'),
        standardDesc: normalizeTimeInText((h.standardDesc || title).trim()),
        fallbackDesc: normalizeTimeInText(h.fallbackDesc.trim() || '做最小可行的 1 分鐘底線版本'),
        order: idx,
        isActive: true,
        archivedAt: null,
      };
    });
    onCommit({
      wakeTargetTime: normalizedWake,
      habits: finalizedHabits,
      templateId: selectedTemplateId,
    });
  };

  const subCardCls = darkMode
    ? 'border-[#313834] bg-[#171918]/80'
    : 'border-[#E4DFD5] bg-[#FAF8F4]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-xs overflow-y-auto"
    >
      <div
        className={`w-full max-w-2xl my-auto rounded-3xl border shadow-2xl p-5 sm:p-7 space-y-5 max-h-[92vh] overflow-y-auto ${card}`}
      >
        {/* 頂部步驟進度與「先逛逛」跳過按鈕 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {[1, 2, 3].map((s) => (
              <span
                key={s}
                className={`h-2 rounded-full transition-all ${
                  s === step
                    ? 'w-8 bg-[#6B8E7B]'
                    : s < step
                    ? 'w-4 bg-[#6B8E7B]/60'
                    : `w-4 ${subtleBg}`
                }`}
              />
            ))}
            <span className={`text-xs font-medium ml-1 ${subText}`}>步驟 {step} / 3 · 90 秒啟動飛輪</span>
          </div>

          <button
            type="button"
            onClick={onSkip}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${subtleBg} ${subText} hover:opacity-80`}
          >
            先逛逛
          </button>
        </div>

        {/* ==========================================
            Step 1：選擇起始情境模板
            ========================================== */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 id="onboarding-title" className="text-xl sm:text-2xl font-bold tracking-tight">
                選一個最貼近你生活的起始飛輪
              </h2>
              <p className={`text-xs sm:text-sm mt-1 leading-relaxed ${subText}`}>
                每天小一點，飛輪不斷電。先挑一組 3 個核心微習慣，下一步都能自由微調成最適合你的版本。
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ALL_TEMPLATES.map((tpl) => {
                const selected = selectedTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                    className={`p-4 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2.5 ${subCardCls} ${
                      selected ? 'ring-2 ring-[#6B8E7B] border-[#6B8E7B]' : 'hover:opacity-90'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm sm:text-base">{tpl.name}</span>
                        {selected && (
                          <span className="w-5 h-5 rounded-full bg-[#6B8E7B] text-white flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <p className={`text-xs mt-1 leading-relaxed ${subText}`}>{tpl.subtitle}</p>
                    </div>
                    <div className="text-[11px] font-mono text-[#6B8E7B]">
                      預設起床目標 {tpl.wakeTargetTime} · 晨間 / 日間 / 晚間
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#6B8E7B] text-white text-sm font-semibold hover:opacity-90 transition cursor-pointer shadow-sm"
              >
                調整微習慣配方
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ==========================================
            Step 2：確認三段式微習慣配方
            ========================================== */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h2 id="onboarding-title" className="text-xl font-bold tracking-tight">
                  微調你的「三段式微習慣配方」
                </h2>
                <p className={`text-xs mt-1 ${subText}`}>
                  設定好「觸發錨點」與太累時的「降級底線」，再忙也能守住不連斷兩天。
                </p>
              </div>
              <div>
                <label htmlFor="onboard-wake-time" className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                  起床目標（HH:mm）
                </label>
                <input
                  id="onboard-wake-time"
                  type="time"
                  value={wakeTime}
                  onChange={(e) => setWakeTime(normalizeWakeTime(e.target.value))}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono outline-none ${inputCls}`}
                />
              </div>
            </div>

            <div className="space-y-3">
              {draftHabits.map((h) => (
                <div key={h.id} className={`p-3.5 sm:p-4 rounded-2xl border space-y-2.5 ${subCardCls}`}>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#6B8E7B]">
                    {getPeriodIcon(h.period)}
                    <span>{HABIT_PERIOD_META[h.period]?.label}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label htmlFor={`ob-anchor-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                        當我（觸發錨點）
                      </label>
                      <input
                        id={`ob-anchor-${h.id}`}
                        type="text"
                        value={h.anchor}
                        onChange={(e) => handleUpdateDraft(h.id, 'anchor', e.target.value)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                      />
                    </div>

                    <div>
                      <label htmlFor={`ob-title-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                        我就做（標準版目標）
                      </label>
                      <input
                        id={`ob-title-${h.id}`}
                        type="text"
                        value={h.title}
                        onChange={(e) => handleUpdateDraft(h.id, 'title', e.target.value)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-none ${inputCls}`}
                      />
                    </div>

                    <div>
                      <label htmlFor={`ob-fb-${h.id}`} className={`block text-[11px] font-semibold mb-1 ${subText}`}>
                        太累就改做（降級底線）
                      </label>
                      <input
                        id={`ob-fb-${h.id}`}
                        type="text"
                        value={h.fallbackDesc}
                        onChange={(e) => handleUpdateDraft(h.id, 'fallbackDesc', e.target.value)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none ${inputCls}`}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${subtleBg} ${subText}`}
              >
                <ChevronLeft className="w-4 h-4" />
                上一步
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#6B8E7B] text-white text-sm font-semibold hover:opacity-90 transition cursor-pointer shadow-sm"
              >
                預覽承諾清單
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ==========================================
            Step 3：承諾啟動（固定主按鈕文案「承諾我的飛輪目標」）
            ========================================== */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 id="onboarding-title" className="text-xl sm:text-2xl font-bold tracking-tight">
                準備好轉動第一圈飛輪了嗎？
              </h2>
              <p className={`text-xs sm:text-sm mt-1 leading-relaxed ${subText}`}>
                不需要追求每天 100 分。狀態好做標準版、累了做降級版，只要「不連斷兩天」，習慣就會自然長出來。
              </p>
            </div>

            {/* 新手護盾禮包提示 */}
            <div className="p-4 rounded-2xl bg-[#6B8E7B]/12 border border-[#6B8E7B]/30 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#6B8E7B] text-white shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#6B8E7B]">已為你配備 2 個「飛輪護盾 🛡️」</h3>
                <p className={`text-xs mt-0.5 leading-relaxed ${subText}`}>
                  萬一遇到突發忙碌不小心連續漏打，護盾能幫你溫柔守住連續天數；旅遊或生病時也能隨時開啟「暫停模式」。
                </p>
              </div>
            </div>

            {/* 三項習慣承諾摘要 */}
            <div className="space-y-2">
              {draftHabits.map((h) => (
                <div key={h.id} className={`p-3.5 rounded-xl border text-xs space-y-1 ${subCardCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">{h.title}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#6B8E7B]/15 text-[#6B8E7B] font-semibold shrink-0">
                      {HABIT_PERIOD_META[h.period]?.shortLabel}
                    </span>
                  </div>
                  <p className={subText}>
                    當我「{h.anchor}」→ 標準版（+{h.standardXp} XP）；太累改做「{h.fallbackDesc}」（+{h.fallbackXp} XP）
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`inline-flex items-center justify-center gap-1 px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${subtleBg} ${subText}`}
              >
                <ChevronLeft className="w-4 h-4" />
                返回微調
              </button>

              <button
                type="button"
                onClick={handleFinalCommit}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#6B8E7B] text-white text-sm font-bold hover:opacity-95 transition cursor-pointer shadow-md"
              >
                <Sparkles className="w-4 h-4" />
                承諾我的飛輪目標
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
