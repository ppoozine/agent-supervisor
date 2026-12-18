# 階段 6 任務單

[路線圖](roadmap.md) 定義完成標準，[桌面工作空間](desktop.md) 描述目標流程。一次只開一個任務。以下是順序，後續實作範圍依前一項的結果再定。

## 任務 25（已合併，PR #56）· 桌面互動原型與技術比較（6.1）

**交付**　讓使用者在安裝前試用工作空間。用相同條件比較桌面殼，找出會影響打包、Shell 與生命週期的問題。

- [離線原型](mockups/desktop.html) 和深淺色截圖。驗證跨專案切換、對話與 Diff 並排、終端機分頁和分割。
- [桌面殼評估](desktop-evaluation.md) 包含本機實驗、失敗案例、建議與未驗證項目。
- **不要做**　不改產品 API、資料庫、Web 看板或來源檢查。不接真實 agent 或執行使用者輸入，不加入正式桌面框架依賴，不簽章或發行。

### 原型驗收

用瀏覽器開啟 HTML，初始視窗 1440 × 920。資料只在這個分頁內，重載即重設。

| 操作 | 預期 |
| --- | --- |
| 點右上角太陽，再切回 | 深淺色互換，任務與分割位置不變 |
| 在 Chat 留下草稿，切到 Agent Terminal，按 Simulate takeover | 切換只預覽。按下接手後顯示 Manual，Chat 變唯讀，底部 Shell 仍可分割 |
| 切到其他任務再回來，按 End demo CLI and return to Chat | 控制權保留到明確交還，草稿仍在，沒有開始新的 run |
| 選取 Working 的 Refresh expired sessions | Chat 不接受輸入，Agent Terminal 不能接手 |
| 在 Export reports as CSV 點 Report preview，切換 v1、v2 與 Source | 初版空報表缺欄名，第二版保留欄名。Source 顯示所選版本的 HTML 文字 |
| 點 Needs you，選 Artifacts，再切回原任務 | 沒有成果的任務顯示空狀態。原任務保留版本與檢視方式 |
| 點 Diff 檔名，再切 Events、Runs | 檔案可展開與收合，事件和執行紀錄屬於目前任務 |
| 讓 Tests 取得焦點，按分割圖示，再按 + | 分割保留 Tests，旁邊出現 Shell 1。新增後單獨顯示 Shell 2，原來的分頁仍在 |
| 點 Needs you 再回 Export reports as CSV | 中途顯示 ledger-api 的失敗，回來仍選取 Shell 2，沒有混入其他任務輸出 |
| 收起、展開、分割、關閉一邊，最後關閉所有分頁 | 收起不會關閉。關閉只移除該分頁，清空後可重新建立 |
| 在 Chat 貼入 `<task>` 並按 Cmd/Ctrl+Enter | 字串以文字呈現，不會被解析成 HTML 或送給 agent |
| 縮到 960、720 與 390 px 寬 | Chat 與檢視面板可切換。760 px 以下從左上按鈕打開側欄，Terminal 一次看一頁，放寬後恢復分割 |

## 任務 26（已合併，PR #57）· Python sidecar 打包驗證（6.1）

**交付**　在同一台 Mac、同一版 Python、同一份依賴鎖與前端下，比較攜帶解譯器和 PyInstaller 目錄版。提供[可重跑的檢查](../../tools/desktop/compare.sh)與[實測結果](desktop-evaluation.md)。

- 將兩個測試包搬到含空格的路徑，從專案目錄外啟動。驗證 adapter entry point、SDK 內附的 CLI 檔案與看板資源。
- 使用獨立 HOME、資料庫與連接埠，透過真實 daemon 驗證單一實例、啟動復原、Shell 來源檢查、工作目錄、調整大小、Ctrl+C、關閉與程序清理。
- **不要做**　不啟動真實 agent，不使用真實帳號，不改產品入口或 Shell 協定，不發布測試包。框架、首發平台及正式打包方案由維護者決定。

## 任務 27（已合併，PR #58）· 第一個可啟動的 Mac App（6.2）

