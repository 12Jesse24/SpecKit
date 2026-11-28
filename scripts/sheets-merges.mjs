import 'dotenv/config';
import { google } from 'googleapis';

const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });
const spreadsheetId = process.env.TEST_SPREADSHEET_ID;

const col = (n) => {
  let s = '';
  n++;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const meta = await sheets.spreadsheets.get({
  spreadsheetId,
  fields: 'sheets(properties(title,gridProperties),merges)',
});
for (const sh of meta.data.sheets) {
  console.log('工作表:', sh.properties.title, JSON.stringify(sh.properties.gridProperties));
  for (const m of sh.merges ?? []) {
    console.log(`合併: ${col(m.startColumnIndex)}${m.startRowIndex + 1}:${col(m.endColumnIndex - 1)}${m.endRowIndex}`);
  }
}