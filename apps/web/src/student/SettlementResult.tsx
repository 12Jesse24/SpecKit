import type { SettlementAvailable } from "@classroom/shared";

interface SettlementResultProps {
  result: SettlementAvailable;
}

export function SettlementResult({ result }: SettlementResultProps) {
  return (
    <section aria-label="結算結果">
      <h2>結算結果</h2>
      <ul>
        {result.winners.map((winner) => {
          const ownGroupWon =
            result.ownGroupWins?.find(
              ({ questionNumber }) =>
                questionNumber === winner.questionNumber,
            )?.won ?? false;
          return (
            <li key={winner.questionNumber}>
              第 {winner.questionNumber} 題：
              {winner.studentId && winner.groupName
                ? `第一名 ${winner.studentId}・${winner.groupName}`
                : "無有效作答"}
              ；{ownGroupWon ? "我們組搶答成功" : "我們組未搶到"}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
