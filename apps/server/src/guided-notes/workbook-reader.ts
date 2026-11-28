import type { sheets_v4 } from "googleapis";
import { google } from "googleapis";
import type {
  MergeRange,
  WorkbookSnapshot,
} from "./workbook-scanner.js";

function quoteSheetName(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

export async function readWorkbook(
  client: ReturnType<typeof google.sheets>,
  spreadsheetId: string,
): Promise<WorkbookSnapshot> {
  const metadata = await client.spreadsheets.get({
    spreadsheetId,
    fields: "sheets(properties(title),merges)",
  });
  const metadataSheets = metadata.data.sheets ?? [];
  const sheets = await Promise.all(
    metadataSheets.map(async (metadataSheet) => {
      const title = metadataSheet.properties?.title;
      if (!title) {
        throw new Error("Google Sheets returned a worksheet without a title");
      }

      const response = await client.spreadsheets.values.get({
        spreadsheetId,
        range: quoteSheetName(title),
        valueRenderOption: "FORMATTED_VALUE",
      });
      const rows = (response.data.values ?? []).map((row) =>
        row.map((value) => (value === null || value === undefined ? "" : String(value))),
      );
      const merges: MergeRange[] = (metadataSheet.merges ?? []).map((merge) => ({
        startRowIndex: merge.startRowIndex ?? 0,
        endRowIndex: merge.endRowIndex ?? 0,
        startColumnIndex: merge.startColumnIndex ?? 0,
        endColumnIndex: merge.endColumnIndex ?? 0,
      }));

      return { title, rows, merges };
    }),
  );

  return { sheets };
}
