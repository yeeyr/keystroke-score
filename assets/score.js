/* 글 + 타자 간격 → 곡(소리 사건 목록) */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});
  var H = JM.hangul;

  /* 조(모드). scale: 으뜸음에서 반음 거리. prog: 화음 네 개(으뜸음 기준 반음) */
  var MODES = {
    pyeong:   { name: '평조풍', mood: '맑음',   tonic: 67, scale: [0, 2, 5, 7, 9],
                prog: [[0, 7, 14], [5, 9, 12], [-3, 0, 7], [-5, 0, 2]] },
    gyemyeon: { name: '계면조풍', mood: '애틋함', tonic: 69, scale: [0, 3, 5, 7, 10],
                prog: [[0, 3, 7], [3, 7, 10], [-2, 5, 12], [5, 10, 12]] },
    major:    { name: '장조 오음', mood: '환함',   tonic: 67, scale: [0, 2, 4, 7, 9],
                prog: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]] },
    dorian:   { name: '도리안', mood: '몽롱함', tonic: 67, scale: [0, 2, 3, 5, 7, 9, 10],
                prog: [[0, 3, 7], [5, 9, 12], [0, 3, 10], [-2, 2, 5]] },
    lydian:   { name: '리디안', mood: '떠오름', tonic: 65, scale: [0, 2, 4, 6, 7, 9, 11],
                prog: [[0, 4, 7, 11], [2, 6, 9], [4, 7, 11], [2, 6, 9]] },
    whole:    { name: '온음음계', mood: '꿈속',   tonic: 66, scale: [0, 2, 4, 6, 8, 10],
                prog: [[0, 4, 8], [2, 6, 10], [0, 4, 8], [-2, 2, 6]] }
  };
  var MODE_KEYS = ['pyeong', 'gyemyeon', 'major', 'dorian', 'lydian', 'whole'];

  var VEL = { lenis: .62, aspirated: .74, tense: .9, fricative: .6, tensefric: .84, breathy: .58, nasal: .52, liquid: .56, none: .58 };

  /* 문단이 바뀔 때마다 4도 위로 (한 옥타브 안에서 맴돎) */
  function transOf(para) {
    var s = (para * 5) % 12;
    return s >= 6 ? s - 12 : s;
  }

  function semisOf(scale, step) {
    var L = scale.length;
    var oct = Math.floor(step / L);
    return scale[step - oct * L] + 12 * oct;
  }

  function stepOfPos(pos, L) { return Math.round(pos * L); }

  var LATIN_PLACE = {};
  'kgcqx'.split('').forEach(function (c) { LATIN_PLACE[c] = 'velar'; });
  'tdnlszr'.split('').forEach(function (c) { LATIN_PLACE[c] = 'alveolar'; });
  'pbmfvw'.split('').forEach(function (c) { LATIN_PLACE[c] = 'bilabial'; });
  LATIN_PLACE.j = 'palatal'; LATIN_PLACE.h = 'glottal';
  var LATIN_VOWEL = { a: 'ㅏ', e: 'ㅔ', i: 'ㅣ', o: 'ㅗ', u: 'ㅜ', y: 'ㅡ' };

  var CADENCE = { '.': 1, '!': 1, '。': 1, '！': 1 };
  var QUESTION = { '?': 1, '？': 1 };
  var COMMA = { ',': 1, ';': 1, ':': 1, '，': 1, '、': 1 };

  /* 글자 단위로 자르기 (이모지 같은 두 칸짜리 문자는 하나로) */
  function splitChars(text, meta) {
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      var ch = text[i];
      var dt = meta && meta[i] != null ? meta[i] : 0.16;
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < text.length) {
        ch = text.substr(i, 2);
        out.push({ i: i, ch: ch, dt: dt, len: 2 });
        i++;
      } else {
        out.push({ i: i, ch: ch, dt: dt, len: 1 });
      }
    }
    return out;
  }

  function median(arr) {
    if (!arr.length) return 0;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    return a[(a.length / 2) | 0];
  }

  function computeOnsets(chars, set) {
    var t = 0.25;
    if (set.timing === 'grid') {
      var ds = [];
      chars.forEach(function (c, k) { if (k > 0 && c.dt > 0.03 && c.dt < 2) ds.push(c.dt); });
      var base = median(ds) || 0.2;
      var eighth = 60 / (set.bpm || 96) / 2;
      chars.forEach(function (c, k) {
        if (k > 0) {
          var e = Math.round((c.dt / base) * 2) / 2;
          e = Math.max(0.5, Math.min(4, e));
          t += e * eighth;
        }
        c.t = t;
      });
    } else {
      var sp = set.speed || 1;
      var maxP = set.maxPause || 2.4;
      chars.forEach(function (c, k) {
        if (k > 0) t += Math.max(0.045, Math.min(maxP, c.dt)) / sp;
        c.t = t;
      });
    }
  }

  function buildScore(text, meta, set) {
    set = set || {};
    var mode = MODES[set.mode] || MODES.pyeong;
    var scale = mode.scale, L = scale.length;
    var chars = splitChars(text || '', meta);
    computeOnsets(chars, set);

    var events = [];
    var segs = [];
    var bars = [];
    var paras = [];
    var st = { chord: 0, inSeg: 0, pending: true, para: 0, trans: 0, prevMidi: mode.tonic, laugh: 0 };

    function midiOf(step) {
      var m = mode.tonic + st.trans + semisOf(scale, step);
      while (m > 96) m -= 12;
      while (m < 45) m += 12;
      return m;
    }
    function startSeg(t, chord, ci, flag) {
      segs.push({ t: t, chord: chord, trans: st.trans, ci: ci, flag: flag || '' });
      st.inSeg = 0;
      st.pending = false;
    }
    function melodic(c) {
      c.mel = true;
      if (st.pending) startSeg(c.t, st.chord, c.i);
      st.inSeg++;
      if (st.inSeg >= 8) { st.chord = (st.chord + 1) % 4; st.pending = true; }
    }
    function push(c, ev) {
      ev.ci = c.i;
      ev.base = c.t;
      events.push(ev);
      return ev;
    }

    for (var k = 0; k < chars.length; k++) {
      var c = chars[k];
      var ch = c.ch;
      var prev = k > 0 ? chars[k - 1].ch : '';
      var d = H.decompose(ch);

      if (ch !== 'ㅋ') st.laugh = 0;

      if (d && d.type === 'syl') {
        melodic(c);
        var ci = H.consInfo(d.cho), vi = H.vowelInfo(d.jung);
        var step = stepOfPos(vi.pos, L) + (vi.yStep ? 1 : 0);
        var midi = midiOf(step);
        var ev = { kind: 'note', inst: ci.inst, man: ci.manner, midi: midi, vel: VEL[ci.manner] || .6,
                   of: 0, df: 1.04, part: 'main', bright: vi.bright || 0, step: step };
        if (vi.glidePos != null) ev.glideFrom = midiOf(stepOfPos(vi.glidePos, L));
        if (vi.yStep) ev.glideFrom = midiOf(step + 2);
        if (ci.manner === 'tense') ev.df = 0.62;
        var rep = d.jong ? H.JONG_REP[d.jong] : '';
        if (rep === 'k' || rep === 't' || rep === 'p') {
          ev.df = Math.min(ev.df, 0.42);
          push(c, { kind: 'click', place: rep, of: 0.42, dur: 0.03, vel: .35, part: 'tail' });
        } else if (rep === 'n') {
          push(c, { kind: 'note', inst: ci.inst, man: 'nasal', midi: midiOf(step + 2), vel: ev.vel * .42, of: 0.06, df: 0.98, part: 'tail' });
        } else if (rep === 'm') {
          push(c, { kind: 'note', inst: ci.inst, man: 'nasal', midi: midiOf(step - 3), vel: ev.vel * .45, of: 0.06, df: 0.98, part: 'tail' });
        } else if (rep === 'ng') {
          ev.df = 1.35;
          push(c, { kind: 'note', inst: 'clear', man: 'nasal', midi: midiOf(step - L), vel: ev.vel * .5, of: 0.05, df: 1.6, part: 'tail' });
        } else if (rep === 'l') {
          push(c, { kind: 'note', inst: ci.inst, man: 'liquid', midi: midiOf(step + 1), trillTo: midi, vel: ev.vel * .5, of: 0.4, df: 0.64, part: 'tail' });
        }
        push(c, ev);
        st.prevMidi = midi;
      } else if (d && d.type === 'vowel') {
        melodic(c);
        var v2 = H.vowelInfo(d.jung);
        var s2 = stepOfPos(v2.pos, L) + (v2.yStep ? 1 : 0);
        var m2 = midiOf(s2);
        var e2 = { kind: 'note', inst: 'clear', man: 'none', midi: m2, vel: .5, of: 0, df: 1.0, part: 'main', step: s2 };
        if (v2.glidePos != null) e2.glideFrom = midiOf(stepOfPos(v2.glidePos, L));
        if (v2.yStep) e2.glideFrom = midiOf(s2 + 2);
        if (d.jung === 'ㅠ' || d.jung === 'ㅜ') e2.bend = -1.5;
        push(c, e2);
        st.prevMidi = m2;
      } else if (d && d.type === 'cons') {
        melodic(c);
        var ci3 = H.consInfo(d.cho);
        var s3;
        if (ci3.ch === 'ㅋ') { s3 = L - (st.laugh % 2); st.laugh++; }
        else if (ci3.ch === 'ㅎ') s3 = Math.round(L * 0.6) - (k % 2);
        else s3 = (H.CHO.indexOf(ci3.ch) % 5) - 1;
        var m3 = midiOf(s3);
        push(c, { kind: 'note', inst: ci3.inst, man: ci3.manner, midi: m3, vel: (VEL[ci3.manner] || .6) * .8, of: 0, df: .34, part: 'main', step: s3 });
        st.prevMidi = m3;
      } else if (/[A-Za-z]/.test(ch)) {
        melodic(c);
        var low = ch.toLowerCase();
        var upper = ch !== low;
        if (LATIN_VOWEL[low]) {
          var sv = stepOfPos(H.vowelInfo(LATIN_VOWEL[low]).pos, L);
          var mv = midiOf(sv);
          push(c, { kind: 'note', inst: 'clear', man: 'none', midi: mv, vel: upper ? .75 : .5, of: 0, df: 1.0, part: 'main', step: sv });
          st.prevMidi = mv;
        } else {
          var vs = 0, found = false;
          for (var q = k + 1; q < chars.length && q < k + 6; q++) {
            var lq = chars[q].ch.toLowerCase();
            if (!/[a-z]/.test(lq)) break;
            if (LATIN_VOWEL[lq]) { vs = stepOfPos(H.vowelInfo(LATIN_VOWEL[lq]).pos, L) - 1; found = true; break; }
          }
          if (!found) vs = -1;
          var place = LATIN_PLACE[low] || 'none';
          var ml = midiOf(vs);
          push(c, { kind: 'note', inst: H.INST_OF_PLACE[place], man: upper ? 'tense' : 'lenis', midi: ml, vel: upper ? .7 : .45, of: 0, df: .4, part: 'main', step: vs });
          st.prevMidi = ml;
        }
      } else if (/[0-9]/.test(ch)) {
        var n = +ch;
        if (n === 0) push(c, { kind: 'kick', of: 0, dur: .35, vel: .8, part: 'perc' });
        else push(c, { kind: 'tom', midi: 38 + n * 3, of: 0, dur: .3, vel: .55, part: 'perc' });
      } else if (ch === ' ' || ch === '\u3000') {
        if (set.hats !== false) push(c, { kind: 'hat', of: 0, dur: .04, vel: .22, part: 'perc' });
      } else if (ch === '\t') {
        push(c, { kind: 'hat', of: 0, dur: .12, vel: .3, open: 1, part: 'perc' });
      } else if (ch === '\n') {
        bars.push(c.t);
        if (prev === '\n') {
          st.para++;
          st.trans = transOf(st.para);
          st.chord = 0;
          paras.push(c.t);
          push(c, { kind: 'note', inst: 'glass', man: 'none', midi: mode.tonic + st.trans + 12, vel: .28, of: 0, dur: 1.6, part: 'perc' });
        } else {
          st.chord = (st.chord + 1) % 4;
        }
        st.pending = true;
      } else if (CADENCE[ch]) {
        if (CADENCE[prev] || prev === '…') {
          push(c, { kind: 'note', inst: 'glass', man: 'none', midi: midiOf(L + 2 - (k % 3)), vel: .14, of: 0, dur: .9, part: 'perc' });
        } else {
          st.chord = 0;
          startSeg(c.t, 0, c.i, ch === '!' || ch === '！' ? 'stab' : 'cadence');
          if (ch === '!' || ch === '！') push(c, { kind: 'crash', of: 0, dur: 1.4, vel: .38, part: 'perc' });
          else push(c, { kind: 'note', inst: 'glass', man: 'none', midi: midiOf(L), vel: .26, of: 0, dur: 1.4, part: 'perc' });
        }
      } else if (QUESTION[ch]) {
        var ch3 = mode.prog[3];
        for (var a = 0; a < 3; a++) {
          push(c, { kind: 'note', inst: 'clear', man: 'none', midi: mode.tonic + st.trans + ch3[a % ch3.length] + (a === 2 ? 12 : 0), vel: .3, of: 0, o: a * 0.06, dur: .5, part: 'perc' });
        }
        startSeg(c.t, 3, c.i, 'question');
        st.chord = 0;
        st.pending = true;
      } else if (COMMA[ch]) {
        push(c, { kind: 'click', place: 'wood', of: 0, dur: .03, vel: .2, part: 'perc' });
        st.chord = (st.chord + 1) % 4;
        st.pending = true;
      } else if (ch === '~' || ch === '～') {
        melodic(c);
        push(c, { kind: 'note', inst: 'clear', man: 'liquid', midi: st.prevMidi + 2, glideFrom: st.prevMidi, vel: .4, of: 0, df: 1.0, part: 'main' });
      } else if (ch === '…') {
        push(c, { kind: 'note', inst: 'glass', man: 'none', midi: midiOf(L + 1), vel: .16, of: 0, dur: 1.2, part: 'perc' });
      } else {
        var code = ch.codePointAt(0);
        if (code > 0x2000) {
          push(c, { kind: 'note', inst: 'glass', man: 'none', midi: midiOf(L + (code % 5)), vel: .3, of: 0, dur: 1.0, part: 'perc' });
        } else {
          push(c, { kind: 'click', place: 'tick', freq: 900 + (code % 23) * 90, of: 0, dur: .02, vel: .2, part: 'perc' });
        }
      }
    }

    /* 길이 채우기: 다음 소리 나는 글자까지의 간격 */
    var melT = [];
    chars.forEach(function (c) { if (c.mel) melT.push(c.t); });
    var lastT = chars.length ? chars[chars.length - 1].t : 0;
    function gapAfter(t) {
      var lo = 0, hi = melT.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (melT[mid] <= t + 1e-6) lo = mid + 1; else hi = mid; }
      if (lo < melT.length) return Math.max(0.08, Math.min(2.2, melT[lo] - t));
      return 0.6;
    }
    events.forEach(function (ev) {
      var g = gapAfter(ev.base);
      ev.gap = g;
      var o = ev.of != null ? ev.of * g : 0;
      if (ev.o) o += ev.o;
      ev.t = ev.base + o;
      if (ev.df != null) ev.dur = Math.max(0.06, Math.min(3.2, ev.df * g));
    });
    chars.forEach(function (c) { c.gapHint = gapAfter(c.t); });

    /* 화음 층: 베이스와 깔리는 화음 */
    var end = lastT + 1.2;
    segs.forEach(function (s, j) {
      var next = j + 1 < segs.length ? segs[j + 1].t : end;
      var len = Math.max(0.15, next - s.t);
      var chord = mode.prog[s.chord];
      var root = mode.tonic + s.trans;
      var bassMidi = root + chord[0] - 24;
      while (bassMidi < 33) bassMidi += 12;
      events.push({ kind: 'bass', midi: bassMidi, t: s.t, dur: Math.min(len, 4), vel: s.flag === 'stab' ? .75 : .55, ci: s.ci, part: 'harm' });
      events.push({ kind: 'pad', midis: chord.map(function (x) { return root + x - 12; }), t: s.t, dur: Math.min(len, 6),
                    vel: s.flag === 'stab' ? .7 : (s.flag === 'cadence' ? .5 : .4), stab: s.flag === 'stab', ci: s.ci, part: 'harm' });
      s.len = len;
    });

    events.sort(function (a, b) { return a.t - b.t; });
    var total = 0;
    events.forEach(function (ev) { total = Math.max(total, ev.t + (ev.dur || 0)); });

    return { events: events, chars: chars, segs: segs, bars: bars, paras: paras, duration: total + 0.8, mode: mode };
  }

  JM.score = { MODES: MODES, MODE_KEYS: MODE_KEYS, buildScore: buildScore, splitChars: splitChars, semisOf: semisOf };
})(typeof window !== 'undefined' ? window : globalThis);
