/* 예시 글. 타자 간격은 사람이 치는 것처럼 지어 넣음 */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});

  var LIST = [
    {
      title: '비 오는 창가',
      settings: { mode: 'gyemyeon', timing: 'raw', speed: 1 },
      text: '창문에 빗방울이 하나씩 붙는다.\n누가 먼저 내려가나, 내기하듯이.\n나는 차를 식히며 그걸 본다.\n\n마지막 한 방울이 멈췄다.\n...오늘은 이걸로 됐다.'
    },
    {
      title: '단톡방',
      settings: { mode: 'major', timing: 'raw', speed: 1 },
      text: 'ㅋㅋㅋㅋㅋ 아니 진짜?\n그게 말이 돼??\nㅠㅠ 알았어~ 내일 봐!'
    },
    {
      title: '오늘 할 일',
      settings: { mode: 'pyeong', timing: 'grid', bpm: 104 },
      text: '오늘 할 일\n1. 빨래 돌리기\n2. milk, eggs, 두부\n3. 아무것도 안 하기...'
    },
    {
      title: '자모 한 바퀴',
      settings: { mode: 'pyeong', timing: 'grid', bpm: 92 },
      text: '가 나 다 라 마 바 사 아 자 차 카 타 파 하\n까 따 빠 싸 짜\n아 애 야 얘 어 에 여 예 오 와 왜 외 요 우 워 웨 위 유 으 의 이\n가 각 간 갇 갈 감 갑 강'
    },
    {
      title: '밤 산책',
      settings: { mode: 'dorian', timing: 'raw', speed: 0.9 },
      text: '골목 끝 편의점 불빛이 아직 켜져 있다.\n고양이 한 마리가 나를 보고, 다시 잠든다.\n\n집에 가는 길은 늘 조금 더 길다.\n괜찮다. 바람이 좋다!'
    }
  ];

  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function jamoCount(ch) {
    var d = JM.hangul.decompose(ch);
    if (!d) return 1;
    if (d.type !== 'syl') return 1;
    var n = 2;
    if ('ㅘㅙㅚㅝㅞㅟㅢ'.indexOf(d.jung) >= 0) n++;
    if (d.jong) n++;
    return n;
  }

  /* 사람이 치는 듯한 간격 */
  function humanTiming(text, seed) {
    var r = rng(seed || 7);
    var meta = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text[i], prev = i > 0 ? text[i - 1] : '';
      var dt;
      if (i === 0) dt = 0.2;
      else if (ch === '\n') dt = 0.55 + r() * 0.4;
      else if (prev === '\n') dt = 0.6 + r() * 0.5;
      else if (/[.!?]/.test(prev) && !/[.!?]/.test(ch)) dt = 0.45 + r() * 0.25;
      else if (ch === ' ') dt = 0.1 + r() * 0.06;
      else if (prev === ' ') dt = 0.16 + r() * 0.12;
      else if (/[,]/.test(prev)) dt = 0.32 + r() * 0.15;
      else if (/[ㅋㅠ]/.test(ch)) dt = 0.09 + r() * 0.03;
      else dt = 0.1 + 0.055 * jamoCount(prev) + (r() - 0.5) * 0.06;
      meta.push(Math.round(dt * 100) / 100);
    }
    return meta;
  }

  JM.examples = { LIST: LIST, humanTiming: humanTiming };
})(typeof window !== 'undefined' ? window : globalThis);
