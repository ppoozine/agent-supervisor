# agent-supervisor

**產品方向**　以桌面應用程式為主要入口。在同一個工作空間切換專案、指揮多個 coding agent、開多個 Terminal，從提出目標一路做到驗收 PR。

**目前進度**　階段 0–5 已完成。公開版 `v0.4.0` 使用本機 Web 看板，每個任務有一個 Shell。階段 6 的[本機 Mac 預覽版](guide/usage.md#mac-desktop-preview)已能從 Finder 啟動，並排查看 Chat、Diff 與下方 Shell，從 Chat 檢視成果片段。開發版支援[多 Terminal 分頁與分割](guide/usage.md#multiple-terminals)。[Agent Terminal](design/agent-terminal.md) 可送出受管指示並查看回覆與命令紀錄，原生接手尚未開放。可在本機建立 ZIP，詳見[安裝與復原驗收](design/desktop-acceptance.md)。正式桌面版和主 agent 尚未發布。

## Using agsv today

Start with [installation and quick start](../README.md). The guides cover the current implementation on this branch. For a released version, use the docs at its Git tag.

| I want to… | Guide |
| --- | --- |
| Run a task, read the board or change limits | [Usage](guide/usage.md) |
| Understand what can access my files and credentials | [Trust model and known limitations](guide/trust-model.md) |
| Add an agent | [Adapter development](guide/adapters.md) |
| Build a client for the local daemon | [HTTP API](guide/http-api.md) |

## 規劃產品

| 問題 | 從這裡讀 |
| --- | --- |
| 為誰做？Orca 和 Agent Orchestrator 各提供什麼靈感？ | [產品願景](design/vision.md) |
| 桌面上怎麼派工、查看變更、同時操作多個 Terminal？ | [桌面工作空間](design/desktop.md) |
| 先做什麼？怎樣才算完成？ | [路線圖與驗收標準](design/roadmap.md) |
| 哪些已決定，哪些還需要評估？ | [現行決策、待決事項與已知問題](design/decisions.md) |

## 維護現有系統

- [行為規格](design/spec.md) 定義資料、run、狀態推導、自動處理、權限、復原、API 與 adapter。[架構與流程圖](design/diagrams.md) 可用來追蹤一次執行。
- [Web 介面](design/ui.md) 與[畫面草稿](design/mockups/) 記錄階段 5 的操作、訊息來源、顏色與排版。
- [Claude Agent SDK](design/claude-sdk-notes.md) 和 [Codex CLI](design/codex-notes.md) 記錄 adapter 調查與實測，包括尚未驗證的限制。

## 追溯與更新

[決策紀錄](history/decision-log.md) 只新增，保留當時的理由與替代方案。[歷次規劃](history/plans/) 收錄開源與功能取捨，[實際使用紀錄](history/dogfooding.md) 追蹤用 agsv 開發自己時遇到的問題。

階段開始時才寫任務單，完成後移除。舊任務單見[階段 1–4](https://github.com/ppoozine/agent-supervisor/tree/v0.3.0/docs) 和[階段 5](https://github.com/ppoozine/agent-supervisor/blob/7161359/docs/design/phase5-tasks.md)。本 repo 的開發與 PR 流程見 [AGENTS.md](../AGENTS.md)。
