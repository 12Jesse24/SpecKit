import type {
  ReconnectState,
  StudentSubmissionStatus,
  SubmissionReceiptResult,
} from "@classroom/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Socket } from "socket.io-client";
import { requestJson } from "../shared/api.js";
import { retrySubmission } from "../shared/retry.js";

interface AnswerFormProps {
  token: string;
  studentId: string;
  questionNumber: number;
  socket: Socket;
  existing?: ReconnectState["ownSubmissions"][number];
  onStatusChange: (status: StudentSubmissionStatus) => void;
}

function toStudentStatus(
  submission: ReconnectState["ownSubmissions"][number],
): StudentSubmissionStatus {
  return {
    questionNumber: submission.questionNumber,
    answerText: submission.answerText,
    acceptedState: submission.acceptedState,
    invalidReason: submission.invalidReason,
    locked: true,
  };
}

function statusMessage(status: StudentSubmissionStatus): string {
  switch (status.acceptedState) {
    case "Queued":
    case "Submitted":
      return "已送出";
    case "Closed":
      return "已截止";
    case "Invalid":
      return `未計入：${status.invalidReason ?? "答案無效"}`;
  }
}

export function AnswerForm({
  token,
  studentId,
  questionNumber,
  socket,
  existing,
  onStatusChange,
}: AnswerFormProps) {
  const [answerText, setAnswerText] = useState(existing?.answerText ?? "");
  const [status, setStatus] = useState<StudentSubmissionStatus | null>(
    existing ? toStudentStatus(existing) : null,
  );
  const [locked, setLocked] = useState(Boolean(existing));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!existing) {
      return;
    }
    const restored = toStudentStatus(existing);
    setStatus(restored);
    setAnswerText(restored.answerText);
    setLocked(true);
  }, [existing]);

  useEffect(() => {
    const handleStatus = (update: StudentSubmissionStatus) => {
      if (update.questionNumber !== questionNumber) {
        return;
      }
      setStatus(update);
      setAnswerText(update.answerText);
      setLocked(true);
      setSending(false);
      setError(null);
      onStatusChange(update);
    };
    socket.on("student:submission-status", handleStatus);
    return () => {
      socket.off("student:submission-status", handleStatus);
      controller.current?.abort();
    };
  }, [onStatusChange, questionNumber, socket]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!answerText.trim()) {
      setError("請先輸入答案");
      return;
    }
    if (locked) {
      return;
    }

    setLocked(true);
    setSending(true);
    setError(null);
    const currentController = new AbortController();
    controller.current = currentController;
    try {
      const result = await retrySubmission(
        { studentId, questionNumber },
        (key, signal) =>
          requestJson<SubmissionReceiptResult>(
            `/api/activities/questions/${key.questionNumber}/submissions`,
            {
              method: "POST",
              headers: { Authorization: `Bearer ${token}` },
              body: JSON.stringify({ answerText }),
              signal,
            },
          ),
        currentController.signal,
      );
      setStatus(result);
      setAnswerText(result.answerText);
      setSending(false);
      onStatusChange(result);
    } catch (reason) {
      if (!currentController.signal.aborted) {
        setError(reason instanceof Error ? reason.message : "送出失敗");
        setSending(false);
      }
    } finally {
      if (controller.current === currentController) {
        controller.current = null;
      }
    }
  }

  return (
    <section className="answer-form" aria-label={`第 ${questionNumber} 題作答`}>
      <h3>第 {questionNumber} 題作答</h3>
      {locked ? (
        <p role="status">{sending ? "傳送中" : status ? statusMessage(status) : "傳送中"}</p>
      ) : (
        <form className="form-grid" onSubmit={submit}>
          <label>
            答案
            <textarea
              value={answerText}
              onChange={(event) => setAnswerText(event.target.value)}
              rows={4}
            />
          </label>
          <button disabled={sending} type="submit">
            送出答案
          </button>
        </form>
      )}
      {status?.answerText && <p>你的答案：{status.answerText}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
