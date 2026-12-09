/* 大事紀整理平台 — 介面與檔案處理 */
(function () {
  'use strict';
  var R = window.DSJRules;
  var $ = function (s) { return document.querySelector(s); };
  var LS_ROWS = 'dsj_rows_v1', LS_SET = 'dsj_settings_v1', LS_KW = 'dsj_keywords_v1', LS_KEY = 'dsj_apikey_v1';
  var REVIEWS = ['未審', '提會討論', '通過', '修訂', '不通過'];

  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

  var state = { files: [], rows: [], cats: loadCats(), seq: 1, keys: {} };

  // ── 共用 ────────────────────────────────────────────────
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function uid() { return 'r' + Date.now().toString(36) + (state.seq++); }
  function catById(id) { for (var i = 0; i < state.cats.length; i++) if (state.cats[i].id === +id) return state.cats[i]; return null; }
  function loadCats() {
    var base = R.DEFAULT_CATEGORIES.map(function (c) { return { id: c.id, label: c.label, short: c.short, keywords: c.keywords }; });
    try { var saved = JSON.parse(localStorage.getItem(LS_KW) || 'null'); if (saved) base.forEach(function (c) { if (saved[c.id] != null) c.keywords = saved[c.id]; }); } catch (e) {}
    return base;
  }
  function saveCats() { var o = {}; state.cats.forEach(function (c) { o[c.id] = c.keywords; delete c._kw; }); localStorage.setItem(LS_KW, JSON.stringify(o)); }
  function saveRows() { try { localStorage.setItem(LS_ROWS, JSON.stringify(state.rows)); } catch (e) {} }
  function saveSettings() {
    var s = { meetingDate: $('#meetingDate').value, useMeetingDate: $('#useMeetingDate').checked, sensitivity: $('#sensitivity').value,
      dateFormat: $('#dateFormat').value, provider: $('#provider').value, mode: document.querySelector('input[name=mode]:checked').value,
      rememberKey: $('#rememberKey').checked, exportScope: $('#exportScope').value };
    localStorage.setItem(LS_SET, JSON.stringify(s));
  }
  function loadSettings() {
    try {
      var s = JSON.parse(localStorage.getItem(LS_SET) || '{}');
      if (s.meetingDate) $('#meetingDate').value = s.meetingDate;
      $('#useMeetingDate').checked = !!s.useMeetingDate;
      if (s.sensitivity) $('#sensitivity').value = s.sensitivity;
      if (s.dateFormat) $('#dateFormat').value = s.dateFormat;
      if (s.provider) $('#provider').value = s.provider;
      if (s.exportScope) $('#exportScope').value = s.exportScope;
      if (s.mode) { var r = document.querySelector('input[name=mode][value=' + s.mode + ']'); if (r) r.checked = true; }
      $('#rememberKey').checked = !!s.rememberKey;
      state.rows = JSON.parse(localStorage.getItem(LS_ROWS) || '[]');
    } catch (e) { state.rows = []; }
  }

  function fmtDate(iso, fmt) {
    if (!iso) return '';
    var p = iso.split('-'); if (p.length !== 3) return iso;
    var y = +p[0], m = +p[1], d = +p[2];
    fmt = fmt || $('#dateFormat').value;
    if (fmt === 'ad') return iso;
    if (fmt === 'rocdot') return (y - 1911) + '.' + p[1] + '.' + p[2];
    return (y - 1911) + '年' + m + '月' + d + '日';
  }
  function fmtRange(r, fmt) {
    var s = fmtDate(r.date, fmt);
    if (r.dateEnd && r.dateEnd !== r.date) {
      var e = fmtDate(r.dateEnd, fmt), a = r.date.split('-'), b = r.dateEnd.split('-');
      if ((fmt || $('#dateFormat').value) === 'roc' && a[0] === b[0]) e = e.replace(/^\d+年/, a[1] === b[1] ? '' : '').replace(a[1] === b[1] ? /^\d+月/ : /^$/, '');
      s += '～' + e;
    }
    return s;
  }

  // ── 檔案讀取 ────────────────────────────────────────────
  function decodeText(buf) {
    var u8 = new Uint8Array(buf);
    if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8);
    if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch (e) { try { return new TextDecoder('big5').decode(u8); } catch (e2) { return new TextDecoder('utf-8').decode(u8); } }
  }

  // 把 HTML DOM 轉成「段落行」
  function htmlToLines(html) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var lines = [];
    function textOf(el, skipLists) {
      var t = '';
      el.childNodes.forEach(function (n) {
        if (n.nodeType === 3) t += n.nodeValue;
        else if (n.nodeType === 1) {
          if (skipLists && /^(UL|OL|TABLE)$/.test(n.tagName)) return;
          if (n.tagName === 'BR') t += ' ';
          else t += textOf(n, skipLists);
        }
      });
      return t;
    }
    function walk(el) {
      Array.prototype.forEach.call(el.children, function (n) {
        var tag = n.tagName;
        if (/^(P|H[1-6])$/.test(tag)) lines.push({ text: textOf(n), para: true });
        else if (tag === 'UL' || tag === 'OL') {
          Array.prototype.forEach.call(n.children, function (li) {
            if (li.tagName !== 'LI') return;
            lines.push({ text: '• ' + textOf(li, true), para: true });
            Array.prototype.forEach.call(li.children, function (c) { if (/^(UL|OL|TABLE)$/.test(c.tagName)) walk({ children: [c] }); });
          });
        } else if (tag === 'TABLE') {
          n.querySelectorAll('tr').forEach(function (tr) {
            var cells = Array.prototype.map.call(tr.children, function (td) { return td.textContent.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
            if (cells.length) lines.push({ text: '• ' + cells.join('　'), para: true });
          });
        } else if (/^(DIV|SECTION|ARTICLE|MAIN|BODY|BLOCKQUOTE|CENTER|FORM)$/.test(tag)) {
          if (n.children.length) walk(n); else lines.push({ text: n.textContent, para: true });
        }
      });
    }
    walk(doc.body);
    if (lines.filter(function (l) { return l.text.trim(); }).length < 3) {
      lines = (doc.body.innerText || doc.body.textContent || '').split('\n').map(function (t) { return { text: t, para: false }; });
    }
    return lines;
  }

  function textToLines(t) { return t.split(/\r?\n/).map(function (x) { return { text: x, para: false }; }); }

  async function pdfToLines(buf) {
    var pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    var lines = [];
    for (var p = 1; p <= pdf.numPages; p++) {
      var page = await pdf.getPage(p);
      var tc = await page.getTextContent();
      var rows = [];
      tc.items.forEach(function (it) {
        if (!it.str) return;
        var y = it.transform[5], x = it.transform[4], h = Math.abs(it.transform[3]) || 10;
        var row = null;
        for (var i = 0; i < rows.length; i++) if (Math.abs(rows[i].y - y) < h * 0.5) { row = rows[i]; break; }
        if (!row) { row = { y: y, items: [] }; rows.push(row); }
        row.items.push({ x: x, s: it.str });
      });
      rows.sort(function (a, b) { return b.y - a.y; });
      rows.forEach(function (r) { r.items.sort(function (a, b) { return a.x - b.x; }); lines.push({ text: r.items.map(function (i) { return i.s; }).join(''), para: false }); });
      lines.push({ text: '', para: false });
    }
    if (!lines.some(function (l) { return l.text.trim(); })) throw new Error('此 PDF 沒有文字層（可能是掃描影像），請改上傳 Word 檔或先做 OCR');
    return lines;
  }

  function sheetToLines(buf) {
    var wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
    var lines = [];
    wb.SheetNames.forEach(function (n) {
      var rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
      rows.forEach(function (r) { var cells = r.map(function (c) { return String(c).trim(); }).filter(Boolean); if (cells.length) lines.push({ text: '• ' + cells.join('　'), para: true }); });
    });
    return lines;
  }

  function odtToLines(buf) {
    var cfb = XLSX.CFB.read(new Uint8Array(buf), { type: 'array' });
    var f = XLSX.CFB.find(cfb, 'content.xml');
    if (!f) throw new Error('無法讀取 ODT 內容');
    var xml = new TextDecoder('utf-8').decode(f.content);
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    var lines = [];
    var all = doc.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) { var ln = all[i].localName; if (ln === 'p' || ln === 'h') lines.push({ text: all[i].textContent, para: true }); }
    return lines;
  }

  function rtfToText(s) {
    s = s.replace(/\\'([0-9a-f]{2})/gi, function (m, h) { return '%' + h; });
    s = s.replace(/\\u(-?\d+)\??/g, function (m, n) { n = +n; if (n < 0) n += 65536; return String.fromCharCode(n); });
    s = s.replace(/\\par[d]?\b/g, '\n').replace(/\{\\\*[^{}]*\}/g, '').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
    return s;
  }

  async function readFile(file) {
    var name = file.name, ext = (name.split('.').pop() || '').toLowerCase();
    var buf = await file.arrayBuffer();
    var head = new Uint8Array(buf.slice(0, 8));
    var isZip = head[0] === 0x50 && head[1] === 0x4B;
    var isOle = head[0] === 0xD0 && head[1] === 0xCF;
    if (ext === 'docx' || (ext === 'doc' && isZip)) {
      var res = await mammoth.convertToHtml({ arrayBuffer: buf });
      return htmlToLines(res.value);
    }
    if (ext === 'pdf') return pdfToLines(buf);
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') return sheetToLines(buf);
    if (ext === 'odt') return odtToLines(buf);
    if (ext === 'doc' && isOle) {
      return DSJDoc.docToText(new Uint8Array(buf), XLSX.CFB).split('\n').map(function (x) { return { text: x.indexOf('\t') >= 0 ? '• ' + x.replace(/\t+/g, '　') : x, para: true }; });
    }
    if (ext === 'doc' || ext === 'rtf') {
      var t = decodeText(buf);
      if (/^\s*\{\\rtf/.test(t)) return textToLines(rtfToText(t));
      if (/<html|<body|<table|<p[ >]/i.test(t.slice(0, 4000))) return htmlToLines(t);
      if (isOle) throw new Error('舊版 Word（.doc）無法在瀏覽器解析，請用 Word 開啟後「另存新檔」為 .docx 再上傳');
      return textToLines(t);
    }
    if (ext === 'html' || ext === 'htm') return htmlToLines(decodeText(buf));
    return textToLines(decodeText(buf));
  }

  async function addFiles(list) {
    list = Array.prototype.slice.call(list);
    for (var i = 0; i < list.length; i++) {
      var f = list[i];
      var entry = { id: uid(), name: f.name, status: '讀取中…', lines: null, error: '' };
      state.files.push(entry); renderFiles();
      try {
        entry.lines = await readFile(f);
        var text = entry.lines.map(function (l) { return l.text; }).join('\n');
        entry.text = text;
        entry.chars = text.replace(/\s/g, '').length;
        entry.status = '已讀取 ' + entry.chars + ' 字';
        if (!$('#meetingDate').value) {
          var nt = R.normalize(text);
          var m = nt.match(/會議日期[^\d]{0,6}(\d{2,4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})/) ||
            f.name.match(/(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/) || f.name.match(/(1\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/) ||
            nt.slice(0, 200).match(/(\d{2,4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})[^\n]{0,20}會議/);
          if (m) { var y = +m[1]; if (y < 300) y += 1911; $('#meetingDate').value = y + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0'); saveSettings(); }
        }
      } catch (e) { entry.error = (e && e.message) || String(e); entry.status = ''; }
      renderFiles();
    }
  }

  function renderFiles() {
    var ul = $('#fileList');
    ul.innerHTML = state.files.map(function (f) {
      return '<li><span>📄 ' + esc(f.name) + '</span><span class="st ' + (f.error ? 'err' : '') + '">' + esc(f.error || f.status) + '</span>' +
        '<button class="x" data-rm="' + f.id + '" title="移除">✕</button></li>';
    }).join('');
  }

  // ── 篩選 ────────────────────────────────────────────────
  function refDateFor(file) {
    var md = $('#meetingDate').value;
    if (md) return new Date(md + 'T00:00:00');
    return R.firstFullDate(file.text || '') || new Date();
  }

  function mergeRows(newRows) {
    var key = function (r) { return (r.file || '') + '|' + r.summary.replace(/\s/g, '').slice(0, 40); };
    var seen = {}; state.rows.forEach(function (r) { seen[key(r)] = 1; });
    var added = 0;
    newRows.forEach(function (r) { if (seen[key(r)]) return; seen[key(r)] = 1; r.id = uid(); state.rows.push(r); added++; });
    return added;
  }

  async function run() {
    var files = state.files.filter(function (f) { return f.lines && !f.error; });
    if (!files.length) { setStatus('請先上傳至少一個可讀取的檔案。'); return; }
    saveSettings();
    var mode = document.querySelector('input[name=mode]:checked').value;
    var btn = $('#btnRun'); btn.disabled = true;
    var total = 0;
    try {
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        setStatus('處理中（' + (i + 1) + '/' + files.length + '）：' + f.name);
        var rows;
        if (mode === 'ai') rows = await aiExtract(f);
        else rows = R.extract(f.lines, { cats: state.cats, sensitivity: $('#sensitivity').value, refDate: refDateFor(f), fileName: f.name,
          useMeetingDate: $('#useMeetingDate').checked, meetingDate: $('#meetingDate').value });
        var n = mergeRows(rows); total += n;
        f.status = '已篩出 ' + rows.length + ' 筆' + (n < rows.length ? '（' + (rows.length - n) + ' 筆重複略過）' : '');
        renderFiles();
      }
      saveRows(); render();
      setStatus('完成，新增 ' + total + ' 筆候選事項。請在下方逐筆審查。');
    } catch (e) {
      setStatus('⚠ ' + ((e && e.message) || e)); saveRows(); render();
    } finally { btn.disabled = false; }
  }
  function setStatus(s) { $('#runStatus').textContent = s; var x = $('#exportStatus'); if (x) x.textContent = s; }

  // ── AI 判讀（Claude API，瀏覽器直接呼叫） ──────────────────
  var AI_SCHEMA = {
    type: 'object', additionalProperties: false, required: ['items'],
    properties: { items: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['date', 'date_end', 'category', 'summary', 'unit', 'evidence', 'confidence', 'note'],
      properties: {
        date: { type: 'string', description: '事件日期 YYYY-MM-DD（西元）；無法判斷則空字串' },
        date_end: { type: 'string', description: '若為期間，結束日 YYYY-MM-DD；否則空字串' },
        category: { type: 'integer', enum: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
        summary: { type: 'string' }, unit: { type: 'string' }, evidence: { type: 'string' },
        confidence: { type: 'string', enum: ['高', '中', '低'] }, note: { type: 'string' }
      } } } }
  };

  function aiSystemPrompt() {
    var cats = R.DEFAULT_CATEGORIES.map(function (c) { return c.id + '. ' + c.label.replace(/^[一二三四五六七八九]、/, ''); }).join('\n');
    return '你是學校秘書，負責從「行政會議各單位工作報告」中挑出可列入本校大事紀的事項。\n\n' +
      '本校大事紀記載範圍（類別編號）：\n' + cats + '\n\n' +
      '判斷原則：\n' +
      '- 只挑符合上述範圍的事項；例行業務、宣導、提醒、報名通知、作業期限、校內或班際比賽、一般修繕、一般研習會議都不列。\n' +
      '- 比賽獲獎、表揚須為縣市級以上；看不出層級時可列入，但 confidence 設為「低」並在 note 說明。\n' +
      '- 人事異動以校長、處室主任、秘書等主管職或具重大意義者為主。\n' +
      '- 只列已發生的事項（如【已辦事項】、【榮譽事項】）。【待辦事項】或預告、尚未發生的活動一律不列。\n' +
      '- 一件事一筆；同一段落有多件不同事項請分開列。\n' +
      '- date 用西元 YYYY-MM-DD。只寫月日時，依會議日期推算年份（民國年加 1911）。找不到日期就給空字串，不要猜。\n' +
      '- summary 以繁體中文客觀陳述，30～90 字，宜以「本校」開頭，保留人名、比賽名稱、層級、名次、數量等關鍵資訊，不加評論。\n' +
      '- unit 為提報單位（如教務處、學務處）；evidence 摘錄原文關鍵句；note 寫需要人工留意之處，沒有就空字串。\n' +
      '- 若整份報告沒有符合項目，items 回傳空陣列。';
  }

  function chunkLines(lines, max) {
    var chunks = [], buf = '';
    lines.forEach(function (l) { var t = l.text.trim(); if (!t) return; if ((buf + t).length > max && buf) { chunks.push(buf); buf = ''; } buf += t + '\n'; });
    if (buf.trim()) chunks.push(buf);
    return chunks;
  }

  // ── 三家 AI 服務 ────────────────────────────────────────
  var PROVIDERS = {
    claude: { name: 'Claude', keyLabel: 'Anthropic API 金鑰', placeholder: 'sk-ant-...',
      help: '金鑰於 console.anthropic.com 申請，需先儲值（購買 credits）才能使用。',
      models: [['claude-opus-5-5', '最準確（預設）'], ['claude-sonnet-5-5', '較省'], ['claude-haiku-5-5', '最省']] },
    openai: { name: 'ChatGPT', keyLabel: 'OpenAI API 金鑰', placeholder: 'sk-...',
      help: '金鑰於 platform.openai.com 申請，需先儲值才能使用（與 ChatGPT Plus 訂閱分開計費）。',
      models: [['gpt-6.2-astra', '最準確（預設）'], ['gpt-6.2-sol', '日常、較省'], ['gpt-6-luna', '最省']] },
    gemini: { name: 'Gemini', keyLabel: 'Gemini API 金鑰', placeholder: 'AIza...',
      help: '金鑰於 aistudio.google.com 申請。免費額度很有限，且免費方案的資料可能被 Google 用於改進服務，處理學校資料建議啟用付費帳單。',
      models: [['gemini-4-argon', '最準確（預設）'], ['gemini-3.8-flash', '較快較省'], ['gemini-3.5-flash-lite', '最省']] }
  };
  var LS_KEYS = 'dsj_apikeys_v2', LS_MODELS = 'dsj_models_v2';
  function curProvider() { return $('#provider').value || 'claude'; }
  function getStore(k) { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch (e) { return {}; } }
  function setProviderUI(p, keepModel) {
    var P = PROVIDERS[p];
    $('#keyLabel').textContent = P.keyLabel; $('#apiKey').placeholder = P.placeholder;
    $('#keyHelp').textContent = P.help + ' 若預設模型名稱已更新，可按「用金鑰查詢可用模型」再從清單挑選。請勿在公用電腦勾選記住。';
    $('#modelList').innerHTML = P.models.map(function (m) { return '<option value="' + m[0] + '">' + m[1] + '</option>'; }).join('');
    if (!keepModel) $('#model').value = getStore(LS_MODELS)[p] || P.models[0][0];
    $('#apiKey').value = $('#rememberKey').checked ? (getStore(LS_KEYS)[p] || '') : (state.keys[p] || '');
  }
  function saveProviderFields() {
    var p = curProvider();
    state.keys[p] = $('#apiKey').value.trim();
    var ms = getStore(LS_MODELS); ms[p] = $('#model').value.trim(); localStorage.setItem(LS_MODELS, JSON.stringify(ms));
    var ks = getStore(LS_KEYS);
    if ($('#rememberKey').checked) { ks[p] = state.keys[p]; localStorage.setItem(LS_KEYS, JSON.stringify(ks)); }
    else localStorage.removeItem(LS_KEYS);
  }

  function apiError(provider, status, msg) {
    var name = PROVIDERS[provider].name;
    if (status === 401 || status === 403 || /API key not valid|invalid.*key|Incorrect API key/i.test(msg)) msg = 'API 金鑰無效、已失效或沒有權限（' + status + '）';
    else if (status === 404) msg = '找不到模型（' + status + '）。請按「用金鑰查詢可用模型」改選一個。原始訊息：' + msg;
    else if (status === 429) msg = '請求太頻繁或額度不足（429），請稍後再試或檢查帳戶餘額';
    else if (status >= 500) msg = '服務暫時忙碌（' + status + '），請稍後再試';
    return new Error(name + ' 判讀失敗：' + msg);
  }
  async function readJson(res) { return res.json().catch(function () { return {}; }); }
  function errMsg(data, res) { return (data.error && (data.error.message || data.error.status)) || ('HTTP ' + res.status); }
  function parseJsonText(txt) {
    txt = String(txt || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try { return JSON.parse(txt); } catch (e) {
      var m = txt.match(/\{[\s\S]*\}/); if (m) return JSON.parse(m[0]);
      throw new Error('AI 回傳格式無法解析，請再試一次或換模型');
    }
  }

  async function callClaude(sys, user, key, model, withFallback) {
    var headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' };
    var payload = { model: model, max_tokens: 16000, system: sys,
      output_config: { format: { type: 'json_schema', schema: AI_SCHEMA } }, messages: [{ role: 'user', content: user }] };
    if (withFallback) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; payload.fallbacks = 'default'; }
    var res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: headers, body: JSON.stringify(payload) });
    var data = await readJson(res);
    if (!res.ok) {
      var msg = errMsg(data, res);
      if (withFallback && res.status === 400 && /fallback|beta/i.test(msg)) return callClaude(sys, user, key, model, false);
      throw apiError('claude', res.status, msg);
    }
    if (data.stop_reason === 'refusal') throw new Error('Claude 拒絕處理此段內容，請改用其他服務或規則比對');
    if (data.stop_reason === 'max_tokens') throw new Error('AI 輸出過長被截斷，請將檔案拆小後再試');
    return parseJsonText((data.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join(''));
  }

  async function callOpenAI(sys, user, key, model) {
    var res = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + key },
      body: JSON.stringify({ model: model, instructions: sys, input: user,
        text: { format: { type: 'json_schema', name: 'dashiji_items', strict: true, schema: AI_SCHEMA } } })
    });
    var data = await readJson(res);
    if (!res.ok) throw apiError('openai', res.status, errMsg(data, res));
    if (data.status === 'incomplete') throw new Error('ChatGPT 輸出未完成（' + ((data.incomplete_details || {}).reason || '') + '），請將檔案拆小後再試');
    var txt = '';
    (data.output || []).forEach(function (o) {
      (o.content || []).forEach(function (c) {
        if (c.type === 'refusal') throw new Error('ChatGPT 拒絕處理此段內容：' + c.refusal);
        if (c.type === 'output_text') txt += c.text;
      });
    });
    return parseJsonText(txt || data.output_text);
  }

  async function callGemini(sys, user, key, model, withSchema) {
    var gen = { responseMimeType: 'application/json' };
    if (withSchema !== false) gen.responseJsonSchema = AI_SCHEMA;
    var res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: gen })
    });
    var data = await readJson(res);
    if (!res.ok) {
      var msg = errMsg(data, res);
      if (withSchema !== false && res.status === 400 && /schema|responseJsonSchema|Unknown name/i.test(msg)) return callGemini(sys, user, key, model, false);
      throw apiError('gemini', res.status, msg);
    }
    var cand = (data.candidates || [])[0];
    if (!cand) throw new Error('Gemini 沒有回傳結果' + (data.promptFeedback && data.promptFeedback.blockReason ? '（被安全機制阻擋：' + data.promptFeedback.blockReason + '）' : ''));
    if (cand.finishReason === 'MAX_TOKENS') throw new Error('AI 輸出過長被截斷，請將檔案拆小後再試');
    var txt = ((cand.content || {}).parts || []).filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('');
    return parseJsonText(txt);
  }

  async function listModels() {
    var p = curProvider(), key = $('#apiKey').value.trim();
    if (!key) { setStatus('請先輸入金鑰。'); return; }
    setStatus('查詢 ' + PROVIDERS[p].name + ' 可用模型中…');
    try {
      var ids = [];
      if (p === 'claude') {
        var r = await fetch('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' } });
        var d = await readJson(r); if (!r.ok) throw apiError(p, r.status, errMsg(d, r));
        ids = (d.data || []).map(function (m) { return [m.id, m.display_name || '']; });
      } else if (p === 'openai') {
        var r2 = await fetch('https://api.openai.com/v1/models', { headers: { authorization: 'Bearer ' + key } });
        var d2 = await readJson(r2); if (!r2.ok) throw apiError(p, r2.status, errMsg(d2, r2));
        ids = (d2.data || []).map(function (m) { return m.id; }).filter(function (id) { return /^(gpt|o\d|chatgpt)/.test(id) && !/(audio|realtime|tts|transcribe|image|search|embedding|instruct)/.test(id); }).sort().reverse().map(function (id) { return [id, '']; });
      } else {
        var r3 = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
        var d3 = await readJson(r3); if (!r3.ok) throw apiError(p, r3.status, errMsg(d3, r3));
        ids = (d3.models || []).filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0 && /gemini/.test(m.name); })
          .map(function (m) { return [m.name.replace(/^models\//, ''), m.displayName || '']; });
      }
      if (!ids.length) throw new Error('沒有查到可用模型');
      $('#modelList').innerHTML = ids.map(function (m) { return '<option value="' + esc(m[0]) + '">' + esc(m[1]) + '</option>'; }).join('');
      setStatus('查到 ' + ids.length + ' 個模型，點「模型」欄即可從清單挑選。');
    } catch (e) { setStatus('⚠ ' + e.message); }
  }

  async function aiExtract(file) {
    var p = curProvider(), P = PROVIDERS[p];
    var key = $('#apiKey').value.trim();
    var model = $('#model').value.trim() || P.models[0][0];
    if (!key) throw new Error('請先輸入' + P.keyLabel + '，或改用「規則比對」');
    var md = $('#meetingDate').value;
    var ref = refDateFor(file);
    var chunks = chunkLines(file.lines, 14000);
    var rows = [];
    var sys = aiSystemPrompt() + '\n\n請只輸出 JSON：{"items":[{"date","date_end","category"(1-9 整數),"summary","unit","evidence","confidence"(高/中/低),"note"}]}。';
    for (var i = 0; i < chunks.length; i++) {
      setStatus(P.name + ' 判讀中：' + file.name + (chunks.length > 1 ? '（第 ' + (i + 1) + '/' + chunks.length + ' 段）' : '') + '…');
      var user = '會議日期：' + (md || ('未提供（參考日期 ' + ref.getFullYear() + '-' + (ref.getMonth() + 1) + '-' + ref.getDate() + '）')) +
        '\n檔名：' + file.name + '\n\n<工作報告>\n' + chunks[i] + '\n</工作報告>';
      var out = p === 'openai' ? await callOpenAI(sys, user, key, model)
        : p === 'gemini' ? await callGemini(sys, user, key, model)
        : await callClaude(sys, user, key, model, true);
      (out.items || []).forEach(function (it) {
        var cat = parseInt(it.category, 10); if (!(cat >= 1 && cat <= 9)) cat = 9;
        var date = /^\d{4}-\d{2}-\d{2}$/.test(it.date) ? it.date : '';
        var note = it.note ? [it.note] : [];
        var dateNote = '';
        if (!date && $('#useMeetingDate').checked && md) { date = md; dateNote = '以會議日期代入'; }
        rows.push({ date: date, dateEnd: /^\d{4}-\d{2}-\d{2}$/.test(it.date_end) ? it.date_end : '', dateNote: dateNote,
          category: cat, altCategory: null, summary: it.summary || '', original: it.evidence || '', unit: it.unit || '', file: file.name,
          confidence: /^[高中低]$/.test(it.confidence) ? it.confidence : '中', hits: [], notes: note, review: '', comment: '', source: 'ai', engine: P.name });
      });
    }
    return rows;
  }

  // ── 表格 ────────────────────────────────────────────────
  function filtered() {
    var c = $('#fCat').value, rv = $('#fReview').value, cf = $('#fConf').value, q = $('#fText').value.trim();
    return state.rows.filter(function (r) {
      if (c && String(r.category) !== c) return false;
      if (rv && (r.review || '未審') !== rv) return false;
      if (cf && r.confidence !== cf) return false;
      if (q && (r.summary + r.unit + r.file + r.comment + (r.original || '')).indexOf(q) < 0) return false;
      return true;
    });
  }

  function catOptions(sel) {
    return state.cats.map(function (c) { return '<option value="' + c.id + '"' + (+sel === c.id ? ' selected' : '') + '>' + esc(c.label.replace(/（.*）/, '')) + '</option>'; }).join('');
  }

  function rowHtml(r) {
    var rv = r.review || '未審';
    var alt = r.altCategory && catById(r.altCategory) ? '<span class="note">也可能：' + esc(catById(r.altCategory).short) + '</span>' : '';
    var srcInfo = esc(r.file || '手動新增') + (r.cloudAt ? '<br><span class="cloudmark">☁ 已存雲端</span>' : '');
    var judge = r.confidence ? '<span class="conf ' + r.confidence + '">' + r.confidence + '</span>' + (r.source === 'ai' ? (r.engine || 'AI') + ' 判讀' : '') : '';
    var hits = r.hits && r.hits.length ? '<span class="hits">命中：' + esc(r.hits.slice(0, 6).join('、')) + '</span>' : '';
    var notes = (r.notes || []).map(function (n) { return '<span class="note">⚠ ' + esc(n) + '</span>'; }).join('');
    var dateInfo = r.date ? fmtRange(r) + (r.dateNote ? ' <span class="warn">※' + esc(r.dateNote) + '</span>' : '') : '<span class="warn">日期待補</span>';
    return '<tr data-id="' + r.id + '" class="r-' + rv + '">' +
      '<td><input type="checkbox" class="sel"></td>' +
      '<td><input type="date" class="f-date" value="' + esc(r.date) + '"><div class="dateview">' + dateInfo + '</div></td>' +
      '<td><select class="f-cat">' + catOptions(r.category) + '</select>' + alt + '</td>' +
      '<td><input type="text" class="f-unit" list="unitList" placeholder="處室" value="' + esc(r.unit) + '"></td>' +
      '<td><textarea class="f-sum">' + esc(r.summary) + '</textarea>' + sumInfo(r) + '</td>' +
      '<td class="src">' + srcInfo + '<br>' + judge + hits + notes + (r.original ? '<button class="linkbtn" data-orig="1">看原文</button>' : '') + '</td>' +
      '<td><select class="f-rev rev-' + rv + '">' + REVIEWS.map(function (x) { return '<option' + (x === rv ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></td>' +
      '<td class="com"><textarea class="f-com" placeholder="修訂說明／不通過理由">' + esc(r.comment) + '</textarea></td>' +
      '<td><button class="dup" title="複製此列（可用來把一筆拆成兩筆）">⧉</button><button class="del" title="刪除">×</button></td></tr>';
  }

  function sumInfo(r) {
    if (r.origSummary == null || r.origSummary === r.summary) return '<div class="suminfo"></div>';
    return '<div class="suminfo"><span class="edited">已修改</span> <button class="linkbtn" data-restore="1">還原原始紀要</button></div>';
  }

  function render() {
    var rows = filtered();
    $('#tbl tbody').innerHTML = rows.map(rowHtml).join('');
    $('#empty').style.display = state.rows.length ? 'none' : '';
    var cnt = { 提會討論: 0, 通過: 0, 修訂: 0, 不通過: 0, 未審: 0 };
    state.rows.forEach(function (r) { cnt[r.review || '未審']++; });
    $('#countBadge').textContent = '共 ' + state.rows.length + ' 筆｜通過 ' + cnt['通過'] + '・修訂 ' + cnt['修訂'] + '・不通過 ' + cnt['不通過'] + '・提會討論 ' + cnt['提會討論'] + '・未審 ' + cnt['未審'] + (rows.length !== state.rows.length ? '｜顯示 ' + rows.length + ' 筆' : '');
    $('#chkAll').checked = false;
  }

  function rowOf(el) { var tr = el.closest('tr'); if (!tr) return null; var id = tr.dataset.id; for (var i = 0; i < state.rows.length; i++) if (state.rows[i].id === id) return state.rows[i]; return null; }

  function bindTable() {
    var tb = $('#tbl tbody');
    tb.addEventListener('input', function (e) {
      var r = rowOf(e.target); if (!r) return;
      if (e.target.classList.contains('f-sum')) {
        if (r.origSummary == null) r.origSummary = r.summary;
        r.summary = e.target.value;
        e.target.nextElementSibling.outerHTML = sumInfo(r);
      }
      else if (e.target.classList.contains('f-com')) r.comment = e.target.value;
      else if (e.target.classList.contains('f-unit')) r.unit = e.target.value.trim();
      saveRows();
    });
    tb.addEventListener('change', function (e) {
      var r = rowOf(e.target); if (!r) return; var t = e.target;
      if (t.classList.contains('f-date')) { r.date = t.value; r.dateEnd = r.dateEnd && r.dateEnd > r.date ? r.dateEnd : ''; r.dateNote = ''; t.nextElementSibling.innerHTML = r.date ? esc(fmtRange(r)) : '<span class="warn">日期待補</span>'; }
      else if (t.classList.contains('f-cat')) r.category = +t.value;
      else if (t.classList.contains('f-rev')) {
        r.review = t.value === '未審' ? '' : t.value;
        t.className = 'f-rev rev-' + t.value; t.closest('tr').className = 'r-' + t.value;
        render();
        return saveRows();
      }
      saveRows();
    });
    tb.addEventListener('click', function (e) {
      var r = rowOf(e.target); if (!r) return;
      if (e.target.classList.contains('dup')) {
        var copy = JSON.parse(JSON.stringify(r)); copy.id = uid(); copy.cloudAt = null; copy.origSummary = null;
        state.rows.splice(state.rows.indexOf(r) + 1, 0, copy); saveRows(); render();
        setStatus('已複製一列，請分別修改兩筆的日期與紀要。');
      } else if (e.target.classList.contains('del')) { state.rows = state.rows.filter(function (x) { return x !== r; }); saveRows(); render(); }
      else if (e.target.dataset.restore) { r.summary = r.origSummary; saveRows(); var ta = e.target.closest('td').querySelector('.f-sum'); ta.value = r.summary; e.target.closest('.suminfo').outerHTML = sumInfo(r); }
      else if (e.target.dataset.orig) { $('#origText').textContent = r.original + (r.file ? '\n\n— 來源：' + (r.unit ? r.unit + '／' : '') + r.file : ''); $('#dlgOrig').showModal(); }
    });
  }

  function selectedRows() {
    var ids = {}; document.querySelectorAll('#tbl tbody tr').forEach(function (tr) { if (tr.querySelector('.sel').checked) ids[tr.dataset.id] = 1; });
    return state.rows.filter(function (r) { return ids[r.id]; });
  }

  function sortByDate() {
    state.rows.sort(function (a, b) { if (!a.date && !b.date) return 0; if (!a.date) return 1; if (!b.date) return -1; return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  // ── 匯出 ────────────────────────────────────────────────
  function exportRows() {
    var scope = $('#exportScope').value;
    var rows = scope === 'view' ? filtered() : scope === 'all' ? state.rows.slice()
      : scope === 'draft' ? state.rows.filter(function (r) { return !r.review || r.review === '提會討論'; })
      : state.rows.filter(function (r) { return r.review === '通過' || r.review === '修訂'; });
    rows = rows.slice().sort(function (a, b) { return (a.date || '9999') < (b.date || '9999') ? -1 : (a.date || '9999') > (b.date || '9999') ? 1 : 0; });
    return rows;
  }
  function isDraft() { return $('#exportScope').value === 'draft'; }
  // forPaper: Word／列印用，草案時審查結果顯示勾選框
  function table(rows, forPaper) {
    var draft = isDraft();
    var head = ['項次', '日期', '符合類別', '負責處室', '內容紀要', '審查結果', '審查意見', '來源檔案', '系統編號'];
    var body = rows.map(function (r, i) {
      var c = catById(r.category);
      var rv = draft ? (forPaper ? '□通過\n□修訂\n□不通過' : '') : (r.review || '未審');
      return [i + 1, fmtRange(r), c ? c.label.replace(/（.*）/, '') : '', r.unit || '', r.summary, rv, draft ? '' : (r.comment || ''), r.file || '', r.id];
    });
    return { head: head, body: body };
  }
  function stamp() { var d = new Date(); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); }
  function needRows(rows) { if (!rows.length) { alertMsg(isDraft() ? '目前沒有「未審」或「提會討論」的項目，不需要提會。' : '沒有可匯出的資料。若選「定稿」，請先完成審查（通過或修訂）。'); return false; } return true; }
  function alertMsg(s) { setStatus(s); $('#exportScope').focus(); window.alert(s); }

  function exportXlsx() {
    var rows = exportRows(); if (!needRows(rows)) return;
    var t = table(rows);
    var ws = XLSX.utils.aoa_to_sheet([t.head].concat(t.body));
    ws['!cols'] = [{ wch: 6 }, { wch: 18 }, { wch: 26 }, { wch: 10 }, { wch: 70 }, { wch: 12 }, { wch: 28 }, { wch: 28 }, { wch: 14 }];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, isDraft() ? '大事紀草案' : '大事紀');
    if (isDraft()) {
      var help = XLSX.utils.aoa_to_sheet([['填寫說明'], ['1. 會議決議後，在「審查結果」欄填入：通過、修訂 或 不通過。'], ['2. 修訂的項目可直接改寫「內容紀要」，並在「審查意見」說明。'], ['3. 請勿刪改「系統編號」欄；存檔後回到平台按「匯入會議審查結果（Excel）」。']]);
      help['!cols'] = [{ wch: 80 }];
      XLSX.utils.book_append_sheet(wb, help, '填寫說明');
    }
    XLSX.writeFile(wb, fileBase() + '.xlsx');
  }
  function exportCsv() {
    var rows = exportRows(); if (!needRows(rows)) return;
    var t = table(rows);
    var csv = [t.head].concat(t.body).map(function (r) { return r.map(function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
    download(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), fileBase() + '.csv');
  }
  function fileBase() { var md = $('#meetingDate').value; return (isDraft() ? '大事紀總表_會議討論用_' : '大事紀_') + (md ? md.replace(/-/g, '') : stamp()); }
  function htmlTable(rows, forWord) {
    var t = table(rows, true);
    var cols = [0, 1, 2, 3, 4, 5, 6];
    return '<table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%;font-family:標楷體,DFKai-SB,serif;font-size:12pt">' +
      '<thead><tr>' + cols.map(function (i) { return '<th style="background:#eee">' + t.head[i] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      t.body.map(function (r) { return '<tr>' + cols.map(function (i) { return '<td' + (i === 0 ? ' style="text-align:center;white-space:nowrap"' : i === 5 ? ' style="white-space:nowrap"' : i === 1 || i === 3 ? ' style="white-space:nowrap"' : '') + '>' + esc(r[i]).replace(/\n/g, '<br>') + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table>';
  }
  function docTitle() {
    var md = $('#meetingDate').value;
    if (isDraft()) return '臺中市立清水高中大事紀（草案）' + (md ? '｜' + fmtDate(md, 'roc') + '行政會議討論' : '');
    return '臺中市立清水高中大事紀' + (md ? '（' + fmtDate(md, 'roc') + '行政會議）' : '');
  }

  // ── 雲端累積存檔（Google 試算表＋Apps Script） ─────────────
  var LS_CLOUD = 'dsj_cloud_v1';
  function cloudCfg() { return { url: $('#cloudUrl').value.trim(), token: $('#cloudToken').value }; }
  function saveCloudCfg() { var c = JSON.parse(localStorage.getItem(LS_CLOUD) || '{}'); var n = cloudCfg(); c.url = n.url; c.token = n.token; localStorage.setItem(LS_CLOUD, JSON.stringify(c)); }
  function loadCloudCfg() { try { var c = JSON.parse(localStorage.getItem(LS_CLOUD) || '{}'); $('#cloudUrl').value = c.url || ''; $('#cloudToken').value = c.token || ''; if (c.sheetUrl) showSheetLink(c.sheetUrl); } catch (e) {} }
  function showSheetLink(u) { if (!u) return; var a = $('#cloudLink'); a.href = u; a.hidden = false; var c = JSON.parse(localStorage.getItem(LS_CLOUD) || '{}'); c.sheetUrl = u; localStorage.setItem(LS_CLOUD, JSON.stringify(c)); }
  function checkCloudUrl(c) {
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+\/exec/.test(c.url)) throw new Error('雲端網址格式不對，應為 https://script.google.com/macros/s/……/exec（部署後複製的「網頁應用程式」網址）');
    if (!c.token) throw new Error('請輸入通行碼（與 Apps Script 程式裡的 TOKEN 相同）');
  }
  async function cloudTest() {
    var c = cloudCfg();
    try {
      checkCloudUrl(c); saveCloudCfg();
      setStatus('測試雲端連線中…');
      var res = await fetch(c.url + '?token=' + encodeURIComponent(c.token));
      var d = await res.json();
      if (!d.ok) throw new Error(d.error || '連線失敗');
      showSheetLink(d.url);
      setStatus('✓ 雲端連線成功，雲端總表目前共 ' + d.total + ' 筆。');
    } catch (e) { setStatus('⚠ 雲端連線失敗：' + cloudErr(e)); }
  }
  function cloudErr(e) {
    var m = (e && e.message) || String(e);
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return '無法連到雲端。請確認網路，以及部署時「誰可以存取」選的是「所有人」。';
    if (/JSON|Unexpected token/i.test(m)) return '雲端回應不是預期格式，請確認網址是部署後的「網頁應用程式」網址（結尾為 /exec），並已授權執行。';
    return m;
  }
  async function cloudSave() {
    var c = cloudCfg();
    var rows = state.rows.filter(function (r) { return r.review === '通過' || r.review === '修訂'; });
    try {
      checkCloudUrl(c); saveCloudCfg();
      if (!rows.length) throw new Error('目前沒有「通過」或「修訂」的項目可以存');
      setStatus('上傳 ' + rows.length + ' 筆到雲端中…');
      var payload = { token: c.token, meetingDate: $('#meetingDate').value ? fmtDate($('#meetingDate').value, 'roc') : '',
        rows: rows.map(function (r) {
          var cat = catById(r.category);
          return { id: r.id, date: fmtRange(r), isoDate: r.date || '', category: cat ? cat.label.replace(/（.*）/, '') : '', unit: r.unit || '',
            summary: r.summary, review: r.review, comment: r.comment || '', file: r.file || '' };
        }) };
      var d;
      try {
        var res = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
        d = await res.json();
      } catch (netErr) {
        // 部分瀏覽器讀不到回應：改用不讀回應的方式送出
        await fetch(c.url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
        d = { ok: true, unknown: true };
      }
      if (!d.ok) throw new Error(d.error || '上傳失敗');
      var now = new Date().toISOString();
      rows.forEach(function (r) { r.cloudAt = now; });
      saveRows(); render();
      if (d.url) showSheetLink(d.url);
      var lm = await alsoLocal();
      setStatus((d.unknown ? '已送出 ' + rows.length + ' 筆到雲端（瀏覽器無法讀取回應，請按「開啟雲端總表」確認）。'
        : '✓ 已存到雲端：新增 ' + d.added + ' 筆、更新 ' + d.updated + ' 筆，雲端總表累積共 ' + d.total + ' 筆。') + lm);
    } catch (e) { setStatus('⚠ 存到雲端失敗：' + cloudErr(e)); }
  }

  // ── 方式一：直接寫入「Google 雲端硬碟電腦版」同步資料夾 ─────────
  var MASTER_NAME = '大事紀累積總表.xlsx';
  var MASTER_HEAD = ['系統編號', '日期', '日期(西元)', '符合類別', '負責處室', '內容紀要', '審查結果', '審查意見', '來源檔案', '會議日期', '最後存檔時間'];
  function idb() {
    return new Promise(function (ok, no) { var r = indexedDB.open('dsj_db', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
  }
  async function idbGet(k) { var db = await idb(); return new Promise(function (ok) { var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ok(null); }; }); }
  async function idbSet(k, v) { var db = await idb(); return new Promise(function (ok, no) { var t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = function () { no(t.error); }; }); }
  state.dir = null;
  async function loadFolder() {
    try { state.dir = await idbGet('cloudDir'); } catch (e) { state.dir = null; }
    $('#folderName').textContent = state.dir ? '已選擇：' + state.dir.name : '尚未選擇';
  }
  async function pickFolder() {
    if (!window.showDirectoryPicker) { setStatus('⚠ 這個瀏覽器不支援選擇資料夾，請改用 Chrome 或 Edge 開啟平台。'); return; }
    try {
      var h = await window.showDirectoryPicker({ id: 'dsj-cloud', mode: 'readwrite' });
      state.dir = h; await idbSet('cloudDir', h);
      $('#folderName').textContent = '已選擇：' + h.name;
      setStatus('✓ 已設定雲端資料夾「' + h.name + '」。之後按「存到雲端」即可。');
    } catch (e) { if (e.name !== 'AbortError') setStatus('⚠ 選擇資料夾失敗：' + e.message); }
  }
  // dir 只要有 getFileHandle / queryPermission / requestPermission 即可（方便測試）
  async function saveToFolder(dir, isLocal) {
    if (dir.queryPermission && (await dir.queryPermission({ mode: 'readwrite' })) !== 'granted') {
      if ((await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('沒有取得資料夾的寫入權限，請按「允許」');
    }
    var rows = state.rows.filter(function (r) { return r.review === '通過' || r.review === '修訂'; });
    if (!rows.length) throw new Error('目前沒有「通過」或「修訂」的項目可以存');
    // 讀舊的累積總表
    var old = [];
    try {
      var fh0 = await dir.getFileHandle(MASTER_NAME);
      var f0 = await fh0.getFile();
      if (f0.size) {
        var wb0 = XLSX.read(new Uint8Array(await f0.arrayBuffer()), { type: 'array' });
        var aoa = XLSX.utils.sheet_to_json(wb0.Sheets[wb0.SheetNames[0]], { header: 1, raw: false, defval: '' });
        var h = aoa[0] || [];
        if (h[0] !== '系統編號') throw new Error('資料夾中的「' + MASTER_NAME + '」格式不符，請勿更改第一列標題與欄位順序');
        old = aoa.slice(1).filter(function (r) { return String(r[0]).trim(); }).map(function (r) { return MASTER_HEAD.map(function (_, i) { return r[i] == null ? '' : String(r[i]); }); });
      }
    } catch (e) { if (e.name !== 'NotFoundError') throw e; }
    var idx = {}; old.forEach(function (r, i) { idx[r[0]] = i; });
    var md = $('#meetingDate').value ? fmtDate($('#meetingDate').value, 'roc') : '';
    var now = new Date(), ts = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0') + ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    var added = 0, updated = 0;
    rows.forEach(function (r) {
      var cat = catById(r.category);
      var line = [r.id, fmtRange(r), r.date || '', cat ? cat.label.replace(/（.*）/, '') : '', r.unit || '', r.summary, r.review, r.comment || '', r.file || '', md, ts];
      if (idx[r.id] != null) { line[9] = old[idx[r.id]][9] || md; old[idx[r.id]] = line; updated++; }
      else { idx[r.id] = old.length; old.push(line); added++; }
    });
    old.sort(function (a, b) { return (a[2] || '9999') < (b[2] || '9999') ? -1 : (a[2] || '9999') > (b[2] || '9999') ? 1 : 0; });
    var ws = XLSX.utils.aoa_to_sheet([MASTER_HEAD].concat(old));
    ws['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 26 }, { wch: 10 }, { wch: 70 }, { wch: 8 }, { wch: 24 }, { wch: 28 }, { wch: 14 }, { wch: 16 }];
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '大事紀累積總表');
    var out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    var fh = await dir.getFileHandle(MASTER_NAME, { create: true });
    var w;
    try { w = await fh.createWritable(); }
    catch (e) { throw new Error('無法寫入「' + MASTER_NAME + '」，若檔案正用 Excel 開著，請先關閉再試'); }
    await w.write(out); await w.close();
    if (!isLocal) { var iso = now.toISOString(); rows.forEach(function (r) { r.cloudAt = iso; }); saveRows(); render(); }
    return { added: added, updated: updated, total: old.length };
  }
  async function folderSave() {
    try {
      if (!state.dir) { setStatus('⚠ 請先按「選擇雲端硬碟資料夾」。'); return; }
      setStatus('存檔中…');
      var d = await saveToFolder(state.dir);
      var msg = '✓ 已存到雲端資料夾「' + state.dir.name + '」的 ' + MASTER_NAME + '：新增 ' + d.added + ' 筆、更新 ' + d.updated + ' 筆，累積共 ' + d.total + ' 筆。';
      setStatus(msg + (await alsoLocal()));
    } catch (e) { setStatus('⚠ 存到雲端失敗：' + ((e && e.message) || e)); }
  }
  // ── 本機硬碟累積存檔（與雲端分開的資料夾）──
  state.localDir = null;
  async function loadLocal() {
    try { state.localDir = await idbGet('localDir'); } catch (e) { state.localDir = null; }
    $('#localName').textContent = state.localDir ? '已選擇：' + state.localDir.name : '尚未選擇';
    $('#localWithCloud').checked = localStorage.getItem('dsj_local_with_cloud') === '1';
  }
  async function pickLocal() {
    if (!window.showDirectoryPicker) { setStatus('⚠ 這個瀏覽器不支援選擇資料夾，請改用 Chrome 或 Edge 開啟平台。'); return; }
    try {
      var h = await window.showDirectoryPicker({ id: 'dsj-local', mode: 'readwrite' });
      state.localDir = h; await idbSet('localDir', h);
      $('#localName').textContent = '已選擇：' + h.name;
      setStatus('✓ 已設定本機資料夾「' + h.name + '」。之後按「存到本機」即可。');
    } catch (e) { if (e.name !== 'AbortError') setStatus('⚠ 選擇資料夾失敗：' + e.message); }
  }
  async function localSave() {
    try {
      if (!state.localDir) { setStatus('⚠ 請先按「選擇本機資料夾」。'); return; }
      setStatus('存檔中…');
      var d = await saveToFolder(state.localDir, true);
      setStatus('✓ 已存到本機資料夾「' + state.localDir.name + '」的 ' + MASTER_NAME + '：新增 ' + d.added + ' 筆、更新 ' + d.updated + ' 筆，累積共 ' + d.total + ' 筆。');
    } catch (e) { setStatus('⚠ 存到本機失敗：' + ((e && e.message) || e)); }
  }
  async function alsoLocal() {
    if (!$('#localWithCloud').checked) return '';
    if (!state.localDir) return '（本機備份未存：請先選擇本機資料夾）';
    try { var d = await saveToFolder(state.localDir, true); return '本機備份也已更新（累積共 ' + d.total + ' 筆）。'; }
    catch (e) { return '（本機備份失敗：' + ((e && e.message) || e) + '）'; }
  }
  function setCloudMode(m) {
    $('#cloudFolderBox').hidden = m !== 'folder'; $('#cloudScriptBox').hidden = m !== 'script';
    var c = JSON.parse(localStorage.getItem(LS_CLOUD) || '{}'); c.mode = m; localStorage.setItem(LS_CLOUD, JSON.stringify(c));
  }

  // 匯入會議審查結果：依「系統編號」對回
  async function importReview(file) {
    var wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
    var aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
    var hi = -1;
    for (var i = 0; i < Math.min(aoa.length, 10); i++) if (aoa[i].indexOf('系統編號') >= 0) { hi = i; break; }
    if (hi < 0) throw new Error('找不到「系統編號」欄，請使用本平台匯出的總表');
    var h = aoa[hi], col = function (n) { return h.indexOf(n); };
    var cId = col('系統編號'), cRev = col('審查結果'), cCom = col('審查意見'), cSum = col('內容紀要'), cUnit = col('負責處室');
    var byId = {}; state.rows.forEach(function (r) { byId[r.id] = r; });
    var n = 0, miss = 0, bad = 0;
    aoa.slice(hi + 1).forEach(function (row) {
      var id = String(row[cId] || '').trim(); if (!id) return;
      var r = byId[id]; if (!r) { miss++; return; }
      var rv = String(row[cRev] || '').replace(/\s/g, '');
      if (/不通過|不予|刪除|否/.test(rv)) rv = '不通過'; else if (/提會|討論|保留|再議/.test(rv)) rv = '提會討論'; else if (/修/.test(rv)) rv = '修訂'; else if (/通過|同意|准|可/.test(rv)) rv = '通過'; else { if (rv) bad++; rv = null; }
      if (rv) r.review = rv;
      if (cCom >= 0 && String(row[cCom]).trim()) r.comment = String(row[cCom]).trim();
      if (cSum >= 0 && String(row[cSum]).trim() && String(row[cSum]).trim() !== r.summary) { if (r.origSummary == null) r.origSummary = r.summary; r.summary = String(row[cSum]).trim(); }
      if (cUnit >= 0 && String(row[cUnit]).trim()) r.unit = String(row[cUnit]).trim();
      n++;
    });
    saveRows(); render();
    setStatus('已匯入審查結果：對應 ' + n + ' 筆' + (miss ? '，' + miss + ' 筆在平台中找不到（可能已刪除）' : '') + (bad ? '，' + bad + ' 筆審查結果無法辨識，請手動確認' : '') + '。');
  }
  function exportDoc() {
    var rows = exportRows(); if (!needRows(rows)) return;
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>大事紀</title>' +
      '<style>@page{size:A4 landscape;margin:2cm}</style></head><body><h2 style="text-align:center;font-family:標楷體,DFKai-SB,serif">' + esc(docTitle()) + '</h2>' + htmlTable(rows, true) + '</body></html>';
    download(new Blob(['﻿' + html], { type: 'application/msword' }), fileBase() + '.doc');
  }
  function printOut() {
    var rows = exportRows(); if (!needRows(rows)) return;
    var el = document.getElementById('printArea');
    if (!el) { el = document.createElement('div'); el.id = 'printArea'; document.body.appendChild(el); }
    el.innerHTML = '<h1>' + esc(docTitle()) + '</h1>' + htmlTable(rows, false);
    window.print();
  }
  function download(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ── 關鍵字編輯器 ─────────────────────────────────────────
  function renderKw() {
    $('#kwEditor').innerHTML = state.cats.map(function (c) {
      return '<div class="kwrow"><label>' + esc(c.label) + '</label><textarea data-cat="' + c.id + '">' + esc(c.keywords) + '</textarea></div>';
    }).join('');
    $('#fCat').innerHTML = '<option value="">全部類別</option>' + state.cats.map(function (c) { return '<option value="' + c.id + '">' + esc(c.label.replace(/（.*）/, '')) + '</option>'; }).join('');
  }

  // ── 初始化 ──────────────────────────────────────────────
  function init() {
    loadSettings(); renderKw(); bindTable(); render();
    $('#aiBox').hidden = document.querySelector('input[name=mode]:checked').value !== 'ai';

    var drop = $('#drop');
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { addFiles(e.dataTransfer.files); });
    $('#fileInput').addEventListener('change', function (e) { addFiles(e.target.files); e.target.value = ''; });
    $('#fileList').addEventListener('click', function (e) { var id = e.target.dataset.rm; if (id) { state.files = state.files.filter(function (f) { return f.id !== id; }); renderFiles(); } });

    document.querySelectorAll('input[name=mode]').forEach(function (r) { r.addEventListener('change', function () { $('#aiBox').hidden = this.value !== 'ai'; saveSettings(); }); });
    ['#meetingDate', '#useMeetingDate', '#sensitivity', '#exportScope'].forEach(function (s) { $(s).addEventListener('change', saveSettings); });
    setProviderUI(curProvider());
    $('#provider').addEventListener('change', function () { setProviderUI(curProvider()); saveSettings(); });
    ['#apiKey', '#model'].forEach(function (s) { $(s).addEventListener('change', saveProviderFields); });
    $('#rememberKey').addEventListener('change', function () { saveProviderFields(); saveSettings(); });
    $('#btnListModels').addEventListener('click', listModels);
    $('#dateFormat').addEventListener('change', function () { saveSettings(); render(); });
    $('#btnRun').addEventListener('click', run);
    $('#btnHelp').addEventListener('click', function () { $('#dlgHelp').showModal(); });

    $('#kwEditor').addEventListener('input', function (e) { var c = catById(e.target.dataset.cat); if (c) { c.keywords = e.target.value; saveCats(); } });
    $('#btnResetKw').addEventListener('click', function () { localStorage.removeItem(LS_KW); state.cats = loadCats(); renderKw(); });

    ['#fCat', '#fReview', '#fConf'].forEach(function (s) { $(s).addEventListener('change', render); });
    $('#fText').addEventListener('input', render);
    $('#btnSort').addEventListener('click', function () { sortByDate(); saveRows(); render(); });
    $('#btnAdd').addEventListener('click', function () {
      state.rows.unshift({ id: uid(), date: $('#meetingDate').value || '', dateEnd: '', dateNote: '', category: 8, altCategory: null, summary: '', original: '', unit: '', file: '', confidence: '', hits: [], notes: [], review: '', comment: '', source: 'manual' });
      saveRows(); render(); var ta = document.querySelector('#tbl tbody .f-sum'); if (ta) ta.focus();
    });
    $('#chkAll').addEventListener('change', function () { var v = this.checked; document.querySelectorAll('#tbl tbody .sel').forEach(function (c) { c.checked = v; }); });
    $('#bulk').addEventListener('change', function () {
      var v = this.value; this.value = ''; if (!v) return;
      if (v === 'passHigh') state.rows.forEach(function (r) { if (!r.review && r.confidence === '高') r.review = '通過'; });
      else if (v === 'clearAll') { if (!window.confirm('確定清空全部結果？（建議先「儲存進度檔」）')) return; state.rows = []; }
      else {
        var sel = selectedRows(); if (!sel.length) { setStatus('請先勾選項目。'); return; }
        if (v === 'selDelete') state.rows = state.rows.filter(function (r) { return sel.indexOf(r) < 0; });
        else sel.forEach(function (r) { r.review = v === 'selPass' ? '通過' : v === 'selRevise' ? '修訂' : v === 'selMeeting' ? '提會討論' : '不通過'; });
      }
      saveRows(); render();
    });

    $('#btnXlsx').addEventListener('click', exportXlsx);
    $('#btnCsv').addEventListener('click', exportCsv);
    $('#btnDocx').addEventListener('click', exportDoc);
    $('#btnPrint').addEventListener('click', printOut);
    $('#btnSaveProj').addEventListener('click', function () {
      download(new Blob([JSON.stringify({ version: 1, savedAt: new Date().toISOString(), meetingDate: $('#meetingDate').value, rows: state.rows }, null, 1)], { type: 'application/json' }), '大事紀進度_' + stamp() + '.json');
    });
    loadCloudCfg(); loadFolder(); loadLocal();
    $('#btnPickLocal').addEventListener('click', pickLocal);
    $('#btnLocalSave').addEventListener('click', localSave);
    $('#localWithCloud').addEventListener('change', function () { localStorage.setItem('dsj_local_with_cloud', this.checked ? '1' : '0'); });
    (function () { var c = {}; try { c = JSON.parse(localStorage.getItem(LS_CLOUD) || '{}'); } catch (e) {} var m = c.mode || 'folder'; var r = document.querySelector('input[name=cloudMode][value=' + m + ']'); if (r) r.checked = true; setCloudMode(m); })();
    document.querySelectorAll('input[name=cloudMode]').forEach(function (r) { r.addEventListener('change', function () { setCloudMode(this.value); }); });
    $('#btnPickFolder').addEventListener('click', pickFolder);
    $('#btnFolderSave').addEventListener('click', folderSave);
    ['#cloudUrl', '#cloudToken'].forEach(function (s) { $(s).addEventListener('change', saveCloudCfg); });
    $('#btnCloudTest').addEventListener('click', cloudTest);
    $('#btnCloudSave').addEventListener('click', cloudSave);
    $('#reviewInput').addEventListener('change', async function (e) {
      var f = e.target.files[0]; if (!f) return; e.target.value = '';
      try { await importReview(f); } catch (err) { setStatus('匯入失敗：' + err.message); }
    });
    $('#projInput').addEventListener('change', async function (e) {
      var f = e.target.files[0]; if (!f) return; e.target.value = '';
      try {
        var d = JSON.parse(await f.text());
        if (!Array.isArray(d.rows)) throw new Error('格式不符');
        d.rows.forEach(function (r) { if (!r.id) r.id = uid(); });
        state.rows = d.rows; if (d.meetingDate) $('#meetingDate').value = d.meetingDate;
        saveRows(); saveSettings(); render(); setStatus('已載入進度檔：' + d.rows.length + ' 筆');
      } catch (err) { setStatus('進度檔讀取失敗：' + err.message); }
    });
  }

  window.DSJApp = { state: state, addFiles: addFiles, run: run, render: render, saveToFolder: saveToFolder, localSave: localSave };
  document.addEventListener('DOMContentLoaded', init);
})();
