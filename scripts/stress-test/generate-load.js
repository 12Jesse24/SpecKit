export const VIRTUAL_STUDENT_COUNT = 100;
export const ANSWER_LENGTH = 2000;

export function generateLoad(count = VIRTUAL_STUDENT_COUNT) {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError("Virtual student count must be a positive integer");
  }

  return Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(3, "0");
    const studentId = `STRESS${number}`;
    const groupNumber = (index % 10) + 1;
    return {
      studentId,
      groupName: `GROUP${String(groupNumber).padStart(2, "0")}`,
      answerText: `${studentId}:`.padEnd(ANSWER_LENGTH, "X"),
    };
  });
}
