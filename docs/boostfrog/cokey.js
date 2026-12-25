/* 共同編集の部屋の「作った人の鍵」を、アカウントごとに使い分ける。
   鍵は端末に残るので、アカウントを切り替えたときに、前のアカウントの権利で入ってしまわないようにする。
   twc_co_key_部屋 = 鍵 / twc_co_own_部屋 = その鍵のアカウント
   「自分のではない」と答えたことは、開いている間だけ覚える。あとからでも、部屋の歯車から変えられる */
window.TwcCoKey = (function () {
  'use strict';
  function get(k) { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
  function low(u) { return String(u || '').replace(/[<>]/g, '').trim().slice(0, 20).toLowerCase(); }
  function raw(id) { return get('twc_co_key_' + id).replace(/[^a-z0-9]/g, ''); }
  function no(id) { try { return (sessionStorage.getItem('twc_co_no2_' + id) || '').split(',').filter(Boolean); } catch (_) { return []; } }
  var K = {
    own: function (id) { return get('twc_co_own_' + id); },
    get: function (id, user) { var o = K.own(id); return o && o === low(user) ? raw(id) : ''; },
    any: raw,   // この端末に鍵があるか（だれのかは問わない）
    take: function (id, user) { set('twc_co_own_' + id, low(user)); return raw(id); },
    save: function (id, key, user) { set('twc_co_key_' + id, key || ''); set('twc_co_own_' + id, low(user)); },
    // 一覧をもらうときに送る鍵。まだだれのか分からないものは、入るときに確かめる
    list: function (user) {
      var l = [], u = low(user);
      try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i) || ''; if (k.indexOf('twc_co_key_')) continue; var id = k.slice(11), o = K.own(id); if (raw(id) && (o ? o === u : no(id).indexOf(u) < 0)) l.push(id + ':' + raw(id)); } } catch (_) {}
      return l;
    },
    // 部屋に入る前に呼ぶ。使ってよい鍵を返す（なければ ''）。前から残っている、だれのか分からない鍵のときだけ、本人に聞く
    resolve: async function (id, user, api) {
      var u = low(user), k = raw(id), o = K.own(id); if (!k || !u) return ''; if (o) return o === u ? k : ''; if (no(id).indexOf(u) >= 0) return '';
      var d = null; try { var r = await fetch(api + '/api/collab/room-info?room=' + id + '&user=' + encodeURIComponent(u) + '&ok=' + k, { cache: 'no-store' }); if (r.ok) d = await r.json(); } catch (_) {}
      if (!d || !d.owner) return '';
      var w = low(d.owner_user);
      if (w !== u && !confirm(w ? '「' + d.title + '」を作った人は、「' + w + '」になっています。\n今のアカウント「' + user + '」に変えますか？' : '「' + d.title + '」は、今のアカウント「' + user + '」で作った部屋ですか？')) { try { sessionStorage.setItem('twc_co_no2_' + id, no(id).concat(u).join(',')); } catch (_) {} return ''; }
      set('twc_co_own_' + id, u); return k;
    }
  };
  return K;
})();
