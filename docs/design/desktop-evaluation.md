# 桌面殼與 Python 打包評估

2026-12-18 · [任務 25](phase6-tasks.md) 的技術調查。初步建議先用 **macOS arm64 與 Tauri 2** 驗證安裝流程。兩個框架都能跑原型，差別在後續要維護的執行環境。任務 26 後已確認採用 macOS arm64、Tauri 2 與攜帶 Python（決策 207）。以下保留選型時的實驗條件。

## 用同一個畫面測兩個桌面殼

在同一台 Apple Silicon Mac 的暫存目錄建立兩個最小視窗，沒有安裝到 Applications，也沒有載入使用者的專案。原型本身禁止網路連線。以下測試只在暫存副本允許同源連線，沒有改 daemon 的驗證規則。

1. 暫時的 FastAPI 服務綁定 `127.0.0.1` 隨機埠，掛上現有 [LocalRequestsOnly](../../src/agent_supervisor/api/guard.py)，提供原型副本及只能回應測試訊息的 WebSocket。
2. Electron 用 `BrowserWindow.loadURL`，啟用 sandbox 與 context isolation，關閉 Node integration。Tauri 用 Rust 的 `WebviewWindowBuilder` 指向同一 URL，未賦予網頁原生指令權限。
3. 在兩個隱藏視窗各檢查初始有兩個窗格，點分割後出現 Shell 1，再開同源 WebSocket，依序確認 ping、pong、confirmed。最後由測試程序停止視窗與服務。

| 驗證點 | Tauri 2.13.1 | Electron 45.8.2 |
| --- | --- | --- |
| 原型啟動與分割 | 通過，Rust 1.95.0 debug build | 通過，從暫存 npm 專案啟動 |
| Origin 與 Host | HTTP 來源的主機與埠相符 | 同左 |
| 雙向訊息 | 通過 | 通過，stderr 另有 Helper Resources 的 sandbox extension 警告，需在打包版複查 |
| 真實 PTY、退出清理、正式安裝與簽章 | 待測 | 待測 |

這個測試沒有啟動 agent，也沒有讓 WebSocket 執行指令。相同來源避免為桌面版開放其他 localhost 網頁。若改用應用程式自訂 URL scheme，要重新設計並驗證連線，不能直接放寬 Origin。

## 選型比較

