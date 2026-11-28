import 'dotenv/config';
import { google } from 'googleapis';

const auth = new google.auth.GoogleAuth({
  keyFile: process.env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });
const spreadsheetId = process.env.TEST_SPREADSHEET_ID;

// 1. 讀取試算表資訊
const meta = await sheets.spreadsheets.get({ spreadsheetId });
const tab = meta.data.sheets[0].properties.title;
console.log('試算表名稱:', meta.data.properties.title);
console.log('第一個工作表:', tab);

// 2. 讀取全部內容，並找出疑似填空格
const read = await sheets.spreadsheets.values.get({
  spreadsheetId,
  range: `'${tab}'`,
});
const rows = read.data.values ?? [];
console.log('讀到列數:', rows.length);
rows.forEach((row, r) =>
  row.forEach((cell, c) => {
    if (/_{2,}|\{\{.*\}\}|\[.*\]|（\s*）|\(\s*\)/.test(cell)) {
      console.log(`疑似填空格 第${r + 1}列第${c + 1}欄:`, cell);
    }
  })
);

// 3. 寫入測試（寫在很遠的格子，不會影響內容），再讀回、再清除
const testRange = `'${tab}'!Z1`;
await sheets.spreadsheets.values.update({
  spreadsheetId,
  range: testRange,
  valueInputOption: 'RAW',
  requestBody: { values: [['API write test']] },
});
const back = await sheets.spreadsheets.values.get({ spreadsheetId, range: testRange });
console.log('寫入後讀回:', back.data.values);
await sheets.spreadsheets.values.clear({ spreadsheetId, range: testRange });
console.log('測試完成，已清除測試內容');