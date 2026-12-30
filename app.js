// ▼ Apps Script 웹 앱 URL을 여기에 넣으세요 (비워 두면 로컬 테스트용 demo-data.json 을 읽습니다)
const API_URL = 'https://script.google.com/macros/s/AKfycbyWJnwZo9KaZSA7TV_o3QV8mztSnJbvy1G75Ite-MGCYWz3b8erenIRvJfbsFzSbBmDEQ/exec';

const SIZE_ORDER = ['FREE','XXS','XS','S','M','L','XL','XXL','XXS / XS','XS / S','S / M','M / L','L / XL','XL / XXL','35/38','39/42','43/46'];
const $ = id => document.getElementById(id);
let products = [], byBarcode = new Map(), locMap = {}, zones = [];

function sizeRank(s){ const i = SIZE_ORDER.findIndex(x => x.toUpperCase() === String(s).toUpperCase()); return i < 0 ? 99 : i; }
const num = v => (typeof v === 'number' ? v : (v === '' || v === '-' || v == null ? null : (isNaN(Number(v)) ? null : Number(v))));

function expand(data){
  if (data.rows) return data.rows;
  // 압축 형식: p=[브랜드,코드,상품명,상품번호], r=[바코드,상품idx,사이즈,재고,비고]
  return data.r.map(x => { const p = data.p[x[1]];
    return [x[0], p[0], p[1], p[2], x[2], x[3], p[3] ? 'https://theresoutdoor.co/product/detail.html?product_no=' + p[3] : '', '', x[4] || '', p[3] || '', p[4] || '']; });
}

function build(rows){
  const map = new Map(); byBarcode = new Map();
  for (const r of rows){
    const [barcode, brand, code, name, size, stock, url, , note, no, eng] = r;
    const key = brand + '|' + code;
    if (!map.has(key)) map.set(key, {key, brand, code, name, eng: eng || '', url: url || '', no, sizes: []});
    const p = map.get(key);
    p.sizes.push({size, stock: num(stock), barcode, note});
    byBarcode.set(digits(barcode) || String(barcode).trim(), {p, size});
  }
  products = [...map.values()];
  for (const p of products){
    p.sizes.sort((a,b) => sizeRank(a.size) - sizeRank(b.size) || String(a.size).localeCompare(b.size));
    p.total = p.sizes.reduce((s,x) => s + (x.stock || 0), 0);
    p.hay = (p.brand + ' ' + p.name + ' ' + p.eng + ' ' + p.code + ' ' + (locMap[p.code] || []).join(' ')).toLowerCase();
    p.locs = locMap[p.code] || [];
  }
}

