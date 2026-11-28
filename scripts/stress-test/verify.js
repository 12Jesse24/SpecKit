import assert from "node:assert/strict";

function compareRank(left, right) {
  const leftTime = BigInt(left.judgedAtNs);
  const rightTime = BigInt(right.judgedAtNs);
  if (leftTime < rightTime) {
    return -1;
  }
  if (leftTime > rightTime) {
    return 1;
  }
  return left.sequence - right.sequence;
}

export function verifyStressResults(database, activityId, expectedCount) {
  const students = database
    .prepare("SELECT studentId, groupName FROM Student WHERE activityId = ?")
    .all(activityId);
  const submissions = database
    .prepare(
      `SELECT sequence, studentId, questionNumber, receivedAtNs, judgedAtNs,
              acceptedState, provisionalWinner
       FROM Submission WHERE activityId = ?`,
    )
    .all(activityId);
  const queueEntries = database
    .prepare(
      `SELECT sequence, status FROM SubmissionQueue
       WHERE submissionId IN (
         SELECT id FROM Submission WHERE activityId = ?
       )
       ORDER BY sequence`,
    )
    .all(activityId);

  assert.equal(students.length, expectedCount, "virtual student count");
  assert.equal(
    new Set(students.map(({ studentId }) => studentId)).size,
    expectedCount,
    "student IDs must be unique",
  );
  assert.equal(submissions.length, expectedCount, "received submission count");
  assert.equal(queueEntries.length, expectedCount, "queued submission count");

  const bySequence = [...submissions].sort(
    (left, right) => left.sequence - right.sequence,
  );
  assert.equal(
    new Set(bySequence.map(({ sequence }) => sequence)).size,
    expectedCount,
    "submission sequences must be unique",
  );
  bySequence.forEach(({ sequence }, index) => {
    assert.equal(sequence, index + 1, "submission sequences must be continuous");
  });
  assert.ok(
    bySequence.every(({ questionNumber, acceptedState }) =>
      questionNumber === 1 && acceptedState === "Submitted",
    ),
    "all answers must be valid submissions for the same question",
  );
  assert.ok(
    bySequence.every(
      ({ receivedAtNs, judgedAtNs }) =>
        BigInt(receivedAtNs) === BigInt(judgedAtNs),
    ),
    "core judgment time must equal server receive time",
  );
  assert.ok(
    queueEntries.every(
      ({ status }, index) =>
        status === "Done" && queueEntries[index].sequence === index + 1,
    ),
    "every queued submission must be processed in continuous sequence order",
  );

  const expectedRanking = [...submissions].sort(compareRank);
  const provisionalWinners = submissions.filter(
    ({ provisionalWinner }) => provisionalWinner === 1,
  );
  assert.equal(provisionalWinners.length, 1, "there must be one provisional winner");
  assert.equal(
    provisionalWinners[0].sequence,
    expectedRanking[0].sequence,
    "provisional winner must match judgedAtNs then sequence ordering",
  );

  return {
    students: students.length,
    submissions: submissions.length,
    queueEntries: queueEntries.length,
    winnerSequence: expectedRanking[0].sequence,
  };
}
