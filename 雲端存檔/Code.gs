/**
 * 臺中市立清水高中大事紀整理平台：雲端累積存檔（Google 試算表）
 * 使用方式請見同資料夾「雲端存檔設定步驟.txt」。
 *
 * 平台每次上傳「通過」與「修訂」的項目：
 *   - 新項目：加到最後一列
 *   - 已上傳過的項目（系統編號相同）：更新內容，不會重複
 */

// ★ 通行碼：請改成只有你們知道的一串文字，並在平台的「通行碼」欄填入相同文字。
const TOKEN = '請改成自訂通行碼';

const SHEET_NAME = '大事紀累積總表';
const HEADERS = ['系統編號', '日期', '日期(西元)', '符合類別', '負責處室', '內容紀要', '審查結果', '審查意見', '來源檔案', '會議日期', '最後上傳時間'];

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME, 0);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#e8eef7');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 110); sh.setColumnWidth(2, 120); sh.setColumnWidth(4, 220); sh.setColumnWidth(6, 520); sh.setColumnWidth(8, 200);
    sh.getRange('A:K').setNumberFormat('@');  // 全部以文字儲存，避免日期被自動轉換
    sh.getRange('F:F').setWrap(true);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// 平台「測試連線」用
function doGet(e) {
  const token = e && e.parameter && e.parameter.token;
  if (token !== TOKEN) return json_({ ok: false, error: '通行碼錯誤' });
  const sh = getSheet_();
  return json_({ ok: true, total: Math.max(sh.getLastRow() - 1, 0), url: SpreadsheetApp.getActiveSpreadsheet().getUrl() });
}

// 平台「存到雲端」用
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const data = JSON.parse(e.postData.contents);
    if (data.token !== TOKEN) return json_({ ok: false, error: '通行碼錯誤' });
    const sh = getSheet_();
    const last = sh.getLastRow();
    const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    const now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
    let added = 0, updated = 0;
    const toAppend = [];
    (data.rows || []).forEach(function (r) {
      const row = [r.id, r.date, r.isoDate, r.category, r.unit, r.summary, r.review, r.comment, r.file, data.meetingDate || '', now].map(function (v) { return v == null ? '' : String(v); });
      const i = ids.indexOf(String(r.id));
      if (i >= 0) { sh.getRange(i + 2, 1, 1, row.length).setValues([row]); updated++; }
      else { toAppend.push(row); ids.push(String(r.id)); added++; }
    });
    if (toAppend.length) sh.getRange(sh.getLastRow() + 1, 1, toAppend.length, HEADERS.length).setValues(toAppend);
    // 依西元日期排序（空白日期排最後）
    const n = sh.getLastRow() - 1;
    if (n > 1) sh.getRange(2, 1, n, HEADERS.length).sort([{ column: 3, ascending: true }]);
    return json_({ ok: true, added: added, updated: updated, total: sh.getLastRow() - 1, url: SpreadsheetApp.getActiveSpreadsheet().getUrl() });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
