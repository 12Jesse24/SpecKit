# Feature Specification: Classroom Guided Notes Quick Response

**Feature Branch**: `001-classroom-response-system`  
**Created**: 2026-11-26  
**Status**: Draft

## Summary

教師以 `.env` 帳號密碼登入，匯入 Google Sheets Guided Notes 後建立唯一的目前活動。
學生以學號與組別文字登入；同學號再登入視為重連，不可換組。題目由教師逐題開關，
學生每題只送一次，同組成員可各自送出。伺服器在收件瞬間記錄高解析度收件時間與
遞增流水號，背景佇列依流水號處理，判定時間決定第一名。

活動階段只有 `Preparing`、`Running`、`Settled`；題目階段只有 `Closed`、`Open`。
結算前學生不得看到他人或他組答案。結算後，學生才看到每題第一名及自己的組別是否搶到。

## Users and Scope

- **Teacher**: 使用 `.env` 帳密登入，匯入 Sheet、建立或清除目前活動、逐題開關、
  查看完整提交、結算及觸發 Sheets 寫回。
- **Student**: 使用學號與組別文字登入，等待題目開放、送出答案並重連；結算後查看第一名。
- 系統只有一個目前活動，不使用邀請碼、不維護預載學生名單、不提供學生組別清單。
- 匯入 Guided Notes 即建立新活動；已有紀錄時必須由教師確認後清除舊紀錄。

### Core Scope (F-01 to F-19)

- F-01 教師帳號密碼登入；憑證來自 `TEACHER_USERNAME`、`TEACHER_PASSWORD`。
- F-02、F-03 學生學號＋組別文字登入；學號正規化後再登入視為重連，組別不符拒絕換組。
- F-04 從 Google Sheets 匯入題號，題數由掃描結果決定，不寫死儲存格。
- F-05 教師逐題開關；Closed 題目不可送出。
- F-06 每位學生每題只送一次，唯一鍵為（學號、題號）；同組成員可各自送出。
- F-07、F-08 客戶端送出前檢查空白、鎖定、顯示傳送狀態、冪等重送及無效原因。
- F-09 收件瞬間取得 `process.hrtime.bigint()` 時間與遞增流水號；開題排入佇列，
  關題直接回已截止。
- F-10 單一背景 worker 依流水號處理，忽略重複學號＋題號，以第一筆為準。
- F-11 判定時間排序；相同判定時間由流水號小者優先；關題後清空佇列再確定第一名。
- F-12 結算前不得向學生暴露任何其他人的答案或組別結果。
- F-13、F-14 教師畫面彙整展示順位、學號、組別、答案；每 300 毫秒彙整推送一次。
- F-15 結算先關閉開放題目、停止收件、清空佇列，再確定第一名並揭示結果。
- F-16 所有活動與題目階段即時同步，重連後還原階段、題目狀態、已送答案及鎖定狀態。
- F-17 結算後批次寫回，寫入佇列、最多執行 3 次總嘗試（第一次初始寫入、第二次第一次重試、第三次第二次重試）、遞增間隔並顯示寫入狀態；三次皆失敗後狀態為 Failed。
- F-18 提供可重複執行的 `scripts/stress-test` 腳本，以 `npm run test:stress` 執行。
  腳本使用程式產生的 100 個虛擬學生（學號與組別自動產生），不需要外部資料，
  在 3 秒內對同一題送出約 2000 字的長答案，連線測試用伺服器與測試資料庫，
  不碰正式資料。測試結束後驗證流水號不重複且連續、沒有遺漏，並依判定時間與
  流水號驗證排序正確。
- F-19 憑證與環境檔不得進 Git。

### Approved Additional Features

The following features and decisions A1–A5 are confirmed.

- **F-28 — Preserve draft (A1)**: Keep the student's unsent answer in the currently open page.
  Other students' submissions and server-pushed updates must not clear or overwrite it.
  Reloads, cross-device persistence, and `localStorage` are not used.
