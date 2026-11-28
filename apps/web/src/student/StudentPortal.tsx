import type { ReconnectState, SettlementAvailable } from "@classroom/shared";
import { useCallback, useMemo, useState, type FormEvent } from "react";
import { requestJson } from "../shared/api.js";
import { createSocket, useReconnectState } from "../shared/socket.js";
import {
  activityStageLabel,
  questionStateLabel,
  submissionStateLabel,
} from "../shared/status-labels.js";
import { AnswerForm } from "./AnswerForm.js";
import { SettlementResult } from "./SettlementResult.js";

interface LoginResponse {
  token: string;
  state: ReconnectState;
  waitingMessage: string | null;
}

interface StudentPortalProps {
  onBack: () => void;
  onLogout: () => void;
}

interface StoredStudentSession {
  token: string;
  state: ReconnectState | null;
}

interface StudentSessionViewProps {
  token: string;
  initialState: ReconnectState | null;
  onLogout: () => void;
}

export function StudentPortal({ onBack, onLogout }: StudentPortalProps) {
  const savedToken = sessionStorage.getItem("studentToken");
  const [session, setSession] = useState<StoredStudentSession | null>(
    savedToken
      ? { token: savedToken, state: null }
      : null,
  );
  const [studentId, setStudentId] = useState("");
  const [groupName, setGroupName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await requestJson<LoginResponse>("/api/students/login", {
        method: "POST",
        body: JSON.stringify({ studentId, groupName }),
      });
      sessionStorage.setItem("studentToken", result.token);
      setSession({ token: result.token, state: result.state });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "學生登入失敗");
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    sessionStorage.removeItem("studentToken");
    setSession(null);
    onLogout();
  }

  if (session) {
    return (
      <StudentSessionView
        token={session.token}
        initialState={session.state}
        onLogout={logout}
      />
    );
  }

  return (
    <main>
      <button className="back-button" onClick={onBack}>
        返回身分選擇
      </button>
      <h1>學生登入</h1>
      <form className="form-grid" onSubmit={login}>
        <label>
          學號
          <input
            autoComplete="username"
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
            required
          />
        </label>
        <label>
          組別
          <input
            value={groupName}
            onChange={(event) => setGroupName(event.target.value)}
            required
          />
        </label>
        <button disabled={busy} type="submit">
          {busy ? "登入中…" : "登入"}
        </button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}

function StudentSessionView({
  token,
  initialState,
  onLogout,
}: StudentSessionViewProps) {
  const socket = useMemo(() => createSocket(undefined, token), [token]);
  const restoreState = useCallback(
    () =>
      requestJson<{ state: ReconnectState }>("/api/students/reconnect", {
        headers: { Authorization: `Bearer ${token}` },
      }).then(({ state }) => state),
    [token],
  );
  const { state, error, updateSubmission, settlement } = useReconnectState(
    socket,
    restoreState,
    initialState,
  );

  if (!state) {
    return (
      <main>
        <h1>正在還原學生狀態</h1>
        {error && <p className="error" role="alert">{error}</p>}
        <button onClick={onLogout}>重新登入</button>
      </main>
    );
  }

  const waiting = !state.questionStates.some(
    (question) => question.state === "Open",
  );
  return (
    <main>
      <button className="back-button" onClick={onLogout}>
        登出
      </button>
      <h1>學生狀態</h1>
      <p>學號：{state.studentId}</p>
      <p>組別：{state.groupName}</p>
      <p>活動階段：{activityStageLabel(state.activityStage)}</p>
      {state.activityStage === "Settled" ? (
        <p role="status">活動已結算</p>
      ) : waiting ? (
        <p role="status">等待老師發布題目</p>
      ) : (
        <p role="status">老師已發布題目。</p>
      )}
      <section aria-label="題目狀態">
        <h2>題目狀態</h2>
        <ul className="question-status-list">
          {state.questionStates.map((question) => (
            <li key={question.questionNumber}>
              第 {question.questionNumber} 題：
              {questionStateLabel(question.state)}
              {question.state === "Open" && (
                <AnswerForm
                  token={token}
                  studentId={state.studentId}
                  questionNumber={question.questionNumber}
                  socket={socket}
                  existing={state.ownSubmissions.find(
                    (submission) =>
                      submission.questionNumber === question.questionNumber,
                  )}
                  onStatusChange={updateSubmission}
                />
              )}
            </li>
          ))}
        </ul>
      </section>
      {state.activityStage === "Settled" &&
        (settlement ? (
          <SettlementResult result={settlement} />
        ) : (
          <p role="status">正在載入結算結果</p>
        ))}
      {state.ownSubmissions.some(
        (submission) =>
          !state.questionStates.some(
            (question) =>
              question.questionNumber === submission.questionNumber &&
              question.state === "Open",
          ),
      ) && (
        <section aria-label="自己的作答紀錄">
          <h2>自己的作答紀錄</h2>
          <ul>
            {state.ownSubmissions
              .filter(
                (submission) =>
                  !state.questionStates.some(
                    (question) =>
                      question.questionNumber === submission.questionNumber &&
                      question.state === "Open",
                  ),
              )
              .map((submission) => (
              <li key={submission.questionNumber}>
                第 {submission.questionNumber} 題：
                {submissionStateLabel(submission.acceptedState)}
                {submission.answerText ? ` — ${submission.answerText}` : ""}
                {submission.invalidReason
                  ? `（未計入：${submission.invalidReason}）`
                  : ""}
              </li>
              ))}
          </ul>
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
