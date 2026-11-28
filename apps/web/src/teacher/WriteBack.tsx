import type {
  ActivityStage,
  WriteBackJob,
  WriteBackState,
} from "@classroom/shared";

interface WriteBackProps {
  stage: ActivityStage;
  job: WriteBackJob | null;
  busy: boolean;
  onStart: () => void;
}

const statusLabels: Record<WriteBackState, string> = {
  Queued: "等待寫入",
  Writing: "寫入中",
  Completed: "完成",
  Failed: "失敗",
};

export function WriteBack({ stage, job, busy, onStart }: WriteBackProps) {
  if (stage !== "Settled") {
    return null;
  }

  const active = job?.status === "Queued" || job?.status === "Writing";

  return (
    <section aria-label="寫回 Google Sheets">
      <h2>寫回 Google Sheets</h2>
      <button disabled={busy || active} onClick={onStart}>
        寫回 Guided Notes
      </button>
      {job && (
        <p role="status">
          寫回狀態：{statusLabels[job.status]}（已嘗試 {job.attemptCount} 次）
        </p>
      )}
      {job?.status === "Failed" && job.lastError && (
        <p className="error" role="alert">{job.lastError}</p>
      )}
    </section>
  );
}
