# 微習慣飛輪（habit.aidc.work）v2.0.0 系統優化規格書（SPEC.md）

> **用途**：本文件可直接交給 **Cursor** 或 **Google Antigravity** 作為開發規格與驗收基準。
>
> **基準版本**：`v1.3.1`（`https://habit.aidc.work`）
>
> **目標版本**：`v2.0.0`（優先落地 **P0 體驗修補** ＋ **P1 留存引擎**，並預留 P2 Firebase 雲端同步與社群介面）

## 1. 專案目標與設計原則

讓「更多人」而不只是自律型早鳥，能順利啟動微習慣並跨過第 1～7 天放棄期，同時保留既有產品的核心優勢：

1. **零阻力啟動（Local-First）**：維持免登入即可完整使用，所有資料優先寫入 `localStorage`，若 `.env` 已設定 Firebase 則同步至 Firestore。

2. **溫柔不懲罰（No-Shame Design）**：延續「標準版／降級版」雙軌打卡與「不連斷兩天」哲學，擴充「合理跳過／護盾凍結／暫停模式」。

3. **即時情緒強化（Celebrate）**：依據 BJ Fogg《微習慣》原則（`Anchor → Tiny → Celebrate`），讓每次打卡都在當下獲得微小正向情緒回饋。

4. **視覺一致性**：保留既有晨曦圓環 SVG Logo、淺色暖米白＋鼠尾草綠（標準版）＋暖橘陶土（降級版）與「夜間護眼模式」配色 tokens，新增狀態色「中性霧灰（跳過／凍結）」。

5. **向後相容**：必須提供 `migrateV1ToV2()` 資料遷移邏輯，確保 `v1.3.1` 既有本機資料不遺失、不報錯。

## 2. 全球標竿機制對照（設計依據）

