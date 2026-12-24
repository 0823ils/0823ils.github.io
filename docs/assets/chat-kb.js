/* スマホ: チャットに文字を打つ間、キーボードで後ろの画面が縮まないよう固定し、チャットをキーボードの上いっぱいに広げる（サイトとアプリの共同編集で共用） */
window.chatKb = function (frame, dock, doc) {
  'use strict';
  var pin = 0, w = 0, tm = 0, vv = window.visualViewport;
  function narrow() { return innerWidth <= 700; }
  function typing() { var a = doc.activeElement; return !!a && /^(TEXTAREA|INPUT)$/.test(a.tagName) && dock.isConnected && dock.getClientRects().length > 0 && (dock.ownerDocument !== doc || dock.contains(a)); }
  function off() { pin = 0; frame.style.maxHeight = frame.style.height = dock.style.height = dock.style.bottom = ''; }
  function fit() {
    if (!pin) return;
    if (!frame.isConnected || innerWidth !== w || !narrow()) return off();   // 部屋を出た・画面を回した
    var h = vv ? Math.round(vv.height) : innerHeight, top = vv ? Math.round(vv.offsetTop) : 0;
    if (innerHeight > pin) { pin = innerHeight; }
    if (h < pin - 120) { dock.style.height = Math.round(Math.min(h - 56, Math.max(h * .74, 300))) + 'px'; dock.style.bottom = Math.max(0, innerHeight - top - h) + 'px'; }
    else { dock.style.height = dock.style.bottom = ''; if (!typing()) off(); }
  }
  doc.addEventListener('focusin', function () {
    if (pin || !narrow() || !typing()) return;
    pin = innerHeight; w = innerWidth; frame.style.height = frame.offsetHeight + 'px'; frame.style.maxHeight = 'none'; fit();
  });
  doc.addEventListener('focusout', function () { clearTimeout(tm); tm = setTimeout(fit, 400); });
  window.addEventListener('resize', fit);
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
};
