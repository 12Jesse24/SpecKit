import 'dotenv/config';
import { google } from 'googleapis';

const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });
const spreadsheetId = process.env.TEST_SPREADSHEET_ID;

const meta = await sheets.spreadsheets.get({ spreadsheetId });
const tab = meta.data.sheets[0].properties.title;
const res = await sheets.spreadsheets.values.get({
  spreadsheetId,
  range: `'${tab}'`,
  valueRenderOption: 'FORMULA',
});
(res.data.values ?? []).forEach((row, r) =>
  row.forEach((cell, c) => {
    if (cell !== '') console.log(`R${r + 1}C${c + 1}: ${JSON.stringify(cell)}`);
  })
);