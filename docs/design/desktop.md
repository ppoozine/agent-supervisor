# 桌面工作空間

這是[產品願景](vision.md)的目標流程，供後續設計與驗收使用。階段 6 先支援人工開任務、桌面操作和多 Terminal，階段 7 才加入規劃與排隊。現有 Web 版見[介面規格](ui.md)。

## 已實作的本機預覽

任務 27 使用 Tauri 2 載入現有 React 看板。從 Finder 啟動與服務所有權的實作見[規格](spec.md#桌面啟動與退出)，建置方式見[使用說明](../guide/usage.md#mac-desktop-preview)。任務 28 已接上跨專案 Needs you 清單、Chat、右側檢視與下方單一 Shell。系統通知仍只提示，不支援點擊跳轉。任務 30 已接上多 Terminal。任務 31 已加入唯讀 Agent Terminal。[接手驗證](agent-terminal.md)說明為何尚未開放原生互動。任務 33 已對齊工具列、側欄專案樹與任務標題。下方原型的檔案版本瀏覽仍在規劃中。

### 任務 39 的受管指示

[Agent Terminal 送出指示後的畫面](screenshots/workspace39-session.png)。以 Chromium、暫存 repo 和模擬 adapter 確認從舊 run 篩選送出新訊息後回到 All runs，沿用相同 session ID，文字回覆透過 SSE 到達。過程沒有開啟 Shell。

### 任務 37 的桌面預覽

啟動時按主螢幕可用工作區換算邏輯尺寸，寬高各預留 32、64，最大 1520 × 960，最小 690 × 480，置中開啟。無法取得螢幕資訊時沿用 1280 × 820。

以下截圖以 Chromium、暫存專案與模擬服務驗證共用介面。1280 × 820 下 [四欄看板](screenshots/workspace37-board.png)、[任務頁](screenshots/workspace37-task.png)、[設定](screenshots/workspace37-settings.png) 均保留展開的側欄。另見 [深色看板](screenshots/workspace37-wide.png)、[多 Shell 與指令紀錄](screenshots/workspace37-commands.png) 及 [690 × 480 的 Agent Terminal](screenshots/workspace37-tiny.png)。macOS 封裝驗收另外核對實際服務提供的前端包含 Agent Terminal。

### 任務 33 的實作截圖

[深色](screenshots/workspace33-dark.png) · [淺色](screenshots/workspace33-light.png) · [窄視窗](screenshots/workspace33-narrow.png) · [原型對照](mockups/desktop.png)

以 Chromium 載入實際建置的共用介面，使用暫存 Git 專案、模擬 agent 與 GitHub、兩個本機 Shell。截圖不含 macOS 系統視窗外框。1440 × 920 下切換配色、收合側欄與 Shell，兩個 WebSocket 保持連線，仍可輸入指令。690 × 480 下核對分頁與工具列。

### 任務 34–36 的實作截圖

以下為暫存資料與模擬服務。使用 Chromium 檢查共用介面，另以實際 Tauri 預覽檔驗證啟動及復原。真人首次使用的驗收仍見[待驗項目](desktop-acceptance.md)。

- 任務 34　[對話與 Diff](screenshots/workspace34-dark.png)、[成果卡片與來源](screenshots/workspace34-light.png)、[唯讀命令紀錄](screenshots/workspace34-commands.png)。
- 任務 35　[左右分割](screenshots/workspace35-dark.png)、[上下分割](screenshots/workspace35-light.png)、[窄視窗](screenshots/workspace35-shell-small.png)。在兩個 Shell 執行指令，拖曳底部高度與分隔線，切換方向、主題與收合後仍使用原有兩條連線。
- 任務 36　[看板](screenshots/workspace36-board.png)、[封存](screenshots/workspace36-archive.png)、[設定](screenshots/workspace36-settings.png)、[開單](screenshots/workspace36-new-task.png)、[690 × 480 開單](screenshots/workspace36-small-task.png)。檢查搜尋無結果後清除條件、從設定開啟新增專案及任務對話框、Escape 關閉、切回任務後操作兩個 Shell。

### 任務 28 的成果來源與隔離

核對 `adapters/claude_code.py` 的 TextBlock 與 `adapters/codex.py` 的完成訊息，兩者都會留下 `agent_message`，其中 `kind=message` 有實際回覆文字。Claude 工具輸入與 Codex 的 file change 事件無法一致保證有可重現的成品。這版只索引回覆中完整、標明格式的三反引號區塊，排除思考、計畫與工具紀錄。事件 ID 和區塊位置可定位同一段內容，不宣稱它等同檔案版本。

Markdown 沿用 Chat 的 React 元件與連結規則。HTML、JSON、CSV 和文字只顯示字串，沒有 iframe、腳本、外部資源載入或檔案 API。點連結仍會開啟對應網站。任意檔案預覽需另做下節的隔離驗證。

## 從啟動到第一個任務

1. 開啟應用程式，檢查本機服務、Git、GitHub CLI 與已安裝的 agent。缺工具、未登入和服務啟動失敗要分開說明，提供修復步驟與重試入口。只缺一種 agent 時仍可選可用的另一種。
2. 選取本機 repo，確認專案、基底分支與 agent。已有專案時直接顯示總覽，可按專案縮小範圍。
3. 手動建立任務。準備 worktree 時顯示進度，尚未就緒時說明為何無法開 Terminal。準備失敗時留在任務內查看原因。
4. 從任務查看對話、變更和執行紀錄，或打開對應 PR。從其他專案收到通知時，能定位到發出通知的任務。

## 一個視窗裡的工作

[開啟互動原型](mockups/desktop.html) · [淺色截圖](mockups/desktop-light.png) · [操作驗收](phase6-tasks.md) · [桌面殼比較](desktop-evaluation.md)

下載 HTML 後直接用瀏覽器開啟。選取 atlas-web 的 CSV 匯出任務，在右邊核對空報表的測試，底部同時保留開發伺服器與測試結果。點左邊的 Needs you 會切到另一個專案的失敗案例。所有內容均為示範，輸入不會離開分頁。

![深色桌面原型，左側任務清單，中間對話與差異，下方是兩個 Terminal](mockups/desktop.png)

- **找工作**。跨專案總覽沿用四欄看板。側欄切換專案和任務，任務名稱重複時靠專案與路徑辨識。切換後還能回到原本的檢視。
- **判斷結果**。Chat 標出人、agent、CI、review 與系統來源。Diff 用來驗收，Events 和 Runs 用來追查。直接顯示 API 回傳的欄位與標籤。
- **親手驗證**。Terminal 可以展開、收起或分割。窄視窗改用分頁，保留選取的工作階段。延續 [Calm 的顏色與字型](ui.md)，焦點、執行中和錯誤都有文字或形狀提示。
- **鍵盤操作**。提供建立、切換、分割和關閉 Terminal 的操作。焦點在 Terminal 時，Ctrl+C 只送到目前的前景程序。焦點在 Chat 時才處理送出訊息的快捷鍵。

## Artifacts · 跨 agent 的成果檢視器

在 Export reports as CSV 的 Chat 點 **Report preview**。右側 Artifacts 顯示這份報表所屬的任務、run 和 agent。切換 v1 與 v2 檢查空報表是否保留欄名，點 Source 核對 HTML，再切回 Diff 看實作。預覽不影響下面的 Shell。

![報表預覽、來源與版本選擇](mockups/desktop-artifacts.png)

### 哪些能力沿用，哪些由 agsv 提供

- **生成**　沿用現有 agent 產生的檔案。[Claude Code Desktop](https://code.claude.com/docs/en/desktop) 和 [Codex 桌面瀏覽器](https://developers.openai.com/codex/app/browser) 已有各自的預覽操作。需要互動式瀏覽器或進階編輯時，可以繼續使用原工具。
- **辨識**　agsv 透過 Claude Agent SDK 和 [codex exec 的事件](https://developers.openai.com/codex/noninteractive) 工作。檔案變更不代表它是交付成果，更不代表工具已保留歷史版本。優先沿用 adapter 能可靠提供的成果引用，其餘由人明確選擇任務內的檔案。只有一條路徑時只標示目前內容。
- **檢視**　agsv 提供相同的任務入口、來源與預覽。只有能取得各版實際內容才顯示版本選單，不用目前 worktree 的檔案冒充過去的版本。如何保存快照、保留多久及是否支援原生引用仍待驗證。
- **限制**　本次只展示內建的兩版靜態 HTML。原型用空權限 sandbox iframe，禁止腳本與對外載入，Source 用純文字。正式接收任意檔案前須另驗證路徑與符號連結、大小、內容型別、導覽、網路及本機 API 隔離。無法安全顯示時只給純文字或檔案資訊。不在任務頁執行未知程式碼，也不自動啟動開發伺服器。

## 同一個任務的三種操作模式

| 位置 | 輸入送到哪裡 | 適合做什麼 |
| --- | --- | --- |
| 上方 Agent Chat | supervisor 管理的 agent session | 追加指示、回顧 CI 與 reviewer 的要求、追蹤自動修復 |
| 上方 Agent Terminal | 與 Chat 相同的受管 session | 送出指示，閱讀純文字回覆、受管命令、輸出與拒絕原因。下圖的原生互動和控制權切換只在原型中模擬 |
| 下方 Shell | 在任務 worktree 開啟的獨立 shell | 執行測試、啟動伺服器與查看 Git 狀態。切換上方介面不會動到這些程序 |

![Agent Terminal 接手示意，底部兩個 Shell 繼續顯示](mockups/desktop-agent-terminal.png)

### 接手與交還的操作提案

1. **先看再接手**。點 Agent Terminal 先看預覽。僅切換檢視不啟動程序、不變更控制權。若有 run 還在執行，必須先等它結束或明確 Stop，確認收尾已停止。
2. **說明對話能否延續**。同一個仍在運行的 TUI 若能提供另一種檢視，可標成同一 session。結構化 Chat 能否由 CLI 續接，需按 adapter、版本與執行環境驗證。原型的 Simulate takeover 示範複製對話到新 session，原對話保持不變。未驗證支援時隱藏相應操作，不能宣稱已保留上下文。
3. **一次只有一方能控制 agent**。接手期間暫停該任務的自動派工，Chat 唯讀，底部 Shell 獨立。切換任務或檢視不會交還控制權。共用 worktree 的檔案仍會互相影響。
4. **明確交還**。結束 TUI 後檢查 Diff 與 Git 狀態，再讓人決定下一步。新 session 的對話不自動寫回原 Chat。交還本身不觸發 run、commit 或 push。若 TUI 異常中斷，先等人確認。

**實作前要驗證**　Claude Code 與 Codex 各自測試原生續接、複製、完全不支援三種情況。確認前一個程序已釋放 session，測試同時收到 CI 失敗、手動送訊息、封存及 daemon 重啟時的互斥與復原。逐項列出工具攔截、輪數與時間限制、費用、事件和發布權限的支援程度。原生 TUI 可能繞過 adapter，不能承諾和受管 run 一樣的防護。無法滿足既有權限與發布規則時先不開放接手。

## 多 Terminal 的行為

任務 29 先實作[後端介面](../guide/http-api.md#task-terminals)。預設入口沿用原有自動建立行為，另提供七個額外名額。每個 Terminal 最多保留 256 KiB 最近輸出，合計最多 2 MiB，這只計算歷史輸出，不含程序與連線佇列。已退出仍占名額，刪除後釋放。封存資格檢查被拒時全數保留，通過後先結束程序再操作 Git，之後若 Git 失敗無法復原已結束的程序。任務 30 提供分頁、雙窗格與封存提示。布局只保留到離開任務為止。

一個任務對應一個 worktree，可以開多個獨立的 shell。分頁與分割窗格決定怎麼看這些 shell。每個 shell 各有自己的工作目錄、環境變數、前景程序與輸出。同一任務裡的檔案仍然共用。

| 操作 | 預期結果 |
| --- | --- |
| 新增或分割 | 明確操作才在任務的 worktree 建立新 shell。兩個窗格能同時跑不同的指令 |
| 切換、收起、再回來 | 保留程序與最近的輸出。切換焦點只改變輸入目的地 |
| 中斷連線 | 標示離線，停止接受輸入。重連到原 session，若已結束則顯示結束狀態，不重送按鍵或指令 |
| 清畫面、重啟或結束 | 清畫面保留程序。重啟或結束前標出受影響的 Terminal，只處理選定的那一個 |
| 停止 agent | 只停止該 run。保留人開的 Terminal 與未提交的修改，方便檢查 |
| 封存任務 | 先列出會結束的 Terminal。封存被拒絕時全部保留，成功時清理該任務的程序 |
| 關閉視窗或退出應用程式 | 明示哪些工作會繼續、哪些會中斷。若會終止工作，先讓人取消。重新啟動不可假裝已結束的程序仍在跑 |

**兩種容易混淆的情況**

- Agent 還在寫檔時，人也在同一個 worktree 操作。介面要提醒手動改動可能被一起提交。想先接手修改，可以 Stop、確認 run 已結束、檢查 Diff，再手動編輯。
- 不同任務即使有獨立目錄，也可能搶同一個開發伺服器連接埠。保留原始錯誤與任務位置，讓使用者自行改用其他埠，避免誤停別的專案。

## 從一個目標派工

階段 7 在專案內增加主 agent。手動開單仍然可用。

1. **提案**。主 agent 列出各任務的範圍、驗收方式、建議 agent 與依賴關係。例如匯出格式未定時，先保留依賴該格式的 UI 工作。
2. **確認**。人可修改、略過或批准。未批准的項目不建立執行中的子任務。畫面明列這次會派出的工作。
3. **執行**。已批准的任務受全域同時執行數限制。顯示排隊原因與正在執行的數量。每個任務可追到獨立的 worktree、run、事件和 PR。
4. **例外**。某一張單的 CI 重試用盡時，從總覽進入對應任務，查看最後一次失敗。其他獨立任務繼續。人能分辨「還在排隊」和「必須介入」。
5. **驗收**。從原目標逐項核對 PR、CI 與 review 結果。單一 PR 通過不代表整個目標完成，由人決定合併順序。

## 桌面整合的限制與待決事項

Tauri 視窗與瀏覽器共用[現行架構](diagrams.md)中的 React 介面和 loopback HTTP、SSE、WebSocket。

- **服務生命週期**。同一時間只允許一個 daemon。關窗時只結束 App 自己啟動的服務，連上既有服務時保留原程序。
- **連線與信任**。桌面整合必須保留本機請求與 Shell 來源驗證。一般網頁不能藉桌面殼取得 shell。Terminal 輸入不寫入 agent 事件。用量只做統計。
- **恢復範圍**。分開討論視窗布局、仍存活的 shell、已中斷的 run。既有復原規則仍適用，不能靠恢復布局自動重跑指令或重新派工。
- **待比較**。安裝簽章、是否提供獨立於任務的專案 Terminal。選型依據見[路線圖](roadmap.md)。
