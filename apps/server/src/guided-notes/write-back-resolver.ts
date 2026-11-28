import type { Question } from "@classroom/shared";
import type { WriteBackValue } from "./batch-update.js";
import {
  scanWorkbook,
  type WorkbookSnapshot,
} from "./workbook-scanner.js";

export interface ConfirmedAnswer {
  questionNumber: number;
  answerText: string;
}

export class WriteBackResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriteBackResolutionError";
  }
}

export function resolveWriteBackValues(
  workbook: WorkbookSnapshot,
  questions: Question[],
  winners: ConfirmedAnswer[],
): WriteBackValue[] {
  const scanned = scanWorkbook(workbook, { allowPopulatedAnswerCells: true });
  const expectedNumbers = questions
    .map(({ questionNumber }) => questionNumber)
    .sort((left, right) => left - right);
  const scannedNumbers = scanned.questions.map(
    ({ questionNumber }) => questionNumber,
  );
  if (
    expectedNumbers.length !== scannedNumbers.length ||
    expectedNumbers.some((questionNumber, index) => {
      return questionNumber !== scannedNumbers[index];
    })
  ) {
    throw new WriteBackResolutionError(
      "Guided Notes 題數或題號已變更，請重新匯入後再寫回",
    );
  }

  const answerByQuestion = new Map(
    winners.map(({ questionNumber, answerText }) => [
      questionNumber,
      answerText,
    ]),
  );

  return scanned.questions.flatMap((question) => {
    const answerText = answerByQuestion.get(question.questionNumber);
    if (answerText === undefined) {
      return [];
    }
    const location = question.answerLocations[0];
    if (!location) {
      throw new WriteBackResolutionError(
        `第 ${question.questionNumber} 題找不到 Guided Notes 作答位置`,
      );
    }
    return [{
      sheetName: location.sheetName,
      row: location.row,
      column: location.column,
      isMerged: location.isMerged,
      placeholderText: location.placeholderText,
      value: `${location.placeholderText ?? ""}${answerText}`,
    }];
  });
}
