# 微習慣飛輪 (Micro-Habit Flywheel)

以「每天小一點，飛輪不斷電」為核心理念的多角色微習慣追蹤與遊戲化全端應用，部署於 **Cloudflare Workers + Workers Static Assets + Cloudflare D1**（`https://habit.aidc.work`）。

## 核心功能（v2.1.0）

- **前後台 RBAC 權限與多角色隔離（方案 A：全 Cloudflare 原生）**
  - **訪客（`guest`）**：免登入即可立即於「我的習慣（`/habits`）」自由新增、編輯、封存／啟用自己的微習慣（上限 8 項）、調整獎章與贈品、檢視 14 天個人飛輪曲線，資料優先保存於 `localStorage`（Local-First），登入後可一鍵合併匯入雲端。
  - **一般會員（`member`）**：透過 Google OAuth 2.0 登入即享 Cloudflare D1 多租戶資料隔離與跨裝置雲端同步（上限 10 項習慣），並支援隨時輸入好友邀請碼升級。
  - **受邀好友（`friend`）**：點擊站長產生的邀請連結（`/?invite=CODE`）或輸入邀請碼升級，享 30 項習慣額度與完整雲端同步。
  - **站長（`admin`）**：由 `ADMIN_EMAILS` 鎖定初始站長，專屬「系統後台（`/admin`）」可檢視全站匿名統計、指派角色與停權、建立／複製／撤銷好友邀請連結、發布 D1 版本更新與查閱稽核日誌（**絕不顯示他人私密三行反省原文**）。
- **留存引擎與每日打卡存檔（v2.0.0+）**
  - 90 秒情境式新手引導、三態打卡（標準版／降級版／合理跳過）、2 個飛輪護盾與暫停模式、近 7/30/90 天飛輪熱力圖與阻力診斷。
  - 明確存檔狀態與時間戳記、跨日補登、專屬「打卡存檔（`/archive`）」分頁，以及 JSON 完整備份與 CSV 試算表匯出／還原。
- **RWD 響應式佈局、PWA 與護眼模式**
  - 晨曦圓環 SVG Logo、日間柔和莫蘭迪模式／夜間護眼模式、完整 URL 路由（`/`、`/archive`、`/habits`、`/rewards`、`/admin`）。

## 本機開發

```bash
npm install
npm run dev
```

型別檢查與建置正式版本：

```bash
npm run typecheck
npm run build
```

## Cloudflare Workers + D1 + Google OAuth 設定

本專案已綁定 Cloudflare D1（`micro-habit-flywheel-db`）並內建 SQL Migrations（`migrations/0001_init.sql`、`migrations/0002_v2_state.sql`）。

若要啟用正式環境的 **Google OAuth 2.0 登入與雲端同步**，請於 Google Cloud Console 建立 OAuth 2.0 Web 用戶端並設定授權重新導向 URI：

```text
https://habit.aidc.work/api/auth/google/callback
```

接著在 Cloudflare Worker `micro-habit-flywheel` 的 **Settings → Variables and Secrets** 新增以下兩個 Secret：

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`

設定完成後，訪客與受邀好友即可直接點擊「Google 登入同步雲端」並自動將資料同步至 Cloudflare D1。
