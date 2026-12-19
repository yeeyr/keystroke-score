/* 악보 그림: 가로 = 시간, 세로 = 음높이, 아래 줄 = 글자 */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});

  var INST_VAR = { wood: '--c-wood', pluck: '--c-pluck', keys: '--c-keys', glass: '--c-glass', breath: '--c-breath', clear: '--c-clear' };

  function Roll(wrap, canvas, spacer, onSeek) {
    this.wrap = wrap; this.cv = canvas; this.sp = spacer;
    this.pps = 90;
    this.score = null;
    this.pos = -1;
    this.focusCi = -1;
    this.follow = true;
    var self = this;
    wrap.addEventListener('scroll', function () { self.draw(); }, { passive: true });
    canvas.addEventListener('click', function (e) {
      if (!self.score) return;
      var r = canvas.getBoundingClientRect();
      var t = (self.wrap.scrollLeft + e.clientX - r.left - self.padL) / self.pps;
      if (onSeek) onSeek(Math.max(0, t));
    });
    root.addEventListener('resize', function () { self.layout(); });
    this.padL = 18;
    this.layout();
  }

  Roll.prototype.layout = function () {
    var W = this.wrap.clientWidth || 600, H = this.cv.clientHeight || 210;
    var dpr = root.devicePixelRatio || 1;
    this.W = W; this.H = H;
    this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    this.cv.style.width = W + 'px';
    this.dpr = dpr;
    this.resizeSpacer();
    this.draw();
  };

  Roll.prototype.resizeSpacer = function () {
    var len = this.score ? this.score.duration : 0;
    this.sp.style.width = Math.max(this.W, len * this.pps + this.W * 0.6) + 'px';
  };

  Roll.prototype.setZoom = function (pps) {
    var center = (this.wrap.scrollLeft + this.W / 2) / this.pps;
    this.pps = pps;
    this.resizeSpacer();
    this.wrap.scrollLeft = center * pps - this.W / 2;
    this.draw();
  };

  Roll.prototype.setScore = function (score, focusCi) {
    this.score = score;
    this.focusCi = focusCi == null ? -1 : focusCi;
    var lo = 127, hi = 0;
    score.events.forEach(function (e) {
      if (e.kind === 'note') { lo = Math.min(lo, e.midi); hi = Math.max(hi, e.midi); }
    });
    if (lo > hi) { lo = 55; hi = 84; }
    if (hi - lo < 18) { var mid = (hi + lo) / 2; lo = Math.floor(mid - 9); hi = Math.ceil(mid + 9); }
    this.lo = lo - 2; this.hi = hi + 2;
    this.resizeSpacer();
    if (this.focusCi >= 0) {
      var ch = null;
      for (var i = score.chars.length - 1; i >= 0; i--) if (score.chars[i].i <= this.focusCi) { ch = score.chars[i]; break; }
      if (ch) this.reveal(ch.t, 0.75);
    }
    this.draw();
  };

  Roll.prototype.reveal = function (t, frac) {
    var x = t * this.pps + this.padL;
    var left = this.wrap.scrollLeft;
    if (x < left + 30 || x > left + this.W - 60) {
      this.wrap.scrollLeft = Math.max(0, x - this.W * (frac == null ? 0.3 : frac));
    }
  };

  Roll.prototype.setPos = function (pos) {
    this.pos = pos;
    if (pos >= 0 && this.follow) this.reveal(pos, 0.3);
    this.draw();
  };

  function css(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  }

  Roll.prototype.draw = function () {
    var cv = this.cv, g = cv.getContext('2d');
    if (!g) return;
    var dpr = this.dpr, W = this.W, H = this.H;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    var ink = css('--ink', '#2a2722'), faint = css('--faint', 'rgba(0,0,0,.08)'), accent = css('--accent', '#c8462c');
    var muted = css('--muted', '#8a8277');
    var s = this.score;
    var stripH = 30, top = 10, bottom = H - stripH - 6;
    var pps = this.pps, padL = this.padL;
    var t0 = (this.wrap.scrollLeft - padL) / pps, t1 = t0 + W / pps;
    var lo = this.lo || 55, hi = this.hi || 84;
    function X(t) { return (t - t0) * pps; }
    function Y(m) { return bottom - (m - lo) / (hi - lo) * (bottom - top); }

    /* 오선 비슷한 가로줄: 옥타브마다 */
    g.strokeStyle = faint; g.lineWidth = 1;
    for (var m = Math.ceil(lo / 12) * 12; m <= hi; m += 12) {
      g.beginPath(); g.moveTo(0, Y(m) + 0.5); g.lineTo(W, Y(m) + 0.5); g.stroke();
    }
    g.beginPath(); g.moveTo(0, bottom + 3.5); g.lineTo(W, bottom + 3.5); g.stroke();

    if (!s || !s.events.length) {
      g.fillStyle = muted; g.font = '13px ' + css('--font', 'sans-serif');
      g.fillText('글을 쓰면 여기에 음표가 그려짐', 16, bottom / 2 + 4);
      return;
    }

    /* 마디(줄바꿈)와 문단 */
    g.setLineDash([3, 4]);
    s.bars.forEach(function (bt) {
      if (bt < t0 - 1 || bt > t1 + 1) return;
      g.strokeStyle = faint; g.beginPath(); g.moveTo(X(bt) + 0.5, top); g.lineTo(X(bt) + 0.5, bottom); g.stroke();
    });
    g.setLineDash([]);
    s.paras.forEach(function (pt) {
      if (pt < t0 - 1 || pt > t1 + 1) return;
      g.strokeStyle = muted; g.beginPath(); g.moveTo(X(pt) + 0.5, top); g.lineTo(X(pt) + 0.5, bottom); g.stroke();
    });

    var colors = {};
    for (var k in INST_VAR) colors[k] = css(INST_VAR[k], '#888');

    var nh = Math.max(3, Math.min(9, (bottom - top) / (hi - lo) * 0.9));
    var focus = this.focusCi, pos = this.pos;
    s.events.forEach(function (e) {
      if (e.t > t1 + 0.5 || e.t + (e.dur || 0) < t0 - 0.5) return;
      var x = X(e.t), w = Math.max(3, (e.dur || 0.1) * pps);
      if (e.kind === 'pad') {
        g.fillStyle = faint;
        e.midis.forEach(function (mm) {
          var y = Y(Math.max(lo, Math.min(hi, mm)));
          g.fillRect(x, y - 1.5, w, 3);
        });
        return;
      }
      if (e.kind === 'bass') {
        g.fillStyle = faint;
        g.fillRect(x, bottom - 4, w, 4);
        return;
      }
      if (e.kind !== 'note') {
        g.fillStyle = muted;
        var yy = e.kind === 'hat' ? bottom - 2 : bottom - 6;
        g.beginPath(); g.arc(x, yy, e.kind === 'hat' ? 1.3 : 2.4, 0, 6.3); g.fill();
        return;
      }
      var y = Y(e.midi);
      var col = colors[e.inst] || ink;
      var on = pos >= e.t && pos <= e.t + e.dur;
      g.globalAlpha = e.part === 'tail' ? 0.38 : (e.part === 'perc' ? 0.55 : 0.92);
      g.fillStyle = col;
      var r = Math.min(nh / 2, 3);
      roundRect(g, x, y - nh / 2, w, nh, r);
      g.fill();
      if (e.glideFrom != null && e.glideFrom !== e.midi) {
        g.strokeStyle = col; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x - 6, Y(e.glideFrom)); g.lineTo(x + 2, y); g.stroke();
      }
      if (on || e.ci === focus && e.part === 'main') {
        g.globalAlpha = 1;
        g.strokeStyle = on ? accent : ink; g.lineWidth = 1.5;
        roundRect(g, x - 1.5, y - nh / 2 - 1.5, w + 3, nh + 3, r + 1);
        g.stroke();
      }
      g.globalAlpha = 1;
    });

    /* 글자 줄 */
    g.font = '15px ' + css('--font', 'sans-serif');
    g.textBaseline = 'middle';
    var lastX = -99;
    s.chars.forEach(function (c) {
      if (c.t < t0 - 0.5 || c.t > t1 + 0.5) return;
      var label = c.ch === '\n' ? '↵' : (c.ch === ' ' ? '' : c.ch);
      if (!label) return;
      var x = X(c.t);
      var active = pos >= 0 ? (pos >= c.t && pos < c.t + Math.max(0.12, c.gapHint || 0.3)) : c.i === focus;
      if (x - lastX < 9 && !active) return;
      g.fillStyle = active ? accent : (c.mel ? ink : muted);
      g.fillText(label, x - 2, H - stripH / 2 - 3);
      lastX = x;
    });

    if (pos >= 0) {
      var px = X(pos);
      g.strokeStyle = accent; g.lineWidth = 2;
      g.beginPath(); g.moveTo(px, 2); g.lineTo(px, H - 4); g.stroke();
    }
  };

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  JM.Roll = Roll;
})(typeof window !== 'undefined' ? window : globalThis);
