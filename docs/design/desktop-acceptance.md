# 任務 32 · 桌面安裝與復原驗收

2026-12-18 在 Apple Silicon、macOS 27.0（26A428）實測。本機預覽使用 ad hoc 簽章，僅供建置這份 App 的 Mac 測試。尚未使用 Developer ID 簽章或 Apple 公證。建置前提、驗證與解壓步驟見[使用指南](../guide/usage.md#mac-desktop-preview)。

## 重跑方式

在已登入圖形桌面的 Mac 於 repo 根目錄執行。將最後一行的路徑替換為建置輸出的 ZIP。只使用自己建置的檔案。測試會開啟兩次視窗，強制結束各自的測試程序。

```sh
(cd web && npm ci)
cargo test --locked --manifest-path desktop/Cargo.toml
bash tools/desktop/build-macos.sh --archive
AGSV_ARCHIVE="dist/preview.XXXXXX/Agent-Supervisor-macOS-arm64.zip" uv run --locked python -m pytest -qs tools/desktop/acceptance.py
```

測試使用新的家目錄、空白資料庫、獨立連接埠與只允許本機檔案傳輸的 Git 遠端。先驗證 ZIP 的 SHA-256 和解壓後的 App 簽章，才從暫存副本移除 SDK 隨附的 Claude CLI，避免啟動檢查接觸鑰匙圈。原始 ZIP 不變。啟動的是 App 內的 Tauri 執行檔，由它啟動隨附的 Python。測試透過看板 API 與 WebSocket 操作，Codex 和 gh 均使用模擬程式。

## 自動驗收結果

本次 ZIP 的 SHA-256 為 `83fc8239f9f4acb8941c14be60a971fbda2e47de7613e2db7a317113182309ac`。重新建置時以當次產生的校驗檔為準。另以錯誤校驗碼測試，確認解壓前即停止。

首次重開測試發現，服務開始監聽和視窗收到就緒訊息之間若關閉 App，服務會對已關閉的管線重複回報錯誤。已修正並以關閉讀端的管線做迴歸測試。以下兩次啟動均等到視窗連上看板事件串流，退出後檢查服務紀錄無 Python 例外。

| 情境 | 觀察 |
| --- | --- |
| 從驗證 ZIP 到取得模擬 PR | 10.5 秒。包含解壓、啟動、新增專案、建立 worktree、提交與推送。從本機 bare repo 讀回結果檔，確認任務顯示 PR #42 |
| 強制結束桌面主程序 | 同一任務開兩個 PTY，再送出續接訊息。確認工作檔寫入、run 執行中才結束主程序。daemon、模擬 agent 和兩個 Shell 的 PID 均已消失 |
| 同一份資料重開 | 重新輪詢後保留原 PR、未提交檔案與兩次 run。第一次成功，第二次顯示 Needs you / Interrupted。Terminal 清單為空，兩條輸入各執行一次，只建立一次 PR |
| 關窗與退出 | Rust 測試覆蓋共用的退出判斷。取消後保留管線，重入不重複詢問，確認後關管線並等待服務結束。連到既有 daemon 時直接退出視窗 |

## 任務 36 · 2026-12-19 複驗

同一台 Apple Silicon Mac 重新建置，ZIP 的 SHA-256 為 `f3c1c959d1326989716775af7ede5d5fc7f74799f4c8059134a31a72acce2439`。校驗、解壓、ad hoc 驗簽、兩次啟動、模擬發布與中斷復原均通過。驗證 ZIP 到取得模擬 PR 為 9.8 秒。另以 [Chromium 檢查工作區](desktop.md) 的深淺色、窄視窗與分割操作。上述實測均使用暫存資料。

## 仍需人工驗收

- 在乾淨的使用者帳號備妥 Git、gh 和已登入的 agent，使用獲准發布 PR 的測試 repo。由新使用者從解壓、Finder 開啟到在看板找到真實 PR 計時，目標 15 分鐘內。上述自動測試時間不能用來判定達標。
- 以未修改的 App 實際操作關窗與 ⌘Q，分別確認 Keep Running 和 Quit。跨兩個專案切換 Chat、Diff、Artifacts、唯讀 Agent Terminal 與分割 Shell。確認連到外部服務的視窗退出後服務仍在。
- 本次只強制中斷桌面主程序。未模擬整機斷電、同時強制終止 daemon，或在其他 Mac 下載安裝。階段 6 仍在驗收中。

### 更新後的入口頁（任務 38）

桌面每次啟動用 `/?launch=…` 載入看板。先從服務紀錄確認 WebView 請求新的入口並連上事件串流，再比對當前入口指向的 JS、Agent Terminal 和 Settings 的配色控制。入口 HTML 應回傳 `Cache-Control: no-store`。真人驗收時，以相同連接埠從舊版升級，確認設定頁的 UI build、Appearance 和任務頁的 Agent Terminal 都出現。

隔離升級實測使用同一個暫存 HOME、App 路徑與連接埠，關閉舊版後再換上修正版。WebView 先請求 `index-DpV2G8PM.js`，升級後重新請求入口、`index-D-IhqKbN.js` 與新 CSS，兩次均成功連上事件串流。另測重開時同一份 JS 可以由伺服器回傳 304。這項檢查未操作使用者的專案，也不計入真人首次使用驗收。
