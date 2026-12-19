# Agent Terminal 接手驗證（任務 31，2026-12-18）

**任務 39 更新**　下文保留任務 31 的原生接手驗證結果。目前可在 Agent Terminal 以既有訊息 API 送出受管指示，控制權仍在 Runner。原生接手仍未開放。操作見[使用指南](../guide/usage.md#agent-terminal)。

**任務 31 結論**　Claude Code 與 Codex 都保留受管 Chat，Agent Terminal 提供唯讀命令紀錄。兩者都不開放原生 TUI 接手或複製後接手。使用者仍可操作下方獨立的 Shell。見[階段 6.4a 完成標準](roadmap.md)與[接手提案](desktop.md)。

## 驗證範圍

Apple Silicon Mac，Python 3.13.3。依專案測試規則，不啟動真實 agent、不使用帳號或既有對話。核對官方文件、本機 CLI 說明、SDK 合成資料、目前的 adapter 和復原實作。以下「未驗證」代表無法在現有受管流程中證明，沒有推論廠商 CLI 永遠做不到。

| 問題 | Claude Code 2.1.352、Python SDK 0.2.182 | Codex CLI 0.179.0 |
| --- | --- | --- |
| 受管續接 | SDK 透過 `resume`，既有實測接回原 session | `codex exec resume`，既有實測接回同一 thread |
| 原生續接 | 本機說明列出 `--resume`。SDK 釋放後由原生 CLI 續接再交還未驗證 | 本機 `codex resume --help` 可指定 ID。從 exec 進入互動式再交還未驗證 |
| 複製 | CLI 有 `--fork-session`。SDK 離線複製合成檔案成功，原始內容不變，session 與訊息 ID 更新。未驗證原生互動 | 本機列出 `codex fork` 和 `codex exec fork`。離線產生的 app-server schema 有 ThreadForkParams。未執行 fork 或原生互動 |
| 不支援或來源消失 | SDK 找不到合成來源時拒絕複製。看板不重建對話 | 看板不執行 CLI，不猜最新 thread，也不以新對話冒充續接 |
| 工具與網路 | 受管 SDK 使用 PreToolUse，現有網路限制無法保證。獨立 CLI 不會自動沿用本程序的 hook | exec 明確傳 sandbox 與網路政策，無逐次工具攔截。原生核准選項未接到 supervisor 的拒絕事件 |
| 輪數與時限 | adapter 有輪數限制，Runner 有逾時。獨立 TUI 不在這個工作內 | adapter 不支援輪數限制，Runner 有逾時。獨立 TUI 不在這個工作內 |
| 用量與事件 | 受管回報 token、估算費用與工具事件 | 受管回報 token 與 JSONL 事件，不回報費用 |
| 程序與復原 | 受管程序以 session 參數辨識。沒有互動程序的所有權紀錄 | 受管 exec 以該次 run 的輸出檔參數辨識。沒有互動程序的所有權紀錄 |
| 發布 | 只有 supervisor 能依 run 結果收尾。現有 hook 不能覆蓋另啟的 CLI | 只有 supervisor 能依 run 結果收尾。不能由 CLI 的 sandbox 選項證明發布只由 supervisor 執行 |

兩者的原生 TUI 都未驗證事件對帳、費用歸屬、逾時中止或中斷後復原。即使 fork 產生不同對話 ID，在同一 worktree 仍然會改到相同檔案。只驗證有 resume 或 fork 指令，不足以允許同一任務出現第二個控制者。

## 現行操作與失敗情境

- 唯讀頁只接收既有任務詳情和事件。按 run ID 與工具 ID 配對開始與結果，不用命令文字猜測。只有開始紀錄時顯示 Start recorded。未配對的結束事件仍可單獨顯示。輸出是 adapter 儲存的片段，可能已截斷。
- 尚未取得 session、run 執行中、停止、失敗或封存時都不能接手。沒有原生鍵盤輸入、複製或交還端點。未知 adapter 和缺少能力資訊也只顯示紀錄。舊版 API 缺少原因時顯示通用說明。
- 切換檢視不取得控制權。CI 失敗與手動訊息仍走 Dispatcher 和 Runner 的原有防重與互斥檢查。自動修復執行中會拒絕新訊息和封存。daemon 重開仍處理原有未結束的 run，無法停止遺留程序時保持占用。程式沒有需要重建的接手狀態。
- 未來若要開放，須先在獨立測試環境確認原程序釋放、原生程序可以辨識及中止、政策能覆蓋工具與發布、控制權可以跨重啟保存。再驗證接手時同時到達的 CI、訊息、封存均不會建立第二個控制者。異常中斷須等人檢查，明確交還不得觸發發布。這些仍是未驗證的條件。

## 重現與證據

- `uv run pytest tests/test_agent_terminal.py tests/test_api.py tests/test_dispatcher.py tests/test_recovery.py` 涵蓋暫存目錄的 SDK 複製、缺少來源、adapter 能力、接手路徑不存在、受管派工及復原。這些測試沒有建立原生 TUI。
- 在 web 執行 `npm test`。另以暫存 Git repo、fake adapter、真實 daemon 和 Chrome 檢查深淺色及寬窄版。開啟 Agent Terminal 時沒有寫入請求或 WebSocket。再開下方 Shell，切回 Chat 後草稿仍在，只有一條 Shell 連線。
- [Claude SDK 調查](claude-sdk-notes.md)和 [Codex 調查](codex-notes.md)記錄各自的版本、官方來源和驗證方法。
