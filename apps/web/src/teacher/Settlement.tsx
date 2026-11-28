import type { ActivityStage, SettlementAvailable } from "@classroom/shared";
import { activityStageLabel } from "../shared/status-labels.js";

interface SettlementProps {
  stage: ActivityStage;
  busy: boolean;
  result: SettlementAvailable | null;
  onSettle: () => void;
}

export function Settlement({
  stage,
  busy,
  result,
  onSettle,
}: SettlementProps) {
  return (
    <section aria-label="活動結算">
      <h2>活動結算：{activityStageLabel(stage)}</h2>
      {stage === "Running" && (
        <button disabled={busy} onClick={onSettle}>
          結算活動
        </button>
      )}
      {stage === "Settled" && (
        <p role="status">活動已結算</p>
      )}
      {result && (
        <ol>
          {result.winners.map((winner) => (
            <li key={winner.questionNumber}>
              第 {winner.questionNumber} 題：
              {winner.studentId && winner.groupName
                ? `第一名 ${winner.studentId}・${winner.groupName}`
                : "無有效作答"}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