- **F-25 — CSV export (A2–A3)**: After settlement, an authenticated teacher downloads one row
  per saved answer, with function-table columns in exact order: 題號、流水號、
  收件時間（毫秒）、學號、組別、答案、延遲、判定時間、順位、是否第一名／駁回.
  Export is UTF-8 with BOM, comma-delimited, with standard CSV quoting. Prefix answers
  beginning with `=`, `+`, `-`, or `@` with a single quote in the CSV output. Times are
  milliseconds elapsed since that question opened; delay is always 0. The final column is
  `第一名` or `否`; it never outputs `駁回`. Sort rows by question number, then sequence.
- **F-21 — Countdown (A4)**: Each question supports unlimited, 30, 60, 120, 180, or custom
  seconds. Custom seconds are integers from 1 to 3600. The teacher sets the value before
  opening; opening starts a server-timed countdown synchronized to teacher and student views.
  Expiry closes the question but does not settle the activity. Manual close cancels the timer;
  reopening starts the full duration again. Refreshing during a countdown restores the
  correct remaining time.
- **F-22 — Group scoreboard (A5)**: Each confirmed first place gives that group one point.
  Only confirmed first places count. The scoreboard is teacher-only and updates when a first
  place is confirmed. Tied groups share the same rank.

### Unapproved Additional Features

- **F-20** Question-set import/submission/write-back.
- **F-23** Fairness delay.
- **F-24** Teacher review/replacement.
- **F-26** Per-question reveal control.
- **F-27** Starting a new activity is already covered by the current-activity replacement and
  confirmation flow.

## Guided Notes Table Format

- 掃描整份試算表的所有工作表，以同一列含「題號」與「作答」的表頭辨識欄位。
- 不得固定工作表名稱、標題列、儲存格座標或固定題目儲存格。
- 題號欄的數字列為題目開始；每題包含到下一題號前的作答格。
- 單題範本每題一列答案格；合併答案格寫入合併範圍左上角。
- 作答格含佔位符或底線時保留並接上答案；空白格直接寫入。
- 題數、題號由掃描結果決定；找不到表頭、題號重複或不連續、題數不符時匯入失敗，
  並回報明確原因。
- 匯入只需題號；題目敘述可選且不影響題數。
- 寫入使用 Google Sheets `RAW` input mode。
- 題組範本屬可選功能，核心匯入偵測後須回報「題組範本尚未支援」，不得寫入。
- 資料模型仍保留一題多個 `AnswerLocation` 結構。

## Functional Requirements

- **FR-001/F-01**: 教師帳密來自 `.env`；教師 API 與 Socket 事件未驗證一律拒絕。
- **FR-002/F-02/F-03**: 學生以學號、組別文字登入；去空白、轉大寫；
  同學號再登入為重連；組別不符時拒絕且不能換組。
- **FR-003/F-04**: 教師匯入單題 Guided Notes 即建立或取代目前活動；題號與題數由
  整份試算表掃描決定。
- **FR-004/F-27**: 若已有目前活動紀錄，匯入前必須要求教師確認並清除舊資料。
- **FR-005/F-05**: 活動階段為 Preparing、Running、Settled；題目初始 Closed，
  老師可逐題手動 Open/Closed。
- **FR-006/F-06**: 每位學生每題只能送一次，唯一鍵為（學號、題號）。
  同組可各自送出；第一名記錄學號與組別，成績算給該組。
- **FR-007/F-07/F-08**: 客戶端送出前檢查空白及題目完整度；按下後鎖定並顯示
  傳送中、已送出或已截止；無回覆時以相同學號＋題號重送；無效判定不得解除鎖定。
- **FR-008/F-09**: 收件瞬間先取得收件時間與流水號，再進行題目開關判定。
- **FR-009/F-10**: 善用單一 worker 依流水號處理佇列；重複學號＋題號忽略。
- **FR-010/F-11**: 核心判定時間為收件時間；相同判定時間流水號小者優先。
  關題進行中顯示暫定第一名，關題後等佇列清空才確定。
- **FR-011/F-12**: 結算前伺服器不得向學生送出他人或他組答案。
- **FR-012/F-13/F-14**: 教師畫面列出順位、學號、組別、答案；伺服器每 300 毫秒彙整一次。
- **FR-013/F-15**: 結算自動關閉開放題目、停止收件、清空佇列、確定第一名，
  然後才揭示學生第一名與組別搶答結果。
