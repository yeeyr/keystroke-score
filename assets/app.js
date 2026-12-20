/* 화면 동작 */
(function () {
  'use strict';
  var JM = window.JM;
  var $ = function (id) { return document.getElementById(id); };

  var DEFAULTS = { mode: 'pyeong', timing: 'raw', bpm: 96, speed: 1, hats: true, live: true, volume: 1 };
  var settings = load('jm.settings', {});
  for (var k in DEFAULTS) if (settings[k] == null) settings[k] = DEFAULTS[k];

  var ed = $('ed'), reader = $('reader');
  var engine = null, player = null, liveBus = null;
  var score = null, byI = {};
  var focusCi = -1;

  function load(key, fb) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fb : v; } catch (e) { return fb; }
  }
  function save(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; }
  }

  /* 소리 */
  function audio() {
    if (!engine) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { toast('이 브라우저는 소리를 못 냄'); return null; }
      var ctx = new AC({ latencyHint: 'interactive' });
      engine = new JM.synth.Engine(ctx);
      engine.setVolume(settings.volume);
      player = new JM.synth.Player(engine);
      liveBus = engine.makeBus(0.9);
    }
    if (engine.ctx.state === 'suspended') engine.ctx.resume();
    return engine;
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function () { audio(); }, { capture: true, passive: true });
  });

  /* 곡 다시 짓기 */
  function rebuild() {
    score = JM.score.buildScore(tracker.text, tracker.meta, settings);
    byI = {};
    score.chars.forEach(function (c) { byI[c.i] = c; });
    roll.setScore(score, focusCi);
    stats();
  }

  function stats() {
    var notes = 0, count = {};
    score.events.forEach(function (e) {
      if (e.kind === 'note' && e.part === 'main') { notes++; count[e.inst] = (count[e.inst] || 0) + 1; }
    });
    var top = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0];
    var len = tracker.text.length ? score.duration : 0;
    var m = Math.floor(len / 60), s = Math.round(len % 60);
    if (s === 60) { m++; s = 0; }
    var mode = JM.score.MODES[settings.mode];
    var parts = [
      score.chars.length + '자',
      '음표 ' + notes + '개',
      m + ':' + (s < 10 ? '0' : '') + s,
      mode.name + ' (' + mode.mood + ')'
    ];
    if (top) parts.push('주로 ' + JM.synth.INSTS[top].name);
    $('stats').textContent = parts.join(' · ');
  }

  /* 칠 때 소리 */
  function liveSound(ch) {
    if (!settings.live || !audio()) return;
    var ctx = engine.ctx, t = ctx.currentTime + 0.01;
    if (ch.removed.length && !ch.inserted.length) {
      engine.playEvent({ kind: 'click', place: 'p', dur: 0.03, vel: 0.35 }, t, liveBus);
      return;
    }
    if (ch.paste) {
      for (var g = 0; g < 5; g++) {
        engine.playEvent({ kind: 'note', inst: 'glass', man: 'none', midi: JM.score.MODES[settings.mode].tonic + 12 + [0, 2, 4, 7, 9][g], vel: 0.25, dur: 0.6 }, t + g * 0.05, liveBus);
      }
      return;
    }
    var from = Math.max(0, ch.inserted.length - 3);
    for (var k = from; k < ch.inserted.length; k++) {
      var kind = JM.liveKind(ch.prevs[k], ch.inserted[k]);
      if (!kind) continue;
      var ci = ch.at + k, c = byI[ci];
      if (!c) continue;
      score.events.forEach(function (e) {
        if (e.ci !== ci) return;
        if (kind === 'tail' && !(e.part === 'tail')) return;
        var ev = e;
        var off = Math.max(0, e.t - c.t);
        if (kind === 'tail') off = 0;
        if (e.kind === 'pad' || e.kind === 'bass') {
          ev = {}; for (var x in e) ev[x] = e[x];
          ev.dur = Math.min(1.6, e.dur);
        }
        engine.playEvent(ev, t + off, liveBus);
      });
    }
  }

  var saveTimer = null;
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      save('jm.draft', { text: tracker.text, meta: tracker.meta });
    }, 600);
  }

  var tracker = new JM.Tracker(ed, function (ch) {
    focusCi = ch.at + Math.max(0, ch.inserted.length - 1);
    /* 받은 곡이나 공유한 곡을 고치기 시작하면 주소의 옛 곡은 지움 (새로고침 때 옛 곡이 되살아나지 않게) */
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    $('banner').hidden = true;
    rebuild();
    liveSound(ch);
    saveDraft();
  });

  var roll = new JM.Roll($('rollWrap'), $('roll'), $('rollSpace'), function (t) { playFrom(t); });

  /* 재생 */
  var spans = [];
  function showReader() {
    reader.innerHTML = '';
    spans = [];
    var frag = document.createDocumentFragment();
    score.chars.forEach(function (c) {
      var sp = document.createElement('span');
      sp.textContent = c.ch;
      sp.dataset.t = c.t;
      frag.appendChild(sp);
      spans.push(sp);
    });
    reader.appendChild(frag);
    reader.scrollTop = ed.scrollTop;
    reader.hidden = false;
  }
  reader.addEventListener('click', function (e) {
    var t = e.target && e.target.dataset && e.target.dataset.t;
    if (t != null) playFrom(+t - 0.02);
  });

  var curSpan = -1;
  function tick(pos) {
    roll.setPos(pos);
    var lo = 0, hi = score.chars.length - 1, idx = -1;
    while (lo <= hi) { var mid = (lo + hi) >> 1; if (score.chars[mid].t <= pos) { idx = mid; lo = mid + 1; } else hi = mid - 1; }
    if (idx !== curSpan) {
      if (idx < curSpan) {
        spans.forEach(function (s, j) { s.className = j < idx ? 'past' : (j === idx ? 'now' : ''); });
      } else {
        for (var i = Math.max(0, curSpan); i < idx; i++) spans[i].className = 'past';
        if (spans[idx]) spans[idx].className = 'now';
      }
      curSpan = idx;
      var sp = spans[idx];
      if (sp) {
        var r = sp.offsetTop - reader.clientHeight * 0.4;
        if (Math.abs(reader.scrollTop - r) > reader.clientHeight * 0.25) reader.scrollTop = r;
      }
    }
  }

  function playFrom(from) {
    if (!tracker.text.length) { toast('먼저 뭐라도 써 봐'); return; }
    if (!audio()) return;
    rebuild();
    showReader();
    curSpan = -1;
    ed.readOnly = true;
    $('play').textContent = '■ 멈춤';
    $('bannerPlay').textContent = '■ 멈춤';
    player.play(score, from || 0, tick, stopPlay);
  }
  function stopPlay() {
    if (player) player.stop();
    reader.hidden = true;
    ed.readOnly = false;
    roll.setPos(-1);
    $('play').textContent = '▶ 처음부터 듣기';
    $('bannerPlay').textContent = '▶ 들어 보기';
  }
  function toggle() {
    if (player && player.playing()) stopPlay(); else playFrom(0);
  }
  $('play').onclick = toggle;
  $('bannerPlay').onclick = toggle;
  $('bannerClose').onclick = function () { $('banner').hidden = true; };
  $('bannerWav').onclick = function () { $('wav').click(); };
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); toggle(); }
    else if (e.key === 'Escape' && player && player.playing()) stopPlay();
  });

  /* 설정 */
  var modeSel = $('mode');
  JM.score.MODE_KEYS.forEach(function (k) {
    var m = JM.score.MODES[k], o = document.createElement('option');
    o.value = k; o.textContent = m.name + ' · ' + m.mood;
    modeSel.appendChild(o);
  });
  function applySettingsUI() {
    modeSel.value = settings.mode;
    $('timing').value = settings.timing;
    $('speed').value = String(settings.speed);
    if ($('speed').value !== String(settings.speed)) $('speed').value = '1';
    $('bpm').value = settings.bpm;
    $('hats').checked = settings.hats;
    $('live').checked = settings.live;
    $('volume').value = settings.volume;
    $('bpmField').hidden = settings.timing !== 'grid';
    $('speedField').hidden = settings.timing === 'grid';
  }
  function changed() {
    save('jm.settings', settings);
    applySettingsUI();
    var wasPlaying = player && player.playing();
    var pos = wasPlaying ? player.position() : 0;
    rebuild();
    if (wasPlaying) playFrom(Math.max(0, pos));
  }
  modeSel.onchange = function () {
    settings.mode = modeSel.value; changed();
    if (audio()) {
      var m = JM.score.MODES[settings.mode];
      [0, 1, 2, 3, 4].forEach(function (s, i) {
        engine.playEvent({ kind: 'note', inst: 'clear', man: 'none', midi: m.tonic + JM.score.semisOf(m.scale, s), vel: 0.4, dur: 0.25 }, engine.ctx.currentTime + 0.02 + i * 0.11, liveBus);
      });
    }
  };
  $('timing').onchange = function () { settings.timing = this.value; changed(); };
  $('speed').onchange = function () { settings.speed = +this.value; changed(); };
  $('bpm').onchange = function () { settings.bpm = Math.max(40, Math.min(240, +this.value || 96)); changed(); };
  $('hats').onchange = function () { settings.hats = this.checked; changed(); };
  $('live').onchange = function () { settings.live = this.checked; save('jm.settings', settings); };
  $('volume').oninput = function () {
    settings.volume = +this.value; save('jm.settings', settings);
    if (engine) engine.setVolume(settings.volume);
  };
  $('zoomIn').onclick = function () { roll.setZoom(Math.min(400, roll.pps * 1.4)); };
  $('zoomOut').onclick = function () { roll.setZoom(Math.max(20, roll.pps / 1.4)); };

  /* 범례 */
  var legend = $('legend');
  Object.keys(JM.synth.INSTS).forEach(function (k) {
    var s = document.createElement('span');
    s.innerHTML = '<i style="background:var(--c-' + k + ')"></i>' + JM.synth.INSTS[k].name;
    legend.appendChild(s);
  });

  /* 소리 규칙 패널 */
  function audition(text, set) {
    if (!audio()) return;
    var meta = JM.examples.humanTiming(text, 3);
    var s = {}; for (var k in settings) s[k] = settings[k];
    if (set) for (var j in set) s[j] = set[j];
    var sc = JM.score.buildScore(text, meta, s);
    var t0 = engine.ctx.currentTime + 0.03;
    sc.events.forEach(function (e) {
      var ev = e;
      if (e.kind === 'pad' || e.kind === 'bass') { ev = {}; for (var x in e) ev[x] = e[x]; ev.dur = Math.min(1.4, e.dur); ev.vel = e.vel * 0.7; }
      engine.playEvent(ev, t0 + e.t - sc.chars[0].t, liveBus);
    });
  }
  (function buildRules() {
    var H = JM.hangul;
    var L = JM.score.MODES.pyeong.scale.length;
    var vk = $('vowelKeys');
    var order = H.JUNG.slice().map(function (v) {
      var vi = H.vowelInfo(v);
      return { v: v, h: vi.pos + (vi.yStep ? 0.21 : 0) + (vi.glidePos != null ? 0.01 : 0) };
    }).sort(function (a, b) { return a.h - b.h; });
    order.forEach(function (o) {
      var b = document.createElement('button');
      b.textContent = o.v;
      b.style.height = (30 + (o.h + 0.7) * 52) + 'px';
      b.title = H.compose('ㅇ', o.v);
      b.onclick = function () { audition(H.compose('ㅇ', o.v)); };
      vk.appendChild(b);
    });
    var rows = [
      ['wood', '여린입천장', ['ㄱ'], ['ㅋ'], ['ㄲ'], []],
      ['pluck', '잇몸', ['ㄷ'], ['ㅌ'], ['ㄸ', 'ㅆ'], ['ㄴ', 'ㄹ', 'ㅅ']],
      ['keys', '입술', ['ㅂ'], ['ㅍ'], ['ㅃ'], ['ㅁ']],
      ['glass', '센입천장', ['ㅈ'], ['ㅊ'], ['ㅉ'], []],
      ['breath', '목청', [], [], [], ['ㅎ']],
      ['clear', '소리 없는 ㅇ', [], [], [], ['ㅇ']]
    ];
    var tb = $('consRows');
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      var td0 = document.createElement('td');
      td0.innerHTML = '<span class="swatch" style="background:var(--c-' + r[0] + ')"></span>' + r[1] + '<br><small style="color:var(--muted)">' + JM.synth.INSTS[r[0]].name + '</small>';
      tr.appendChild(td0);
      for (var c = 2; c < 6; c++) {
        var td = document.createElement('td');
        r[c].forEach(function (cons) {
          var b = document.createElement('button');
          b.textContent = cons;
          var syl = H.compose(cons, 'ㅏ');
          b.title = syl + ' ' + H.compose(cons, 'ㅣ') + ' ' + H.compose(cons, 'ㅗ');
          b.onclick = function () { audition(syl + H.compose(cons, 'ㅣ') + H.compose(cons, 'ㅗ')); };
          td.appendChild(b);
        });
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    });
    var finals = [
      ['가', '받침 없음', '다음 음까지 이어서 울림'],
      ['간', 'ㄴ', '위에 화음 한 음'],
      ['감', 'ㅁ', '아래에 화음 한 음'],
      ['강', 'ㅇ', '한 옥타브 아래가 길게 울림'],
      ['갈', 'ㄹ', '떨림(트릴)'],
      ['각', 'ㄱ', '짧게 끊고 나무 딸깍'],
      ['갇', 'ㄷ', '짧게 끊고 똑'],
      ['갑', 'ㅂ', '짧게 끊고 둥']
    ];
    var fk = $('finalKeys');
    finals.forEach(function (f) {
      var b = document.createElement('button');
      b.innerHTML = '<b>' + f[0] + '</b>' + f[2];
      b.onclick = function () { audition(f[0] + ' ' + f[0] + ' ' + f[0], { timing: 'raw', speed: 0.8 }); };
      fk.appendChild(b);
    });
    var pk = $('punctKeys');
    [
      ['.', '마침표: 으뜸 화음과 종', '노을이 진다.'],
      [',', '쉼표: 다음 화음', '하나, 둘, 셋'],
      ['?', '물음표: 풀리지 않은 화음', '정말 그래?'],
      ['!', '느낌표: 심벌과 강한 화음', '드디어 왔다!'],
      ['~', '물결: 미끄러지는 음', '아~ 그래~'],
      ['␣', '띄어쓰기: 작은 하이햇', '나 너 우리 모두'],
      ['0-9', '숫자: 북', '1 2 3 4 0'],
      ['ㅋㅋ', '혼자 쓴 ㅋ: 웃음', 'ㅋㅋㅋㅋㅋ'],
      ['ㅠㅠ', '혼자 쓴 ㅠ: 처지는 음', 'ㅠㅠㅠ']
    ].forEach(function (p) {
      var b = document.createElement('button');
      b.innerHTML = '<b>' + p[0] + '</b>' + p[1];
      b.title = p[2];
      b.onclick = function () { audition(p[2]); };
      pk.appendChild(b);
    });
  })();

  /* 보관함 */
  function shelfList() { return load('jm.shelf', []); }
  function titleOf(text) {
    var line = (text.split('\n').filter(function (l) { return l.trim(); })[0] || '제목 없음').trim();
    return line.length > 26 ? line.slice(0, 26) + '…' : line;
  }
  function keep(text, meta, set, quiet) {
    if (!text.trim()) { if (!quiet) toast('빈 글은 넣을 게 없음'); return; }
    var list = shelfList();
    if (list.some(function (x) { return x.text === text; })) { if (!quiet) toast('이미 보관함에 있음'); return; }
    list.unshift({ id: Date.now().toString(36), title: titleOf(text), text: text, meta: meta, settings: set, at: Date.now() });
    if (list.length > 60) list.length = 60;
    if (!save('jm.shelf', list)) { toast('저장 공간이 꽉 참'); return; }
    renderShelf();
    if (!quiet) toast('보관함에 넣음');
  }
  function renderShelf() {
    var list = shelfList(), ul = $('shelf');
    ul.innerHTML = '';
    $('shelfCount').textContent = list.length ? list.length + '곡' : '';
    if (!list.length) {
      var li = document.createElement('li'); li.className = 'empty';
      li.textContent = '아직 없음. 다 쓴 글을 「보관함에 넣기」로 남겨 두면 여기 쌓임.';
      ul.appendChild(li);
      return;
    }
    list.forEach(function (it) {
      var li = document.createElement('li');
      var t = document.createElement('span'); t.className = 't'; t.textContent = it.title;
      t.title = '열기';
      t.onclick = function () {
        if (tracker.text.trim() && tracker.text !== it.text) keep(tracker.text, tracker.meta, copy(settings), true);
        openDoc(it.text, it.meta, it.settings);
        toast('「' + it.title + '」 열었음');
      };
      var d = document.createElement('span'); d.className = 'd';
      var dt = new Date(it.at);
      d.textContent = (dt.getMonth() + 1) + '/' + dt.getDate();
      var x = document.createElement('button'); x.className = 'x'; x.textContent = '✕'; x.title = '지우기';
      x.onclick = function () {
        save('jm.shelf', shelfList().filter(function (y) { return y.id !== it.id; }));
        renderShelf();
        toast('지웠음');
      };
      li.appendChild(t); li.appendChild(d); li.appendChild(x);
      ul.appendChild(li);
    });
  }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  function openDoc(text, meta, set) {
    stopPlay();
    if (set) {
      ['mode', 'timing', 'bpm', 'speed', 'hats'].forEach(function (k) { if (set[k] != null) settings[k] = set[k]; });
      save('jm.settings', settings);
      applySettingsUI();
    }
    tracker.load(text, meta);
    focusCi = -1;
    rebuild();
    $('rollWrap').scrollLeft = 0;
    saveDraft();
  }

  $('keep').onclick = function () { keep(tracker.text, tracker.meta, copy(settings)); };
  $('fresh').onclick = function () {
    var had = !!tracker.text.trim();
    if (had) keep(tracker.text, tracker.meta, copy(settings), true);
    openDoc('', []);
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    ed.focus();
    toast(had ? '새 종이. 쓰던 글은 보관함에 있음' : '새 종이');
  };

  var exSel = $('examples');
  JM.examples.LIST.forEach(function (ex, i) {
    var o = document.createElement('option'); o.value = i; o.textContent = ex.title; exSel.appendChild(o);
  });
  exSel.onchange = function () {
    var ex = JM.examples.LIST[+exSel.value];
    exSel.value = '';
    if (!ex) return;
    if (tracker.text.trim() && tracker.text !== ex.text) keep(tracker.text, tracker.meta, copy(settings), true);
    openDoc(ex.text, JM.examples.humanTiming(ex.text, 11), ex.settings);
    toast('「' + ex.title + '」 예시. ▶를 눌러 들어 봐');
  };

  /* 공유 */
  $('share').onclick = function () {
    if (!tracker.text.length) { toast('먼저 뭐라도 써 봐'); return; }
    JM.share.encode({ text: tracker.text, meta: tracker.meta, settings: settings }).then(function (code) {
      var url = location.origin + location.pathname + '#' + code;
      history.replaceState(null, '', '#' + code);
      var long = url.length > 30000;
      var msg = long ? '주소가 아주 길어서 일부 메신저에선 잘릴 수 있음' : '공유 링크를 복사했음. 열면 같은 곡이 들림';
      function copyIt() {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(function () { toast(msg); }, function () { toast('주소창의 주소를 복사해서 보내면 됨'); });
        } else toast('주소창의 주소를 복사해서 보내면 됨');
      }
      var touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
      if (touch && navigator.share) {
        navigator.share({ title: '자모곡 · ' + titleOf(tracker.text), url: url }).catch(function (e) {
          if (!e || e.name !== 'AbortError') copyIt();
        });
      } else copyIt();
    });
  };

  /* 내보내기 */
  function fileBase() {
    var t = titleOf(tracker.text).replace(/[\\/:*?"<>|…\n]/g, '').trim().slice(0, 20);
    return '자모곡_' + (t || '무제');
  }
  $('wav').onclick = function () {
    if (!tracker.text.length) { toast('먼저 뭐라도 써 봐'); return; }
    rebuild();
    if (score.duration > 600) toast('10분까지만 담음');
    var btn = this; btn.disabled = true; btn.textContent = '만드는 중…';
    JM.exporter.renderBuffer(score).then(function (buf) {
      JM.exporter.download(JM.exporter.wavBytes(buf), fileBase() + '.wav', 'audio/wav');
      toast('WAV 파일을 내려받았음');
    }).catch(function (e) {
      toast('WAV를 못 만들었음: ' + (e && e.message || e));
    }).then(function () { btn.disabled = false; btn.textContent = '소리 파일(WAV) 받기'; });
  };
  $('midi').onclick = function () {
    if (!tracker.text.length) { toast('먼저 뭐라도 써 봐'); return; }
    rebuild();
    JM.exporter.download(JM.exporter.midiBytes(score), fileBase() + '.mid', 'audio/midi');
    toast('MIDI 저장함. 악기마다 트랙이 따로 나뉨');
  };

  /* 알림 */
  var toastTimer = null;
  function toast(msg) {
    if (!msg) return;
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }

  /* 시작 */
  applySettingsUI();
  renderShelf();
  function start() {
    var code = location.hash.slice(1);
    var draft = load('jm.draft', null);
    if (code) {
      JM.share.decode(code).then(function (doc) {
        if (draft && draft.text && draft.text.trim() && draft.text !== doc.text) {
          keep(draft.text, draft.meta, copy(settings), true);
        }
        openDoc(doc.text, doc.meta, doc.settings);
        $('banner').hidden = false;
      }).catch(function () {
        toast('주소에 담긴 곡을 못 읽었음');
        if (draft) openDoc(draft.text || '', draft.meta || []); else rebuild();
      });
    } else if (draft && draft.text) {
      openDoc(draft.text, draft.meta);
    } else {
      rebuild();
    }
  }
  start();
  window.addEventListener('hashchange', function () { if (location.hash.length > 2) start(); });
})();
