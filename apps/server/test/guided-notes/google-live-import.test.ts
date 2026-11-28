import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";
import { createGoogleSheetsClient } from "../../src/guided-notes/google-sheets-client.js";
import { readWorkbook } from "../../src/guided-notes/workbook-reader.js";
import { scanWorkbook } from "../../src/guided-notes/workbook-scanner.js";

const runLiveSheetsTest = process.env.RUN_GOOGLE_SHEETS_TESTS === "1";

describe.skipIf(!runLiveSheetsTest)("configured Google Sheets import fixture", () => {
  it("reads the configured single-question template and finds its six questions", async () => {
    const spreadsheetId = process.env.TEST_SPREADSHEET_ID;
    if (!spreadsheetId) {
      throw new Error("TEST_SPREADSHEET_ID is required for the live Sheets test");
    }

    const config = loadConfig();
    const workbook = await readWorkbook(
      createGoogleSheetsClient(config),
      spreadsheetId,
    );
    const scanned = scanWorkbook(workbook);

    expect(scanned.questions).toHaveLength(6);
    expect(scanned.questions.map(({ questionNumber }) => questionNumber)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  }, 45_000);
});
