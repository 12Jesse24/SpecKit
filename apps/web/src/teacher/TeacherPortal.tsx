import type {
  Activity,
  Question,
  QuestionState,
  SettlementAvailable,
  SettlementSnapshot,
  TeacherRankingRow,
  WriteBackJob,
} from "@classroom/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, requestJson } from "../shared/api.js";
import { createSocket } from "../shared/socket.js";
import {
  activityStageLabel,
  questionStateLabel,
} from "../shared/status-labels.js";
import { LiveRanking } from "./LiveRanking.js";
import { Settlement } from "./Settlement.js";
import { WriteBack } from "./WriteBack.js";

interface ActivityView {
  activity: Activity;
  questions: Question[];
}

interface TeacherPortalProps {
  onBack: () => void;
}

interface TeacherWorkspaceProps extends TeacherPortalProps {
  token: string;
}

export function TeacherPortal({ onBack }: TeacherPortalProps) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await requestJson<{ token: string }>(
        "/api/auth/teacher/login",
        {
          method: "POST",
          body: JSON.stringify({ username, password }),
        },
      );
      setToken(result.token);
      setPassword("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "教師登入失敗");
    } finally {
      setSubmitting(false);
    }
  }

  if (token) {
    return <TeacherWorkspace token={token} onBack={onBack} />;
  }

  return (
    <main>
      <button className="back-button" onClick={onBack}>
        返回身分選擇
      </button>
      <h1>教師登入</h1>
      <form className="form-grid" onSubmit={login}>
        <label>
          帳號
          <input
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
        </label>
        <label>
          密碼
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <button disabled={submitting} type="submit">
          {submitting ? "登入中…" : "登入"}
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}

