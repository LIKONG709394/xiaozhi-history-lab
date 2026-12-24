# 小智研習室 · Knowing When Not to Help

[開啟研習室](https://likong709394.github.io/xiaozhi-history-lab/) ｜ [從 15 條問題開始](https://likong709394.github.io/xiaozhi-history-lab/?sample=all) ｜ [填寫試用問卷](https://likong709394.github.io/xiaozhi-history-lab/survey.html) ｜ [研習原站](https://xiaozhi-history-class.workspace-331033.chatgpt.site/)

香港中學中國歷史科的史料研習網站。學生先寫下讀不懂的地方，再從原文選取證據、解釋自己的判斷。小智會隨着學生的表現調整提示，最後讓學生獨立閱讀另一段材料。

*A Chinese history learning project exploring when a tutor should offer a hint, step back, and let a learner interpret a new source independently.*

## 試一課

| 學段 | 可以從哪個問題開始？ |
| --- | --- |
| 初中 | [「車同軌」和「書同文字」分別統一了甚麼？](https://likong709394.github.io/xiaozhi-history-lab/?sample=qin) |
| 初中 | [元代的勸農措施怎樣兼顧防饑和日常衣食？](https://likong709394.github.io/xiaozhi-history-lab/?sample=farm) |
| 高中 | [隋末倉庫充裕，為何百姓仍得不到救濟？](https://likong709394.github.io/xiaozhi-history-lab/?sample=grain) |
| 高中 | [齊梁之際的政令能否證明問題已經解決？](https://likong709394.github.io/xiaozhi-history-lab/?sample=reform) |

1. 選擇學段及課題。可以修改預設疑問，也可以自訂課題。
2. 選「站內讀原文」免費試讀及核對摘錄，或選「編寫我的教材」開始 AI 研習。
3. 寫下理由，再選題數、難度及是否限時。選至少兩道選擇題，體驗由引導過渡到獨立作答。
4. 根據短答回饋核對原句，分清史料記載、合理推論和仍待查證的部分。

## 試用後分享經驗

[不記名試用問卷](https://likong709394.github.io/xiaozhi-history-lab/survey.html)約需 3 分鐘。即使中途遇到問題，也可以回報操作步驟、提示是否太早、是否過早揭示答案，以及沒有提示時能否獨立判斷。回覆由獨立服務接收，與研習記錄分開，不交給 DeepSeek。請勿在 GitHub 留下作答紀錄或個人資料。

## 公開試用

- 全站累計共用 150 次 AI 請求，每課可能使用多次。站內試讀及摘錄核對不扣 AI 額度。
- AI 功能會把課題、節錄及作答交由 DeepSeek 處理。請勿填寫姓名、學號、聯絡資料或其他個人資料。
- 請在同一分頁完成研習。原站與 GitHub Pages 的進度分開，伺服器加密暫存進度，24 小時未更新即失效。
- 史料版本、連結和使用條款見每段原文下方的署名。學習回饋只供練習，重要的歷史判斷請再核對底本。

## 專案結構

這個倉庫由 GitHub Pages 直接發佈 `main` 分支的 [docs](docs/) 目錄，包含可閱讀及修改的 HTML、CSS 及 JavaScript 原始碼。

| 模組 | 用途 |
| --- | --- |
| [app.js](docs/app.js) | 協調研讀、提問、作答、修訂與反思 |
| [syllabus-view.js](docs/syllabus-view.js) | 初中及高中課程選讀 |
| [research.js](docs/research.js) | 史料館與站內閱讀 |
| [evaluate-view.js](docs/evaluate-view.js) | 提示時機策略檢驗 |
| [survey.js](docs/survey.js) | 試用回饋、故障分支及獨立判斷情境題 |
| [service.js](docs/service.js) | 連接原有研習服務，使用獨立分頁識別碼 |

網頁由 GitHub Pages 提供。史料檢索、模型請求、批改、進度及配額由獨立的伺服器處理。伺服器憑證、學生紀錄、批改準則及研究歸檔不隨前端公開。下載網頁檔案可查看介面，連接教學服務需使用獲授權的已發佈網址。

香港教育大學 BSc(AI&EdTech) · INT4104 畢業設計 · V13.15
