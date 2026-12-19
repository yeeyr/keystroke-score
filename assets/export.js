/* WAV, MIDI로 내보내기 */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});

  function renderBuffer(score, sampleRate) {
    sampleRate = sampleRate || 44100;
    var secs = Math.min(score.duration + 2.8, 600);
    var OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    var ctx = new OAC(2, Math.ceil(secs * sampleRate), sampleRate);
    var eng = new JM.synth.Engine(ctx, ctx.destination);
    var bus = eng.makeBus(1);
    score.events.forEach(function (ev) {
      if (ev.t < secs) eng.playEvent(ev, ev.t, bus);
    });
    return ctx.startRendering();
  }

  function wavBytes(buf) {
    var ch = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate;
    var data = [];
    for (var c = 0; c < ch; c++) data.push(buf.getChannelData(c));
    /* 맨 끝 조용한 부분 자르기 */
    var last = len - 1;
    outer: for (; last > 0; last--) {
      for (var c2 = 0; c2 < ch; c2++) if (Math.abs(data[c2][last]) > 0.0004) break outer;
    }
    len = Math.min(len, last + Math.floor(sr * 0.3));
    var bytes = new ArrayBuffer(44 + len * ch * 2);
    var v = new DataView(bytes);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + len * ch * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, len * ch * 2, true);
    var o = 44;
    for (var i = 0; i < len; i++) {
      for (var c3 = 0; c3 < ch; c3++) {
        var s = Math.max(-1, Math.min(1, data[c3][i]));
        v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        o += 2;
      }
    }
    return new Uint8Array(bytes);
  }

  /* MIDI: 악기마다 트랙 하나 */
  var GM = {
    wood:   { prog: 12, name: '나무 마림바' },
    pluck:  { prog: 46, name: '뜯는 줄' },
    keys:   { prog: 4,  name: '전자 피아노' },
    glass:  { prog: 8,  name: '유리 종' },
    breath: { prog: 75, name: '숨 피리' },
    clear:  { prog: 79, name: '맑은 오카리나' },
    bass:   { prog: 33, name: '베이스' },
    pad:    { prog: 89, name: '깔리는 화음' }
  };
  var ORDER = ['wood', 'pluck', 'keys', 'glass', 'breath', 'clear', 'bass', 'pad', 'drums'];

  function vlq(n, out) {
    var buf = [n & 0x7f];
    while ((n >>= 7)) buf.unshift((n & 0x7f) | 0x80);
    for (var i = 0; i < buf.length; i++) out.push(buf[i]);
  }
  function u32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
  function textMeta(type, s) {
    var b = Array.from(new TextEncoder().encode(s));
    var out = [0xff, type];
    vlq(b.length, out);
    return out.concat(b);
  }

  function midiBytes(score) {
    var TPS = 960; /* 120 BPM, 4분음표 480틱 → 1초 960틱 */
    var tracks = {};
    ORDER.forEach(function (k) { tracks[k] = []; });
    function add(key, t, dur, note, vel) {
      note = Math.max(0, Math.min(127, Math.round(note)));
      var v = Math.max(1, Math.min(127, Math.round(vel * 127)));
      var on = Math.round(t * TPS), off = Math.max(on + 1, Math.round((t + dur) * TPS));
      tracks[key].push([on, 1, note, v], [off, 0, note, 0]);
    }
    score.events.forEach(function (ev) {
      if (ev.kind === 'note') add(ev.inst, ev.t, ev.dur, ev.midi, Math.min(1, ev.vel * 1.3));
      else if (ev.kind === 'bass') add('bass', ev.t, ev.dur, ev.midi, ev.vel);
      else if (ev.kind === 'pad') ev.midis.forEach(function (m) { add('pad', ev.t, ev.dur, m, ev.vel * 0.8); });
      else if (ev.kind === 'kick') add('drums', ev.t, 0.1, 36, ev.vel);
      else if (ev.kind === 'tom') add('drums', ev.t, 0.1, [41, 43, 45, 47, 48, 50][Math.min(5, Math.max(0, Math.round((ev.midi - 41) / 5)))], ev.vel);
      else if (ev.kind === 'hat') add('drums', ev.t, 0.05, ev.open ? 46 : 42, Math.min(1, ev.vel * 2));
      else if (ev.kind === 'crash') add('drums', ev.t, 0.5, 49, ev.vel * 1.5);
      else if (ev.kind === 'click') add('drums', ev.t, 0.05, ev.place === 'wood' ? 76 : 37, Math.min(1, ev.vel * 2));
    });

    var chunks = [];
    var used = ORDER.filter(function (k) { return tracks[k].length; });
    /* 0번 트랙: 템포 */
    var t0 = [0].concat([0xff, 0x51, 3, 0x07, 0xa1, 0x20], [0], textMeta(3, '자모곡'), [0, 0xff, 0x2f, 0]);
    chunks.push(t0);
    var chan = 0;
    used.forEach(function (k) {
      var ch = k === 'drums' ? 9 : chan++;
      if (chan === 9) chan++;
      var evs = tracks[k].sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      var out = [0].concat(textMeta(3, k === 'drums' ? '타악기' : GM[k].name));
      if (k !== 'drums') out.push(0, 0xc0 | ch, GM[k].prog);
      var last = 0;
      evs.forEach(function (e) {
        vlq(e[0] - last, out);
        last = e[0];
        out.push((e[1] ? 0x90 : 0x80) | ch, e[2], e[3]);
      });
      out.push(0, 0xff, 0x2f, 0);
      chunks.push(out);
    });
    var file = [0x4d, 0x54, 0x68, 0x64].concat(u32(6), [0, 1], [(chunks.length >> 8) & 255, chunks.length & 255], [0x01, 0xe0]);
    chunks.forEach(function (c) {
      file = file.concat([0x4d, 0x54, 0x72, 0x6b], u32(c.length), c);
    });
    return new Uint8Array(file);
  }

  function download(bytes, name, type) {
    var blob = new Blob([bytes], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  JM.exporter = { renderBuffer: renderBuffer, wavBytes: wavBytes, midiBytes: midiBytes, download: download };
})(typeof window !== 'undefined' ? window : globalThis);
