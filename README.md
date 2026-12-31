# 微習慣飛輪 (Micro-Habit Flywheel)

以「低成本、可反饋、不連斷兩天」為核心理念的每日微習慣追蹤與遊戲化 web 應用。

## 核心功能

- **每日微習慣打卡**（支援「標準版 / 降級版」切換與「不連斷兩天」回饋飛輪）
  - 5:40 起床 + 見自然光（降級版：5:40～5:55 窗口內起床 + 喝杯水）
  - 上/下班騎單車 30 分鐘（降級版：飯後走 10 分鐘 或 原地深蹲 10 下）
  - 睡前三行反省（今天讓我心裡動一下的事 / 做得還行的事 / 明天最想做成的一件小事）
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

複製 `.env.example` 為 `.env` 並填入你的 Firebase 專案設定即可啟用 Google 登入與 Firestore `app_versions` 雲端同步。`.env` 已被 `.gitignore` 排除，請勿提交金鑰至版本庫。
