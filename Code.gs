/**
 * 데얼스 오프라인 매장 재고 조회 - Apps Script (시트 연결 템플릿: 스크립트 속성 ACCESS_CODE에 비밀번호 지정)
 * 응답을 압축(상품 정보 1회 + 사이즈별 행)하고 60초 동안 캐시해 속도를 높인다.
 */
function doGet(e) {
  var expected = PropertiesService.getScriptProperties().getProperty('ACCESS_CODE');
  var code = (e && e.parameter && e.parameter.code) || '';
  if (!expected || code !== expected) return out_('{"ok":false,"error":"unauthorized"}');
  var cache = CacheService.getScriptCache();
  var hit = getChunks_(cache, 'stock');
  if (hit) return out_(hit);
  var json = build_();
  putChunks_(cache, 'stock', json, 60);
  return out_(json);
}
function build_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('바코드 조회');
  var last = sh.getLastRow();
  var p = [], r = [], idx = {};
  if (last >= 2) {
    // A 바코드 B 브랜드 C 상품코드 D 상품명 E 사이즈 F 재고 G 상품URL H 이미지URL I 비고 J 상품번호
    var v = sh.getRange(2, 1, last - 1, 10).getValues();
    for (var i = 0; i < v.length; i++) {
      var x = v[i];
      if (x[0] === '') continue;
      var key = x[1] + '|' + x[2];
      if (idx[key] === undefined) { idx[key] = p.length; p.push([x[1], x[2], x[3], String(x[9] || '')]); }
      var row = [String(x[0]), idx[key], String(x[4]), x[5]];
      if (x[8]) row.push(String(x[8]));
      r.push(row);
    }
  }
  return JSON.stringify({ ok: true, updated: new Date().toISOString(), p: p, r: r });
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