| 項目 | Tauri | Electron | 產品驗收 |
| --- | --- | --- | --- |
| 安裝 | 使用系統 WebView，建置加入 Rust 工具鏈。可用 [externalBin](https://v2.tauri.app/develop/sidecar/) 按目標架構帶入執行檔 | 隨應用程式發行 Chromium 與 Node，主程序可沿用 TypeScript。[打包流程](https://www.electronjs.org/docs/latest/tutorial/distribution-overview) | 在沒有開發環境的 Mac 上啟動，記錄安裝大小、冷啟動與記憶體，包含 Python |
| 啟動與退出 | Rust 管理子程序與視窗事件 | 主程序管理子程序與 [app 事件](https://www.electronjs.org/docs/latest/api/app) | 只停止自己啟動的 daemon，已有服務時驗證身分與版本。測關窗、退出、程序崩潰 |
| Terminal | 驗證系統 WebView 的 xterm.js、輸入法與快捷鍵 | 驗證隨附 Chromium 的同一組行為 | 跑真實 PTY，測 Ctrl+C、resize、重連、封存與兩個 shell 的輸入隔離 |
| 信任邊界 | 限制 [capabilities](https://v2.tauri.app/security/capabilities/)，不給載入頁面通用命令執行能力 | 依[安全指南](https://www.electronjs.org/docs/latest/tutorial/security)隔離 renderer，限制導覽、開窗與 IPC | 外部 PR 由系統瀏覽器開。偽造來源、缺 Origin、不同埠的 Shell 請求仍拒絕 |
| macOS 發布 | [Tauri 簽章與公證](https://v2.tauri.app/distribute/sign/macos/) | [Electron 簽章與公證](https://www.electronjs.org/docs/latest/tutorial/code-signing) | 連同內嵌 Python、原生依賴與輔助程序一起驗章，在另一台 Mac 安裝與啟動 |

目前由 Python 管理工作流程，桌面層只需要管理視窗與服務。先試 Tauri 可沿用系統 WebView。若測到輸入法、終端機渲染或不同系統 WebView 的相容性問題，或團隊希望避免維護 Rust，改以 Electron 驗證。尚無正式安裝包的尺寸或效能數據。

## 共同風險：打包後的 Shell 啟動

[Shell.start](../../src/agent_supervisor/shell.py) 用 `sys.executable -c` 在子程序呼叫 `os.login_tty`，接著切換到使用者的 shell。[PyInstaller 的執行環境](https://pyinstaller.org/en/stable/runtime-information.html#using-sys-executable-and-sys-argv-0)會讓這個路徑指向打包的程式。

用 Python 3.13.3、PyInstaller 6.22.3 做最小重現。在空白暫存目錄執行以下指令。

```sh
echo 'import sys; print(sys.executable, sys.argv[1:])' > launcher.py
uv run --no-project --with pyinstaller==6.22.3 pyinstaller --onedir launcher.py
dist/launcher/launcher -c 'print("ok")'
```

實測輸出是 launcher 的路徑與 `['-c', 'print("ok")']`。打包程式把它當成自己的參數。因此直接凍結現有 daemon 會破壞這條啟動路徑。這次只驗證最小案例。

**實驗設計**　比較攜帶獨立 Python 解譯器與凍結 daemon 加專用 PTY 啟動入口。前者要驗證資源路徑、套件和簽章，後者要驗證固定入口能控制終端機且不接受任意 Python 程式碼。兩者都要用同一組測試確認 adapter entry point、Web 靜態檔、Finder 啟動時的 CLI 路徑、單一 daemon 鎖與中斷清理。用假 adapter，不啟動真實 agent。

## 任務 26 · 搬移 Python 執行環境後的實測

在 macOS arm64、CPython 3.13.3、uv 0.13.9 與 PyInstaller 6.22.3 下執行。兩個測試包的端對端檢查與凍結版拒絕任意 Python 程式碼的測試共三項，全數通過。兩邊都從相同的 wheel、鎖定的產品依賴和新建置的看板開始，包含範例 adapter 和 Claude Agent SDK 內附的 CLI。沒有安裝桌面殼。

| 比較項目 | 攜帶 Python | PyInstaller 目錄版 |
| --- | --- | --- |
| 本機目錄占用（`du -sh`） | 417 MiB | 375 MiB |
| PTY | 沿用現有解譯器與啟動行為 | 測試入口只認出既有啟動字串與 `/bin/sh`，直接執行固定的 `login_tty` 和 `execv`，拒絕其他 Python 程式碼 |
| 載入 adapter | 隨包帶入 Python 套件和 metadata | 透過 [PyInstaller hook](../../tools/desktop/hook-agent_supervisor.py) 在建置時收集 entry point 的模組與 metadata |
| 安裝後再加第三方 adapter | 尚未驗證安裝位置與相容性 | 本實驗只收集建置時已安裝的 adapter |

### 重跑

從 repo 根目錄執行。需有 uv、Node.js 和 npm，首次建置需要下載 Python 與套件。

```sh
(cd web && npm ci)
bash tools/desktop/compare.sh
```

[建置腳本](../../tools/desktop/compare.sh) 將兩包搬到含空格的路徑，離開 repo 啟動[測試入口](../../tools/desktop/probe.py)。測試包與資料在腳本結束時刪除。這組[端對端檢查](../../tools/desktop/check.py)需要完整建置，獨立於一般的 `uv run pytest`。

- 啟動時讀取三個 adapter 的 entry point，確認能建立物件及找到可執行的 SDK CLI。只把範例 adapter 交給 daemon，GitHub 可用性檢查回傳未安裝。沒有呼叫真實 agent 或測登入。
- 每次建立暫存 SQLite 與一筆沒有 agent 程序的未結案 run。復原後狀態應為 interrupted。第二個 daemon 使用同一個資料目錄時必須退出，第一個仍可服務 Shell。
- 從 HTTP 讀回首頁及其引用的資源。其他來源連入 Shell 應得到 403，同源 WebSocket 可在指定的暫存任務目錄啟動 `/bin/sh`。驗證視窗大小、Ctrl+C 中斷前景程序、斷線後 shell 仍在、SIGTERM 結束 daemon 後 shell 消失。
- 用獨立 HOME 和精簡的 PATH 模擬圖形環境。尚未從 Finder 啟動，不能據此判定它能找到使用者安裝的 codex、gh 或其他 CLI。

### 建議與限制

優先以**攜帶 Python** 進入桌面整合驗證。這次多占約 42 MiB，保留現有 Shell 啟動方式與 Python 套件載入流程。若需要縮小發行體積，再比較實際簽章、壓縮後的大小。PyInstaller 方案仍可行，但測試入口只支援固定的 `/bin/sh`，正式採用前需要設計專用入口，避免長期依賴私有啟動字串。

本機目錄大小不含桌面殼。兩邊都尚未驗證乾淨機器安裝、簽章、公證、真實登入、執行中的 agent 復原或不同架構。桌面殼與 Python 是分開測試的，下一步才把兩者接在一起。
