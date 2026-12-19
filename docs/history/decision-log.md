# 決策紀錄

最後更新：2026-11-22

每個決定記下選了什麼、沒選什麼、為什麼。之後要推翻某個決定時，在下面新增一筆，不要直接改舊的。

這份是完整的歷史，被推翻的決定也留著。目前仍然有效的決定整理在 `../design/decisions.md`。表格裡提到的檔名是當時的名稱：`00-vision.md` 到 `02-mvp-spec.md`、`06-diagrams.md` 現在在 `design/`，`09`、`11` 在 `history/plans/`；任務單（`04`、`07`、`08`、`10`）與 `05-ui-reference.md` 已刪除，原文在 tag `v0.3.0`。

| # | 決定 | 沒選的方案 | 理由 |
| --- | --- | --- | --- |
| 1 | 專案名稱 `agent-supervisor` | `agent-warden`、`agent-dispatch`、`agent-foreman` | 最白話，一看就懂在做什麼。Warden 這個字不直覺，而且會被誤認為資安工具 |
| 2 | Repo 名稱不加 `-mvp` | `agent-supervisor-mvp` | MVP 是階段不是產品，同一個 repo 會一路長成正式版；階段用版本號 `0.x` 表達 |
| 3 | 另建 `agent-supervisor-sandbox` | 直接拿主專案或其他專案測試 | 核心迴圈需要一個可以故意把 CI 弄壞的對象 |
| 4 | 後端用 Python | – | 我最熟的語言 |
| 5 | 前端用 React，MVP 做成本機 web，不包桌面殼 | 一開始就用 Tauri 或 Electron | Python 打包成桌面 app 很費工；先用瀏覽器開 `localhost`，之後套 Tauri 時前端幾乎不用改 |
| 6 | 資料庫用 SQLite | PostgreSQL | 單機工具，零安裝 |
| 7 | GitHub 狀態用輪詢（30 秒） | Webhook | Webhook 需要公開網址，本機工具很麻煩 |
| 8 | 看板欄位由狀態推導，不存資料庫 | 存一個 `status` 欄位 | 存下來的狀態遲早會跟實際的 PR / CI 狀態不同步 |
| 9 | Agent 透過 adapter 介面控制，MVP 只做 Claude Code | 直接在 Runner 裡寫死 | 之後加第二種 agent 不必改 Runner |
| 10 | Claude Code adapter 用 subprocess 包 CLI 的 headless 模式 | 官方 SDK | 最快看到結果；之後要換只動 adapter 一個檔案 |
| 11 | 單一任務設花費上限 | 不設限 | 成本很低，而且能防止 agent 在迴圈裡把 token 燒光 |
| 12 | 自動修復 CI 最多 3 次 | 不設限 | 同上；超過就交給人 |
| 13 | MVP 就放入稽核紀錄（`events` 表只新增不修改）與花費統計 | 留到治理階段 | 成本低，而且是和同類工具的差異點 |
| 14 | 任務入口先只做手動開單 | Orchestrator 自動拆任務、issue 觸發 | 最簡單；自動拆任務是最難的部分，留到階段 4 |
| 15 | 開發工具用 Claude Code CLI | 桌面 app、雲端對話 | 產品本身就是在驅動這個 CLI，直接用它最能掌握它的行為 |
| 16 | Claude Code adapter 改用官方 Python Agent SDK（推翻第 10 筆） | 用 subprocess 包 CLI 的 headless 模式 | SDK 底下跑的是同一個 Claude Code，已經提供串流、續接、中止、單次 run 的輪數與花費上限，以及逐次工具呼叫的核准回呼。階段 5 的核准關卡需要這個回呼。代價是少了自己解析 CLI 輸出的練習 |
| 17 | 專案的主要目的是學習與自己使用 | 做成產品發佈、直接使用現成工具 | Agent Orchestrator 已經做了 CI 自動修復與 review 留言處理，這些不是差異點。既然目的是學習，不需要靠定位來決定路線 |
| 18 | Adapter 介面以「一輪對話」為單位，並由 adapter 宣告 `capabilities` | 原本的 `start` / `resume` / `stop` / `events` 四個方法 | 原介面要求先回傳 session id、續接時沒有工作目錄、用量沒有回傳路徑。一輪一個呼叫可以同時容納包 CLI、用 SDK、自製 agent 三種做法 |
| 19 | Codex adapter 提前到階段 1.5（延續第 9 筆） | 留在階段 4 | 只有一個實作的介面會偏向那個實作；第二個 adapter 是驗證介面最便宜的方法，也是明確想要的功能 |
| 20 | 自製的 API agent 排成階段 6，當作第三個 adapter | 現在就改成直接呼叫模型 API | 直接呼叫 API 等於自己做 coding agent，是另一個專案的份量。等介面被兩個 adapter 驗證過再做。想要的管控先用 SDK 的核准回呼達成 |
| 21 | 多人使用、登入、角色權限移出規劃 | 留在產品化階段 | 以自己使用為主，用不到 |
| 22 | push 與開 PR 由 supervisor 執行，agent 正常結束的每一次 run 都做收尾 | 讓 agent 自己 push 與開 PR | 原規格只寫了第一次 push，CI 修復後沒有人 push，迴圈會斷。由 supervisor 做也讓 agent 不需要 push 與 `gh` 的權限 |
| 23 | 防重複餵回改為比對 `last_handled_head_sha` | `last_handled_ci_run_id` | 一個 commit 可能有多個 CI run，失敗也可能屬於舊的 commit。以 commit 為單位，等該 commit 的檢查全部結束後一次餵回 |
| 24 | 專案加上 `require_review`，預設 `false` | 一律要求 review 核准 | GitHub 不允許 PR 作者核准自己的 PR，單人使用時 Ready to merge 永遠到不了 |
| 25 | PR 已合併或關閉的任務離開看板，列在 Archive 區 | 留在看板上、新增第五個欄位 | 四個欄位都不適用，而且這些任務不再需要注意 |
| 26 | 單一 run 也設上限（剩餘預算與最多輪數），由 adapter 在執行中擋下 | 只在 run 與 run 之間檢查 | 用量在 run 結束時才回填，單一失控的 run 原本不受限 |
| 27 | `cost_usd` 視為估算值，可為 `NULL`，介面標示為估算 | 當成實際帳單金額 | 它是 agent 依價目表算的；訂閱方案下不代表實際花費，有些 agent 可能不回報 |
| 28 | 階段 1 就放入最基本的權限政策：固定允許清單，清單外一律拒絕並記錄 | 權限全部留到階段 5 | Agent 是無人看管地執行，worktree 只隔離檔案不是 sandbox。互動式核准仍留到階段 5 |
| 29 | Daemon 重啟時把未結束的 run 標成 `interrupted`，不自動重跑 | 自動重跑、不處理 | 不處理的話卡片會永遠停在 Working；自動重跑可能在重啟後一口氣燒掉很多用量 |
| 30 | 多人使用、登入、角色權限要不要做，延到階段 7 再決定（推翻第 21 筆） | 現在就移出規劃 | 現在沒有足夠的資訊判斷，先不排除 |
| 31 | 自動修復條件加上：PR 開著、任務未封存、最後一次 run 是 `success` | 只看 CI 與次數 | 否則使用者按 Stop 或 run 被中斷後，Dispatcher 仍會自動開新的 run |
| 32 | 建立 run 與更新防迴圈欄位在同一個資料庫交易內完成；每個任務同時最多一個未結束的 run | 先記帳、抓 log、再建立 run | 原順序在中間當掉會白白扣掉修復次數，抓 log 期間使用者送訊息會產生兩個同時執行的 run |
| 33 | Runner 自己有執行時間上限；`capabilities` 增加 `can_limit_turns` | 假設每個 adapter 都能限制輪數與花費 | Codex CLI 沒有公開的輪數或花費上限選項，需要一道不依賴 agent 的防線 |
| 34 | 階段 1 的權限政策明寫信任前提：只用在信任的 repo，政策是基本防護不是安全邊界（修正第 28 筆的說法） | 承諾清單外一律擋下 | Agent 能執行測試或 shell 就能間接繞過；各 agent 能落實的程度也不同。承諾做不到的保證比沒有保證更危險 |
| 35 | 中止要停掉 agent 與它的所有子程序並確認結束；有 run 在執行或有未 commit 的變更時拒絕封存，封存保留 branch | 只取消串流；封存時直接刪除 | 取消串流不代表底下的程序停了；封存不該默默丟掉成果 |
| 36 | Codex 介面的調查（只調查不實作）提前到階段 1 開始前（任務 0），實作仍在階段 1.5 | 到階段 1.5 才調查 | 介面在階段 1 就會定下來，先知道第二種 agent 的限制比較便宜 |
| 37 | 收尾的每一步先查現況再做，可以安全地重做 | 另外記錄收尾進度的狀態欄位 | 重啟後不會重複開 PR，又不必多一組狀態 |
| 38 | 封存時若有未 commit 的變更，由 supervisor 先 commit 到任務的 branch（不 push）再清掉 worktree（修正第 35 筆中「拒絕封存」的部分） | 拒絕封存、加一個丟棄變更的選項 | 被 Stop、出錯或中斷的 run 不做收尾，通常會留下未 commit 的變更，而這些正是最常要封存的任務。拒絕會讓它們封存不了，丟棄會默默失去成果 |
| 39 | 一個 run 從建立、準備、agent 執行到收尾，由同一個可取消的工作負責；執行時間上限從建立時起算；Stop 不回滾已完成的動作 | 只有 agent 執行的部分可以取消 | 否則抓 log 或 push 的時候按 Stop 沒有東西可取消，抓 log 卡住時也沒有人把 run 結案 |
| 40 | 建立 run、Stop、封存共用每個任務一把鎖（daemon 記憶體內） | 只靠資料庫的唯一約束 | 唯一約束擋不住「封存檢查完、正在補 commit 時剛好有 run 被建立」 |
| 41 | Poller 寫入前發現 `head_sha` 已變就丟棄這次結果；push 時連 `review_state` 一起重設 | 查到什麼就寫什麼 | 查詢期間可能剛 push 了新 commit，舊結果會讓卡片錯顯 Ready，舊的核准也會沿用到新 commit |
| 42 | 重啟復原必須先停掉遺留程序才能放行任務；同時只允許一個 daemon | 只把 run 標成 `interrupted` | 遺留的 agent 可能還在改檔，新的 run 進同一個 worktree 會互相覆蓋 |
| 43 | 防迴圈規則只管「能不能再自動修復」，不影響成果能不能合併；剩餘預算小於等於零就不啟動新的自動 run | 任一規則觸發就進 Needs you | 第三次修復修好了、或超過預算但 CI 已綠，成果是可以合併的 |
| 44 | PR 被合併或關閉時還有 run 在跑，由 Poller 中止它，停下後卡片才離開看板 | 卡片直接進 Archive | 否則 run 會在看不到的地方繼續跑，結束後還會 push |
| 45 | Reviewer 要求修改時不自動修 CI，卡片直接進 Needs you | CI 失敗就照常自動修 | 這時任務需要人來看；review 留言的自動處理是階段 3 的範圍 |
| 46 | Stop 只能用在已存在的 run 上；CI 失敗後、Dispatcher 接手前的空窗 Stop 不可用 | 加一個「暫停自動修復」的持久化旗標 | 空窗最長一個輪詢週期，為它多維護一個狀態不划算 |
| 47 | 任務與它的 `initial` run 在同一個交易內建立；worktree 建立失敗記為該 run 的 `error` | 先建任務、再建 run | 不會出現「沒有任何 run 的任務」，看板推導不必處理這種情況 |
| 48 | Codex adapter 在 MVP 用 subprocess 包 `codex exec`；階段 5 需要逐次核准時再評估官方 Python SDK 或 `app-server` 協定 | 官方 Python SDK（`openai-codex`） | 兩條路線都實測過。包 CLI 在 MVP 需要的能力上都可行，事件流有指令項目，不需要新套件。SDK 原本的優勢沒有成立：公開介面不提供逐次核准、中斷後子程序仍在執行、事件流沒有看到指令與檔案變更。和第 16 筆（Claude Code 用 SDK）方向不同，是因為兩家 SDK 的實際能力不同。細節見 `codex-notes.md` |
| 49 | `TurnResult` 加上 `usage_raw`，保留 agent 回報的原始用量 | 只存輸入與輸出兩個 token 數 | 兩種 agent 都另有快取 token，Codex 還有推理 token。只存兩個數字的話之後無法自己估算花費 |
| 50 | 任務加上以 token 計的上限，和花費上限並存，任一到頂就不再自動修復 | 只有花費上限 | Codex 不回報花費，花費上限對它不生效。原本只剩次數與時間上限擋著，加上 token 上限多一道 |
| 51 | `PermissionPolicy` 改成三部分：sandbox 等級、是否允許連網、由各 adapter 自行解讀的工具與指令限制；`capabilities` 加上 `can_restrict_network`（修正第 34 筆的結構） | 允許的工具與指令清單 + sandbox 等級 | Codex 沒有工具允許清單，它有的是 sandbox 等級、網路開關、指令前綴規則。前兩項可以跨 agent 統一，第三項只能各自表述 |
| 52 | Agent 的推理與計畫更新記成 `agent_message`，在 payload 用 `kind` 區分 | 新增事件型別 | 少一個型別，查詢稽核紀錄時也比較單純 |
| 53 | 規格不假設 agent 會自己 commit；沒有 commit 的變更一律由 supervisor 在收尾時補 | 假設 agent 會在 worktree 內 commit | 實測 Codex 在 sandbox 下無法在 worktree 裡 commit |
| 54 | Claude Code 的 agent 只載入專案層級的設定 | 都不載入、全部載入 | agent 需要讀到目標 repo 的 `CLAUDE.md`；使用者個人的 hooks、外掛、skills 不該在無人看管的 agent 上執行。代價是目標 repo 專案設定裡的 hooks 與允許規則也會生效，所以權限政策改用 hook 落實（第 61 筆） |
| 55 | token 上限把快取的輸入 token 算進去，`tokens_in` 包含快取寫入與快取讀取 | 只算一般輸入 | 實測 Claude Code 一個小任務的一般輸入只有 6 個 token，快取相關的有 58,000 多；Codex 也有九成是快取。不計入的話上限形同虛設 |
| 56 | `run_turn` 多一個 `previous_usage` 參數，由 Runner 傳入上一輪的 `usage_raw` | adapter 自己在記憶體裡記上一輪的累計值 | Claude Code 的花費與 Codex 的 token 數都是整個 session 的累計，要相減才是單輪。放在 adapter 的記憶體裡，daemon 重啟後就會算錯 |
| 57 | 遺留程序用 `session_started` 事件裡的 `process_marker` 辨識，復原時找命令列包含它的程序 | 記錄程序編號、用程序群組 | SDK 沒有公開的方法取得 CLI 的程序編號；session id 會出現在命令列上，而且重啟後仍然查得到。程序編號則可能被系統重複使用 |
| 58 | 一次工具呼叫寫成開始與結束兩筆事件，用 `tool_use_id` 對應 | 結果回填到同一筆事件 | `events` 只能新增不能修改 |
| 59 | 階段 1 的 CLI 在前景執行到 run 結束，同時只能有一個；`asv stop` 送訊號給正在執行的那一個 | 現在就做常駐的 daemon | daemon 與 API 是階段 2 的範圍；階段 1 只需要能手動驗證 |
| 60 | 新增三個模組：`enums.py`（共用的列舉值）、`recovery.py`（單一 daemon 的鎖與重啟復原）、`cli.py` | 全部放進 `runner.py` 與 `db.py` | 列舉值被 db、runner、adapter 共用，放在任何一方都會造成反向相依；復原牽涉作業系統程序，獨立出來才方便測試時替換 |
| 61 | Claude Code 的權限政策用「工具呼叫前的 hook」落實，核准回呼只負責放行 | 只用核准回呼 | 實測：專案設定裡的允許規則會讓呼叫跳過核准回呼，被判定為唯讀的指令也不會經過它。hook 對每一次呼叫都執行，而且先於允許規則 |
| 62 | 新 session 的 id 等 agent 確認建立後才保存到任務上 | 啟動前就保存 | 實測：第一次啟動失敗（例如工作目錄不存在）後，任務會留著一個不存在的 session，之後每次送訊息都去續接它而失敗，任務永遠卡住 |
| 63 | Python 最低版本為 3.13 | 3.12 | 專案剛開始、只有自己使用，沒有相容舊版的需求，直接用較新的版本 |
| 64 | 權限政策拒絕背景執行的指令，agent 只能在前景等指令跑完 | 允許背景執行 | 實測：agent 可以把指令丟到背景後直接結束這一輪，run 被記成成功；但 run 一結束背景指令就被終止。若 agent 把測試丟到背景，supervisor 會在測試沒跑完時就 push |
| 65 | worktree 集中放在資料目錄下的 `worktrees/<專案名>/task-<編號>` | 放在 repo 旁邊 | 集中管理，不會弄亂 repo 周圍的目錄 |
| 66 | branch 命名為 `asv/task-<編號>-<標題的英數字>` | 只用編號、用完整標題 | 看名稱就知道是哪個任務；標題是中文時退回只用編號 |
| 67 | worktree 從 `git fetch` 之後的遠端預設分支切出來 | 從本機的預設分支切 | 不受本機分支是否更新影響，也不需要動使用者的工作目錄 |
| 68 | supervisor 補 commit 的訊息是 `chore(agent): save uncommitted changes from run <編號>`；PR 標題用任務標題，內容用任務描述 | 讓 agent 自己決定 | 規格不假設 agent 會 commit（第 53 筆），需要一個固定的格式 |
| 69 | 寫檔與編輯工具的目標路徑必須在 worktree 之內 | 不檢查路徑 | 擋掉最直接的越界寫入。只是基本防護：不解析符號連結，也擋不住指令 |
| 70 | 準備與收尾放在新模組 `stages.py`，執行外部指令的共用底層放在 `process.py` | 全部放進 `runner.py` | Runner 只管生命週期，不該知道 git 與 GitHub；外部指令逾時或被取消時要終止子程序，這段邏輯 git 與 gh 共用 |
| 71 | `asv start` 改成指定專案（repo 路徑），工作目錄由工具建立；沒登記過的 repo 會用偵測到的設定自動登記 | 繼續讓使用者指定工作目錄 | 有了 worktree 之後，讓使用者指定目錄等於繞過隔離 |
| 72 | 檢查結果的歸類：略過與中性算通過；取消、逾時、啟動失敗算失敗；等人核准、過期、沒看過的值算還沒結束 | 取消算還沒結束；沒看過的值算失敗 | 實測 job 超過 `timeout-minutes` 回報的是 `CANCELLED`，這種失敗 agent 修得了。沒看過的值算失敗會花錢，算通過會讓卡片誤報可合併，算還沒結束最保守 |
| 73 | PR 上沒有任何 CI 檢查時卡片停在 In review，不算通過 | 算通過 | 剛 push 完的幾秒內檢查清單也是空的，算通過會讓卡片短暫跳到 Ready to merge |
| 74 | 階段 1 用前景的監看模式跑完整個修復迴圈：`asv watch`，或 `start` / `message` 加 `--watch` | 現在就做常駐 daemon | 自動修復需要一個程序活過「等 CI、輪詢、派工、再跑一次」。daemon 與 API 是階段 2 的範圍（第 59 筆），前景程序足夠驗證 |
| 75 | `asv stop` 改送 SIGUSR1，只中止所有正在跑的 run，程序繼續監看；Ctrl-C 才中止並結束 | 沿用 SIGINT | 要能驗證「按 Stop 之後不會自動開新的 run」，程序就不能跟著結束。訊號帶不了任務編號，所以是中止全部 |
| 76 | `ci_status` 事件只在四個狀態欄位有變化時才寫 | 每次輪詢都寫 | 每 30 秒一筆會無限增長，而且沒有新資訊 |
| 77 | 使用者送訊息時把 `ci_fix_attempts` 歸零 | 永不歸零 | 規格說人介入且那次 run 正常結束後恢復自動修復，但次數已到 3 的話永遠恢復不了。花費與 token 上限仍然擋著 |
| 78 | 維持一條資料庫連線，所有寫入由 `db.py` 裡的一把鎖排隊 | 各模組各自的連線 | SQLite 本來就只允許一個寫入者；多條連線會遇到「database is locked」，測試裡撞過一次 |
| 79 | 抓 CI log 放在 `ci_failure` run 的準備階段，抓到後更新 `runs.input_text` | 由 Dispatcher 抓完再建立 run；log 另存、由 Runner 組合 | 抓 log 時 run 已存在，才能被 Stop、失敗時才能以 `error` 結案（規格的要求）。`input_text` 仍然是「實際送給 agent 的內容」 |
| 80 | 檢查結果的歸類放在 `github.py`，log 的清理與截取放在新模組 `ci_log.py` | 全部放進 `status.py` 或 `dispatcher.py` | 歸類要認得 `gh` 回傳的字串，屬於對外模組；`status.py` 只處理我們自己的狀態值 |
| 81 | 每個失敗的檢查保留 log 的尾段，合計上限 20,000 個字元（暫定） | 找關鍵字擷取、保留開頭 | 實測錯誤訊息在最後；找關鍵字要認得每種測試工具的輸出 |
| 82 | 取消一個 run 之前，先等負責它的工作真的開始執行 | 直接取消 | 工作還沒開始就被取消的話，結案的程式不會執行，run 永遠不結束。Dispatcher 剛建立 run 就被 Stop 或 PR 被合併時會遇到 |
| 83 | GitHub 回報的最新 commit 如果是這個任務更早 push 過的（出現在較早的 `pushed` 事件裡），Poller 當成過期資料丟棄 | 照單全收 | GitHub 的資料可能落後剛 push 的 commit。照單全收會把快取寫回舊 commit；人送訊息之後那個舊 commit 可能又符合自動修復條件，Dispatcher 會對它派工，白扣一次修復並以錯誤結束。別人 push 的 commit 不在 `pushed` 事件裡，照常接受 |
| 84 | 第 83 筆只在 GitHub 回報 PR 還開著時適用；回報已合併或關閉時照單全收 | 不分狀態一律丟棄 | 合併或關閉的 PR 最新 commit 不會再變。PR 在舊 commit 上被合併後我們又 push 了一次的話，GitHub 永遠回報舊 commit，一律丟棄會讓任務永遠停在 open、卡片不離開看板 |
| 85 | 監看中按 Ctrl-C 會取消進行中的 GitHub 查詢；派工不取消，改成每個任務派工前檢查一次 | 等整輪查完；連派工一起取消 | 一個 `gh` 指令最久等 120 秒，GitHub 出問題時要等很久才能退出。派工在「建立 run」與「開始執行」之間被取消的話，會留下沒有人負責的 run，所以只在任務之間停 |
| 86 | 啟動途中收到的訊號不丟掉：run 建立前收到 Ctrl-C 就不建立；`asv stop` 的請求留到 run 開始後才處理 | 一收到就處理 | 啟動途中（重啟復原、偵測 repo）還沒有 run 可以中止，請求會被白白用掉，之後 run 照樣開始而且停不下來 |
| 87 | `gh` 回傳的內容不如預期，或 `gh` 無法啟動，都由 `github.py` 轉成 `GitHubError` | 在 Poller 攔下所有例外 | 單一任務查詢失敗不該讓整個監看結束、連帶中斷所有 run。在認得 `gh` 的模組轉換，呼叫端只需要處理一種錯誤 |
| 88 | 已經要求過取消的 run 不再取消第二次，後來的人只等它結束 | 每次中止都再取消一次 | 第二次取消會打斷 agent 正在做的收拾（中斷連線、等子程序結束），程序可能留著。等待中止的人自己被取消時（Ctrl-C 打斷進行中的 `asv stop` 或 GitHub 查詢）就會有第二個人來中止 |
| 89 | 允許連網時 Codex 擋不住 `git push`，記成已知限制，不另外處理 | 用 Codex 時關掉連網；在使用者的 `~/.codex/rules/` 加禁止規則 | Codex 的非互動模式無法逐次攔截指令，`can_gate_tool_calls` 已如實標示為否。關掉連網會讓需要裝套件的專案無法測試；改使用者的 Codex 設定目錄太侵入，而且規則對包在 shell 裡的指令是否生效沒有實測。Codex 在 worktree 裡無法 commit，能推出去的只有 supervisor 已經 commit 的內容；階段 1 到 4 也只用在信任的 repo |
| 90 | Codex 的 `process_marker` 用「最後一則訊息」輸出檔的檔名，檔案放在 worktree 之外 | 用 session id；用工作目錄的路徑 | session id 要等 Codex 啟動後才知道，啟動前當掉的話找不到程序。輸出檔的路徑在首次執行與續接時都會出現在命令列上。放在 worktree 裡會被收尾時一起 commit |
| 91 | 給 Codex 的指示從 stdin 送入 | 放在命令列參數 | 指示可能很長（CI log），也可能以連字號開頭而被當成選項；放在命令列上還會出現在程序清單裡 |
| 92 | Codex 放在自己的 session 裡執行；中止時送 SIGINT，等不到再強制終止它與列出來的所有子孫程序 | 和 supervisor 同一個程序群組；對程序群組送訊號 | 在終端機按 Ctrl-C 時訊號會送給整個前景程序群組，Codex 直接收到會自己結束，run 會被記成出錯而不是中止。實測 Codex 把它啟動的指令放在各自的程序群組，對 Codex 的群組送訊號碰不到它們；SIGTERM 也不會讓子程序結束 |
| 93 | Codex 事件流裡沒有實際看過形狀的項目種類，內容原樣放進 `tool_call` 事件 | 逐一定義欄位 | 只實測過 agent 訊息、指令執行、檔案變更、MCP 工具呼叫、錯誤五種；憑文件寫欄位容易寫錯，原樣保留至少稽核時看得到 |
| 94 | 階段 1.5 的完成標準還有 4 項沒有實測，直接進階段 2 | 先補完再進下一階段 | 沒實測的是：整份階段 1 清單用 Codex 重跑、限制連網透過 adapter 驗證、做不到的能力的降級行為、token 上限。核心迴圈已經用兩種 agent 在真的 GitHub 上跑通，MVP 的目的是確認做得起來；這 4 項留在 `04-phase1-tasks.md` 沒勾，之後有需要再補。這推翻了 roadmap「沒達到完成標準就不進下一階段」在這一階段的適用 |
| 95 | API 的錯誤一律回 `{"error": {"code", "message"}}`；衝突類用 409，不存在用 404，請求不合法用 422 | 沿用框架預設的 `{"detail": ...}` | 前端要能分辨原因（`code`），也要能直接顯示給人看（`message`）。框架預設的驗證錯誤是一個清單，形狀和其他錯誤不同 |
| 96 | SSE 分成 `event`（事件列，有編號、可補送）與 `task`（卡片最新內容，不補送）兩種訊息 | 只推送事件列，由前端推導卡片 | 建立 run、封存等寫入沒有事件列，只靠事件推不出卡片的位置；欄位也不該在前端再推導一次。卡片內容只有「最新」有意義，重連後重抓一次即可 |
| 97 | 卡片的變化由「commit 之後比對每個任務的指紋」偵測，不在各個寫入的地方個別通知 | 在 Runner、Poller、API 每個會改資料的地方各自通知 | 寫事件與改狀態的地方有很多處（Runner、Poller、重啟復原、收尾、API），漏掉一處畫面就不會更新。所有寫入都經過同一種交易，在那裡通知一定不會漏。代價是每次 commit 多一次涵蓋所有任務的查詢，MVP 的任務數量下可以接受 |
| 98 | 要交給外部的讀取（API 回應、推送的事件）都先拿寫入鎖再讀 | 另開一條唯讀連線 | 所有模組共用一條連線（第 78 筆），同一條連線讀得到別人還沒 commit 的寫入，回應出去之後那筆交易若 rollback 就成了假資料。拿鎖讀取最簡單；讀取要排在寫入後面等，但每筆交易都很短 |
| 99 | 階段 1 的前景指令保留，daemon 用新的 `asv serve`；兩者共用組裝與「輪詢一輪再派工」的程式（`supervisor.py`） | 前景指令改成呼叫 API；移除前景指令 | 改成呼叫 API 要多做一個 client，MVP 用不到；現有的端到端測試也靠前景指令。共用同一份組裝，兩邊的行為才不會走樣 |
| 100 | Daemon 自己處理 SIGINT、SIGTERM、SIGUSR1，不讓 uvicorn 接管訊號 | 用 uvicorn 預設的訊號處理 | uvicorn 結束後會把收到的訊號重新送給自己，程序會在收拾 run 之前就被中斷；它也會等開著的 SSE 連線自己結束，而 SSE 不會結束。由 daemon 決定何時結束，SSE 連線每秒檢查一次是否正要關閉。SIGUSR1 不處理的話，`asv stop` 會直接殺掉 daemon 並留下 agent |
| 101 | 建立 run、中止、封存的 API 請求用 `asyncio.shield` 包住 | 不處理請求被取消的情況 | 請求在「建立 run」與「開始執行」之間被取消的話，會留下一個沒有人負責的未結束 run，那個任務之後建不了新的 run |
| 102 | 背景輪詢的一輪出錯時記錄下來，下一輪照常進行 | 讓 daemon 結束 | 這個工作無聲地停掉的話，所有任務的狀態都不再更新、也不再自動修復，而 API 看起來一切正常 |
| 103 | 加入專案時先確認路徑是 git repo，不是就回報錯誤 | 照單全收，等開任務時才失敗 | 從表單加入專案時，打錯路徑應該當場知道。CLI 的 `project add` 行為不變 |
| 104 | API 每個請求都檢查 `Host` 是本機的名稱、`Origin`（有的話）是本機上的網頁，不符就回 403 | 只靠綁 `127.0.0.1`；或加 token 登入 | Stop 與封存是沒有 body 的 POST，別的網頁不需要預檢就能送出；DNS rebinding 還能讓別的網域指到本機，連開任務也擋不住。檢查這兩個標頭就能擋掉，不需要登入。連接埠不限，因為開發時前端在另一個連接埠 |
| 105 | `POST /projects` 對已經加入過的 repo 回 409 `project_exists`，不改它的設定 | 沿用 CLI 的做法整筆覆寫；或只更新有帶的欄位 | 整筆覆寫時，沒帶的欄位會被預設值蓋掉（`require_review` 變回否、基底分支被重新偵測），卡片會無聲地從等核准變成可合併。要改設定先用 CLI 的 `project add` |
| 106 | 加入專案的路徑必須是 repo 工作目錄的最上層 | 只確認路徑在某個 git repo 裡（第 103 筆原本的做法） | 子目錄、`.git` 裡面、bare repo 都會通過原本的檢查，同一個 repo 可能被登記成兩個專案，或等到開任務才失敗 |
| 107 | Daemon 關閉時最多等未結束的連線 3 秒 | 等到所有連線自己結束（uvicorn 的預設） | 對方不再讀取的 SSE 連線不會自己結束，daemon 會卡在關閉流程、收拾不到還在跑的 run，agent 繼續花錢 |
| 108 | 推送變化時，要送的內容全部讀成功才把「已推送到哪一筆事件」往前推 | 邊讀邊推進 | 邊讀邊推進的話，讀到一半出錯，那一批事件就不會再推給線上的連線 |
| 109 | 前端只用 React、Vite、TypeScript，不裝路由、資料抓取、樣式的套件；測試用 vitest、`@testing-library/react`、jsdom | 裝 React Router、TanStack Query、Tailwind | 畫面只有看板與任務詳情兩個，用網址的 hash 切換；資料是「先抓一次，之後靠 SSE 更新」，不需要快取層；元件種類不多，一個手寫的 CSS 檔就夠 |
| 110 | 正式使用時由 daemon 提供前端 build 出來的檔案（`web/dist`，掛在 `/`）；開發時用 Vite 的 proxy 把 `/api` 轉給 daemon | 另外跑一個靜態檔案伺服器；或在 API 加 CORS 設定讓前端跨來源呼叫 | 只要跑一個程序、開一個網址；前端與 API 同來源，不需要 CORS。`web/dist` 不存在時 daemon 只提供 API |
| 111 | 所有 API 端點搬到 `/api` 底下 | 維持在根路徑，前端的檔案另外找一個前綴 | 前端的檔案要放在 `/`，兩邊的路徑才不會相撞；開發時的 proxy 也只要轉一個前綴 |
| 112 | 新增 `GET /api/agents`，列出 daemon 載入的 agent 種類（規格原本的十個端點之外） | 把 agent 清單寫死在前端 | 寫死的話之後加 agent 要改兩個地方，前端列出的也可能和 daemon 實際有的不一致 |
| 113 | 前端的 SSE 連線出錯時一律自己關掉、2 秒後重開，不依賴瀏覽器的自動重連；每次連上都重新抓看板，開著的詳情頁從最後一筆事件之後補抓 | 讓 `EventSource` 自己重連並用 `Last-Event-ID` 補送 | daemon 沒開時瀏覽器拿到的不是 200，`EventSource` 會直接放棄不再重試。自己重開的連線沒有 `Last-Event-ID`，所以改由前端用事件編號補抓；`task` 訊息本來就不補送，重抓看板是原本就要做的事 |
| 114 | MVP 不做合併按鈕，合併一律在 GitHub 上進行；要做的話排在階段 3 的 diff 檢視之後 | 在詳情頁加 Approve 與 Merge 按鈕 | 同步不需要按鈕：Poller 每一輪都會查 PR 狀態，在 GitHub 上合併或核准，卡片下一輪就會更新。看板沒有 diff 檢視，審查本來就要去 GitHub，在那裡按合併最順。PR 是用使用者自己的帳號開的，GitHub 不允許作者核准自己的 PR，所以 Approve 按鈕做不出來 |
| 115 | `0.1` 只打 git tag（`v0.1.0`），不建立 GitHub Release | 建立 Release 並附變更摘要 | repo 是 private、只有自己用，變更摘要沒有讀者。之後公開 repo 時再補 |
| 116 | 階段 2 做完後不調整階段 3 到 7 的順序 | 現在就回答 roadmap 檢查點的三個問題 | 那三個問題（最常卡在哪、治理與自製 agent 哪個先、要不要公開）要實際用過才答得出來。先用一陣子再回頭評估 |
| 117 | PR 還開著的任務可以封存，但介面上要先確認；封存不關 PR，也不提供取消封存 | 封存時順便關掉 PR；拒絕封存；加上取消封存 | 實際使用時誤按過一次：封存後任務回不去，PR 卻還開著。順便關 PR 會讓封存變成影響 GitHub 的動作，誤按的後果更大；取消封存要重建 worktree，改動最大。確認框只改前端，足以擋住誤按 |
| 118 | Poller 繼續查已封存但 PR 還開著的任務；Archive 區的標籤優先顯示 PR 的結果（`Merged` / `Closed`） | 已封存就不再查，標籤一律 `Archived` | 不查的話，資料庫會永遠記著 PR 開著，之後合併了也不知道。PR 一結束就不再被查，不會越積越多。已封存的任務仍然不自動修復、不能送訊息，那兩處各自有檢查 |
| 119 | Review 回饋的觸發條件是「PR 上有新的留言」（一般留言、逐行留言、review 的總評），不是 GitHub 的 Request changes | 只有正式的 Request changes 才餵回 agent | PR 是用使用者自己的帳號開的，GitHub 不允許作者對自己的 PR 要求修改，一個人使用時 `review_state` 永遠不會是 `changes_requested`，照字面做根本觸發不了。roadmap 階段 3 的完成標準跟著改成「一次留言要求修改」 |
| 120 | 階段 3 照 roadmap 原訂的四項進行，順序是留言、merge conflict、通知、diff 檢視；四個任務連著做，不等前一個合併 | 先用一陣子再決定階段 3 的範圍（第 116 筆）；每個任務合併後才開始下一個 | 試用後沒有發現需要改變順序的痛點。前兩項是核心迴圈的延伸、和 CI 自動修復同構，先做；後兩項是體驗。連著做時各任務的設計決定先由 Claude Code 決定並記在這裡，PR 依序疊在前一個之上 |
| 121 | 留言的完整內容用 REST API 查（三次呼叫），並用 `gh pr view` 順便帶回的編號判斷有沒有新的，沒有就不多查 | 只用 `gh pr view --json comments,reviews`；每一輪都查三次 | 實測 `gh pr view` 看不出作者是不是機器人，也沒有逐行留言。每一輪每個任務多查三次太浪費，絕大多數時候沒有新留言 |
| 122 | 每一則留言寫成一筆 `review_comment` 事件；「處理到哪一則」記的是事件編號（`last_handled_feedback_event_id`） | 記 GitHub 的留言編號或留言時間；另開一張留言表 | 事件編號是自己發的、單調遞增，不會有時間相同或編號空間不同的問題；留言同時成了稽核紀錄，Log 與 Events 分頁直接看得到。三種留言的 GitHub 編號格式不同，時間的精度只到秒 |
| 123 | 連續的留言用「輪詢週期」合併：這一輪才看到新留言的任務下一輪才派工 | 用時間判斷（最後一則留言之後過了 N 秒） | 用時間判斷的話，條件會在沒有任何寫入的情況下自己變成立，看板不會收到更新；而且 `status.py` 的函式要多吃一個「現在時間」。用輪詢週期只要 Poller 回報這一輪哪些任務有新留言 |
| 124 | 留言的自動處理另外有 5 次的上限（`feedback_attempts`），留言不會讓它或 `ci_fix_attempts` 歸零，只有從看板或 CLI 送訊息才會 | 只靠花費與 token 上限；把留言當成人已經介入而歸零 | 留言的人、PR 作者、agent 能用的 `gh` 身分是同一個帳號，分不出留言是不是 agent 自己留的（Codex 在允許連網時擋不住 `gh`，第 89 筆）。把留言當成人介入的話，agent 留言給自己就能無限重來。設計規則第 4 條要求不靠預算的上限 |
| 125 | 處理過留言之後，`changes_requested` 不再把卡片留在 Needs you，也不再擋住 CI 自動修復 | 維持原本的規則：只要 `review_state` 是 `changes_requested` 就進 Needs you | GitHub 在 reviewer 重新審查之前會一直回報要求修改。照原本的規則，agent 改完 push 之後卡片仍然進 Needs you、新 commit 的 CI 失敗也不修，階段 3 的完成標準達不到。代價是判斷比較粗：只看「這個任務有沒有處理過留言」，沒有對到是哪一次 review |
| 126 | 核准的 review 不餵回 agent；機器人的留言不餵回；兩者都照樣記成事件並標上原因 | 全部餵回；略過的留言不記錄 | 核准時的總評通常是「LGTM」，餵回去只會浪費一個 run；機器人（覆蓋率、部署預覽）每次 push 都留言，餵回去會形成迴圈。照樣記錄是為了稽核，也讓 Poller 知道這則已經看過、不用再查 |
| 127 | 資料表加欄位時，啟動時用 `PRAGMA table_info` 檢查，缺的用 `ALTER TABLE ADD COLUMN` 補上 | 引入 migration 工具；要求使用者刪掉資料庫重來 | 目前只需要「加欄位」這一種變更，一個常數清單加幾行程式就夠。要改欄位型別或搬資料時再考慮版本號 |
| 128 | 解衝突用 merge，由 supervisor 開始合併、agent 只改檔案、收尾時 supervisor commit | 用 rebase；交給 agent 自己執行 `git merge` | Codex 在 worktree 裡不能執行 git 的寫入指令，只能改檔案。rebase 要 force push，會改寫已經 push 出去的 commit，reviewer 看過的東西會對不上。實測兩種 agent 都能這樣解掉 |
| 129 | 解衝突的次數和 CI 自動修復共用 `ci_fix_attempts`（合計 3 次），「已處理的 commit」則分開記 | 各自一個次數上限；共用同一個「已處理」欄位 | 兩者都是「supervisor 自己決定再跑一次」，合計 3 次比較好理解，卡片上的 `fixes n/3` 也不用多一個數字。「已處理」不能共用：同一個 commit 可能既有衝突又有 CI 失敗，共用的話處理了一個就會跳過另一個 |
| 130 | 還不知道有沒有衝突（`merge_state` 是 `unknown`）時卡片不進 Ready to merge；同一個 commit 上已知的答案不會被 `unknown` 蓋掉 | `unknown` 當成沒有衝突 | 實測有衝突時舊的 CI 結果仍然是通過，當成沒有衝突的話卡片會顯示可以合併。GitHub 每次重新計算都會先回 `unknown`，照單全收的話這個值會來回跳、每次都寫事件並推送卡片 |
| 131 | 收尾時只要 worktree 停在合併到一半的狀態，不論 run 的原因都檢查衝突標記；封存時放棄解到一半的合併 | 只在 `merge_conflict` run 檢查；封存時照樣 commit | 解衝突的 run 被中止後，下一個 run 的收尾會把整個工作目錄 commit 並 push，標記就發布出去了。封存時 commit 則是把標記存進 branch |
| 132 | 同一時間只進行一個 `git fetch` | 不處理；失敗時重試 | 實測同一個專案同時開兩個任務，兩個 fetch 互搶同一個遠端分支的鎖，其中一個任務直接以錯誤結束。fetch 很短，排隊的代價可以忽略 |
| 133 | 讀任務時略過資料庫裡不認得的欄位 | 維持原樣：欄位對不上就失敗 | 資料庫被新版補過欄位之後，切回舊版就整個讀不了。開發時在不同的 branch 之間切換很容易遇到 |
| 134 | 通知由 daemon 發 macOS 的系統通知（`osascript`） | 瀏覽器的 Notification API；兩者都做；裝通知用的套件 | 通知的用意是不用盯著看板，所以看板分頁沒開時也要收得到，瀏覽器通知做不到。`osascript` 是系統內建的，不用裝東西。代價是只支援 macOS、點通知不會開啟看板；其他平台等有人需要再加 |
| 135 | 「卡片剛進 Needs you」在推送卡片的地方判斷（比對每張卡片上一次在哪一欄），不在各個會改狀態的地方個別發通知 | 在 Runner 結案、Poller 寫入等地方各自發 | 欄位是推導出來的，會讓卡片進 Needs you 的寫入有很多種（run 結束、CI 失敗且不能再修、留言處理不了、衝突解不了）。在推送的地方判斷不會漏，理由和第 97 筆相同 |
| 136 | Diff 從本機的 git 取得，在專案的 repo 裡用三個點的寫法（`origin/<基底>...<branch>`）查 | 用 `gh pr diff` 向 GitHub 要；在任務的 worktree 裡查 | 本機查不用等網路、不受 GitHub 的速率限制，還沒開 PR 的任務也看得到。worktree 封存後就不在了，但 branch 留在專案的 repo 裡。三個點的寫法以分岔點為準，結果和 PR 的 Files changed 相同（實測一致） |
| 137 | Diff 在前端自己拆成檔案與行來顯示，不裝套件；不做並排、語法上色、逐行留言 | 裝 diff 檢視的套件 | 目的是不用切到 GitHub 就能判斷 agent 改了什麼，逐行上色的統一格式就夠。要逐行留言時仍然去 GitHub，留言會自動餵回 agent（第 119 筆） |
| 138 | `02-mvp-spec.md` 不改名也不拆分，在開頭註明它已經涵蓋到階段 3 | 改名成 `02-spec.md`；每個階段拆一份 | 其他文件、程式註解、決策紀錄裡有很多地方用這個檔名指向它，改名要全部跟著改，而且舊的 PR 與 commit 訊息裡的連結會失效。拆分則要到處跳著看。等內容多到真的難讀再處理 |
| 139 | `0.2` 的發版方式比照 `0.1`：只打 git tag（`v0.2.0`），不建立 GitHub Release | 建立 Release 並附變更摘要 | 理由和第 115 筆相同，repo 仍然是 private、只有自己用 |
| 140 | 開源版本裡，Claude 的登入預設引導使用者設定 `ANTHROPIC_API_KEY`；沿用本機訂閱登入的做法保留、不擋，偵測到時顯示條文的說明。工具本身不處理任何憑證 | 只允許 API key；維持現狀且不提條文；等向 Anthropic 問到結果再決定 | Agent SDK 的文件寫明第三方產品不得提供 claude.ai 登入或其用量額度、要改用 API key，但沒有講「沿用使用者自己在本機登入好的狀態」算不算。預設走條文明確允許的路，同時不弄壞現有的使用方式，並把條文攤開讓使用者自己判斷。調查結果見 `09-open-source-plan.md` 主題 1 |
| 141 | 開源的第一版支援 Claude Code 與 Codex 兩種 agent，Gemini 不進第一版 | 第一版就加 Gemini | 文件寫明個人方案已在 2026-06-18 移到 Antigravity CLI，Gemini CLI 只剩企業方案與既有的付費金鑰，要支援得從頭調查一個新工具。它的條款也明文禁止第三方軟體存取背後的服務，是三家裡最嚴的 |
| 142 | 開源後的定位是先做「讀得懂、可以自己接 agent」（乙），再補功能的廣度（丙）。推翻第 17 筆「主要目的是學習與自己使用」 | 主打可稽核與硬上限（甲）；直接在功能上追趕 | 可行性已經確認，方向改成開源給別人用。功能的廣度目前落後同類工具，直接追趕會一直是比較晚、比較少的那一個；先讓別人看得懂、接得上，之後補功能才有人能幫忙。架構本來就是這樣設計的（adapter 介面、HTTP API、公開的決策紀錄），所以乙的成本主要是整理。細節見 `09-open-source-plan.md` 主題 2 |
| 143 | 對外的東西全部用英文（README、使用與開發文件、介面文字、程式裡的註解與 docstring）；`docs/` 下現有的設計文件維持中文 | 只翻對外的文件、註解維持中文；全部維持中文 | 定位是讓別人讀得懂、可以拿來改（第 142 筆），註解讀不懂就和定位衝突。設計文件是歷史紀錄，翻譯的成本高、價值低，之後也還要繼續用中文寫 |
| 144 | 支援 macOS 與 Linux，不支援 Windows | 只支援 macOS；連 Windows 一起支援 | CI 跑在 Linux 上，測試本來就得在那裡過；開源專案的使用者有很大一部分在 Linux。Windows 要重寫訊號、程序群組與檔案鎖，工作量大，先寫明不支援、可以用 WSL |
| 145 | 公開的第一版包含八項：repo 的 CI、英文化、Linux 支援、安裝、agent 設定頁、對外的文件、修掉會卡住的五項、adapter 開發指南與範例。直接打 endpoint 的 agent 不進第一版 | 連 endpoint agent 一起做完；只做前六項 | 目標是陌生人能裝起來、看得懂、接上自己的 agent（第 142 筆）。會卡住的問題陌生人遇到會直接放棄；adapter 指南是定位的核心。endpoint agent 是最大、風險最高的一項，會把公開的時間拖很久，留到公開後當第一個大功能 |
| 146 | 做完第一版的八項才把 repo 設成公開，那一版叫 `0.3.0`；HTTP API 與 adapter 介面暫不承諾穩定 | 現在就公開、邊做邊開發；叫 `1.0` | 現在 README 只有兩行、註解是中文、名稱還會改，早來的人會留下不好的印象，而第一印象只有一次。`0.x` 符合介面還會變的實際狀況 |
| 147 | 專案與 repo 維持叫 `agent-supervisor`，PyPI 上的套件叫 `ai-agent-supervisor`；import 名稱維持 `agent_supervisor`；指令從 `asv` 改掉，暫定 `agsv` | 整個專案改名（查了約一百二十個候選，例如 `site-supervisor`、`pr-supervisor`、`agentherd`）；連 import 名稱一起改 | `agent-supervisor` 在 PyPI 上已經被別人註冊，但 supervisor 仍然是最貼切的字，只在套件名前加 `ai-` 就能註冊，repo 與所有文件都不用改。import 名稱會和那個套件相同，但這個工具裝在自己的環境裡，實際撞到的機會很低，而改它要動到每一個檔案。指令不一樣：不管怎麼裝都在同一個 `PATH` 上，`asv` 會和 Airspeed Velocity 互相蓋掉，所以要換 |
| 148 | 不發布到 PyPI，從 GitHub 安裝（`uv tool install git+…` 或 GitHub Release 上附的套件檔）；前端由 CI build 好打包進去。推翻第 147 筆裡「PyPI 上的套件叫 `ai-agent-supervisor`」的部分，其餘不變 | 用 `ai-agent-supervisor` 發布到 PyPI | 不上 PyPI 就不需要另取套件名，專案、repo、import 名稱都不用動，也少一條要維護的發布流程。定位是讓人讀得懂、拿去改，這種使用者本來就會 clone 或 fork。之後要上 PyPI 隨時可以加 |
| 149 | 重排階段 4 之後的 roadmap：4 開源準備、5 直接打 endpoint 的 agent、6 補功能的廣度、7 自動派工、8 治理、9 桌面版 | 維持原本的順序（4 自動派工、5 治理、6 自製 agent、7 產品化） | 方向改成開源（第 142 筆）。讓別人裝得起來、看得懂、接得上要先做；endpoint agent 是 adapter 最完整的示範，所以提前並縮小；自動派工需要先有同時執行數的上限，而且是最難的一段，等有了使用者再做。治理不是主打，往後。推翻第 116 筆「暫不調整階段順序」 |
| 150 | 階段 4 的任務一次做一個，合併之後才開始下一個 | 像階段 3 那樣連著做、PR 疊在一起（第 120 筆） | 這個階段有幾個任務的變更很大，英文化會動到幾乎每一個檔案，疊在一起的話前面的改動會讓後面全部要重做 |
| 151 | 這個 repo 的 CI 用 GitHub Actions，後端與前端在 macOS 與 Linux 上都跑；Linux 那一格先設 `continue-on-error`，任務 12 修好後改成必須通過 | 只跑 macOS，任務 12 再加 Linux；Linux 直接設成必須通過 | 先讓 Linux 跑起來，才拿得到「哪些測試在 Linux 上失敗」的清單交給任務 12；設成必須通過的話，這個 PR 在修好之前合併不了。允許失敗時結果仍然看得到，只是不擋合併 |
| 152 | Linux 上的通知用 `notify-send`，daemon 啟動時找不到這個指令就不發、只記一行 log；CI 的 Linux 改成必須通過，推翻第 151 筆裡「Linux 允許失敗」的部分 | Linux 上先不發通知；用 D-Bus 直接發（要裝套件） | `notify-send` 是大部分 Linux 桌面都有的指令，不用裝東西，做法和 macOS 的 `osascript` 一樣是呼叫外部指令。伺服器與 WSL 通常沒有，所以先確認再啟用，不讓每一次發通知都失敗。沒有 Linux 的機器，通知會不會真的跳出來只靠參數的測試確認 |
| 153 | 重啟後確認不了遺留程序已停止的 run，用 Stop 結案：再停一次遺留程序，確認停了才標成 `interrupted`；停不掉就回報程序編號，由人終止後再按一次 | 加一個「強制結案」的操作，不管程序直接結案；新增一個專用的按鈕 | 程序還活著時結案，新的 run 會和它同時改同一個 worktree，這正是重啟復原要避免的事。停不掉的情況很少見（例如程序屬於別的使用者），由人處理一次就好。沿用 Stop 不用新的介面：卡片本來就顯示 Working、Stop 本來就能按 |
| 154 | 建 worktree 或封存做到一半中斷時，下一次接著完成：建 worktree 時沿用已經存在的 branch、重建已登記的 worktree；封存時目錄已經不在就當作已刪除 | 中斷後回報錯誤，要人清理；啟動時掃描並清掉殘留 | 任務還沒記下 worktree 就代表 agent 沒在裡面執行過，重建不會丟掉成果；branch 名稱帶著任務編號，已經存在的一定是同一個任務的。在下一次操作時處理，不必在啟動時多一個掃描步驟 |
| 155 | PR 關閉後重新開啟：Poller 每 10 輪查一次已關閉、未封存、最近 14 天內有更新的任務；對這種任務送訊息時先即時查一次 | 每輪都查所有已關閉的 PR；完全不查，要人在 GitHub 重新開啟後另外操作；提供一個「重新整理」按鈕 | 重新開啟很少見，每輪都查會讓 `gh` 的呼叫隨著關閉的任務一直增加。重新開啟之後最常做的事是送訊息，所以在送訊息時即時查，不必等下一次檢查；其他情況最多晚 5 分鐘發現。14 天之後還重新開啟的，開新任務即可。合併的 PR 不能重新開啟，已封存的任務不能再執行，都不查 |
| 156 | agent 改寫了已經 push 的 commit 時，遠端最新的 commit 是 supervisor 上次 push 的就用 `--force-with-lease` 覆蓋，並在 `pushed` 事件記下；遠端有別人的 commit 就不覆蓋，run 以錯誤結束 | 禁止 agent 改寫歷史；只偵測、不 push，由人處理 | 禁止做不到：Codex 無法逐次攔截指令。只偵測的話每次遇到都卡住。遠端仍停在上次 push 的 commit，就代表沒有別人的成果會被蓋掉；lease 讓 fetch 與 push 之間才出現的 commit 也不會被蓋掉。代價是 PR 上針對舊 commit 的 review 留言變成過時 |
| 157 | 任務的花費與 token 上限從最近一次人介入（開任務或送訊息）起累計，送訊息不再因為預算被拒絕；卡片上的花費仍然是總和 | 拒絕訊息，要調高設定檔裡的上限才能繼續；手動訊息不受上限限制，但自動修復繼續被擋 | 和送訊息時修復次數歸零的規則一致：人已經介入，就再給一份額度。改設定檔會影響所有任務。只放行手動訊息的話，之後每次 CI 失敗都要人送訊息。代價是一個任務的總花費不再有硬上限，但每多一份都要人送一次訊息 |
| 158 | Agent 與 gh 能不能用：daemon 啟動時檢查一次並寫進 log，之後 API 回傳記下的結果，設定頁可以要求重新檢查 | 每次請求都檢查；只在啟動時檢查 | gh 的檢查每次都要連到 GitHub，開任務的表單每開一次就要多等。使用者在 terminal 修好之後按一次重新檢查即可；只在啟動時檢查的話要重啟 daemon |
| 159 | 沒有任何 agent 能用時 daemon 照常啟動，log 寫警告並指向設定頁 | 拒絕啟動 | 使用者要看設定頁才知道缺什麼、要執行什麼；拒絕啟動就連設定頁都看不到 |
| 160 | 開任務的 API 不檢查 agent 能不能用，只由表單過濾 | API 依記下的結果拒絕 | 記下的結果可能已經過時，例如使用者剛在 terminal 登入還沒重新檢查。真的不能用時 run 一開始就會以錯誤結束，原因寫在事件裡 |
| 161 | 「已登入」只表示有設定憑證，不驗證憑證有效；Claude Code 檢查的是 SDK 實際會執行的 CLI（SDK 自帶的那一個） | 打一次 API 驗證；檢查 PATH 上的 `claude` | 驗證就得用到憑證、可能花到用量，違反「工具不碰憑證、檢查不花用量」。SDK 優先用自帶的 CLI，PATH 上的版本與登入狀態可能和它不同 |
| 162 | 指令名稱定為 `agsv`，不保留 `asv` 別名；branch 前綴 `asv/task-` 與程序標記等內部識別字不改 | 維持 `asv`；保留 `asv` 當別名 | `asv` 和 Airspeed Velocity 的指令相同，兩個都裝時後裝的蓋掉先裝的（第 147 筆）；留著別名衝突就還在。內部識別字不是指令，改了會讓已經存在的 branch 與舊 run 的程序標記對不上 |
| 163 | 前端 build 到套件目錄 `src/agent_supervisor/web_dist`（git 不追蹤），由打 tag 時的 CI 打包進套件檔、附在 GitHub Release；主要的安裝方式是 Release 的套件檔。`uv tool install git+…` 照樣能裝，但沒有看板，daemon 的 log 與 `/` 寫明怎麼取得 | 把 build 好的前端 commit 進 repo；換成 hatchling 加 build hook 在安裝時執行 npm | 實測 uv_build 會把 git 忽略的檔案一起打包，所以不需要 commit 產物；但它不會執行 npm，從 git 安裝時不管有沒有 Node.js 都沒有前端。commit 產物會讓每個改前端的 PR 都帶著含 hash 的檔名、容易衝突；安裝時跑 npm 要使用者有 Node.js 且要下載 node_modules。要追 main 的人通常本來就會 clone。開發時與安裝後都從同一個位置找前端，不再從原始碼的路徑往上找 |
| 164 | Python 的下限維持 3.13 | 降到 3.11（實測 3.11、3.12 都能通過全部測試；依賴裡 FastAPI 要求 ≥3.11） | 文件寫的安裝方式都用 uv，uv 會自己下載需要的 Python，降低下限對使用者幾乎沒有好處；降了就得在 CI 多跑舊版本，也不能再用新的語法。要支援用 pip 安裝的人時再降 |
| 165 | 外部的 adapter 用 Python 的 entry point（`agent_supervisor.adapters`）註冊，裝了就啟用；內建的兩個也改用同樣的方式註冊。載入失敗寫 log 後跳過，名稱重複時內建的優先 | 在設定檔寫 `module:Class`；只有外部的用 entry point、內建的維持寫死 | entry point 是 Python 外掛的標準做法，使用者本來就得把套件裝進同一個環境，裝進去就能找到，不必再多一份設定。內建的走同一條路，外部 adapter 就沒有比內建的少什麼，也證明這條路是通的。一個壞掉的外掛不該讓整個 daemon 起不來 |
| 166 | 範例 adapter 放在 `examples/example-adapter/`，是一個獨立的套件、預設不載入，內容是一支假的 agent CLI 加上包裝它的 adapter | 放進主套件並預設載入；寫成不啟動子程序的純 Python adapter | 用和第三方完全相同的方式載入，本身就示範了載入的方法。真實的 agent 幾乎都是 CLI，最容易寫錯的是程序的啟動、process marker 與中止，純 Python 的範例示範不到。預設載入會讓每個使用者的表單裡多一個沒有用的 agent。它不宣告依賴 agent-supervisor：PyPI 上同名的是另一個套件 |
| 167 | 對外的英文文件放在 `docs/guide/`（adapter 指南、HTTP API），和中文的設計文件分開；HTTP API 的說明用手寫，`/api/docs` 保留當試打的工具。0.x 期間 adapter 介面、HTTP API、設定檔與資料庫 schema 都不承諾穩定，寫在 README 與兩份指南開頭 | 直接用 FastAPI 產生的文件；把每個端點改成 Pydantic 回應模型，讓產生的文件完整 | 實測產生的文件只有請求的 body 是對的：回應都是「任意物件」、沒有錯誤的形狀、SSE 被寫成 JSON。改成回應模型要動每個端點，範圍太大。分開放讓讀者一眼看出哪些是寫給使用者的 |
| 168 | 每一項檢查（adapter 的 `check()` 與 gh）整體限時 30 秒，逾時或拋出例外就把那一項當成不能用、traceback 寫進 log，daemon 照常啟動 | 只在指南裡要求 `check()` 不能拋例外、要快 | adapter 可能來自別的套件（第 165 筆），不能假設它守規矩；原本一個 `check()` 出錯就讓 daemon 起不來、卡住就讓 daemon 卡在啟動，和「壞掉的 adapter 寫 log 後跳過」不一致。`detail` 只寫例外的型別，因為訊息可能含有工具的原始輸出 |
| 169 | 任務 18 的對外文件：README 重寫，另加 `docs/guide/usage.md`（看板、設定檔、上限）與 `docs/guide/trust-model.md`（信任模型與已知限制）；`docs/README.md` 用英文說明中文的設計文件；各階段的任務單留在 repo 裡，說明它們是交給 AI 的工作指示；資安問題只收 GitHub 的 private vulnerability reporting；commit 作者欄位的 email 接受公開，不改寫 git 歷史 | 刪掉任務單（歷史裡仍看得到）；SECURITY.md 留 email；用 `git filter-repo` 換掉 email（所有 commit 的 hash 與已合併的 PR、tag 都會對不上） | 定位是「設計決策全部公開」，任務單本身就是開發紀錄；回報管道不需要公開個人資料；改寫歷史的代價大於 email 公開的風險 |
| 170 | 公開前的檢查（任務 18 PR B）：移除 `docs/assets/ui-reference.png`（Agent Orchestrator 的看板截圖），`05-ui-reference.md` 改放對方 repo 的連結；刪掉 GitHub 上已合併 PR 的遠端 branch；階段 1 沒勾的驗證項目在文件裡說明，不逐項重跑 | 保留截圖（已註明來源）；保留舊 branch；公開前重跑階段 1 的驗證清單 | 不散布別人產品的畫面；舊 branch 的內容都已在 `main`，留著只增加雜訊；階段 1 的功能之後一直在用、有自動測試，重跑的成本高於價值 |
| 171 | PR 上的留言只有作者的 `author_association` 是 `OWNER`、`MEMBER`、`COLLABORATOR` 才餵回 agent；其他照樣記成 `review_comment` 事件，標上 `untrusted_author`；欄位缺少時當成 `NONE` | 不分作者都餵回；逐一向 GitHub 查留言者有沒有寫入權限；讓每個專案自己設定允許的作者 | repo 公開後任何人都能留言，等於能對用使用者身分執行的 agent 下指令。這三種關係不用多打 API，三種留言的 REST 回應都有；組織成員不一定有寫入權限，在信任模型裡寫明。逐一查權限每則留言多一次 API 呼叫，專案設定留到治理（階段 8） |
| 172 | Release 的說明 = `.github/release-notes/<tag>.md` 的手寫摘要（有才放）+ GitHub 自動產生的 PR 清單，清單從上一個正式版本的 tag 算起 | 只用自動產生的清單；手寫 CHANGELOG.md | `v0.3.0rc1` 的自動說明把 #1 到 #33 全部列進去（之前沒有 Release，起點變成最早的 commit）；不相容的改動（指令改名、留言作者的限制）要有人寫出來，清單看不出來。一個人維護，先不另外維護 CHANGELOG |
| 173 | 每個任務的 Terminal 與 Chat 選「兩種都要，給人用的為主」，分兩次做：階段 5 先做 Chat（現有的 SDK / `codex exec` session，改成對話的樣子）與開在 worktree 的 shell；shell 永遠不控制 agent，WebSocket 沿用 `api/guard.py` 檢查 `Origin` 與 `Host`。在 agent 本身的 TUI 裡操作的「接手模式」等 Chat 用過再決定，列在階段 8 | 只做 shell + Chat；只做 agent 的 TUI（Agent Orchestrator 的預設）；兩種一次做完 | 調查 Agent Orchestrator 的原始碼：它的 TUI 模式要模擬按鍵、解析畫面才能送訊息，花費要事後解析 transcript，執行中擋不了上限。我們的差別正是硬上限與稽核，TUI 模式會在那段期間放掉它們。Shell 與 Chat 先把 PTY、WebSocket、xterm.js 做好，接手模式之後可以沿用。規劃見 `11-next-plan.md` 主題 1 |
| 174 | `0.3` 之後的順序：5 新介面（`0.4`）、6 主 agent 派工（`0.5`）、7 桌面版（`0.6`）、8 補功能的廣度、9 直接打 endpoint 的 agent、10 治理；`1.0` 不再綁在桌面版。原本的階段 6 拆開，同時執行數上限併進新的階段 6，其餘移到 8；原本階段 7 的 issue 觸發與 webhook 移到 8。推翻第 149 筆的順序 | 維持第 149 筆（先做 endpoint agent）；跳過 endpoint agent；桌面版和功能同時做 | `0.3` 當天才公開，還不知道有沒有人需要 adapter 的示範；介面、Chat、Shell、派工是自己使用時就會碰到的缺口。UI 改版先把 Chat、Shell、主 agent 的位置留好，免得改完再重排；主 agent 需要先有同時執行數上限（第 149 筆的理由不變）；桌面版只是外殼，功能定了再包。第 150 筆「一次做一個」不變 |
| 175 | 前端加 Tailwind（只在建置時用），階段 5 加 xterm.js；仍然不裝路由與資料抓取的套件，元件庫要用時再提出。推翻第 109 筆中「不裝樣式套件」的部分 | 維持手寫 CSS 只加 design tokens；連元件庫（Radix、shadcn/ui）一起加 | 第 109 筆是為了「介面只求可用」定的，現在要認真改版，手寫 CSS 會拖慢速度；Tailwind 不增加執行時的依賴。畫面仍是單頁、資料仍靠 SSE，路由與資料抓取的理由不變 |
| 176 | UI 改版用 agsv 開 Codex 的任務來做：先由 Claude 開 PR 裝好 Tailwind、寫 UI 需求文件並經作者確認；第一張任務只改外觀（design tokens、看板、任務詳情頁），不動資料流與 API；作者看畫面後在 PR 留言，由 agsv 餵回 Codex；Claude 做 code review | 作者直接在 Codex 裡做；先做不接 API 的靜態原型 | 順便在真的 repo 上驗證留言回饋的迴圈。先確認視覺再補其他畫面，有靜態原型的好處又不多一輪。Codex 在 agsv 的 sandbox 裡可能不能連網，所以套件先裝好 |
| 177 | 主 agent 的方向：每個專案一個，拆完要人確認才派工，拆出來的任務走現有流程（各自的 worktree、上限、事件紀錄）；開任務的方式在階段 6 的任務單裡比較。桌面殼用 Tauri 還是 Electron、要不要申請 Apple Developer 帳號，在階段 7 決定 | 現在就定主 agent 的機制與桌面殼 | Agent Orchestrator 的主 agent 派工前不需要人確認，也沒找到同時執行數上限；先確認再派工是我們的差別，也是第 14 筆「最難的部分先做保守版」的延續。機制與桌面殼要到該階段才有足夠的資訊比較 |
| 178 | 訊息框與開任務的描述欄用 `Cmd+Enter` 或 `Ctrl+Enter` 送出（兩者在所有平台都有效，只有提示文字依平台不同），只按 Enter 換行；輸入法選字中不送出；送出按鈕不能按時快捷鍵也無效（#35） | 只按 Enter 送出；依平台只接受其中一種 | Enter 送出會讓多行的任務描述很難寫；兩種都接受就不需要判斷平台。注音、拼音選字時的 Enter 不能當成送出。讓按鈕的狀態當唯一的規則，快捷鍵不會繞過它 |
| 179 | 文件分成 `design/`（現在的樣子：vision、roadmap、規格、架構圖、現行決定摘要、兩份 agent 的調查筆記）、`history/`（決策紀錄、規劃的過程）、`guide/`（對外的英文文件，不變）；新增 `design/decisions.md` 依主題整理仍然有效的決定；刪掉各階段的任務單與 `05-ui-reference.md`，之後的任務單在該階段做完後刪掉；`02-mvp-spec.md` 改名為 `spec.md`。推翻第 169 筆「任務單留在 repo」與第 138 筆「規格不改名」 | 只加現行決定摘要；搬到 `history/tasks/` 保留；在決策紀錄加「狀態」欄標出被推翻的 | 178 筆決定只增不改，被推翻的仍原樣留著，要讀到後面才知道已失效；現在的樣子和怎麼走過來的混在同一層，讀者很難找到入口。摘要只列有效的決定，就不必修改舊紀錄。任務單約 800 行，驗證框大多沒勾、不代表當時驗證過什麼，留著容易誤導；原文在 tag `v0.3.0`。第 138 筆擔心改名讓舊連結失效，但這次所有檔案都要搬，一起改名的額外成本很小 |
| 180 | 階段 5 的任務順序：Tailwind、UI 需求文件（含任務詳情頁的 HTML 草稿）、Chat、Codex 的外觀改版（先看板與詳情頁，再其他畫面）、Shell、驗收發版。Chat 排在外觀改版之前，調整第 174 筆「UI 改版在 Chat 之前」的順序；任務詳情頁要標出每一則內容的來源（你、reviewer、自動、agent、系統）與所屬的 run | 照第 174 筆先外觀改版再做 Chat；Chat 與外觀改版合成一個任務 | Chat 會把 Log 分頁換成對話的時間軸，先改外觀的話 Codex 會美化一個馬上要被換掉的 Log。第 174 筆要的「先定資訊架構」由 UI 需求文件達成，不需要外觀先做。合成一個任務的話 Codex 要同時改結構與外觀，code review 時很難確認資料流沒被動到。訊息來源的資料已經在 `runs.trigger`、`runs.input_text` 與事件裡，不需要改後端 |
| 181 | Tailwind 4.3 用 `@tailwindcss/vite` 接上，裝成 devDependencies；任務 19 不載入 Preflight（只匯入 theme 與 utilities），掃描的根目錄明確設為 `web/`；任務 22 改外觀時再開啟 Preflight。原本的 `.filter` class 改名為 `.events-filter` | 直接 `@import "tailwindcss"`（含 Preflight）；用 `prefix()` 讓 Tailwind 的 class 都加前綴 | Preflight 會把所有元素的 margin、padding 歸零、標題與清單的樣式重設，現有的手寫 CSS 沒有全部自己設，畫面會跑掉；任務 19 要求畫面完全不變（實測每個畫面每個元素的計算後樣式都相同）。加前綴可以避開名稱的衝突，但之後每個 class 都要帶前綴；實際撞到的只有 `.filter`，改名就好。已知的影響：手寫 CSS 不在 layer 裡，會蓋過 Tailwind 的 class，舊 CSS 拿掉之前兩者衝突時 Tailwind 會輸；Lightning CSS 把 `color-mix()` 改寫成先給純色、再用 `@supports` 覆蓋，支援 `color-mix` 的瀏覽器上結果相同 |
| 182 | 新介面以 `docs/design/ui.md` 與 `ui-mockup.html` 為準。任務詳情頁用分割版：左邊固定是 Chat，右邊的面板放 Diff、Shell、Events、Runs，窄視窗（小於 1100px）退回分頁版；這次就做淺色主題，跟著系統的 `prefers-color-scheme` 切換，不做手動切換；卡片新增 `feedback_attempts`、`max_feedback_attempts` 兩個欄位（任務 21） | 分頁版；淺色主題留到之後；手動切換主題 | 看 agent 的對話時常常要同時看 diff 或在 shell 裡確認，分頁版要一直切換。token 從一開始就有兩套，淺色主題的成本只是多一組數值；之後再補要逐一改寫死的顏色。手動切換多一個要記住的設定，跟著系統已經足夠。頁首要顯示留言處理的次數，資料庫有、API 沒有 |
| 183 | run 執行中送出的訊息維持拒絕（409），不做排隊；介面上允許先打草稿，Send 停用並說明「Stop it to send a message now」，run 結束後就能送。任務已封存或 PR 已合併時輸入框換成說明；PR 已關閉時仍可送（可能已在 GitHub 上重新開啟，第 155 筆）。Chat 的 run 編號是任務內的順序（Run #1、#2），Runs 分頁一致 | 排隊，run 結束後依序各開一次 run；PR 關閉時也停用輸入框 | 排隊要新增佇列、讓派工器接手，還要為 Stop、出錯、預算、daemon 重啟各定規則，而且碰到設計規則 4「Stop、中斷之後不自動開新的 run」：佇列裡的訊息算不算人介入、重啟後要不要繼續送。這是另一個任務的份量，真的需要時排進階段 8。草稿加上清楚的說明已經解決「訊息會不見」與「不知道為什麼送不出去」 |
| 184 | 專案給 agent 的指示放在 `AGENTS.md`（Codex 直接讀這個檔名），`CLAUDE.md` 只用 `@AGENTS.md` 匯入它；內容同時更新到階段 5 與新的文件結構。任務單裡的指示改成先讀 `AGENTS.md`。由 agent-supervisor 開在這個 repo 的任務，agent 只改檔案、不 commit 不 push | 只更新 `CLAUDE.md`；兩份檔案各寫一份；用符號連結 | 任務 22、23 要交給 Codex，Codex 讀的是 `AGENTS.md`，原本它看不到任何專案指示。兩份各寫一份一定會不同步；符號連結在 Windows 與部分工具上不可靠。實測 Claude Code（`claude -p`）與 Codex（`codex exec`）都說得出目前的階段與任務單。原本的 `CLAUDE.md` 還停在階段 4，文件路徑已經失效，前端規則還寫著不裝樣式套件，交給 agent 會和任務 22 衝突 |
| 185 | 任務 22 開啟 Tailwind Preflight；看板與任務詳情的樣式改用 `@theme` tokens、utilities 與 components layer，深淺色跟隨系統。設定頁與對話框的舊樣式集中在 `web/src/legacy.css` 的 components layer，限定作用範圍並保留原深色外觀，等任務 23 再改版 | 同時改所有畫面；留下未分層的全域 CSS | 任務 22 不含設定頁與對話框；限定舊樣式的作用範圍，可以避免 Preflight 重設它們，也避免舊規則蓋過新版面的 Tailwind utilities。資料流、API 與第 183 筆的送訊息規則不變 |
| 186 | 視覺方向改走 A · Calm：中性色為主、只有一個靛藍強調色（淺色 `#4b4fc9`）、細邊框不用陰影、字型 Inter 與 JetBrains Mono；深淺兩套 token。每個畫面的草稿放在 `docs/design/mockups/`（HTML 加截圖），取代 `ui-mockup.html`。任務 22（PR #43）的成果保留當底層 | B · Soft（大圓角卡片、陰影、對話泡泡）；C · Console（深色、等寬字、維運面板）；沿用 #43 的外觀 | #43 照原本的需求改好了，但看起來仍是「換皮」。做了三個風格差異明顯的方向一起比較，A 最安靜、資訊密度適中，最接近每天開著的工具。HTML 草稿讓 agent 有精確的數值可照，截圖讓人快速瀏覽，也讓 agent 做完後比對；畫布是私人的，agent 打不開，所以轉成 repo 裡的檔案 |
| 187 | Chat 左右分邊：你的訊息靠右（淡強調色的泡泡），agent 與 reviewer 靠左，系統與自動的事件置中成一行小字 | 全部靠左、用顏色與頭像區分；reviewer 也靠右 | 一眼要分得出「我下的指令」和「別人說的話」，左右位置比顏色更快。reviewer 是人但不是「你」，放右邊會和自己的指令混在一起 |
| 188 | Archive 改成獨立的畫面 `#/archive`（表格、依結果篩選、搜尋），看板頁首有「Board \| Archive」切換。新增專案篩選，看板與 Archive 共用，記在 `localStorage`，選了專案時「New task」預先帶入。側欄在看板列出各專案進行中的任務，在 Archive 只列專案 | Archive 維持在看板底下展開；用網址參數記專案篩選 | 已封存的任務會越積越多，放在看板底下會越拉越長，表格比卡片好掃。專案篩選只是瀏覽的偏好，不需要分享網址，`localStorage` 就夠；篩選與加總都在前端用現有的 API 資料算，不改後端 |
| 189 | 設定頁先只能看不能改：Agents、GitHub（沒準備好時列出要在終端機跑的指令與 Copy 按鈕）、Projects、Usage（用已經有的 `GET /api/usage`）。Limits and permissions 需要唯讀的 `GET /api/config`，拆成獨立的小任務 23b | 這次就做可修改的設定頁；Limits 併進任務 23 | 修改設定要處理驗證、寫回 `config.toml`、哪些值要重啟才生效，是另一個任務的份量。任務 23 承諾不改後端，Limits 需要新 API，拆開才能維持這個承諾、也讓 code review 單純 |
| 190 | 任務 23 改由 Claude Code 透過 agsv 實作（任務 22 是 Codex），範圍擴大成所有畫面（含對話框、設定頁、Archive），刪掉 `legacy.css` | 維持 Codex（第 176 筆）；由 Claude Code 在對話裡直接改 | 當初選 Codex 是想讓它照需求出一版設計；設計現在已經定案，實作交給誰都可以。換成 Claude Code，agsv 的兩個內建 adapter 都做過真的工作；Claude Code 會回報費用、能讀截圖比對。仍透過 agsv 而不是在對話裡直接改，是為了繼續實際使用 agsv |
| 191 | 新增 `docs/history/dogfooding.md`：用 agsv 開發這個 repo 時，記下實際碰到的操作與問題、影響、改進的想法與狀態，定期挑出來排進任務 | 只在對話裡口頭提；開 GitHub issue | 問題散在對話裡很快就忘；這些多半是小改進，先集中在一份文件、和決策紀錄放在一起，比開一堆 issue 好整理。排進任務時再寫成決策或任務單 |
| 192 | 由 agent-supervisor 開在這個 repo 的任務，agent 不用先提計畫等確認，任務的指示就是確認過的範圍；指示不清楚或要超出範圍時才停下來問。做完的訊息要列出和規格不同、需要決定的地方。寫進 `AGENTS.md` | 一律先停下來提計畫（任務 22 的 Codex 就是這樣） | 指示是在任務單上討論、確認過才交出去的，再確認一次只是多一輪來回；任務 22 的 Codex 因此白跑一次 run。同一份 `AGENTS.md`，Codex 停下來、Claude Code 直接做（`dogfooding.md` D9），要寫清楚才會一致。偏離規格的地方仍然會在 PR 的 review 擋下來 |
| 193 | New task 對話框裡不能用的 agent 只寫「Not ready」並連到設定頁，不寫原因 | 開對話框時另外抓 `GET /api/setup`，寫出「Not installed」「Not signed in」 | 原因與修法在設定頁已經完整列出；為了一行字多打一個 API、處理它的載入與錯誤不划算（任務 23 的 agent 提出） |
| 194 | 唯讀的 `GET /api/config` 回傳上限、輪詢間隔、通知、權限政策，以及 daemon 實際讀的設定檔路徑（`--config` 可以換掉，由 daemon 傳給 API）；自動修復與留言的次數上限一起回傳，但它們是 `status.py` 的常數，設定頁標成「fixed」。不回資料目錄、連接埠、log 長度這類設定頁不顯示的本機細節 | 把兩個次數上限也改成設定；設定頁寫死預設的設定檔路徑；回傳整個 `Config` | 設定頁要讓人知道「現在是什麼值、去哪裡改」：路徑寫死的話，用 `--config` 啟動時會指錯檔案。兩個次數上限改成設定會動到防迴圈的規則（設計規則 4），不在這個任務的範圍，先如實標示；只回畫面要用的欄位，之後加設定時不會不小心多送出去 |
| 195 | 任務的 Shell 用 WebSocket（`WS /api/tasks/{id}/shell`，二進位 frame 傳終端機資料、文字 frame 傳 JSON 控制訊息），新增 Python 套件 `websockets`（uvicorn 的 WebSocket 實作），前端加 `@xterm/xterm` 與 `@xterm/addon-fit`；xterm 只在打開 Shell 時才載入 | 不加套件，輸出走 SSE、按鍵一個一個用 POST 送 | 裝好的 uvicorn 沒有 WebSocket 函式庫，不加套件就不能用 WebSocket。按鍵用各自的請求送會亂序，要自己排隊，延遲也比較高；`websockets` 是 uvicorn 官方的選用依賴（`uvicorn[standard]` 裝的就是它） |
| 196 | 每個任務最多一個 shell：第一次連線時在 worktree 開 `$SHELL`，離開頁面後繼續跑，重新連線先送最近 256 KB 的輸出；Restart、封存、daemon 停止、shell 自己結束時關掉。shell 裡的輸入不記進事件。關掉時先送 SIGHUP、關掉 pty（終端機掛斷），2 秒內沒結束就對整個 process group 送 SIGKILL | 頁面關掉就結束 shell；一個任務可以開多個；把指令記進事件 | 跑到一半的測試不該因為切換頁面就被中斷；多個 shell 要多一層管理，現在沒有需求。輸入是人的操作，不是 agent 做的事，而且可能有密碼。自己用 `nohup`、`setsid` 脫離終端機的程序不追蹤，寫進信任模型。因為 shell 會一直跑，只有人明確要求（點 Shell 分頁或「Open shell」）才開，記住的分頁不會自動開；跟不上輸出的頁面被斷線、重連時改收最近的輸出，daemon 的記憶體不會無限增加；被拒絕的封存不會關掉 shell |
| 197 | Shell 的 WebSocket 比一般 API 更嚴：`Origin` 一定要有，而且必須和 `Host` 是同一個位址（看板自己的頁面），其他網站與本機其他連接埠的頁面一律在握手時回 403。開發時 Vite 的 proxy 只在連線來自 dev server 自己的頁面時把 `Origin` 改成 daemon 的位址，其他頁面原樣轉送、由 daemon 拒絕。shell 成為 pty 的控制終端機，用一個 `python -c` 的小啟動器呼叫 `os.login_tty` 再 exec shell，不用 `preexec_fn` | 沿用一般 API 的規則（本機任何連接埠都接受）；proxy 一律改寫 `Origin`；用 `preexec_fn` | 瀏覽器不對 WebSocket 套用同源政策，而 shell 能直接執行指令，任何本機網頁都能連的話等於把 shell 交出去。一律改寫的 proxy 會讓 dev server 變成別的本機網頁的跳板（驗證時發現並修正）。沒有控制終端機 Ctrl-C 送不到前景的程式；`subprocess` 文件說 `preexec_fn` 在有執行緒的程式裡不安全 |
| 198 | 介面打磨（任務 24b）：Diff 改成 GitHub 的排法與 Primer 色票（舊／新行號、符號欄、hunk 藍底）；Chat 把三個以上連續的動作收成一行摘要；agent 訊息照 markdown 顯示，用自己寫的小轉換器（只產生 React 元素、不設 HTML）；頁首只顯示有意義的狀態，Stop 只在 run 執行中出現；側欄分成幾個有細線隔開的區，專案加資料夾圖示、任務掛在導引線上，主 agent 的入口只留一個；看板卡片圓角 12px、滑過微浮起；篩選專案後的文字不再重複專案名稱 | Diff 沿用自訂的淡色；用 markdown 套件（`marked` 加過濾 HTML）；把動作全部藏起來只留訊息 | 實際用一陣子後的回饋：Diff 沒有行號、難對照 GitHub；長的 run 裡幾十行指令淹沒 agent 的話；markdown 原樣顯示（dogfooding D10）；頁首十個項目一樣大小；側欄看起來全擠在一起。自己寫的轉換只支援 agent 常用的語法，不必加套件、也沒有 HTML 注入的風險；動作收合而不是隱藏，要查時點開就有 |
| 199 | 發 `0.4.0`：README 除了看板，再加一張任務頁（Chat 加 Diff）的截圖；截圖用另外啟動的 daemon（暫時的資料目錄與連接埠、只註冊 sandbox），內容是驗收時在 sandbox 上真的跑過的任務。`web/package.json` 的版本跟著改成 `0.4.0`。階段 5 的任務單在發版前刪掉，原文指向刪除前的 commit `7161359` | 只換看板的截圖；用平常的 daemon 截圖；`web/package.json` 維持不動 | 階段 5 的重點是任務頁，只放看板看不出來。平常的 daemon 會在側欄露出其他專案的名稱。前端的版本號雖然沒有發佈，停在 `0.2.0` 會讓人誤以為前端沒跟著更新。任務單在 tag 之前就刪掉，所以 tag `v0.4.0` 裡沒有它 |
| 200 | fetch、`worktree add`、`worktree remove`、`worktree prune` 共用一把鎖（每個 event loop 一把，取代第 132 筆只鎖 fetch），建 worktree 從 fetch 到 add 整段持有。測試改成檢查這些指令從不同時執行，不靠時序重現 | 每個 repo 一把鎖；只把 prune 拿掉；失敗時重試 `worktree add` | CI 偶爾出現 `could not open '.git/worktrees/task-1/gitdir' for writing`（PR #49）：`worktree add` 先建目錄、寫 `locked`，之後才寫 `gitdir`；另一個任務的 `prune` 在檢查（沒有 `locked`、沒有 `gitdir`）到刪除之間有空檔，會把剛建好的目錄整個刪掉。同時開幾個任務就可能碰到，不只是測試的問題。空檔非常短，macOS 上持續 prune 也重現不出來，所以測試檢查不變條件。建 worktree 每次幾秒、不常發生，整個 daemon 一把鎖就夠，不必為了不同 repo 能並行多管一層；prune 是處理中斷遺留的必要步驟（第 154 筆），不能拿掉 |
| 201 | 移除任務的美元與 token 上限，保留全任務統計。Runner 不設單輪費用上限，保留 adapter 欄位並傳 `None`。舊設定鍵會警告並忽略 | 調高預設值或讓上限可選 | 使用者希望高用量任務能繼續執行。仍按 commit、留言去重，限制重試次數、支援的輪數與執行時間。舊設定檔仍可啟動，並提醒使用者原有額度已失效 |
| 202 | 本專案開發預設採用 Auto Mode。直接交辦的任務由 agent 規劃、拆解、實作、測試、審查、提交、推送、開 PR 並追蹤與修復 CI。使用者決定重大產品方向與架構並負責合併 | 每個任務先等計畫核准；自動合併 PR | 減少日常技術決定的等待。取代第 150 筆逐項確認計畫的要求，保留一次一個任務、合併後才做下一個。第 192 筆的 agsv 派工流程維持不變，階段 6 的產品派工確認也不變 |

