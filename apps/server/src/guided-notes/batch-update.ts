export interface WriteBackValue {
  sheetName: string;
  row: number;
  column: number;
  isMerged: boolean;
  placeholderText: string | null;
  value: string;
}

interface GoogleSheetsBatchUpdateParameters {
  spreadsheetId: string;
  requestBody: {
    valueInputOption: "RAW";
    data: Array<{
      range: string;
      majorDimension: "ROWS";
      values: string[][];
    }>;
  };
}

export interface GoogleSheetsBatchUpdateClient {
  spreadsheets: {
    values: {
      batchUpdate(
        parameters: GoogleSheetsBatchUpdateParameters,
      ): Promise<unknown>;
    };
  };
}

function columnName(column: number): string {
  if (!Number.isSafeInteger(column) || column < 1) {
    throw new RangeError("Google Sheets column must be a positive integer");
  }

  let value = column;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function toA1Range(value: WriteBackValue): string {
  if (!Number.isSafeInteger(value.row) || value.row < 1) {
    throw new RangeError("Google Sheets row must be a positive integer");
  }
  const sheetName = `'${value.sheetName.replace(/'/g, "''")}'`;
  return `${sheetName}!${columnName(value.column)}${value.row}`;
}

export function createGoogleSheetsBatchWriter(
  client: GoogleSheetsBatchUpdateClient,
): (spreadsheetId: string, values: WriteBackValue[]) => Promise<void> {
  return async (spreadsheetId, values) => {
    if (values.length === 0) {
      return;
    }

    await client.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data: values.map((value) => ({
          range: toA1Range(value),
          majorDimension: "ROWS",
          values: [[value.value]],
        })),
      },
    });
  };
}