function msg(t, err){ const m = $('msg'); m.textContent = t || ''; m.className = err ? 'err' : ''; m.style.display = t ? 'block' : 'none'; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const cell = v => v === null ? '<span class="zero">-</span>' : (v === 0 ? '<span class="zero">0</span>' : v);

let curP = null;
function showDetail(p, scanSize){
  $('results').classList.add('hide');
  $('detail').classList.remove('hide');
  $('dname').textContent = p.name;
  $('dsub').innerHTML = (p.eng ? '<div class="en">'+esc(p.eng)+'</div>' : '') + esc(p.brand) + ' · <b>' + esc(p.code) + '</b>';
  curP = p; $('mvPanel').classList.add('hide'); $('mvPanel').innerHTML = '';
  $('dloc').innerHTML = p.locs.map(l => '<span class="lc">'+esc(l)+'</span>').join(' ') || '<span class="lc none">위치 미등록</span>';
  $('dbody').innerHTML = p.sizes.map(s =>
    `<tr class="${scanSize && s.size === scanSize ? 'scan' : ''}"><td>${esc(s.size)}${s.note ? ' <small title="'+esc(s.note)+'">ⓘ</small>' : ''}</td><td class="num">${cell(s.stock)}</td><td>${esc(s.barcode)}</td></tr>`
  ).join('') + `<tr class="tot"><td>합계</td><td class="num">${p.total}</td><td></td></tr>`;
  // 상품 페이지 연결이 있으면 그 페이지, 없으면 상품명(성별 표기 제외)으로 쇼핑몰 검색 결과를 보여 준다
  const direct = !!p.url;
  const url = direct ? p.url
    : 'https://theresoutdoor.co/product/search.html?keyword=' + encodeURIComponent(p.name.replace(/\s+(공용|남성|여성)$/, ''));
  $('frame').classList.remove('hide'); $('noUrl').classList.add('hide');
  if ($('frame').getAttribute('src') !== url) $('frame').src = url;
  $('open').href = url; $('open').classList.remove('hide');
  $('ftitle').textContent = direct ? '데얼스 아웃도어 상품 페이지' : '데얼스 아웃도어 검색 결과 (상품 페이지 직접 연결 없음 · 상품명으로 검색)';
}

const digits = v => String(v).replace(/\D/g, '');
// 12자리(UPC-A)와 13자리(앞에 0이 붙은 EAN-13) 표기 차이를 흡수해서 찾는다
function findBc(code){
  const d = digits(code);
  return byBarcode.get(code) || byBarcode.get(d) ||
    (d.length === 12 ? byBarcode.get('0' + d) : null) ||
    (d.length === 13 && d[0] === '0' ? byBarcode.get(d.slice(1)) : null);
}
async function scan(raw){
  const code = String(raw).trim();
  if (!code) return;
  const hit = findBc(code);
  if (hit){ msg(''); showDetail(hit.p, hit.size); window.scrollTo({top: 0}); return; }
  // 목록에 없으면 바로 안내하고, 새로 추가된 바코드일 수 있어 최신 재고를 뒤에서 받아 한 번 더 확인한다
  $('detail').classList.add('hide');
  msg('등록되지 않은 바코드입니다: ' + code + ' (최신 재고 확인 중…)', true);
  try { await load(); } catch(e){}
  const again = findBc(code);
  if (again){ msg(''); showDetail(again.p, again.size); window.scrollTo({top: 0}); }
  else msg('등록되지 않은 바코드입니다: ' + code, true);
}

function search(q){
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length){ $('results').classList.add('hide'); return; }
  msg('');
  const found = products.filter(p => terms.every(t => p.hay.includes(t)));
  $('detail').classList.add('hide');
  $('results').classList.remove('hide');
  $('rinfo').textContent = `검색 결과 ${found.length}개` + (found.length > 200 ? ' (상위 200개만 표시)' : '');
  $('rbody').innerHTML = found.slice(0, 200).map((p, i) =>
    `<tr data-i="${products.indexOf(p)}"><td data-l="브랜드">${esc(p.brand)}</td><td><b>${esc(p.name)}</b>${p.eng ? '<br><small class="en">'+esc(p.eng)+'</small>' : ''}</td><td data-l="코드">${esc(p.code)}</td><td data-l="위치">${p.locs.map(l => '<span class="lc">'+esc(l)+'</span>').join(' ') || '<span class="lc none">-</span>'}</td><td>${
      p.sizes.map(s => `<span class="chip ${s.stock ? '' : 'z'}">${esc(s.size)} ${s.stock === null ? '-' : s.stock}</span>`).join('')
    }</td><td class="num" data-l="합계">${p.total}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">검색 결과가 없습니다</td></tr>';
}

async function load(){
  let data;
  if (API_URL){
    const code = localStorage.getItem('stockCode') || '';
    const res = await fetch(API_URL + '?code=' + encodeURIComponent(code));
    data = await res.json();
  } else {
    data = await (await fetch('demo-data.json')).json();
  }
  if (!data.ok) throw new Error('unauthorized');
  try { localStorage.setItem('stockCache', JSON.stringify(data)); } catch(e){}
  apply(data);
}
function apply(data){
  locMap = data.l || {}; zones = data.z || [];
  build(expand(data));
  const d = new Date(data.updated);
  $('upd').textContent = '재고 기준 ' + d.toLocaleTimeString('ko-KR', {hour:'2-digit', minute:'2-digit'});
}

async function enter(){
  $('login').classList.add('hide');
  // 이전에 받아 둔 재고가 있으면 먼저 보여 주고, 최신 재고는 뒤에서 받아 갱신한다
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem('stockCache') || 'null'); } catch(e){}
  if (cached && (cached.rows || cached.r)){
    apply(cached);
    $('app').classList.remove('hide'); fitHeader(); $('bc').focus();
    load().catch(() => { localStorage.removeItem('stockCode'); localStorage.removeItem('stockCache'); location.reload(); });
    return;
  }
  try { await load(); }
  catch (e){
    localStorage.removeItem('stockCode');
    $('app').classList.add('hide'); $('login').classList.remove('hide');
    $('lerr').textContent = API_URL ? '비밀번호가 맞지 않거나 불러오지 못했습니다.' : '데이터를 불러오지 못했습니다.';
    return;
  }
  $('app').classList.remove('hide');
  fitHeader();
  $('bc').focus();
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('b')) scan(h.get('b'));
  else if (h.get('q')){ $('q').value = h.get('q'); search(h.get('q')); }
}

$('bc').addEventListener('keydown', e => { if (e.key === 'Enter'){ scan(e.target.value); e.target.value = ''; } });
$('kb').addEventListener('click', () => {
  const bc = $('bc'); const on = bc.getAttribute('inputmode') === 'none';
  bc.setAttribute('inputmode', on ? 'numeric' : 'none'); bc.blur(); bc.focus();
});
function fitHeader(){ document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px'); }
window.addEventListener('resize', fitHeader);

// ===== 재고 이동 =====
function seriesOf(p){
  let n = p.name.startsWith(p.brand) ? p.name.slice(p.brand.length).trim() : p.name.trim();
  return n.split(/\s+/)[0] || '';
}
let mvTo = '', mvZone = '';
let mvMode = 'one';
function openMove(mode){
  const p = curP; if (!p) return;
  if (mode) mvMode = mode;
  const ser = seriesOf(p);
  const seriesList = products.filter(x => x.brand === p.brand && seriesOf(x) === ser)
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const list = mvMode === 'one' ? [p] : seriesList;
  mvTo = ''; mvZone = '';
  const zoneKeys = [...new Map(zones.map(z => [z[1], z[2]])).entries()];
  $('mvPanel').classList.remove('hide');
  $('mvPanel').innerHTML = `
    <div class="zn" style="margin-top:0"><button type="button" data-mode="one" class="${mvMode === 'one' ? 'on' : ''}">이 상품만 옮기기</button><button type="button" data-mode="series" class="${mvMode === 'series' ? 'on' : ''}">같은 시리즈 함께 (${seriesList.length}개)</button></div>
    <h3>① ${mvMode === 'one' ? '옮길 상품' : '같이 옮길 상품'} <small style="font-weight:400;color:#778">${mvMode === 'one' ? '' : '(' + esc(p.brand) + ' · "' + esc(ser) + '" 시리즈)'}</small></h3>
    ${mvMode === 'one' ? '' : '<div class="mvact" style="margin:0 0 6px"><button class="mvlink" id="mvAll" type="button">전체 선택</button><button class="mvlink" id="mvStock" type="button">재고 있는 것만</button><button class="mvlink" id="mvNone" type="button">전체 해제</button></div>'}
    <div class="sl">${list.map(x => `<label class="it"><input type="checkbox" data-c="${esc(x.code)}" ${x === p || x.total > 0 ? 'checked' : ''}><span class="n">${esc(x.name.replace(p.brand, '').trim())}${x.eng ? '<br><small class="en">'+esc(x.eng)+'</small>' : ''}<br><small>${esc(x.code)} · ${x.locs.length ? '현재 ' + esc(x.locs.join(', ')) : '위치 미등록'} · 재고 ${x.total}</small></span></label>`).join('')}</div>
    <h3 style="margin-top:12px">② 옮길 위치</h3>
    <div class="zn" id="mvZones">${zoneKeys.map(([k, n]) => `<button type="button" data-z="${esc(k)}">${esc(k)} · ${esc(n)}</button>`).join('')}</div>
    <div class="cd" id="mvCodes"></div>
    <div class="mvact"><input id="mvWho" placeholder="이름 (기록용)" value="${esc(localStorage.getItem('mvWho') || '')}" autocomplete="off"><button id="mvGo" type="button" disabled>이동</button><button class="mvlink" id="mvCancel" type="button">취소</button></div>
    <div id="mvMsg" style="margin-top:6px;font-size:13px"></div>`;
  $('mvPanel').scrollIntoView({block: 'nearest'});
  const checks = () => [...$('mvPanel').querySelectorAll('input[type=checkbox]')];
  const upd = () => { const n = checks().filter(c => c.checked).length;
    $('mvGo').disabled = !(n && mvTo); $('mvGo').textContent = mvTo ? `${n}개 → ${mvTo} 이동` : '이동'; };
  $('mvPanel').onclick = async e => {
    const t = e.target;
    if (t.id === 'mvAll'){ checks().forEach(c => c.checked = true); upd(); }
    else if (t.id === 'mvNone'){ checks().forEach(c => c.checked = false); upd(); }
    else if (t.id === 'mvStock'){ const byC = new Map(list.map(x => [x.code, x])); checks().forEach(c => c.checked = byC.get(c.dataset.c).total > 0 || byC.get(c.dataset.c) === p); upd(); }
    else if (t.id === 'mvCancel'){ $('mvPanel').classList.add('hide'); }
    else if (t.dataset.mode){ openMove(t.dataset.mode); }
    else if (t.dataset.z){
      mvZone = t.dataset.z; mvTo = '';
      $('mvZones').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.z === mvZone));
      $('mvCodes').innerHTML = zones.filter(z => z[1] === mvZone).map(z => `<button type="button" data-t="${esc(z[0])}">${esc(z[0])}</button>`).join('');
      upd();
    } else if (t.dataset.t){
      mvTo = t.dataset.t;
      $('mvCodes').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === mvTo)); upd();
    } else if (t.id === 'mvGo'){
      const items = checks().filter(c => c.checked).map(c => c.dataset.c);
      const who = $('mvWho').value.trim();
      if (!who){ $('mvMsg').textContent = '이름을 입력해 주세요'; $('mvMsg').style.color = '#a8201a'; return; }
      if (!confirm(`${items.length}개 상품을 ${mvTo} 로 이동합니다.\n(기존 위치는 지워집니다)`)) return;
      localStorage.setItem('mvWho', who);
      $('mvGo').disabled = true; $('mvMsg').style.color = '#445'; $('mvMsg').textContent = '이동 중…';
      try {
        const res = await fetch(API_URL + '?action=move&code=' + encodeURIComponent(localStorage.getItem('stockCode') || '') +
          '&to=' + encodeURIComponent(mvTo) + '&who=' + encodeURIComponent(who) + '&items=' + encodeURIComponent(items.join(',')));
        const r = await res.json();
        if (!r.ok) throw new Error(r.error || '이동하지 못했습니다');
        const key = p.key; await load();
        const np = products.find(x => x.key === key); if (np) showDetail(np);
        msg(`${r.moved}개 상품을 ${mvTo} 로 이동했습니다.`); setTimeout(() => msg(''), 3000);
      } catch (err){ $('mvMsg').style.color = '#a8201a'; $('mvMsg').textContent = err.message; $('mvGo').disabled = false; }
    }
  };
  $('mvPanel').onchange = upd;
  upd();
}
$('mvBtn').addEventListener('click', () => openMove('one'));

// ===== 카메라로 바코드 스캔 (휴대폰·태블릿) =====
let camStream = null, camStop = false, camTorch = false;
function loadZXing(){
  return new Promise((ok, no) => {
    if (window.ZXing) return ok();
    const sc = document.createElement('script');
    sc.src = 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js';
    sc.onload = ok; sc.onerror = () => no(new Error('라이브러리를 불러오지 못했습니다'));
    document.head.appendChild(sc);
  });
}
function closeCam(){
  camStop = true; camTorch = false;
  if (camStream){ camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  $('camVideo').srcObject = null;
  $('camBox').classList.remove('on');
  $('camTorch').classList.add('hide');
}
async function openCam(){
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ msg('이 브라우저에서는 카메라를 쓸 수 없습니다', true); return; }
  camStop = false; $('camMsg').textContent = '카메라를 켜는 중…'; $('camBox').classList.add('on');
  try {
    camStream = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}}, audio: false});
  } catch(e){
    closeCam(); msg('카메라 권한이 필요합니다. 브라우저 설정에서 카메라를 허용해 주세요.', true); return;
  }
  // 연속 자동 초점, 손전등 지원 여부 확인(지원하는 기기에서만)
  const track = camStream.getVideoTracks()[0];
  try { await track.applyConstraints({advanced: [{focusMode: 'continuous'}]}); } catch(e){}
  try {
    const cap = track.getCapabilities ? track.getCapabilities() : {};
    if (cap.torch) $('camTorch').classList.remove('hide');
  } catch(e){}
  const v = $('camVideo'); v.srcObject = camStream; await v.play().catch(() => {});
  $('camMsg').textContent = '바코드를 노란 네모 안에 맞춰 주세요';
  // 목록에 있는 바코드면 바로 확정. 목록에 없는 값은 잘못 읽었을 수 있으니 계속 읽고, 같은 값이 3번 나오면 그때 확정한다
  const seen = {};
  const done = code => {
    if (camStop) return false;
    if (!findBc(code)){
      seen[code] = (seen[code] || 0) + 1;
      if (seen[code] < 3){ $('camMsg').textContent = '다시 읽는 중… (' + code + ')'; return false; }
    }
    closeCam(); if (navigator.vibrate) navigator.vibrate(60); scan(code); return true;
  };
  if ('BarcodeDetector' in window){
    const det = new BarcodeDetector({formats: ['ean_13', 'upc_a', 'ean_8']});
    const tick = async () => {
      if (camStop) return;
      try { const r = await det.detect(v); if (r.length && done(r[0].rawValue)) return; } catch(e){}
      setTimeout(tick, 80);
    };
    tick();
  } else {
    try { await loadZXing(); } catch(e){ closeCam(); msg(e.message, true); return; }
    // 화면 가운데(노란 네모 근처)만 잘라 분석하고, 바코드 종류는 EAN-13/UPC-A/EAN-8로 한정
    const hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.EAN_8]);
    const reader = new ZXing.MultiFormatReader(); reader.setHints(hints);
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d', {willReadFrequently: true});
    const tick = () => {
      if (camStop) return;
      const vw = v.videoWidth, vh = v.videoHeight;
      if (vw){
        const sw = Math.round(vw * 0.9), sh = Math.round(vh * 0.4), sx = Math.round(vw * 0.05), sy = Math.round(vh * 0.3);
        const scale = Math.min(1, 900 / sw);
        cv.width = Math.round(sw * scale); cv.height = Math.round(sh * scale);
        ctx.drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        try {
          const bmp = new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(cv)));
          const r = reader.decode(bmp); if (done(r.getText())) return;
        } catch(e){}
      }
      setTimeout(tick, 60);
    };
    tick();
  }
}
$('cam').addEventListener('click', openCam);
$('camClose').addEventListener('click', closeCam);
$('camTorch').addEventListener('click', async () => {
  const track = camStream && camStream.getVideoTracks()[0]; if (!track) return;
  camTorch = !camTorch;
  try { await track.applyConstraints({advanced: [{torch: camTorch}]}); $('camTorch').textContent = camTorch ? '🔦 끄기' : '🔦 켜기'; } catch(e){ camTorch = !camTorch; }
});

let qTimer;
// 상품명 칸 값 끝에 바코드(숫자 8~14자리)가 붙어 있으면 {text, code} 로 분리
function splitBarcode(v){
  const m = v.trim().match(/^(.*?)(\d{8,14})$/);
  return m ? {text: m[1].trim(), code: m[2]} : null;
}
function takeBarcode(sp){
  $('q').value = sp.text; search(sp.text); scan(sp.code); $('bc').focus();
}
$('q').addEventListener('input', e => {
  clearTimeout(qTimer);
  if (/\d{8,}$/.test(e.target.value.trim())){
    // 스캐너 입력은 매우 빠르므로 입력이 멈춘 뒤에 처리한다
    qTimer = setTimeout(() => {
      const sp = splitBarcode($('q').value);
      if (sp) takeBarcode(sp); else search($('q').value);
    }, 150);
    return;
  }
  search(e.target.value);
});
$('qgo').addEventListener('click', () => { clearTimeout(qTimer); const v = $('q').value; const sp = splitBarcode(v); if (sp) takeBarcode(sp); else search(v); });
$('q').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const sp = splitBarcode(e.target.value);
  if (sp){ clearTimeout(qTimer); takeBarcode(sp); }
});
// 입력 칸이 아닌 곳에서 키(스캐너 포함)가 눌리면 바코드 칸으로 보낸다
document.addEventListener('keydown', e => {
  if ($('app').classList.contains('hide') || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target.tagName;
  if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
  if (e.key.length === 1 || e.key === 'Enter') $('bc').focus();
});
// 상세·결과를 눌러도 바코드 칸이 다시 입력 대기 상태가 되게 한다(상품명 칸을 직접 누른 경우는 제외)
document.addEventListener('click', e => {
  if (e.target.closest('input, button, a, iframe, label')) return;
  if (!$('app').classList.contains('hide')) $('bc').focus();
});
$('rbody').addEventListener('click', e => { const tr = e.target.closest('tr[data-i]'); if (tr) showDetail(products[+tr.dataset.i]); });
$('refresh').addEventListener('click', async () => { try { await load(); msg('재고를 새로 불러왔습니다.'); setTimeout(() => msg(''), 1500); } catch(e){ msg('새로고침 실패', true); } });
$('logout').addEventListener('click', () => { localStorage.removeItem('stockCode'); localStorage.removeItem('stockCache'); location.reload(); });
$('go').addEventListener('click', () => { localStorage.setItem('stockCode', $('code').value.trim()); enter(); });
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
setInterval(() => { if (!$('app').classList.contains('hide') && document.activeElement !== $('q')) load().catch(()=>{}); }, 180000);

if (!API_URL || localStorage.getItem('stockCode')) enter(); else $('login').classList.remove('hide');
