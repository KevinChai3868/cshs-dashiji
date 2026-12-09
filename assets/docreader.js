/* 舊版 Word（.doc, Word 97-2003）文字擷取：讀取 OLE 容器中的 piece table。
 * 需要 SheetJS 的 CFB（lib/xlsx.full.min.js 內含）。 */
(function (root) {
  'use strict';
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216; }
  function bytes(x) { return x instanceof Uint8Array ? x : new Uint8Array(x); }

  function docToText(u8, CFB) {
    var cfb = CFB.read(u8, { type: 'array' });
    var wdE = CFB.find(cfb, 'WordDocument');
    if (!wdE) throw new Error('不是 Word 97-2003 文件');
    var wd = bytes(wdE.content);
    if (u16(wd, 0) !== 0xA5EC) throw new Error('Word 文件格式無法辨識');
    var flags = u16(wd, 0x0A);
    if (flags & 0x0100) throw new Error('此 Word 檔有加密保護，請先移除密碼');
    var tblE = CFB.find(cfb, (flags & 0x0200) ? '1Table' : '0Table');
    if (!tblE) throw new Error('Word 文件缺少 Table 資料流');
    var tbl = bytes(tblE.content);
    var csw = u16(wd, 32);
    var lwStart = 32 + 2 + csw * 2 + 2;
    var cslw = u16(wd, lwStart - 2);
    var ccpText = u32(wd, lwStart + 12);
    var rg = lwStart + cslw * 4 + 2;
    var fcClx = u32(wd, rg + 33 * 8), lcbClx = u32(wd, rg + 33 * 8 + 4);
    var p = fcClx, end = fcClx + lcbClx;
    while (p < end && tbl[p] === 1) { p += 3 + u16(tbl, p + 1); }
    if (tbl[p] !== 2) throw new Error('Word 文件結構無法解析');
    var lcb = u32(tbl, p + 1); p += 5;
    var n = (lcb - 4) / 12;
    var cps = []; for (var i = 0; i <= n; i++) cps.push(u32(tbl, p + i * 4));
    var pcdBase = p + (n + 1) * 4;
    var out = '';
    var cp1252 = new TextDecoder('windows-1252'), utf16 = new TextDecoder('utf-16le');
    for (var k = 0; k < n; k++) {
      var cpStart = cps[k], cpEnd = cps[k + 1];
      if (cpStart >= ccpText) break;
      cpEnd = Math.min(cpEnd, ccpText);
      var fc = u32(tbl, pcdBase + k * 8 + 2);
      var len = cpEnd - cpStart;
      if (fc & 0x40000000) { var off = (fc & 0x3FFFFFFF) / 2; out += cp1252.decode(wd.subarray(off, off + len)); }
      else { out += utf16.decode(wd.subarray(fc, fc + len * 2)); }
    }
    // 欄位碼：\x13 代碼 \x14 結果 \x15 → 只留結果
    var res = '', depth = 0, inCode = [];
    for (var j = 0; j < out.length; j++) {
      var c = out[j];
      if (c === '\x13') { inCode.push(true); continue; }
      if (c === '\x14') { if (inCode.length) inCode[inCode.length - 1] = false; continue; }
      if (c === '\x15') { inCode.pop(); continue; }
      if (inCode.length && inCode[inCode.length - 1]) continue;
      res += c;
    }
    return res.replace(/\x07\r?/g, '\t').replace(/\t{2,}/g, '\t\n').replace(/[\x0B]/g, ' ').replace(/[\x0C]/g, '\r')
      .replace(/[\x01\x02\x03\x04\x05\x08\x1E\x1F]/g, '').replace(/\r/g, '\n');
  }
  var api = { docToText: docToText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DSJDoc = api;
})(this);