- **FR-014/F-16**: 活動與題目階段同步；重連還原階段、題目狀態、學生答案與鎖定。
- **FR-015/F-17**: 結算後老師可觸發批次寫回；寫入排隊、最多執行 3 次總嘗試
  （初始、第一次重試、第二次重試）、
  間隔遞增，畫面顯示中／完成／失敗。
- **FR-016/F-18**: 壓力測試透過 `scripts/stress-test` 與 `npm run test:stress`
  可重複執行；由程式產生 100 個虛擬學生與組別，使用約 2000 字答案在 3 秒內
  送向同一題；僅連測試伺服器與測試資料庫。結束後驗證流水號不重複且連續、
  無遺漏，並依判定時間與流水號驗證排序。
- **FR-017/F-19**: `.env`、`credentials.json`、service-account 金鑰不得進 Git。
- **FR-018**: 只有結算後學生可查詢第一名與自己的組別是否搶到。
- **FR-019**: 匯入、收件、佇列、結算、寫回失敗都回傳明確原因，不成功形態隱藏失敗。
- **FR-020/F-28**: 目前頁面的未送出答案不得被他人提交或伺服器推送更新清除或覆蓋；
  不使用 `localStorage`，重新整理及跨裝置不保留。
- **FR-021/F-25**: 教師登入且活動已結算後可下載 CSV；每筆已保存回答一列，欄位依功能表
  原文及順序：
  題號、流水號、收件時間（毫秒）、學號、組別、答案、延遲、判定時間、順位、
  是否第一名／駁回。使用 UTF-8 BOM、逗號分隔及標準引號跳脫；答案以 `=`, `+`, `-`,
  `@` 開頭時，僅在 CSV 輸出值前加單引號。時間為該題開啟起算的毫秒數，延遲固定為 0；
  最後欄只輸出「第一名」或「否」。依題號、流水號排序。
- **FR-022/F-21**: 每題可選不限時、30、60、120、180 或 1–3600 的自訂整數秒數；
  老師開題前設定，開題時以伺服器時間開始，教師與學生畫面同步；到時只關閉該題、不自動
  結算活動。手動關題取消倒數，重開重新計時，重整後顯示正確剩餘時間。
- **FR-023/F-22**: 每個已確定的第一名為該組加 1 分；只計確定第一名，確定後更新教師專用
  計分板，同分組別並列同名次。

## User Scenarios & Testing

### US1 — 教師登入、匯入與逐題控制（P1）

1. 帳密來自 `.env`；未登入教師 API/Socket 被拒絕。
2. 匯入兩份不同位置、工作表名稱與題號內容的單題 Guided Notes，均能動態掃描。
3. 已有活動時匯入須確認清除；確認後建立新的 Preparing 活動。
4. 題目初始 Closed；教師逐題 Open/Closed。

### US2 — 學生學號組別登入與重連（P1）

1. 學號與組別文字去空白、轉大寫；題目未開放時顯示「等待老師發布題目」。
2. 同學號再登入保留作答紀錄。
3. 組別不符拒絕且不能換組。
4. 重連回復目前階段、題目狀態、自己已送出的答案與鎖定。

### US3 — 收件、佇列、暫定與確定第一名（P1）

1. 題目 Open 時送出，伺服器回「已送出」並鎖定；Closed 時回「已截止」。
2. 同學號＋題號重送冪等；重複忽略。
3. 第一名依收件判定時間排序，相同判定時間流水號小者優先。
4. 關題後停止收件、清空佇列再確定第一名。
5. 結算前學生看不到他人答案。

### US4 — 教師監控、結算與寫回（P1）

1. 教師看到順位、學號、組別與答案；更新頻率約 300 毫秒。
2. 結算時關閉仍開放題目並停止收件，清空佇列後確定第一名。
3. 結算後學生看到每題第一名及自己組別是否搶到。
4. 結算後老師觸發寫回；批次使用 RAW；最多執行 3 次總嘗試，三次失敗後
   WriteBackJob.status 為 Failed；畫面顯示狀態。

### US8 — 保留未送出的答案草稿（F-28）

1. 學生在答案欄輸入但尚未送出。
2. 其他學生送出答案。
3. 確認目前頁面的未送出內容不被清除或覆蓋；重新整理及跨裝置不保留，也不使用
   `localStorage`。

