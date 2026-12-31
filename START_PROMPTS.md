# Google Antigravity / Cursor 啟動 Prompt

## 第一階段（建議先跑 Task 1～3）

```text
請先完整閱讀專案根目錄的 `SPEC.md` 與 `AGENTS.md`（或 `.cursorrules`），並盤點目前專案的檔案結構與資料存取邏輯（localStorage / Firebase 判斷方式）。

請依序執行 `SPEC.md` 的 Task 1～Task 3（資料層與 migrateV1ToV2、P0 體驗修補、後台表單強化與 JSON/CSV 備份還原）：
1. 動手改碼前，先用條列列出你要修改/新增的檔案清單與遷移策略，確認無破壞性變更後直接實作。
2. 完成後執行 typecheck 與 build，修正所有錯誤。
3. 最後條列回報每個 Task 的完成項目、對應 AC 驗收結果，以及我本機手動測試的建議步驟。
```

## 第二階段（驗收通過後再跑 Task 4～6）

```text
Task 1～3 已驗收通過。請繼續依照 `SPEC.md` 執行 Task 4～Task 6（90 秒 Onboarding 與即時慶祝微互動、三態打卡／飛輪護盾／暫停模式／7-30-90 天熱力圖與阻力診斷、最終 RWD 與深淺色模式檢查）。

完成後執行 build 與檢查，並透過既有「版本更新記錄」模組準備升版至 v2.0.0 的更新說明草稿。
```
