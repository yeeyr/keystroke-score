/* 글 + 타자 간격 + 설정을 주소 한 줄로 */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});

  function pushVar(out, n) {
    n = Math.max(0, Math.floor(n));
    while (n >= 0x80) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
    out.push(n);
  }
  function readVar(bytes, pos) {
    var n = 0, mul = 1, b;
    do {
      if (pos.i >= bytes.length) throw new Error('끝이 잘림');
      b = bytes[pos.i++];
      n += (b & 0x7f) * mul;
      mul *= 128;
    } while (b & 0x80);
    return n;
  }

  function b64url(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64url(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function pipe(bytes, stream) {
    var blob = new Blob([bytes]);
    return new Response(blob.stream().pipeThrough(stream)).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  function pack(doc) {
    var modes = JM.score.MODE_KEYS;
    var s = doc.settings || {};
    var out = [1,
      Math.max(0, modes.indexOf(s.mode)),
      s.timing === 'grid' ? 1 : 0,
      Math.max(40, Math.min(240, s.bpm || 96)),
      Math.max(5, Math.min(60, Math.round((s.speed || 1) * 20))),
      (s.hats === false ? 0 : 1)];
    var tb = new TextEncoder().encode(doc.text || '');
    pushVar(out, tb.length);
    for (var i = 0; i < tb.length; i++) out.push(tb[i]);
    var meta = doc.meta || [];
    for (var j = 0; j < (doc.text || '').length; j++) {
      pushVar(out, Math.min(3000, Math.round((meta[j] || 0) * 100)));
    }
    return new Uint8Array(out);
  }

  function unpack(bytes) {
    var pos = { i: 0 };
    var ver = bytes[pos.i++];
    if (ver !== 1) throw new Error('모르는 형식');
    var modes = JM.score.MODE_KEYS;
    var settings = {
      mode: modes[bytes[pos.i++]] || 'pyeong',
      timing: bytes[pos.i++] ? 'grid' : 'raw',
      bpm: bytes[pos.i++],
      speed: bytes[pos.i++] / 20,
      hats: !!bytes[pos.i++]
    };
    var tl = readVar(bytes, pos);
    var text = new TextDecoder().decode(bytes.subarray(pos.i, pos.i + tl));
    pos.i += tl;
    var meta = [];
    for (var j = 0; j < text.length; j++) {
      meta.push(pos.i < bytes.length ? readVar(bytes, pos) / 100 : 0.16);
    }
    return { text: text, meta: meta, settings: settings };
  }

  function encode(doc) {
    var raw = pack(doc);
    if (typeof CompressionStream !== 'undefined') {
      return pipe(raw, new CompressionStream('deflate-raw')).then(function (z) {
        return z.length < raw.length ? 'z' + b64url(z) : 'r' + b64url(raw);
      }).catch(function () { return 'r' + b64url(raw); });
    }
    return Promise.resolve('r' + b64url(raw));
  }

  function decode(code) {
    try {
      var kind = code.charAt(0);
      var bytes = unb64url(code.slice(1));
      if (kind === 'r') return Promise.resolve(unpack(bytes));
      if (kind === 'z') {
        if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('이 브라우저는 압축 주소를 못 풂'));
        return pipe(bytes, new DecompressionStream('deflate-raw')).then(unpack);
      }
    } catch (e) {
      return Promise.reject(e);
    }
    return Promise.reject(new Error('모르는 주소'));
  }

  JM.share = { encode: encode, decode: decode, pack: pack, unpack: unpack };
})(typeof window !== 'undefined' ? window : globalThis);
