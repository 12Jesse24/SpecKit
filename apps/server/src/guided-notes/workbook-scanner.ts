export interface MergeRange {
  startRowIndex: number;
  endRowIndex: number;
  startColumnIndex: number;
  endColumnIndex: number;
}

export interface SheetSnapshot {
  title: string;
  rows: string[][];
  merges: MergeRange[];
}

export interface WorkbookSnapshot {
  sheets: SheetSnapshot[];
}

export interface ScannedAnswerLocation {
  questionNumber: number;
  subIndex: null;
  sheetName: string;
  row: number;
  column: number;
  isMerged: boolean;
  placeholderText: string | null;
}

export interface ScannedQuestion {
  questionNumber: number;
  prompt: null;
  order: number;
  answerLocations: ScannedAnswerLocation[];
}

export interface ScannedWorkbook {
  questions: ScannedQuestion[];
}

export type WorkbookScanErrorCode =
  | "MISSING_HEADER"
  | "AMBIGUOUS_HEADER"
  | "NO_QUESTIONS"
  | "DUPLICATE_QUESTION_NUMBER"
  | "NON_CONSECUTIVE_QUESTION_NUMBERS"
  | "UNSUPPORTED_QUESTION_SET"
  | "INVALID_QUESTION_NUMBER"
  | "INVALID_ANSWER_CELL";

export class WorkbookScanError extends Error {
  constructor(
    readonly code: WorkbookScanErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WorkbookScanError";
  }
}

interface LocatedQuestion extends ScannedQuestion {
  location: ScannedAnswerLocation;
}

function cellValue(rows: string[][], row: number, column: number): string {
  return rows[row]?.[column]?.trim() ?? "";
}

function numericQuestionNumber(value: string): number | null {
  if (!value) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function findMerge(
  merges: MergeRange[],
  row: number,
  column: number,
): MergeRange | undefined {
  return merges.find(
    (range) =>
      row >= range.startRowIndex &&
      row < range.endRowIndex &&
      column >= range.startColumnIndex &&
      column < range.endColumnIndex,
  );
}

function isPlaceholder(value: string): boolean {
  return /_+|\{\{[^}]*\}\}|（\s*\d+\s*）|\(\s*\d+\s*\)/u.test(value);
}

function placeholderPrefix(value: string): string | null {
  const match = /_+|\{\{[^}]*\}\}|（\s*\d+\s*）|\(\s*\d+\s*\)/u.exec(value);
  return match ? value.slice(0, match.index + match[0].length) : null;
}

export function scanWorkbook(
  workbook: WorkbookSnapshot,
  options: { allowPopulatedAnswerCells?: boolean } = {},
): ScannedWorkbook {
  const headerRows: Array<{
    sheet: SheetSnapshot;
    row: number;
    questionColumn: number;
    answerColumn: number;
  }> = [];

  for (const sheet of workbook.sheets) {
    for (let row = 0; row < sheet.rows.length; row++) {
      const questionColumns: number[] = [];
      const answerColumns: number[] = [];
      for (let column = 0; column < (sheet.rows[row]?.length ?? 0); column++) {
        const header = cellValue(sheet.rows, row, column);
        if (header === "題號") {
          questionColumns.push(column);
        }
        if (header === "作答") {
          answerColumns.push(column);
        }
      }

      if (questionColumns.length && answerColumns.length) {
        if (questionColumns.length !== 1 || answerColumns.length !== 1) {
          throw new WorkbookScanError(
            "AMBIGUOUS_HEADER",
            `Worksheet "${sheet.title}" has multiple 題號 or 作答 header columns`,
          );
        }
        headerRows.push({
          sheet,
          row,
          questionColumn: questionColumns[0],
          answerColumn: answerColumns[0],
        });
      }
    }
  }

  if (headerRows.length === 0) {
    throw new WorkbookScanError(
      "MISSING_HEADER",
      "找不到同一列同時包含「題號」與「作答」的表頭",
    );
  }

  const locatedQuestions: LocatedQuestion[] = [];
  for (const { sheet, row: headerRow, questionColumn, answerColumn } of headerRows) {
    for (let row = headerRow + 1; row < sheet.rows.length; row++) {
      const questionNumber = numericQuestionNumber(
        cellValue(sheet.rows, row, questionColumn),
      );
      if (questionNumber === null) {
        continue;
      }
      if (!Number.isInteger(questionNumber) || questionNumber < 1) {
        throw new WorkbookScanError(
          "INVALID_QUESTION_NUMBER",
          `Worksheet "${sheet.title}" row ${row + 1} has an invalid question number`,
        );
      }

      const questionMerge = findMerge(sheet.merges, row, questionColumn);
      if (
        questionMerge &&
        questionMerge.endRowIndex - questionMerge.startRowIndex > 1
      ) {
        throw new WorkbookScanError(
          "UNSUPPORTED_QUESTION_SET",
          "題組範本尚未支援：題號儲存格跨列合併",
        );
      }

      const answerMerge = findMerge(sheet.merges, row, answerColumn);
      if (answerMerge && answerMerge.endRowIndex - answerMerge.startRowIndex > 1) {
        throw new WorkbookScanError(
          "UNSUPPORTED_QUESTION_SET",
          "題組範本尚未支援：作答格跨列合併",
        );
      }

      const locationRow = answerMerge?.startRowIndex ?? row;
      const locationColumn = answerMerge?.startColumnIndex ?? answerColumn;
      if (locationRow !== row) {
        throw new WorkbookScanError(
          "UNSUPPORTED_QUESTION_SET",
          "題組範本尚未支援：作答格與題號不在同一列",
        );
      }

      const answerText = cellValue(sheet.rows, locationRow, locationColumn);
      if (
        answerText &&
        !isPlaceholder(answerText) &&
        !options.allowPopulatedAnswerCells
      ) {
        throw new WorkbookScanError(
          "INVALID_ANSWER_CELL",
          `Worksheet "${sheet.title}" row ${row + 1} 作答格須為空白或含有支援的佔位符`,
        );
      }

      const location: ScannedAnswerLocation = {
        questionNumber,
        subIndex: null,
        sheetName: sheet.title,
        row: locationRow + 1,
        column: locationColumn + 1,
        isMerged: Boolean(answerMerge),
        placeholderText: placeholderPrefix(answerText),
      };
      locatedQuestions.push({
        questionNumber,
        prompt: null,
        order: questionNumber,
        answerLocations: [location],
        location,
      });
    }
  }

  if (locatedQuestions.length === 0) {
    throw new WorkbookScanError(
      "NO_QUESTIONS",
      "表頭下方找不到數字題號",
    );
  }

  const numbers = locatedQuestions.map(({ questionNumber }) => questionNumber);
  if (new Set(numbers).size !== numbers.length) {
    throw new WorkbookScanError(
      "DUPLICATE_QUESTION_NUMBER",
      "題號重複，請確認整份試算表中的題號唯一",
    );
  }

  locatedQuestions.sort((left, right) => left.questionNumber - right.questionNumber);
  for (let index = 0; index < locatedQuestions.length; index++) {
    if (locatedQuestions[index].questionNumber !== index + 1) {
      throw new WorkbookScanError(
        "NON_CONSECUTIVE_QUESTION_NUMBERS",
        "題號必須從 1 開始且連續，不可缺號",
      );
    }
  }

  return {
    questions: locatedQuestions.map(({ location: _location, ...question }) => question),
  };
}