### US9 — 結算後匯出回答 CSV（F-25）

1. 已登入教師在活動結算後下載 CSV。
2. 確認 UTF-8 BOM、逗號分隔、標準引號跳脫及欄位原文與順序。
3. 確認公式前綴答案加單引號；每筆已保存回答一列，延遲為 0，依題號及流水號排序，
   最後欄只出現「第一名」或「否」。

### US10 — 逐題倒數計時（F-21）

1. 教師為個別題目設定不限時、30、60、120、180 或 1–3600 秒自訂時間，再開題。
2. 確認教師與學生畫面依伺服器時間同步倒數；到時只自動關題，不自動結算活動。
3. 確認手動關題取消倒數、重新開題從完整時間重新計時，重整後倒數仍正確。

### US11 — 組別計分板（F-22）

1. 確認每個已確定第一名為該組加 1 分，未確定第一名不計分。
2. 確認第一名確定後更新教師專用計分板，同分組別並列同名次。
3. F-20 題組支援維持未核准。

## Success Criteria

- **SC-001**: 教師未登入不得執行任何教師操作；學生無邀請碼流程。
- **SC-002**: 單題 Guided Notes 可跨工作表、標題列與欄位動態匯入。
- **SC-003**: 每位學生每題只保留第一筆有效提交；同組成員可各自提交。
- **SC-004**: 執行 `npm run test:stress` 後，100 個虛擬學生於 3 秒內各送出約
  2000 字的答案；測試只使用測試伺服器與測試資料庫，流水號不重複且連續、
  無遺漏，排序符合判定時間與流水號規則。
- **SC-005**: 結算前學生事件只含自己的提交狀態。
- **SC-006**: 結算後學生可看到每題第一名及自己組別是否搶到。
- **SC-007**: 寫回只使用掃描位置；合併格寫左上角，使用 RAW，失敗可重試。
- **SC-008**: `.env`、`credentials.json`、service account 金鑰未被 Git 追蹤。
- **SC-009/F-28**: 其他學生送出答案後，目前學生未送出的答案內容仍保留。
- **SC-010/F-25**: 結算後匯出的 CSV 每筆回答一列，欄位名稱與順序完全符合功能表。
- **SC-011/F-21**: 每題獨立採用所選伺服器端倒數；期限到達時該題自動關閉。
- **SC-012/F-22**: 計分板只計算已確定的第一名，並按組別彙整；題組計一題。

## Assumptions and Confirmed Decisions

- 核心先支援單題範本；F-20 題組功能仍未核准，即使 F-22 的計分定義提及題組。
- 壓力測試使用獨立埠 `STRESS_TEST_PORT=3101` 與獨立資料庫
  `STRESS_TEST_DB_PATH=./test-data/stress-test.sqlite`；不得清除或修改正式開發資料。
- 核心延遲為 0；判定時間等於收件時間。
- 時間只顯示到毫秒，不採用學生端時間。
- 結算完成前不向學生揭示任何答案排名。
- 匯入時由老師確認清除既有目前活動資料。
- **已確認 A1（F-28）**：草稿只在目前頁面開啟期間保留；他人提交及伺服器推送更新不得
  清除或覆蓋。重新整理及跨裝置不保留，不使用 `localStorage`。
- **已確認 A2–A3（F-25）**：結算後由已登入教師下載。CSV 使用 UTF-8 with BOM、逗號分隔、
  標準引號跳脫；答案以 `=`, `+`, `-`, `@` 開頭時，CSV 輸出值前加單引號。每筆已保存
  回答一列，依題號、流水號排序。收件時間與判定時間是該題開啟起算的毫秒數，延遲固定
  為 0；最後欄只輸出「第一名」或「否」。
- **已確認 A4（F-21）**：選項為不限時、30、60、120、180 秒及 1–3600 的自訂整數秒數。
  老師開題前設定，開題時以伺服器時間開始，教師與學生畫面同步；時間到只自動關題、不
  自動結算；手動關題取消倒數，重開重新計時，重整後倒數仍正確。
- **已確認 A5（F-22）**：每個確定的第一名為該組加 1 分；計分板僅教師可見，第一名確定
  後更新，同分組別並列同名次。
