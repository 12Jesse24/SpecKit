import type { TeacherRankingRow } from "@classroom/shared";

interface LiveRankingProps {
  rows: TeacherRankingRow[];
}

function winnerLabel(row: TeacherRankingRow): string {
  if (row.confirmedWinner) {
    return "確定第一名";
  }
  if (row.provisionalWinner) {
    return "暫定第一名";
  }
  return "";
}

export function LiveRanking({ rows }: LiveRankingProps) {
  return (
    <section aria-label="即時搶答排名">
      <h2>即時搶答排名</h2>
      {rows.length === 0 ? (
        <p>目前尚無有效作答</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>題號</th>
              <th>順位</th>
              <th>學號</th>
              <th>組別</th>
              <th>答案</th>
              <th>名次狀態</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.questionNumber}-${row.rank}-${row.studentId}`}>
                <td>{row.questionNumber}</td>
                <td>{row.rank}</td>
                <td>{row.studentId}</td>
                <td>{row.groupName}</td>
                <td>{row.answerText}</td>
                <td>{winnerLabel(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
