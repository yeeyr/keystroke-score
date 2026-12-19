/* 입력 추적: 글자마다 '직전 글자가 생기고 얼마 뒤에 생겼나'를 기록
   한글 조합 중(하 → 한 → 하나)에도 글자 하나의 시각은 처음 생긴 순간으로 유지 */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});

  function now() { return (root.performance && performance.now()) || Date.now(); }

  function Tracker(ta, onChange) {
    this.ta = ta;
    this.text = ta.value;
    this.meta = [];
    for (var i = 0; i < this.text.length; i++) this.meta.push(0.16);
    this.last = now();
    this.onChange = onChange;
    var self = this;
    ta.addEventListener('input', function () { self.sync(); });
  }

  Tracker.prototype.load = function (text, meta) {
    this.text = text;
    this.meta = meta && meta.length === text.length ? meta.slice() : text.split('').map(function () { return 0.16; });
    this.ta.value = text;
    this.last = now();
  };

  Tracker.prototype.sync = function () {
    var t = now();
    var nv = this.ta.value, ov = this.text;
    if (nv === ov) return;
    var p = 0, maxP = Math.min(nv.length, ov.length);
    while (p < maxP && nv.charCodeAt(p) === ov.charCodeAt(p)) p++;
    var s = 0;
    while (s < ov.length - p && s < nv.length - p && ov.charCodeAt(ov.length - 1 - s) === nv.charCodeAt(nv.length - 1 - s)) s++;
    var removed = ov.slice(p, ov.length - s);
    var inserted = nv.slice(p, nv.length - s);
    var removedMeta = this.meta.slice(p, ov.length - s);
    var dt = Math.min(30, (t - this.last) / 1000);
    var compose = removed.length > 0 && removed.length <= 2 && inserted.length <= 3;
    var paste = inserted.length > 4;
    var newMeta = [], prevs = [], fresh = false;
    for (var k = 0; k < inserted.length; k++) {
      if (compose && k < removed.length) {
        newMeta.push(removedMeta[k]);
        prevs.push(removed[k]);
      } else {
        newMeta.push(k === 0 || !fresh ? dt : (paste ? 0.11 : 0.12));
        prevs.push(null);
        fresh = true;
      }
    }
    if (fresh) this.last = t;
    this.meta = this.meta.slice(0, p).concat(newMeta, this.meta.slice(ov.length - s));
    this.text = nv;
    if (this.onChange) {
      this.onChange({ at: p, removed: removed, inserted: inserted, prevs: prevs, paste: paste });
    }
  };

  /* 어떤 변화에 어떤 소리를 낼지: 'all' | 'tail' | null */
  function liveKind(prev, ch) {
    var H = JM.hangul;
    if (prev == null) return 'all';
    if (prev === ch) return null;
    var a = H.decompose(prev), b = H.decompose(ch);
    if (a && b && a.type === 'syl' && b.type === 'syl' && a.cho === b.cho && a.jung === b.jung) {
      if (!b.jong) return null;
      return 'tail';
    }
    return 'all';
  }

  JM.Tracker = Tracker;
  JM.liveKind = liveKind;
})(typeof window !== 'undefined' ? window : globalThis);
