# 微習慣飛輪 (Micro-Habit Flywheel)

以「低成本、可反饋、不連斷兩天」為核心理念的每日微習慣追蹤與遊戲化 web 應用。

## 核心功能

- **每日微習慣打卡與存檔**（支援「標準版 / 降級版」切換與「不連斷兩天」回饋飛輪）
  - 5:40 起床 + 見自然光（降級版：5:40～5:55 窗口內起床 + 喝杯水）
  - 上/下班騎單車 30 分鐘（降級版：飯後走 10 分鐘 或 原地深蹲 10 下）
  - 睡前三行反省（今天讓我心裡動一下的事 / 做得還行的事 / 明天最想做成的一件小事），支援填寫後一鍵勾選習慣
  - 日期切換與近 7 天狀態方塊點擊，支援回顧與補登過去日期
  - 明確存檔狀態與時間戳記：輸入即時暫存於 `localStorage` 並附寫入容錯提示，點擊「儲存今日紀錄」即可正式封存並同步雲端
- **每日打卡存檔管理與備份還原**
  - 專屬「打卡存檔」分頁：依日期時間軸檢視所有歷史打卡、完成狀態、獲得 XP 與睡前三行反省
  - 關鍵字搜尋（日期／反省內容）與狀態篩選（全部 / 已正式存檔 / 全數完成 / 含反省筆記）
  - 一鍵匯出 JSON 完整備份檔與 CSV 試算表（含 UTF-8 BOM），並支援 JSON 匯入還原（合併較新紀錄或覆蓋還原）
  - 登入 Firebase Google 帳號時自動同步每日打卡紀錄至 Firestore `users/{uid}/daily_logs`
- **RWD 響應式佈局與護眼模式**
  - 手機底部導覽列 / 桌機左側固定側邊欄
  - 日間柔和莫蘭迪模式 / 夜間護眼模式
  - SVG 品牌 Logo「晨曦圓環 (Dawn Ring)」
- **遊戲化回饋**
  - XP 累積、等級進度條、獎章牆、贈品兌換商店與兌換紀錄
- **後台管理**
  - Google 帳號登入（支援 Firebase Auth，未設定 `.env` 時自動提供本機 Demo 模式）
  - 近 14 天 XP 飛輪儀表板（Recharts）
  - 習慣目標、XP 權重、獎章與贈品自訂設定
  - 版本更新記錄 (Version Bump / Changelog)：Major / Minor / Patch 快速升版、更新說明與歷史版本時間軸（優先同步 Firestore `app_versions`，否則自動備援至 `localStorage`）

## 本機開發

```bash
npm install
npm run dev
```

建置正式版本：

```bash
npm run build
```

## Firebase 設定（選用）

複製 `.env.example` 為 `.env` 並填入你的 Firebase 專案設定即可啟用 Google 登入、Firestore 每日打卡存檔同步（`users/{uid}/daily_logs`）與 `app_versions` 雲端同步。`.env` 已被 `.gitignore` 排除，請勿提交金鑰至版本庫。
