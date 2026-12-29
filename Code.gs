/**
 * 데얼스 오프라인 매장 재고 조회 - Apps Script (시트에 연결된 스크립트)
 * 설치: 시트 > 확장 프로그램 > Apps Script 에 붙여넣기
 *  1) 프로젝트 설정 > 스크립트 속성 > ACCESS_CODE = (매장 직원에게 알려줄 접속 비밀번호)
 *  2) 배포 > 새 배포 > 유형: 웹 앱 / 실행 사용자: 나 / 액세스: 모든 사용자
 *  3) 나온 웹 앱 URL을 index.html 의 API_URL 에 넣기
 */
function doGet(e) {
  var expected = PropertiesService.getScriptProperties().getProperty('ACCESS_CODE');
  var code = (e && e.parameter && e.parameter.code) || '';
  if (!expected || code !== expected) return out_({ ok: false, error: 'unauthorized' });

  var sh = SpreadsheetApp.getActive().getSheetByName('바코드 조회');
  var last = sh.getLastRow();
  if (last < 2) return out_({ ok: true, updated: new Date().toISOString(), rows: [] });
  // A 바코드 B 브랜드 C 상품코드 D 상품명 E 사이즈 F 재고 G 상품URL H 이미지URL I 비고 J 상품번호
  var v = sh.getRange(2, 1, last - 1, 10).getValues();
  var rows = [];
  for (var i = 0; i < v.length; i++) {
    var r = v[i];
    if (r[0] === '') continue;
    rows.push([String(r[0]), r[1], r[2], r[3], String(r[4]), r[5], r[6], r[7], r[8], String(r[9])]);
  }
  return out_({ ok: true, updated: new Date().toISOString(), rows: rows });
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