function TeacherWorkspace({ token, onBack }: TeacherWorkspaceProps) {
  const [current, setCurrent] = useState<ActivityView | null>(null);
  const [rankingRows, setRankingRows] = useState<TeacherRankingRow[]>([]);
  const [settlementResult, setSettlementResult] =
    useState<SettlementAvailable | null>(null);
  const [writeBackJob, setWriteBackJob] = useState<WriteBackJob | null>(null);
  const [spreadsheetId, setSpreadsheetId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const authHeaders = { Authorization: `Bearer ${token}` };
  const currentActivityId = useRef<string | null>(null);

  useEffect(() => {
    currentActivityId.current = current?.activity.id ?? null;
  }, [current]);

  useEffect(() => {
    let active = true;
    const socket = createSocket(undefined, token);
    const updateStage = (payload: { stage: Activity["stage"] }) => {
      if (active) {
        setCurrent((view) =>
          view
            ? { ...view, activity: { ...view.activity, stage: payload.stage } }
            : view,
        );
      }
    };
    const updateQuestion = (payload: {
      questionNumber: number;
      state: QuestionState;
      stateChangedAt: string | null;
    }) => {
      if (active) {
        setCurrent((view) =>
          view
            ? {
                ...view,
                questions: view.questions.map((question) =>
                  question.questionNumber === payload.questionNumber
                    ? {
                        ...question,
                        state: payload.state,
                        stateChangedAt: payload.stateChangedAt,
                      }
                    : question,
                ),
              }
            : view,
        );
      }
    };
    const updateRanking = (rows: TeacherRankingRow[]) => {
      if (active) {
        setRankingRows(rows);
      }
    };
    const updateSettlement = (result: SettlementAvailable) => {
      if (active && result.activityStage === "Settled") {
        setSettlementResult(result);
        setCurrent((view) =>
          view
            ? {
                ...view,
                activity: { ...view.activity, stage: "Settled" },
              }
            : view,
        );
      }
    };
    const updateWriteBack = (job: WriteBackJob) => {
      if (active && job.activityId === currentActivityId.current) {
        setWriteBackJob((existing) =>
          existing?.id === job.id || existing === null ? job : existing,
        );
      }
    };
    socket.on("activity:stage-changed", updateStage);
    socket.on("question:state-changed", updateQuestion);
    socket.on("teacher:ranking", updateRanking);
    socket.on("settlement:available", updateSettlement);
    socket.on("write-back:status", updateWriteBack);
    socket.connect();

    void requestJson<ActivityView | null>("/api/activities/current", {
      headers: authHeaders,
    })
      .then((result) => {
        if (active) {
          setCurrent(result);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "讀取活動失敗");
        }
      });

    return () => {
      active = false;
      socket.close();
    };
  }, [token]);

  async function importWorkbook(confirmReset = false) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await requestJson<ActivityView>("/api/guided-notes/import", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ spreadsheetId, confirmReset }),
      });
      setCurrent(result);
      setRankingRows([]);
      setSettlementResult(null);
      setWriteBackJob(null);
      setNotice("Guided Notes 匯入完成。");
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409 && !confirmReset) {
        if (window.confirm("目前活動及其作答資料將被清除。要繼續匯入嗎？")) {
          await importWorkbook(true);
        }
      } else {
        setError(reason instanceof Error ? reason.message : "Guided Notes 匯入失敗");
      }
    } finally {
      setBusy(false);
    }
  }

  async function onImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await importWorkbook();
  }

  async function startActivity() {
    setBusy(true);
    setError(null);
    try {
      const result = await requestJson<{ activity: Activity }>(
        "/api/activities/start",
        { method: "POST", headers: authHeaders },
      );
      setCurrent((view) =>
        view ? { ...view, activity: result.activity } : view,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "活動啟動失敗");
    } finally {
      setBusy(false);
    }
  }

  async function setQuestionState(
    questionNumber: number,
    state: QuestionState,
  ) {
    setBusy(true);
    setError(null);
    try {
      const result = await requestJson<{
        question: Question;
      }>(`/api/activities/questions/${questionNumber}/state`, {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({ state }),
      });
      setCurrent((view) =>
        view
          ? {
              ...view,
              questions: view.questions.map((question) =>
                question.questionNumber === questionNumber
                  ? result.question
                  : question,
              ),
            }
          : view,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "題目狀態更新失敗");
    } finally {
      setBusy(false);
    }
  }

  async function settleActivity() {
    setBusy(true);
    setError(null);
    try {
      const result = await requestJson<SettlementSnapshot>(
        "/api/activities/settle",
        { method: "POST", headers: authHeaders },
      );
      setSettlementResult({
        activityStage: "Settled",
        winners: result.winners,
        ownGroupWins: null,
      });
      setCurrent((view) =>
        view ? { ...view, activity: result.activity } : view,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "活動結算失敗");
    } finally {
      setBusy(false);
    }
  }

  async function startWriteBack() {
    setBusy(true);
    setError(null);
    try {
      const job = await requestJson<WriteBackJob>(
        "/api/activities/write-back",
        { method: "POST", headers: authHeaders },
      );
      setWriteBackJob((existing) =>
        existing?.id === job.id ? existing : job,
      );
      setNotice("Guided Notes 寫回工作已排入佇列。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Guided Notes 寫回失敗");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <button className="back-button" onClick={onBack}>
        登出
      </button>
      <h1>教師活動管理</h1>
      <form className="form-grid" onSubmit={onImport}>
        <label>
          Google Sheets 試算表 ID
          <input
            value={spreadsheetId}
            onChange={(event) => setSpreadsheetId(event.target.value)}
            required
          />
        </label>
        <button disabled={busy} type="submit">
          匯入 Guided Notes
        </button>
      </form>
      {current && (
        <section aria-label="目前活動">
          <h2>目前活動：{activityStageLabel(current.activity.stage)}</h2>
          {current.activity.stage === "Preparing" && (
            <button disabled={busy} onClick={startActivity}>
              開始活動
            </button>
          )}
          <ol className="question-list">
            {current.questions.map((question) => (
              <li key={question.id}>
                <span>
                  第 {question.questionNumber} 題：
                  {questionStateLabel(question.state)}
                </span>
                <button
                  disabled={busy || current.activity.stage !== "Running"}
                  onClick={() =>
                    void setQuestionState(
                      question.questionNumber,
                      question.state === "Open" ? "Closed" : "Open",
                    )
                  }
                >
                  {question.state === "Open" ? "關閉題目" : "開啟題目"}
                </button>
              </li>
            ))}
          </ol>
          <LiveRanking rows={rankingRows} />
          <Settlement
            stage={current.activity.stage}
            busy={busy}
            result={settlementResult}
            onSettle={() => void settleActivity()}
          />
          <WriteBack
            stage={current.activity.stage}
            job={writeBackJob}
            busy={busy}
            onStart={() => void startWriteBack()}
          />
        </section>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