## 尚未決定

截至第 178 筆的待決事項已整理到 `../design/decisions.md`「尚未決定」，之後只在那裡維護。

## MVP 驗證後的產品方向（2026-12-18）

| 編號 | 決定 | 其他方案 | 理由 |
| --- | --- | --- | --- |
| 203 | 桌面應用程式是主要入口。階段 6 先做桌面工作空間與多 Terminal，階段 7 做主 agent 派工與全域排隊。調整第 174、177 筆時程，保留派工前確認。桌面殼與發版號未定 | 先做主 agent，再把看板包成桌面版 | MVP 已跑通單一任務到 PR。使用者希望結合 Orca 的工作空間與 Agent Orchestrator 的派工流程，優先解決開發者跨專案工作與親手驗收的需要 |
| 204 | 桌面目標允許同一任務開多個獨立 shell，支援分頁與分割。第 196 筆的一個 shell 限制仍描述目前 Web 版。保留輸入不記入事件、Shell 不控制 agent 與第 197 筆的來源防護要求 | 每個任務只開一個 shell，其他視窗共用它 | 開發伺服器和測試需要同時運行，使用者要能分別切換、中斷與重啟。工作目錄內的檔案仍由同一任務共用 |
| 205 | 桌面核心加入 Agent Terminal，與 Agent Chat 共用上方工作區，下方保留獨立 Shell。將第 173 筆的 TUI 接手評估提前至階段 6，按 adapter 能力決定是否開放。任務 25 只模擬操作 | 只做結構化 Chat 與一般 Shell，等階段 8 再評估 TUI | 使用者希望能直接使用 agent 原生互動介面，也要同時跑開發伺服器和測試。切換檢視不應隱含接手。是否能續接原 session、攔截工具與安全交還要另外驗證 |
| 206 | 桌面原型在 Chat 和右側 Artifacts 提供共用成果檢視，示範靜態 HTML、Source 與兩版內容。正式資料來源及保存方式待驗證 | 另做生成服務，或各自嵌入不同廠商的桌面工具 | Claude Code 與 Codex 都能產生檔案。agsv 需要讓人從任務找到成果、辨識來源並對照 Diff，毋須複製生成和編輯功能 |
| 207 | 使用者確認桌面首發 Apple Silicon Mac。以 Tauri 2 載入同源 React 介面，攜帶 Python 執行環境（任務 27） | Electron；PyInstaller 凍結執行檔 | 兩種殼都能通過通訊實驗。沿用系統 WebView 及現有 Python PTY 啟動方式，接受測試包約多 42 MiB 的代價，詳見 desktop-evaluation.md |
| 208 | App 只管理自己啟動的 daemon。以單向管線的存續表示主程序仍在，確認退出或主程序消失時收尾。既有服務比對鎖、監聽 PID 與首頁後只連線 | 關窗都停止；一律留在背景；只看連接埠 | 避免關掉命令列啟動的工作或連到別的本機網站。啟動結果與 Uvicorn 存取紀錄分流，避免把首頁的 GET 日誌讀成啟動結果 |
| 209 | 任務 28 在 Desktop 和 Web 共用工作空間。寬版 Shell 移至下方，使用者主動開啟。以 API 欄位提供跨專案 Needs you 清單，草稿只按任務保存在視窗記憶體 | 右側切換 Shell，草稿寫入本機儲存 | 同時查看 Chat、Diff 和測試輸出，切換任務時不遺失輸入，避免持久保存未送出的內容 |
| 210 | Artifacts 先檢視 agent 訊息裡標有格式的片段，以事件和區塊定位。Markdown 沿用 Chat 渲染，其餘只顯示文字 | 從工具事件猜測檔案、直接嵌入 HTML | 兩個 adapter 都保留公開回覆，但無法一致提供各版本檔案。純文字避免未知內容主動接觸看板與本機服務 |
| 211 | 每任務保留原 Shell 和七個額外 PTY。依任務和隨機 ID 連回，保留退出狀態，每個最多 256 KiB 最近輸出。新增、重啟、刪除和 WebSocket 限看板來源 | 任意名稱首次連線就新增，或只允許一個 Shell | 支援同時執行測試和開發伺服器。限制每任務的歷史輸出總量為 2 MiB，舊頁面仍可用。重連失效 ID 不產生新程序 |
| 212 | 新建與重啟 Terminal 共用 Runner 的任務鎖。封存通過資格檢查後結束全部 PTY，再交給 Git 收尾 | API 預先查詢 run 狀態再停止 Shell | 避免兩次檢查間啟動 run 導致封存被拒卻已關閉 Shell，也防止移除 worktree 時開出新程序。Git 後續失敗不能復原先前的 PTY |
| 213 | 任務 30 以 ID 操作 Terminal，新增優先使用空的預設名額，分頁中一次顯示最多兩個。封存可附 Terminal ID 集合，在任務鎖內核對 | 用舊 Shell 入口重連，依分頁位置操作，封存僅在前端確認 | 連回已退出的分頁不應開新程序。支援測試與伺服器並排，避免另一個視窗新增的 Terminal 未經確認就被封存 |
| 214 | 任務 31 提供唯讀 Agent Terminal，顯示受管 run 的命令、輸出、拒絕理由與接手限制。Claude Code、Codex 和未驗證 adapter 都不開放原生接手 | 依 can_resume_session 或 CLI 的 fork 參數直接啟動 TUI | 本機檢查能證明存在續接與複製介面，但尚無法確保原生程序與 Runner 互斥、沿用工具政策、限制發布並安全復原。詳見 agent-terminal.md |
| 215 | 任務 32 以獨立目錄的 ZIP 和 SHA-256 檢查本機預覽安裝。解壓驗簽後用隔離環境、模擬 CLI 和本機 Git 遠端測試復原 | 直接替換現有 App 或以真實帳號做自動驗收 | 保留正在使用的版本，避免花費用量或發布測試資料。真人首次使用、正式簽章和公證仍須分別驗證 |
| 216 | 任務 33 讓 Desktop 與 Web 共用工具列和可收合專案樹，保留系統視窗控制。主題預設跟隨系統，也能記住手動選擇 | 另做桌面版導覽或在網頁模仿原生視窗按鈕 | 兩個入口有相同操作，避免重複視窗控制。專案收合與篩選分開，切換配色不重建 Terminal |
| 217 | 任務 34 在 Chat 以格式與來源事件卡片連到 Artifacts。單檔 Diff 直接顯示檔案 | 片段與卡片重複呈現、單檔另列索引 | 減少垂直捲動，保留原文入口、多檔導覽與 HTML 純文字限制 |
| 218 | 任務 35 提供拖曳與鍵盤調整 Shell 區域及分割比例，依方向保留在當前任務頁 | 全域共用一個比例 | 視窗與工作內容不同，展開後仍能回復原高度。調整期間保留既有 PTY 與連線 |
| 219 | 看板只保留頁首的 New task，其他頁面從共用工具列開單。封存頁清除搜尋和結果條件時保留專案篩選，對話框只捲動欄位區 | 看板顯示兩個相同操作，搜尋無結果時重設全部篩選 | 減少重複入口，不影響跨頁共用的專案選擇；小視窗仍能送出或取消 |
| 220 | Desktop 依可用工作區置中開啟，四欄同列，窄時橫捲。Settings 與工具列共用外觀選擇並顯示 UI build | 固定視窗大小，欄位自動換行，僅以產品版號辨識預覽 | 1280 寬時第四欄曾落到下一排。同版號的本機預覽可能內含不同前端，需要能核對正在使用的介面 |
| 221 | 桌面每次啟動附加不同的 launch 查詢參數，入口 HTML 禁止儲存。驗收核對 WebView 請求 | 只檢查服務回傳的入口檔或清空網站資料 | 舊版已快取的入口可能讓新視窗顯示舊介面。保留同源偏好與分檔快取 |
| 222 | 使用者授權本 repo 直接交辦的工作在最新提交 CI 全綠後自動合併，再繼續下一個任務 | 每張 PR 等候手動合併 | 配合使用者指定的工作方式。此授權不改變產品的 PR 流程或 agsv 派工的發布責任 |
| 223 | Agent Terminal 透過 Chat 的訊息端點接受受管指示，依 run 顯示指示、文字及指令輸出 | 只有命令紀錄、在 worktree 另外啟動 CLI | 只回文字的任務原本顯示空白。保留原有 session、互斥和權限檢查，原生接手仍依決策 214 |
