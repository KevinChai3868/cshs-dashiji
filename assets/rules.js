/* 大事紀整理平台 — 規則比對引擎（不需網路、不需 API）
 * 可在瀏覽器與 Node 中執行（Node 用於自動測試）。
 */
(function (root) {
  'use strict';

  // ── 九大類（依「大事紀要點」貳、記載範圍） ───────────────────────────
  // 關鍵字寫法：一般 = 2 分；前加 * = 強關鍵字 3 分；前加 ~ = 弱關鍵字 1 分；前加 - = 排除字（扣 3 分）
  var DEFAULT_CATEGORIES = [
    { id: 1, label: '一、重大建築工程及空間改造', short: '建築工程／空間改造',
      keywords: '*新建工程, *興建, *改建工程, *整建工程, *動土, *上樑, *落成, *竣工, *耐震補強, *空間改造, *空間活化, 工程, 改建, 整建, 修建, 拆除, 完工, 驗收, 啟用典禮, 校舍, 大樓, 運動場, 跑道, 球場, 禮堂, 活動中心, 綜合大樓, 教學大樓, 宿舍, 圍牆, 校門, 專科教室改善, 設計監造, 統包, ~修繕, ~整修, ~施工, ~招標, -宣導, -打掃' },
    { id: 2, label: '二、採購重要設備（全校性或教學指標意義）', short: '重要設備採購',
      keywords: '*購置, *建置完成, *汰換, *添購, 採購, 建置, 設備, 智慧教室, 電腦教室, 專科教室, 實驗室, 創客, 自造, 電子白板, 觸控螢幕, 大屏, 平板, 筆電, 冷氣, 空調, 太陽能, 校務系統, 網路骨幹, 無線網路, 儀器, 樂器, 全校, ~各班, ~教室, -耗材, -文具, -維護, -維修, -場地管理, -協助, -實驗用品' },
    { id: 3, label: '三、教職員工生參加縣市級以上比賽獲獎', short: '比賽獲獎',
      keywords: '*榮獲, *獲得, *獲獎, *得獎, *冠軍, *亞軍, *季軍, *殿軍, *金牌, *銀牌, *銅牌, *第一名, *第二名, *第三名, *特優, *金獎, *銀獎, *銅獎, *首獎, *優選, 比賽, 競賽, 錦標賽, 聯賽, 盃, 科展, 科學展覽, 運動會, 第四名, 第五名, 第六名, 優等, 甲等, 優勝, 佳作, 金質獎, 銀質獎, 銅質獎, 入選, 晉級, 決賽, 前三名, ~名次, -報名, -鼓勵參加, -辦理校內' },
    { id: 4, label: '四、教職員工生因優良事蹟獲縣市級以上重要表揚', short: '重要表揚',
      keywords: '*表揚, *師鐸獎, *優良教師, *特殊優良, *杏壇芬芳, *教學卓越, *孝悌楷模, *模範生, *服務獎章, *績優, 獲頒, 頒發, 頒獎, 楷模, 典範, 模範, 資深優良, 優秀青年, 優良學生, 好人好事, 品德, 熱心服務, 志工, 獎勵, -嘉獎, -記功, -敘獎' },
    { id: 5, label: '五、教職員工生特殊成就', short: '特殊成就',
      keywords: '*國手, *國家代表隊, *奧林匹亞, *滿級分, *榜首, *特殊選才, *專利, *金氏, *破紀錄, *創紀錄, *首位, 錄取, 金榜, 繁星, 升學, 錄取率, 國際, 出版, 發表, 論文, 代表, 研究成果, 創作, ~首次' },
    { id: 6, label: '六、重大教職員人事異動', short: '重大人事異動',
      keywords: '*新任校長, *校長交接, *到任, *接任, *榮退, *退休, *新任, 卸任, 調任, 介聘, 聘任, 履新, 交接, 布達, 校長, 主任, 秘書, 主任教官, 組長, 人事異動, 逝世, ~代理, -研習, -會議' },
    { id: 7, label: '七、重大變革（學制調整、成立特色班等）', short: '重大變革',
      keywords: '*學制, *成立, *設立, *新設, *增設, *停招, *改制, *音樂班, *美術班, *舞蹈班, *體育班, *數理資優班, *數理實驗班, *雙語實驗班, *人工智慧實驗班, *實驗班, *特色班, *更名, 雙語, 人工智慧, 增班, 減班, 轉型, 組織調整, 核定, 課程計畫, 實驗教育, 招生, 新學程, 科別, ~試辦, -宣導, -諮詢輔導, -說明會' },
    { id: 8, label: '八、重要活動（校慶、獲贈獎學基金、校際交流等）', short: '重要活動',
      keywords: '*校慶, *獎學基金, *捐贈, *捐款, *姊妹校, *締盟, *締結, *校際交流, *國際交流, *蒞校, *來訪, *參訪, *訪問團, 交流, 校際, *出訪, 偏鄉, 視訊交流, 跨國, 日本, 韓國, 印度, 美國, 越南, 泰國, 新加坡, 馬來西亞, 澳洲, 姊妹, 獎學金, 致贈, 運動會, 園遊會, 畢業典禮, 開學典禮, 成年禮, 音樂會, 成果展, 成果發表, 博覽會, 評鑑, 訪視, 典禮, 嘉年華, 週年, 慶祝, 貴賓, 市長, 局長, 部長, 議員, 立委, ~活動, ~辦理, -宣導, -說明會, -報名, -協助申請, -研習, -講座, -增能, -會議' },
    { id: 9, label: '九、其他重大事項（如天然災害造成校園重大損壞）', short: '其他重大事項',
      keywords: '*颱風, *地震, *豪雨, *水災, *淹水, *火災, *停課, *災損, *重大損壞, *坍塌, *倒塌, *重大事故, *創校以來, 停電, 損壞, 損毀, 災害, 傳染病, 疫情, 群聚, 意外, 停班, 重大, ~首次, -演練, -防災宣導' }
  ];

  // 層級字：比賽／表揚需達縣市級以上
  var LEVEL_RE = /(縣|市(?!場)|全國|國際|世界|亞洲|亞太|全中運|全運|教育部|國教署|部長|區域|分區|北區|中區|南區|東區|國家|總統|行政院)/;
  var SCHOOL_ONLY_RE = /(校內|班際|班級|全校性?比賽)/;
  // 未來式／例行性語氣：降低信心
  var PLAN_RE = /(預計|將於|擬於|擬辦|規劃中|籌備中|請各|請協助|敬請|請踴躍|鼓勵|宣導|提醒|公告|報名|繳交|截止|調查表|請於)/;

  var UNIT_RE = /(校長室|秘書室|教務處|學務處|學生事務處|總務處|輔導室|輔導處|學生輔導中心|圖書館|圖書室|圖書資訊處|人事室|會計室|主計室|實習處|實習輔導處|研究發展處|研發處|教學研究處|資訊中心|資訊組|特教組|特殊教育|教官室|軍訓室|進修部|補校|體育處|體育組|國際事務|家長會)/;

  function parseKeywords(str) {
    var out = [];
    String(str || '').split(/[,，、\n]/).forEach(function (raw) {
      var k = raw.trim(); if (!k) return;
      var w = 2;
      if (k[0] === '*') { w = 3; k = k.slice(1); }
      else if (k[0] === '~') { w = 1; k = k.slice(1); }
      else if (k[0] === '-') { w = -3; k = k.slice(1); }
      k = k.trim(); if (k) out.push({ k: k, w: w });
    });
    return out;
  }

  // ── 文字正規化 ─────────────────────────────────────────────
  function normalize(text) {
    return String(text || '')
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[／]/g, '/').replace(/[．]/g, '.').replace(/[－–—]/g, '-')
      .replace(/\r\n?/g, '\n').replace(/[ 　\t]+/g, ' ').replace(/[ ]{2,}/g, ' ');
  }

  // ── 日期擷取 ───────────────────────────────────────────────
  // 回傳 [{y,m,d,index,len,hasYear}]，y 為西元年（若有）
  function findDates(text) {
    var res = [];
    var used = [];
    function add(m, y, mo, d, hasYear) {
      mo = +mo; d = +d;
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return;
      for (var i = 0; i < used.length; i++) if (m.index < used[i][1] && m.index + m[0].length > used[i][0]) return;
      used.push([m.index, m.index + m[0].length]);
      res.push({ y: y, m: mo, d: d, index: m.index, len: m[0].length, hasYear: hasYear });
    }
    function yr(v) { v = +v; return v < 300 ? v + 1911 : v; }
    var m, re;
    re = /(?:民國)?\s*(\d{2,4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?/g;
    while ((m = re.exec(text))) add(m, yr(m[1]), m[2], m[3], true);
    re = /(?<![\d.])(\d{2,4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})(?![\d])/g;
    while ((m = re.exec(text))) { var Y = +m[1]; if ((Y >= 90 && Y <= 200) || (Y >= 1990 && Y <= 2100)) add(m, yr(Y), m[2], m[3], true); }
    re = /(\d{1,2})\s*月\s*(\d{1,2})\s*日?/g;
    while ((m = re.exec(text))) add(m, null, m[1], m[2], false);
    re = /(?<![\d./])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d/])(?:\s*[（(][一二三四五六日][）)])?/g;
    while ((m = re.exec(text))) add(m, null, m[1], m[2], false);
    res.sort(function (a, b) { return a.index - b.index; });
    return res;
  }

  // 依參考日推算缺少的年份
  function resolveYear(dt, ref) {
    if (dt.y) return dt;
    var best = null, bestDiff = Infinity;
    [ref.getFullYear() - 1, ref.getFullYear(), ref.getFullYear() + 1].forEach(function (y) {
      var diff = Math.abs(new Date(y, dt.m - 1, dt.d) - ref);
      if (diff < bestDiff) { bestDiff = diff; best = y; }
    });
    return { y: best, m: dt.m, d: dt.d, index: dt.index, len: dt.len, hasYear: false };
  }

  function iso(dt) { return dt.y + '-' + String(dt.m).padStart(2, '0') + '-' + String(dt.d).padStart(2, '0'); }

  // 從文字中取得事件日期（起，可能含迄）
  function extractDate(text, ref) {
    var ds = findDates(text);
    if (!ds.length) return null;
    var a = resolveYear(ds[0], ref);
    var out = { date: iso(a), dateEnd: '' };
    // 區間：起日後緊接「至／~／-」
    var after = text.slice(ds[0].index + ds[0].len, ds[0].index + ds[0].len + 4);
    if (/^\s*(至|到|~|～|-|—)/.test(after)) {
      if (ds[1] && ds[1].index - (ds[0].index + ds[0].len) <= 4) {
        var b = resolveYear(ds[1], new Date(a.y, a.m - 1, a.d));
        out.dateEnd = iso(b);
      } else {
        var mm = text.slice(ds[0].index + ds[0].len).match(/^\s*(?:至|到|~|～|-|—)\s*(\d{1,2})\s*日/);
        if (mm && +mm[1] > a.d && +mm[1] <= 31) out.dateEnd = iso({ y: a.y, m: a.m, d: +mm[1] });
      }
    }
    // 「11月20日、11月21日」「11月24日、25日」：取最後一天為迄日
    if (!out.dateEnd) {
      var rest = text.slice(ds[0].index + ds[0].len), last = null, mt;
      var reList = /^\s*[、及和與]\s*(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日/;
      while ((mt = rest.match(reList))) { last = { m: mt[1] ? +mt[1] : (last ? last.m : a.m), d: +mt[2] }; rest = rest.slice(mt[0].length); }
      if (last) { var e = { y: a.y + (last.m < a.m ? 1 : 0), m: last.m, d: last.d }; if (iso(e) > iso(a)) out.dateEnd = iso(e); }
    }
    return out;
  }

  // 文件中第一個「含年份」的日期，用來當推算年份的參考
  function firstFullDate(text) {
    var ds = findDates(normalize(text));
    for (var i = 0; i < ds.length; i++) if (ds[i].hasYear) return new Date(ds[i].y, ds[i].m - 1, ds[i].d);
    return null;
  }

  // ── 段落切分 ───────────────────────────────────────────────
  var MARKER_RE = /^\s*(?:[一二三四五六七八九十百]+\s*[、.．]|[（(]\s*[一二三四五六七八九十]+\s*[）)]|\d{1,2}\s*[、]|\d{1,2}\s*[.．](?!\d)|[（(]\s*\d{1,2}\s*[）)]|\d{1,2}\s*[）)]|[①-⑳]|[●○■□◆◇▲►•·▪◎★☆※]|[-－*](?=\s))\s*/;
  var END_PUNCT_RE = /[。！？!?；;]\s*$/;

  function stripMarker(s) { return s.replace(MARKER_RE, '').trim(); }

  function isHeadingLike(s) {
    var t = stripMarker(s);
    return t.length > 0 && t.length <= 18 && !/[。，,；;]/.test(t) && !/\d+\s*月/.test(t);
  }

  // lines: [{text, para:boolean}]  para=true 表示來源為真正段落（docx/html），false 表示可能折行（pdf/txt）
  function segment(lines) {
    var blocks = [];
    var unit = '', heading = '', section = '', cur = null;
    function flush() { if (cur && cur.text.trim()) blocks.push(cur); cur = null; }
    lines.forEach(function (ln) {
      var raw = normalize(ln.text).trim();
      if (!raw) { if (!ln.para) flush(); return; }
      var sm = raw.match(/^[【\[〔［]\s*([^】\]〕］]{1,12})\s*[】\]〕］]\s*$/);
      if (sm) { flush(); section = sm[1]; heading = ''; return; }
      var hasMarker = MARKER_RE.test(raw);
      var body = stripMarker(raw);
      var um = body.match(UNIT_RE);
      if (um && body.length <= 22 && !/[。，,]/.test(body)) { flush(); unit = um[1]; heading = ''; section = ''; return; }
      if (isHeadingLike(raw) && (hasMarker || ln.para || raw.length <= 12)) {
        flush(); heading = body.replace(/[:：]$/, '');
        blocks.push({ text: heading, unit: unit, heading: '', section: section, isHeading: true, headingKey: heading });
        return;
      }
      var startNew = hasMarker || ln.para || !cur || END_PUNCT_RE.test(cur.text);
      if (startNew) { flush(); cur = { text: body, unit: unit, heading: heading, section: section }; }
      else cur.text += body;
    });
    flush();
    // 過長段落依句切開（每句仍帶段落標題），短段落保留
    // 同一條目內用「；」分隔、且後段以日期開頭 → 視為不同事件，拆開
    var DATE_START = /^\s*(?:(?:\d{2,4}\s*[年./-]\s*)?\d{1,2}\s*[月./-]\s*\d{1,2}\s*日?|\d{1,2}\s*\/\s*\d{1,2})/;
    var split = [];
    blocks.forEach(function (b) {
      if (b.isHeading) { split.push(b); return; }
      var parts = normalize(b.text).split(/(?<=[；;])/);
      if (parts.length < 2) { split.push(b); return; }
      var groups = [parts[0]];
      for (var i = 1; i < parts.length; i++) {
        if (DATE_START.test(parts[i])) groups.push(parts[i]); else groups[groups.length - 1] += parts[i];
      }
      if (groups.length < 2) { split.push(b); return; }
      groups.forEach(function (g) {
        g = g.trim().replace(/[；;]$/, '。');
        if (g) split.push({ text: g, unit: b.unit, heading: b.heading, section: b.section, splitFrom: true });
      });
    });
    blocks = split;
    var out = [];
    blocks.forEach(function (b) {
      if (b.text.length <= 240) { out.push(b); return; }
      var parts = b.text.split(/(?<=[。；;])/);
      var buf = '';
      parts.forEach(function (p) {
        if ((buf + p).length > 200 && buf) { out.push({ text: buf, unit: b.unit, heading: b.heading, section: b.section }); buf = ''; }
        buf += p;
      });
      if (buf.trim()) out.push({ text: buf, unit: b.unit, heading: b.heading, section: b.section });
    });
    return out;
  }

  // ── 分類評分 ───────────────────────────────────────────────
  function scoreBlock(block, cats) {
    // 「21日本校」之類避免誤判為「日本」
    var text = block.text.replace(/日(本校|本處|本室|本組|本學期)/g, '日 $1'), ctx = block.heading || '';
    var results = [];
    cats.forEach(function (c) {
      var kws = c._kw || (c._kw = parseKeywords(c.keywords));
      var s = 0, hits = [];
      kws.forEach(function (k) {
        var inText = text.indexOf(k.k) >= 0, inCtx = !inText && ctx.indexOf(k.k) >= 0;
        if (inText || inCtx) {
          var w = inCtx ? Math.round(k.w / 2) : k.w;
          s += w; if (k.w > 0) hits.push(k.k); else hits.push('排除:' + k.k);
        }
      });
      results.push({ id: c.id, score: s, hits: hits });
    });
    results.sort(function (a, b) { return b.score - a.score; });
    return results;
  }

  var SENS = { strict: 5, normal: 4, loose: 3 };

  function classify(block, cats, sensitivity) {
    var all = scoreBlock(block, cats);
    var sec = block.section || '';
    var honor = /(榮譽|榮耀|績優|得獎|獲獎|表揚|賀)/.test(sec);
    if (honor) {
      // 「榮譽事項」區塊：偏向比賽、表揚、特殊成就
      all.forEach(function (r) { if ((r.id === 3 || r.id === 4 || r.id === 5) && r.score > 0) r.score += 2; });
      all.sort(function (a, b) { return b.score - a.score; });
    }
    var best = all[0];
    var full = (block.heading || '') + ' ' + block.text;
    var notes = [];
    var score = best.score;
    if (honor) score += 1;
    if (best.id === 3 || best.id === 4) {
      if (LEVEL_RE.test(full)) { score += 1; }
      else { score -= 3; notes.push('未見縣市級以上字樣'); }
      if (SCHOOL_ONLY_RE.test(full)) { score -= 5; notes.push('可能為校內層級'); }
    }
    if (best.id === 6 && !/(校長|主任|秘書|教官|組長)/.test(full)) { score -= 2; notes.push('非主管職異動？'); }
    // 待辦事項（尚未發生）不列入大事紀
    if (/(待辦|預定|預計|未來|規劃|下一步)/.test(sec) || /(待辦|預定辦理)/.test(block.heading || '')) return null;
    if (PLAN_RE.test(block.text)) { score -= 2; notes.push('語氣為預告／宣導'); }
    if (block.text.length < 10) score -= 2;
    var min = SENS[sensitivity] || SENS.normal;
    if (score < min) return null;
    var conf = score >= min + 4 ? '高' : score >= min + 2 ? '中' : '低';
    var second = all[1] && all[1].score >= min && all[1].score >= best.score - 1 ? all[1].id : null;
    return { category: best.id, alt: second, score: score, confidence: conf, hits: best.hits, notes: notes };
  }

  // ── 內容紀要 ───────────────────────────────────────────────
  function summarize(text) {
    var s0 = normalize(text).trim();
    // 開頭的日期、時間（日期已在日期欄）；若後面接「、」代表有多個日期，則保留
    var s1 = s0.replace(/^(?:(?:民國)?\d{2,4}\s*[年./-]\s*\d{1,2}\s*[月./-]\s*\d{1,2}\s*日?|\d{1,2}\s*月\s*\d{1,2}\s*日|\d{1,2}\/\d{1,2})(?:\s*[~～至-]\s*(?:\d{2,4}[./-])?\d{1,2}(?:[./-]\d{1,2})?\s*日?)?\s*(?:[（(][一二三四五六日][）)])?\s*(?:\d{1,2}:\d{2}\s*(?:[-~～至]\s*\d{1,2}:\d{2})?)?\s*[-－:：，,]?\s*/, '');
    var s = (/^(、|[及和與]\s*\d)/.test(s1) ? s0 : s1)
      .replace(/^(?:於|在)(?=\S)/, '')
      .replace(/[（(]\s*(詳|如|見)?附件[^）)]*[）)]/g, '')
      .replace(/[（(]\s*照片[^）)]*[）)]/g, '')
      .replace(/，?(敬請|請)(參閱|鑒察|核備|知悉)[^。]*。?/g, '')
      .replace(/\s+/g, ' ').trim();
    if (s.length > 160) {
      var cut = s.slice(0, 160), p = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('；'));
      s = (p > 60 ? cut.slice(0, p) : cut) + '…';
    }
    if (!/[。…！]$/.test(s)) s = s.replace(/[，,；;：:]$/, '') + '。';
    return s;
  }

  // ── 主流程 ─────────────────────────────────────────────────
  // opts: {cats, sensitivity, refDate(Date), fileName, useMeetingDate(bool), meetingDate('YYYY-MM-DD')}
  function extract(lines, opts) {
    var cats = opts.cats || DEFAULT_CATEGORIES;
    var ref = opts.refDate || new Date();
    var blocks = segment(lines);
    // 檔名或文件開頭有單位名稱時，作為預設提報單位
    var head = (opts.fileName || '') + ' ' + lines.slice(0, 5).map(function (l) { return l.text; }).join(' ');
    var defUnit = (head.match(UNIT_RE) || [])[1] || '';
    blocks.forEach(function (b) { if (!b.unit) b.unit = defUnit; });
    var rows = [];
    var matchedHeadings = {};
    var classified = blocks.map(function (b) {
      var c = classify(b, cats, opts.sensitivity || 'normal');
      if (c && !b.isHeading && b.heading) matchedHeadings[b.unit + '|' + b.heading] = true;
      return c;
    });
    blocks.forEach(function (b, i) {
      var c = classified[i];
      if (!c) return;
      // 標題本身若底下已有符合的細項，就不重複列出
      if (b.isHeading && matchedHeadings[b.unit + '|' + b.headingKey]) return;
      var d = extractDate(normalize(b.text), ref) || extractDate(normalize(b.heading || ''), ref);
      var dateNote = '';
      if (!d && opts.useMeetingDate && opts.meetingDate) { d = { date: opts.meetingDate, dateEnd: '' }; dateNote = '以會議日期代入'; }
      rows.push({
        date: d ? d.date : '', dateEnd: d ? d.dateEnd : '', dateNote: dateNote,
        category: c.category, altCategory: c.alt,
        summary: summarize(b.text),
        original: (b.heading ? '【' + b.heading + '】' : '') + b.text,
        unit: b.unit || '', file: opts.fileName || '',
        confidence: c.confidence, hits: c.hits, notes: c.notes,
        review: '', comment: '', source: 'rule'
      });
    });
    return rows;
  }

  var api = {
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES, parseKeywords: parseKeywords, normalize: normalize,
    findDates: findDates, extractDate: extractDate, firstFullDate: firstFullDate,
    segment: segment, classify: classify, summarize: summarize, extract: extract
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DSJRules = api;
})(this);
