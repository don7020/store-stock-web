/**
 * 데얼스 오프라인 매장 재고 조회 - Apps Script (스크립트 속성 ACCESS_CODE에 비밀번호 지정)
 * - 조회: 응답을 압축하고 60초 캐시. 보관 위치(재고 위치 탭)와 위치 코드 목록을 함께 보냄
 * - 이동: action=move 로 '재고 위치' 탭의 위치를 바꾸고 '이동 기록' 탭에 남김
 */
var SS_ID = '1dMUIYacznkJhvX9jwoQO62W7Zko4Np8gaAqZZE56bl0';

function doGet(e) {
  var expected = PropertiesService.getScriptProperties().getProperty('ACCESS_CODE');
  var q = (e && e.parameter) || {};
  if (!expected || (q.code || '') !== expected) return out_('{"ok":false,"error":"unauthorized"}');
  if (q.action === 'move') return out_(JSON.stringify(move_(q)));
  var cache = CacheService.getScriptCache();
  var hit = getChunks_(cache, 'stock');
  if (hit) return out_(hit);
  var json = build_();
  putChunks_(cache, 'stock', json, 60);
  return out_(json);
}

function build_() {
  var ss = SpreadsheetApp.openById(SS_ID);
  var sh = ss.getSheetByName('바코드 조회');
  var last = sh.getLastRow();
  var p = [], r = [], idx = {};
  if (last >= 2) {
    // A 바코드 B 브랜드 C 상품코드 D 상품명 E 사이즈 F 재고 G 상품URL H 이미지URL I 비고 J 상품번호 K 영문 제품명
    var v = sh.getRange(2, 1, last - 1, 11).getValues();
    for (var i = 0; i < v.length; i++) {
      var x = v[i];
      if (x[0] === '') continue;
      var key = x[1] + '|' + x[2];
      if (idx[key] === undefined) { idx[key] = p.length; p.push([x[1], x[2], x[3], String(x[9] || ''), String(x[10] || '')]); }
      var row = [String(x[0]), idx[key], String(x[4]), x[5]];
      if (x[8]) row.push(String(x[8]));
      r.push(row);
    }
  }
  // 보관 위치: 자체상품코드 -> [위치...]
  var l = {}, ls = ss.getSheetByName('재고 위치');
  if (ls && ls.getLastRow() >= 2) {
    var lv = ls.getRange(2, 1, ls.getLastRow() - 1, 4).getValues();
    for (var j = 0; j < lv.length; j++) {
      if (!lv[j][0] || !lv[j][3]) continue;
      (l[lv[j][0]] = l[lv[j][0]] || []).push(String(lv[j][3]));
    }
  }
  // 위치 코드 목록: [코드, 구역, 구역이름]
  var z = [], zs = ss.getSheetByName('위치 코드 목록');
  if (zs && zs.getLastRow() >= 2) {
    var zv = zs.getRange(2, 1, zs.getLastRow() - 1, 3).getValues();
    for (var k = 0; k < zv.length; k++) if (zv[k][0]) z.push([String(zv[k][0]), String(zv[k][1]), String(zv[k][2])]);
  }
  return JSON.stringify({ ok: true, updated: new Date().toISOString(), p: p, r: r, l: l, z: z });
}

function safe_(s) { s = String(s == null ? '' : s).slice(0, 60); return /^[=+\-@]/.test(s) ? "'" + s : s; }

function move_(q) {
  var items = String(q.items || '').split(',').map(function (s) { return s.trim(); }).filter(String);
  var to = String(q.to || '').trim(), who = safe_(q.who || '');
  if (!items.length || items.length > 80) return { ok: false, error: '이동할 상품이 없거나 너무 많습니다' };
  if (!who) return { ok: false, error: '이름을 입력해 주세요' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: '다른 이동 작업 중입니다. 잠시 후 다시 시도해 주세요' };
  try {
    var ss = SpreadsheetApp.openById(SS_ID);
    var zs = ss.getSheetByName('위치 코드 목록'), ls = ss.getSheetByName('재고 위치'), hs = ss.getSheetByName('이동 기록');
    var okCodes = zs.getRange(2, 1, zs.getLastRow() - 1, 1).getValues().map(function (a) { return String(a[0]); });
    if (okCodes.indexOf(to) < 0) return { ok: false, error: '없는 위치 코드입니다: ' + to };
    // 상품코드 -> 브랜드, 상품명
    var bs = ss.getSheetByName('바코드 조회'), bv = bs.getRange(2, 2, bs.getLastRow() - 1, 3).getValues(), meta = {};
    for (var i = 0; i < bv.length; i++) if (!meta[bv[i][1]]) meta[bv[i][1]] = [bv[i][0], bv[i][2]];
    var lastRow = ls.getLastRow();
    var cur = lastRow >= 2 ? ls.getRange(2, 1, lastRow - 1, 5).getValues() : [];
    var set = {}; items.forEach(function (c) { set[c] = true; });
    var oldLoc = {}, keep = [];
    cur.forEach(function (row) {
      if (set[row[0]]) (oldLoc[row[0]] = oldLoc[row[0]] || []).push(String(row[3]));
      else keep.push(row);
    });
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    var logs = [], moved = 0;
    items.forEach(function (c) {
      var m = meta[c];
      if (!m) return; // 알 수 없는 상품코드는 건너뜀
      var prev = (oldLoc[c] || []).join(', ');
      if (prev === to) return;
      keep.push([c, m[0], m[1], to, '앱 이동 ' + now]);
      logs.push([now, c, m[1], prev, to, who]);
      moved++;
    });
    if (moved) {
      ls.getRange(2, 1, Math.max(lastRow - 1, 1), 5).clearContent();
      ls.getRange(2, 1, keep.length, 5).setValues(keep);
      hs.getRange(hs.getLastRow() + 1, 1, logs.length, 6).setValues(logs);
    }
    var cache = CacheService.getScriptCache();
    cache.remove('stockn');
    return { ok: true, moved: moved };
  } finally { lock.releaseLock(); }
}

function putChunks_(cache, name, s, ttl) {
  var n = Math.ceil(s.length / 90000), o = {};
  for (var i = 0; i < n; i++) o[name + i] = s.substr(i * 90000, 90000);
  o[name + 'n'] = String(n);
  try { cache.putAll(o, ttl); } catch (err) {}
}
function getChunks_(cache, name) {
  var n = cache.get(name + 'n');
  if (!n) return null;
  var keys = []; for (var i = 0; i < +n; i++) keys.push(name + i);
  var o = cache.getAll(keys), s = '';
  for (var j = 0; j < keys.length; j++) { if (o[keys[j]] === undefined) return null; s += o[keys[j]]; }
  return s;
}
function out_(s) { return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON); }