| 標竿產品 | 參考機制 | 在 v2.0.0 中的對應實作 | 
| ----- | ----- | ----- | 
| [Duolingo](https://www.thefabulous.co/pod/lennys-podcast/duolingo-streaks-a-product-case-study/) | 承諾式 CTA、新手贈送 2 次 Streak Freeze、前 7 天防流失 | P1-1「承諾我的飛輪目標」按鈕；P1-2 新戶自動發放 2 個飛輪護盾 | 
| [Finch](https://habitbox.app/blog/best-habit-tracker-app) | 漏打不懲罰、Pause Mode（暫停模式） | P1-2「合理跳過」第三態與旅遊／生病期間凍結連續天數 | 
| [Way of Life](https://habitbox.app/blog/best-habit-tracker-app) | 綠／紅／灰網格與失敗原因紀錄 | P1-4 7/30/90 天飛輪熱力圖與 1 鍵漏打原因標籤 | 
| [Habitify](https://www.stillcloud.app/guides/best-habit-tracker-apps-2026) | 跨裝置同步、3 個核心習慣預設上限、時段分組 | P1-1 預設 3 個核心習慣（`morning` / `day` / `evening`），預留擴充至 5 個 | 
| [獎小習](https://habitrewards.me/blog/apps-like-habitica-zh-hant.html) / [Habitica](https://emergent.sh/learn/best-habit-building-app-builder) | 真實獎勵商店與核銷感 | P0-6 補齊贈品兌換歷史紀錄與「已領取／未領取」狀態 | 

## 3. 資料模型與型別規格（TypeScript）

請在 `src/types/habit.ts`（或既有型別檔）定義以下結構，同時供 `localStorage` 與未來 Firestore 共用：

```
export type HabitPeriod = 'morning' | 'day' | 'evening';

export type CheckinStatus =
  | 'standard'     // 標準版（鼠尾草綠）
  | 'fallback'     // 降級版（暖橘陶土）
  | 'skipped'      // 合理跳過（霧灰，不計 XP、不中斷）
  | 'freeze_used'; // 使用飛輪護盾（淺藍灰，守住連續天數）

export type MissReason = 'tired' | 'busy' | 'forgot' | 'travel_sick' | 'other';

export interface Habit {
  id: string;
  title: string;           // 例如：「05:40 起床 + 見自然光」
  anchor: string;          // 觸發錨點：「鬧鐘響時下床拉開窗簾」
  period: HabitPeriod;     // morning | day | evening
  standardDesc: string;    // 標準版定義
  fallbackDesc: string;    // 降級版底線定義
  standardXp: number;      // 預設 30~40
  fallbackXp: number;      // 預設 15~20
  linkedModule?: 'reflection' | null; // 睡前三行反省聯動
  isActive: boolean;
  archivedAt?: string | null;
  order: number;
}

export interface CheckinRecord {
  date: string;            // YYYY-MM-DD（當地時區）
  habitId: string;
  status: CheckinStatus;
  xpEarned: number;
  missReason?: MissReason;
  note?: string;
  completedAt: string;     // ISO 8601，供未來 23.5h 智慧提醒使用
}

export interface ReflectionEntry {
  date: string;            // YYYY-MM-DD
  touched: string;         // 今天讓我心裡動一下的事
  wentWell: string;        // 做得還行的事
  tomorrowOneThing: string;// 明天最想做成的一件小事
  updatedAt: string;
}

export interface RewardItem {
  id: string;
  name: string;
  description?: string;
  costXp: number;
  isActive: boolean;
}

export interface RedemptionRecord {
  id: string;
  rewardId: string;
  rewardNameSnapshot: string;
  costXp: number;
  redeemedAt: string;      // ISO 8601
  claimed: boolean;        // 使用者是否已實際享受／核銷
}

export type BadgeConditionType =
  | 'total_checkins'
  | 'total_xp'
  | 'level'
  | 'streak_days'
  | 'standard_count';

export interface BadgeItem {
  id: string;
  emoji: string;
  name: string;
  conditionType: BadgeConditionType;
  threshold: number;
  description?: string;
}

export interface UserMeta {
  schemaVersion: 2;
  onboardingCompleted: boolean;
  freezesRemaining: number; // 新戶預設 2
  pauseUntil?: string | null; // YYYY-MM-DD，暫停模式截止日
  streakRule: 'never_miss_twice';
  celebrationSoundEnabled: boolean;
  autoCheckReflection: boolean;
  wakeTargetTime: string;   // HH:mm，固定含前導零，例如 "05:40"
}

```

### 資料遷移規則（`migrateV1ToV2`）

* 偵測若 `schemaVersion` 不存在或 `< 2`，保留既有 `checkins`、XP、等級、睡前反省與歷史版本紀錄（`app_versions`）。

* 將既有 3 項習慣自動補上 `period`（起床=`morning`、單車=`day`、反省=`evening` + `linkedModule: 'reflection'`）與 `order`。

* 將 `wakeTargetTime` 正規化為 `HH:mm`（補前導零，修正 `5:40` 與 `05:40` 不一致）。

* 初始化 `freezesRemaining: 2`、`onboardingCompleted: true`（既有老用戶不強制彈出新手引導，僅在設定／後台提供「重新執行引導」按鈕）。

* 既有獎章補上預設 `conditionType`（晨光啟程者=`total_checkins`、不連斷守護者=`total_xp`、飛輪推進器=`level`）。

## 4. P0 規格｜體驗修補與信任感

### P0-1：URL 路由支援

* **需求**：將 SPA 三大頁面（與未來子頁）綁定真實 URL 路由或 Hash 路由（優先採用 Browser History API 搭配 Hosting SPA fallback，或相容靜態部署的 Hash Router）：

  * `/` → 今日打卡

  * `/rewards` → 獎章與兌換

  * `/admin` → 後台管理

* **驗收條件（AC）**：

  * \[ \] 切換側邊欄導覽時，瀏覽器網址同步更新。

  * \[ \] 重新整理頁面或直接貼上 `/rewards`、`/admin` 能開啟對應頁面。

  * \[ \] 點擊瀏覽器「上一頁／下一頁」可正常在分頁間切換。

### P0-2：睡前三行反省 ↔ 打卡雙向聯動

* **需求**：消除「寫完別忘了在上方打卡」的斷裂感。

  * 反省輸入區底部新增主按鈕：**「儲存並完成今日反省打卡」**。

  * 若「至少 1 欄有內容」點擊按鈕 → 以 `fallback` 打卡並顯示提示；若「3 欄皆有內容」→ 以 `standard` 打卡。

  * 若已開啟 `autoCheckReflection`（預設 `true`），自動儲存時依填寫欄位數更新狀態提示（不強制覆蓋使用者已手動選擇的 `standard`）。

* **驗收條件（AC）**：

  * \[ \] 不需向上捲動即可從反省區一鍵完成當日反省習慣打卡。

  * \[ \] 打卡後頂部「今日完成率」、側邊欄 XP 與近 7 天飛輪方塊同步更新。

  * \[ \] 重新整理頁面後，三行反省內容與打卡狀態均保留。

### P0-3：Toast 遮擋修補與文案／格式一致性

* **需求**：

  * Toast 通知定位改為**桌面端底部中央（`bottom-6 left-1/2 -translate-x-1/2`）或右上角避開帳號卡高度（`top-20 right-6`）**，行動端固定於底部安全區上方，絕不遮擋後台帳號卡與主要按鈕。

  * 統一全站文案與格式：

    * 導覽與頁面標題統一為「**獎章與兌換**」。

    * 後台圖表標題與實際圖表一致：保留長條圖則改名為「**近 14 天 XP 飛輪統計**」。

    * 時間格式全站統一 `HH:mm`（如 `05:40`）。

    * 品牌副標「低成本可反饋」改為「**每天小一點，飛輪不斷電**」。

* **驗收條件（AC）**：

  * \[ \] 進入後台示範模式登入時，Toast 不再蓋住 `owner@micro-habit.app` 帳號卡。

  * \[ \] 全站無 `5:40` 與 `05:40` 混用情形。

  * \[ \] 「曲線」與長條圖名稱不一致問題已修正。

### P0-4：後台「參數與獎勵」表單強化

* **需求**：

  * 微習慣編輯卡片必須有清楚 `<label>` 或表頭標示：`習慣名稱`、`觸發錨點`、`時段`、`標準版描述`、`降級版底線`、`標準版 XP`、`降級版 XP`。

  * 支援 **新增／編輯／封存（軟刪除）** 習慣（UI 提示：「建議同時啟用 3～5 個核心習慣，成功率最高」）。

  * 贈品與獎章列表支援**原地編輯**（不需刪除重填）。

  * 新增獎章表單補上「條件類型」下拉選單（`累計打卡數` / `累計 XP` / `等級` / `連續天數` / `標準版次數`）與「門檻數值（附單位）」說明。

  * 表單異動時顯示明確回饋：**「已自動儲存於本機 · HH:mm:ss」**（或雲端同步狀態）。

* **驗收條件（AC）**：

  * \[ \] 每個輸入框皆具備明確標籤與單位提示。

  * \[ \] 任一修改後重新整理頁面皆保留新值，且有即時儲存提示。

  * \[ \] 新增「連續天數 ≥ 7」的獎章時，系統能正確判斷是否解鎖。

### P0-5：資料備份、還原與重置

* **需求**：在後台「參數與獎勵」下方（或獨立「資料管理」區塊）新增：

  * **匯出 JSON 備份**（檔名：`micro-habit-backup-YYYY-MM-DD.json`，包含完整 schema 與 `exportedAt`）

  * **匯出打卡紀錄 CSV**（UTF-8 with BOM，Excel 開啟不亂碼）

  * **匯入 JSON 還原**（需先驗證格式，並提供確認覆蓋提示）

  * **重置示範資料**（二次確認對話框）

* **驗收條件（AC）**：

  * \[ \] 匯出 JSON 後清除 `localStorage`，再匯入該檔案可完整還原 XP、打卡紀錄、反省、獎章與兌換紀錄。

  * \[ \] 匯入格式錯誤的 JSON 時顯示友善錯誤提示，不會破壞現有資料。

### P0-6：贈品兌換歷史紀錄

* **需求**：在「獎章與兌換」頁面新增 `兌換紀錄` 列表區塊（按時間新到舊排序），顯示贈品名稱、消耗 XP、兌換日期，以及可切換的「`待享用` / `已核銷`」標籤。

* **驗收條件（AC）**：

  * \[ \] 兌換任一贈品後，立即扣除可用 XP（累計總 XP 不變）並寫入兌換紀錄。

  * \[ \] 可在兌換紀錄中將項目切換為「已核銷」，重整後狀態保留。

## 5. P1 規格｜留存引擎（跨過第 7 天死亡谷）

### P1-1：90 秒新手引導（Onboarding）

* **觸發時機**：全新使用者（`localStorage` 無舊資料且 `onboardingCompleted !== true`）首次開啟首頁時呈現（右上角提供「先逛逛」跳過）。

* **流程（3 步卡片）**：

  1. **選擇起始情境模板**（3 選 1，或自訂）：

     * `晨型職場人`：早起見光、通勤活動 30 分、睡前三行反省

     * `健康減壓派`：晨間喝水 300ml、飯後散步 10 分、深呼吸 3 次

     * `學習專注派`：番茄鐘專注 25 分、閱讀 5 頁、今日一句重點筆記

  2. **確認三段式微習慣配方**：讓使用者微調每個習慣的「當我 `[錨點]` → 我就 `[標準版]`；太累就改做 `[降級底線]`」。

  3. **承諾啟動**：主按鈕文案固定使用 **「承諾我的飛輪目標」**（不可只寫「開始」或「下一步」）。

* **驗收條件（AC）**：

  * \[ \] 90 秒內可完成設定並直接進入「今日打卡」。

  * \[ \] 新手啟動後自動獲得 `freezesRemaining: 2`（側邊欄或飛輪卡顯示 🛡️ 2）。

### P1-2：三態打卡、飛輪護盾與暫停模式

* **需求**：

  * 每張習慣卡除「標準版」「降級版」外，在次要選單／摺疊按鈕提供 **「今天跳過」**（狀態 `skipped`，選填原因）。

  * **自動護盾提示**：當連續天數將因「連續兩天未完成」而歸零，且 `freezesRemaining > 0` 時，於首頁頂部顯示溫和橫幅：「**要用 1 個飛輪護盾守住目前的 X 天飛輪嗎？**」（提供「使用護盾」與「重新起算」兩顆按鈕）。

  * **暫停模式（Pause Mode）**：在側邊欄或後台設定 `pauseUntil` 日期（例如旅遊／生病），期間首頁顯示柔和休息卡片，不計算漏打、不扣連續天數，且仍可手動解除暫停。

* **驗收條件（AC）**：

  * \[ \] 使用護盾後 `freezesRemaining` 減 1，該日紀錄為 `freeze_used`，連續天數保持不斷。

  * \[ \] 開啟暫停模式後，日期區間內的空白天數不會破壞飛輪連續性。

### P1-3：即時慶祝微互動（Celebrate）

* **需求**：

  * 點擊「標準版」或「降級版」打卡完成瞬間：

    * 卡片執行 `0.5s ~ 0.6s` 的柔和彈跳或晨曦光暈動畫（CSS Keyframes，不引入肥大動畫套件；尊重 `prefers-reduced-motion`）。

    * 可選輕量 Web Audio 提示音（不依賴外部音檔，於設定提供開關，預設靜音或低音量柔和單音）。

    * Toast 附上一句正向短句（隨機輪播 5～8 句，例如：「Nice！今天也替自己投下了一票」、「有動就是贏，飛輪繼續轉」）。

* **驗收條件（AC）**：

  * \[ \] 系統設定「減少動態效果」開啟時，不播放劇烈動畫。

  * \[ \] 不得影響連續點擊打卡的流暢度。

### P1-4：7 / 30 / 90 天熱力圖與阻力診斷

* **需求**：

  * 首頁或統計區塊的「不連斷兩天 · 回饋飛輪」支援切換檢視：`近 7 天`、`近 30 天`、`近 90 天`。

  * 色彩語意：標準版（鼠尾草綠）、降級版（暖橘陶土）、合理跳過／護盾（霧灰／淺藍灰）、未打卡（淡米灰框）。

  * 點擊過去任一天空白／未完成方塊，可補登打卡或單鍵標記漏打原因（`太累`、`加班/忙碌`、`忘記提醒`、`旅遊/生病`）。

  * **阻力診斷規則引擎**：偵測若某個啟用中習慣**連續 3 天為 `fallback`、`skipped` 或未打卡**，在該習慣卡下方顯示溫和提示：「這件事最近阻力好像有點大？要不要把標準版再縮小一半，或調整觸發錨點？」並提供一鍵開啟該習慣快速編輯。

* **驗收條件（AC）**：

  * \[ \] 可順利切換 7 / 30 / 90 天視圖且行動版（`375px` 寬度）無水平溢位破版。

  * \[ \] 模擬某習慣連續 3 天未達標時，會正確觸發阻力診斷提示。

## 6. 預留 P2 介面（本期僅留擴充點，不強制作完整後端）

* **Firebase 同步狀態**：保留 `.env` 偵測邏輯，介面右上角或側邊欄明確顯示 `本機儲存` 或 `雲端同步中`，未設定 `.env` 時提供「本機備份提醒」。

* **PWA Manifest**：補上 `manifest.json` 與 basic app icons，讓手機用戶可「加入主畫面」。

* **23.5 小時智慧提醒預留**：`CheckinRecord.completedAt` 欄位已記錄精確時間，供下一版接 Web Push / LINE Notify 運算。

## 7. 給 Cursor / Google Antigravity 的開發執行順序（Runbook）

建議依序分批執行，每完成一個 Task 進行建置與手動驗收：

1. **Task 1 — 資料層與遷移**：建立 `src/types/habit.ts`、`migrateV1ToV2()` 與預設情境模板資料，確保既有 `localStorage` 無痛升級。

2. **Task 2 — P0 修補**：完成 URL 路由、Toast 位置修正、文案／時間格式統一、兌換歷史紀錄、睡前反省 ↔ 打卡聯動。

3. **Task 3 — 後台與資料安全**：強化後台表單標籤／原地編輯／自動儲存狀態、獎章條件類型下拉、JSON/CSV 匯出匯入與重置。

4. **Task 4 — P1 新手引導與慶祝微互動**：實作 3 步 Onboarding（「承諾我的飛輪目標」）與打卡 Celebrate 微動畫／文案。

5. **Task 5 — P1 飛輪韌性與阻力診斷**：實作三態打卡、2 個飛輪護盾、Pause Mode、7/30/90 天熱力圖、漏打原因標籤與連續 3 天阻力提示。

6. **Task 6 — 品質驗證與升版**：執行 `build` / typecheck、RWD（桌面 + `375px` 手機）檢查、深淺色模式對比度確認，最後透過既有「版本更新記錄」模組升版至 `v2.0.0`。

## 8. 驗收檢查清單（QA Checklist）

* \[ \] 全站無 TypeScript / Console Error，靜態建置通過。

* \[ \] 全新訪客（無痕視窗）會進入 90 秒 Onboarding，完成後預設擁有 2 個護盾與 3 個時段分組習慣。

* \[ \] 既有 `v1.3.1` 測試資料匯入後能自動遷移不遺失。

* \[ \] 桌面端與 `375px` 行動端皆無 UI 重疊、截斷或橫向捲軸破版。

* \[ \] 「日間柔和模式」與「夜間護眼模式」下文字對比度皆清楚可讀。

* \[ \] 匯出 JSON → 清空本機資料 → 匯入還原，所有數據與歷史紀錄 100% 吻合。