**交付**　Apple Silicon 本機版 `Agent Supervisor.app`。Tauri 2 管理視窗及 Python 子程序，沿用 React 看板與既有的設定、單一實例鎖、復原及 Shell 來源限制。[建置與使用](../guide/usage.md#mac-desktop-preview)。

- 從 Finder 啟動，在獨立測試環境確認載入首頁、靜態資源、API 與 SSE。沒有可用 agent 時仍能進入設定頁。
- 重開時核對既有服務。遇到不同看板、錯誤設定或其他服務占用埠時顯示錯誤並可重試，不得終止其他程序。
- 若 App 擁有服務，關閉前可取消。確認後應清理 Shell、中斷 run、釋放鎖。若 App 連上別人啟動的服務，關窗後原服務須保留。
- **不要做**　不修改 Web 版任務互動、不開放原生 IPC、不接多 Terminal 或 Agent Terminal、不做更新器、正式簽章、公證或公開發行。

## 任務 28（已合併，PR #59）· 6.3 工作空間

**交付**　Desktop 和 Web 共用真實任務資料，從跨專案 Needs you 通知開啟任務，寬視窗同時操作 Chat、Diff 和下方 Shell，窄視窗用分頁。

- 切換專案時保留各任務未送出的文字。手動開啟 Shell，收合與調整視窗時保持連線。
- 核對兩個 adapter 的成果來源。從 Chat 檢視訊息中可識別的靜態內容，標明來源並驗證不執行 HTML。
- **不要做**　不讀任意路徑、不假造版本、不接原生通知回呼、多 Terminal 或 TUI。

## 任務 29（已合併，PR #60）· 6.4 多 Terminal 後端

**交付**　同一任務以不同 ID 控制多個 PTY，保留既有 Shell 入口。提供列出、新增、連回、重啟與關閉操作。

- 用真實 shell 驗證輸入、輸出、尺寸、程序與重連隔離。已退出的連線不得因重連而啟動新程序。
- 驗證來源限制、資源上限、封存拒絕與成功、daemon 關閉。輸入不寫入事件。
- **不要做**　不改任務頁、不實作分頁與分割、不做 Agent Terminal 或跨 daemon 恢復。

## 任務 30（已合併，PR #61）· 6.4 多 Terminal 介面

**交付**　Desktop 和 Web 任務頁使用同一組 Terminal 分頁。新增、左右或上下分割、切換焦點、收合、重連與個別關閉。

- 以 ID 連回原程序，不重送輸入。明確新增才建立 PTY，可使用含預設 Shell 在內的八個名額。
- 重啟與關閉前指出目標，封存前核對 Terminal 清單。保留既有 API 呼叫方式。
- **不要做**　不實作 Agent Terminal、跨 daemon 還原、主 agent 或安裝更新。

## 任務 31（已合併，PR #62）· 6.4a Agent Terminal 接手驗證

**交付**　依[接手與交還提案](desktop.md)核對 Claude Code 和 Codex 的續接、複製、權限與復原。記錄本機驗證、文件證據和未驗證項目。工作區提供唯讀命令紀錄與接手限制說明。

- 分開判斷受管 Chat 的續接與原生 TUI 的控制權。無法保證互斥、權限與發布規則時不提供接手操作。未知 adapter 也要安全退回唯讀。
- 確認切換檢視不新增程序、run 或事件，不干擾 Chat 草稿、派工、Diff 與下方 Shell。
- **不要做**　不啟動真實 agent、不讀取使用者的對話、不用 Shell 代替受管接手、不開放未驗證的操作，不做安裝驗收。

## 任務 32 · 6.5 安裝驗收

**交付**　建立 Apple Silicon 本機預覽壓縮檔與校驗碼。在獨立家目錄解壓、驗簽、啟動，驗證首次任務、異常退出與重開。記錄平台、時間與尚待人工驗收的項目。

- 使用暫存 Git 遠端與模擬 CLI，檢查中斷的 run、受管程序與多個 Terminal，確認沒有重複派工、發布或重播輸入。
- **不要做**　不使用真實帳號或任務、不對外發行、不加入自動更新、主 agent、全域排隊或合併 PR 的按鈕。
