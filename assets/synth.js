/* 소리 만들기: 외부 샘플 없이 Web Audio로 바로 합성 */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  var INSTS = {
    wood:   { name: '나무 마림바',   place: '여린입천장소리 ㄱ ㄲ ㅋ' },
    pluck:  { name: '뜯는 줄',       place: '잇몸소리 ㄴ ㄷ ㄸ ㅌ ㄹ ㅅ ㅆ' },
    keys:   { name: '전자 피아노',   place: '입술소리 ㅁ ㅂ ㅃ ㅍ' },
    glass:  { name: '유리 종',       place: '센입천장소리 ㅈ ㅉ ㅊ' },
    breath: { name: '숨 피리',       place: '목청소리 ㅎ' },
    clear:  { name: '맑은 오카리나', place: '첫소리 없음 ㅇ' }
  };

  function makeNoise(ctx) {
    var len = Math.floor(ctx.sampleRate * 2);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    var s = 12345;
    for (var i = 0; i < len; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (s / 0x3fffffff) - 1;
    }
    return buf;
  }

  function makeImpulse(ctx, secs, decay) {
    var len = Math.floor(ctx.sampleRate * secs);
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    var s = 987654;
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      var lp = 0;
      for (var i = 0; i < len; i++) {
        s = (s * 1103515245 + 12345 + ch * 7) & 0x7fffffff;
        var r = (s / 0x3fffffff) - 1;
        var x = i / len;
        lp += (r - lp) * (0.55 - 0.4 * x);
        d[i] = lp * Math.pow(1 - x, decay) * (i < ctx.sampleRate * 0.012 ? i / (ctx.sampleRate * 0.012) : 1);
      }
    }
    return buf;
  }

  function Engine(ctx, destination) {
    this.ctx = ctx;
    this.noise = makeNoise(ctx);
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 12;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.22;
    this.master.connect(this.comp);
    this.comp.connect(destination || ctx.destination);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = makeImpulse(ctx, 2.6, 3.2);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.9;
    this.reverb.connect(this.wet);
    this.wet.connect(this.master);
  }

  Engine.prototype.makeBus = function (level) {
    var ctx = this.ctx;
    var g = ctx.createGain();
    g.gain.value = level == null ? 1 : level;
    var send = ctx.createGain();
    send.gain.value = 0.26;
    g.connect(this.master);
    g.connect(send);
    send.connect(this.reverb);
    return { node: g, send: send };
  };

  Engine.prototype.setVolume = function (v) {
    this.master.gain.setTargetAtTime(0.85 * v, this.ctx.currentTime, 0.03);
  };

  /* 공통 도구 */
  function env(g, t, a, peak, decayTau, sus, end, relTau) {
    peak = Math.max(0.0002, peak);
    end = Math.max(end, t + a + 0.01);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(Math.max(0.0001, peak * sus), t + a, decayTau);
    g.gain.setTargetAtTime(0.0001, end, relTau);
    return end + relTau * 6 + 0.02;
  }

  function freqTrack(param, t, f, ev, ratio, dur) {
    ratio = ratio || 1;
    var ff = f * ratio;
    if (ev.glideFrom != null && ev.glideFrom !== ev.midi) {
      param.setValueAtTime(mtof(ev.glideFrom) * ratio, t);
      param.exponentialRampToValueAtTime(ff, t + Math.max(0.03, Math.min(0.09, dur * 0.35)));
    } else {
      param.setValueAtTime(ff, t);
    }
    if (ev.bend) {
      param.setTargetAtTime(ff * Math.pow(2, ev.bend / 12), t + dur * 0.3, dur * 0.35);
    }
    if (ev.trillTo != null) {
      var f2 = mtof(ev.trillTo) * ratio;
      var k = 0;
      for (var x = t + 0.03; x < t + dur; x += 0.062) {
        param.setValueAtTime(k % 2 ? ff : f2, x);
        k++;
      }
    }
  }

  function vibrato(ctx, param, t, end, f, depth, delay, nodes) {
    var lfo = ctx.createOscillator();
    lfo.frequency.value = 5.3;
    var lg = ctx.createGain();
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(f * depth, t + delay + 0.12);
    lfo.connect(lg);
    lg.connect(param);
    lfo.start(t);
    lfo.stop(end);
    nodes.push(lfo);
  }

  function osc(ctx, type, t, end, nodes) {
    var o = ctx.createOscillator();
    o.type = type;
    o.start(t);
    o.stop(end);
    nodes.push(o);
    return o;
  }

  function noiseSrc(eng, t, end, nodes) {
    var n = eng.ctx.createBufferSource();
    n.buffer = eng.noise;
    n.loop = true;
    var off = (t * 7.31) % 1.5;
    n.start(t, off);
    n.stop(end);
    nodes.push(n);
    return n;
  }

  function filt(ctx, type, f, q) {
    var b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = Math.min(18000, Math.max(20, f));
    b.Q.value = q == null ? 0.7 : q;
    return b;
  }

  /* 자음 방법(세기, 밝기, 첫 소리) */
  function mannerOf(man) {
    switch (man) {
      case 'aspirated': return { att: 0.004, bright: 1.3, burst: 0.16 };
      case 'tense':     return { att: 0.001, bright: 1.45, burst: 0.05 };
      case 'nasal':     return { att: 0.035, bright: 0.7 };
      case 'liquid':    return { att: 0.018, bright: 0.85, vib: 0.008 };
      case 'fricative': return { att: 0.012, bright: 1.0, hiss: 0.05 };
      case 'tensefric': return { att: 0.004, bright: 1.25, hiss: 0.085 };
      case 'breathy':   return { att: 0.03, bright: 0.9, breath: 1 };
      case 'none':      return { att: 0.012, bright: 0.95 };
      default:          return { att: 0.006, bright: 1.0 };
    }
  }

  Engine.prototype.playEvent = function (ev, t, bus) {
    var ctx = this.ctx;
    var out = bus.node;
    var nodes = [];
    var dur = Math.max(0.03, ev.dur || 0.3);
    var vel = ev.vel == null ? 0.6 : ev.vel;
    var end = t + dur;
    var stopAt;
    var g;

    if (ev.kind === 'note') {
      var f = mtof(ev.midi);
      var M = mannerOf(ev.man);
      var b = M.bright + (ev.bright ? 0.25 : 0);
      g = ctx.createGain();
      g.connect(out);
      var hiCut = Math.max(0.4, 1 - (ev.midi - 60) / 60);

      if (ev.inst === 'wood') {
        var tau = 0.16 + 0.28 * hiCut;
        stopAt = t + Math.min(dur + 0.25, tau * 7);
        var cut = dur < tau * 3 ? end : stopAt;
        env(g, t, 0.002, 0.34 * vel, tau, 0.0001, cut, 0.025);
        var o1 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(o1.frequency, t, f, ev, 1, dur); o1.connect(g);
        var g2 = ctx.createGain(); g2.connect(g);
        g2.gain.setValueAtTime(0.4 * b, t); g2.gain.setTargetAtTime(0.0001, t, 0.035);
        var o2 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(o2.frequency, t, f, ev, 3.98, dur); o2.connect(g2);
        var g3 = ctx.createGain(); g3.connect(g);
        g3.gain.setValueAtTime(0.12 * b, t); g3.gain.setTargetAtTime(0.0001, t, 0.012);
        var o3 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(o3.frequency, t, f, ev, 9.2, dur); o3.connect(g3);
      } else if (ev.inst === 'pluck') {
        var lp = filt(ctx, 'lowpass', f * (5 + 4 * b), 0.9);
        lp.frequency.setValueAtTime(Math.min(16000, f * (5 + 4 * b)), t);
        lp.frequency.setTargetAtTime(Math.max(200, f * 1.4), t + 0.005, 0.11);
        lp.connect(g);
        stopAt = env(g, t, M.att * 0.6 + 0.002, 0.26 * vel, 0.22, 0.28, end, 0.07);
        [-6, 6].forEach(function (cents) {
          var o = osc(ctx, 'sawtooth', t, stopAt, nodes);
          o.detune.value = cents;
          freqTrack(o.frequency, t, f, ev, 1, dur);
          o.connect(lp);
        });
      } else if (ev.inst === 'keys') {
        stopAt = env(g, t, M.att * 0.8 + 0.003, 0.3 * vel, 0.45, 0.35, end, 0.11);
        var car = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(car.frequency, t, f, ev, 1, dur); car.connect(g);
        var mod = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(mod.frequency, t, f, ev, 1, dur);
        var mg = ctx.createGain();
        mg.gain.setValueAtTime(f * 1.7 * b, t); mg.gain.setTargetAtTime(f * 0.22, t, 0.28);
        mod.connect(mg); mg.connect(car.frequency);
        var tg = ctx.createGain(); tg.connect(g);
        tg.gain.setValueAtTime(0.05 * b, t); tg.gain.setTargetAtTime(0.0001, t, 0.02);
        var tine = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(tine.frequency, t, f, ev, 14, dur); tine.connect(tg);
      } else if (ev.inst === 'glass') {
        var ring = Math.min(2.4, Math.max(dur, 1.6));
        var gEnd = dur < 0.25 && ev.part === 'main' ? end : t + ring;
        stopAt = env(g, t, 0.002, 0.2 * vel, 0.6, 0.0001, gEnd, 0.05);
        var c2 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(c2.frequency, t, f, ev, 1, dur); c2.connect(g);
        var m2 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(m2.frequency, t, f, ev, 3.5, dur);
        var mg2 = ctx.createGain();
        mg2.gain.setValueAtTime(f * 2.0 * b, t); mg2.gain.setTargetAtTime(0.0001, t, 0.45);
        m2.connect(mg2); mg2.connect(c2.frequency);
        var pg = ctx.createGain(); pg.connect(g);
        pg.gain.setValueAtTime(0.12, t); pg.gain.setTargetAtTime(0.0001, t, 0.35);
        var p2 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(p2.frequency, t, f, ev, 2.76, dur); p2.connect(pg);
      } else if (ev.inst === 'breath') {
        stopAt = env(g, t, 0.03, 0.22 * vel, 0.3, 0.7, end, 0.1);
        var s1 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(s1.frequency, t, f, ev, 1, dur); s1.connect(g);
        var tg2 = ctx.createGain(); tg2.gain.value = 0.12; tg2.connect(g);
        var s2 = osc(ctx, 'triangle', t, stopAt, nodes); freqTrack(s2.frequency, t, f, ev, 2, dur); s2.connect(tg2);
        var bp = filt(ctx, 'bandpass', f * 2, 2.2);
        var ng = ctx.createGain(); ng.gain.value = 0.55; bp.connect(ng); ng.connect(g);
        noiseSrc(this, t, stopAt, nodes).connect(bp);
        vibrato(ctx, s1.frequency, t, stopAt, f, 0.006, 0.12, nodes);
      } else {
        /* clear */
        stopAt = env(g, t, M.att + 0.006, 0.27 * vel, 0.4, 0.55, end, 0.09);
        var c1 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(c1.frequency, t, f, ev, 1, dur); c1.connect(g);
        var hg = ctx.createGain(); hg.gain.value = 0.08 * b; hg.connect(g);
        var h1 = osc(ctx, 'sine', t, stopAt, nodes); freqTrack(h1.frequency, t, f, ev, 2, dur); h1.connect(hg);
        if (dur > 0.22) vibrato(ctx, c1.frequency, t, stopAt, f, 0.005, 0.16, nodes);
      }

      if (M.vib && ev.inst !== 'breath') {
        var target = nodes[0] && nodes[0].frequency;
        if (target) vibrato(ctx, target, t, stopAt, f, M.vib, 0.05, nodes);
      }
      if (M.burst) {
        var bg = ctx.createGain(); bg.connect(out);
        bg.gain.setValueAtTime(0.0001, t);
        bg.gain.linearRampToValueAtTime(M.burst * vel, t + 0.004);
        bg.gain.setTargetAtTime(0.0001, t + 0.004, 0.018);
        var hp = filt(ctx, 'highpass', 2400, 0.7); hp.connect(bg);
        noiseSrc(this, t, t + 0.12, nodes).connect(hp);
      }
      if (M.hiss) {
        var hg2 = ctx.createGain(); hg2.connect(out);
        env(hg2, t, 0.015, M.hiss * vel, 0.08, 0.35, Math.min(end, t + 0.25), 0.03);
        var bp2 = filt(ctx, 'bandpass', 6200, 1.4); bp2.connect(hg2);
        noiseSrc(this, t, Math.min(end, t + 0.25) + 0.25, nodes).connect(bp2);
      }
    } else if (ev.kind === 'bass') {
      var fb = mtof(ev.midi);
      g = ctx.createGain();
      var blp = filt(ctx, 'lowpass', 520, 0.6); blp.connect(g); g.connect(out);
      stopAt = env(g, t, 0.012, 0.16 * vel, 0.6, 0.55, end, 0.12);
      var bo = osc(ctx, 'sine', t, stopAt, nodes); bo.frequency.value = fb; bo.connect(blp);
      var bt = ctx.createGain(); bt.gain.value = 0.35; bt.connect(blp);
      var bo2 = osc(ctx, 'triangle', t, stopAt, nodes); bo2.frequency.value = fb; bo2.connect(bt);
    } else if (ev.kind === 'pad') {
      g = ctx.createGain();
      var plp = filt(ctx, 'lowpass', ev.stab ? 2400 : 1100, 0.5);
      plp.connect(g); g.connect(out);
      var n = ev.midis.length;
      if (ev.stab) stopAt = env(g, t, 0.006, 0.085 * vel, 0.25, 0.25, end, 0.3);
      else stopAt = env(g, t, 0.35, 0.04 * vel, 1.2, 0.85, end, 0.35);
      ev.midis.forEach(function (m, i) {
        [-7, 7].forEach(function (cents) {
          var o = osc(ctx, i === 0 ? 'triangle' : 'sawtooth', t, stopAt, nodes);
          o.frequency.value = mtof(m);
          o.detune.value = cents;
          var vg = ctx.createGain(); vg.gain.value = (i === 0 ? 0.9 : 0.35) / n;
          o.connect(vg); vg.connect(plp);
        });
      });
    } else if (ev.kind === 'hat') {
      g = ctx.createGain(); g.connect(out);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16 * vel, t + 0.002);
      g.gain.setTargetAtTime(0.0001, t + 0.002, ev.open ? 0.07 : 0.013);
      var hh = filt(ctx, 'highpass', 7200, 0.8); hh.connect(g);
      stopAt = t + (ev.open ? 0.5 : 0.12);
      noiseSrc(this, t, stopAt, nodes).connect(hh);
    } else if (ev.kind === 'kick') {
      g = ctx.createGain(); g.connect(out);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.9 * vel, t + 0.003);
      g.gain.setTargetAtTime(0.0001, t + 0.003, 0.1);
      stopAt = t + 0.6;
      var ko = osc(ctx, 'sine', t, stopAt, nodes);
      ko.frequency.setValueAtTime(150, t);
      ko.frequency.exponentialRampToValueAtTime(44, t + 0.12);
      ko.connect(g);
    } else if (ev.kind === 'tom') {
      var ft = mtof(ev.midi);
      g = ctx.createGain(); g.connect(out);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.55 * vel, t + 0.003);
      g.gain.setTargetAtTime(0.0001, t + 0.003, 0.09);
      stopAt = t + 0.55;
      var to = osc(ctx, 'sine', t, stopAt, nodes);
      to.frequency.setValueAtTime(ft * 1.5, t);
      to.frequency.exponentialRampToValueAtTime(ft, t + 0.18);
      to.connect(g);
    } else if (ev.kind === 'crash') {
      g = ctx.createGain(); g.connect(out);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.004);
      g.gain.setTargetAtTime(0.0001, t + 0.004, 0.42);
      stopAt = t + 2.4;
      var ch = filt(ctx, 'highpass', 4200, 0.6); ch.connect(g);
      noiseSrc(this, t, stopAt, nodes).connect(ch);
    } else if (ev.kind === 'click') {
      g = ctx.createGain(); g.connect(out);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.3 * vel, t + 0.002);
      g.gain.setTargetAtTime(0.0001, t + 0.002, ev.place === 'p' ? 0.035 : 0.014);
      stopAt = t + 0.2;
      if (ev.place === 'k' || ev.place === 'wood') {
        var wo = osc(ctx, 'sine', t, stopAt, nodes);
        wo.frequency.value = ev.place === 'wood' ? 1150 : 360;
        wo.connect(g);
      } else if (ev.place === 'p') {
        var po = osc(ctx, 'sine', t, stopAt, nodes);
        po.frequency.setValueAtTime(180, t);
        po.frequency.exponentialRampToValueAtTime(80, t + 0.06);
        po.connect(g);
      } else {
        var cb = filt(ctx, 'bandpass', ev.freq || 3200, 4); cb.connect(g);
        noiseSrc(this, t, stopAt, nodes).connect(cb);
      }
    } else {
      return;
    }

    if (this.ctx.constructor && this.ctx.constructor.name !== 'OfflineAudioContext' && g) {
      var last = nodes[nodes.length - 1];
      if (last) last.onended = function () { try { g.disconnect(); } catch (e) {} };
    }
  };

  /* 실시간 재생기: 조금씩 앞서 예약 */
  function Player(engine) {
    this.eng = engine;
    this.timer = null;
    this.bus = null;
  }
  Player.prototype.play = function (score, from, onTick, onEnd) {
    this.stop();
    var eng = this.eng, ctx = eng.ctx, self = this;
    var evs = score.events;
    var bus = eng.makeBus(1);
    this.bus = bus;
    var t0 = ctx.currentTime + 0.12 - from;
    var idx = 0;
    while (idx < evs.length && evs[idx].t < from - 0.001) idx++;
    /* 중간부터 들을 때 깔린 화음도 이어서 */
    evs.forEach(function (ev) {
      if ((ev.kind === 'pad' || ev.kind === 'bass') && ev.t < from && ev.t + ev.dur > from + 0.1) {
        var cp = {}; for (var k in ev) cp[k] = ev[k];
        cp.dur = ev.t + ev.dur - from; cp.t = from;
        eng.playEvent(cp, from + t0, bus);
      }
    });
    this.t0 = t0;
    this.score = score;
    function pump() {
      var ahead = document.hidden ? 1.6 : 0.35;
      var now = ctx.currentTime;
      while (idx < evs.length && evs[idx].t + t0 < now + ahead) {
        eng.playEvent(evs[idx], Math.max(now, evs[idx].t + t0), bus);
        idx++;
      }
      var pos = now - t0;
      if (onTick) onTick(pos);
      if (pos > score.duration) {
        self.stop();
        if (onEnd) onEnd();
      }
    }
    pump();
    this.timer = setInterval(pump, 40);
  };
  Player.prototype.position = function () {
    return this.timer ? this.eng.ctx.currentTime - this.t0 : -1;
  };
  Player.prototype.playing = function () { return !!this.timer; };
  Player.prototype.stop = function () {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.bus) {
      var b = this.bus, ctx = this.eng.ctx;
      b.node.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      setTimeout(function () { try { b.node.disconnect(); b.send.disconnect(); } catch (e) {} }, 400);
      this.bus = null;
    }
  };

  JM.synth = { Engine: Engine, Player: Player, mtof: mtof, INSTS: INSTS };
})(typeof window !== 'undefined' ? window : globalThis);
