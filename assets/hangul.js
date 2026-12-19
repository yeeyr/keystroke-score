/* 한글 글자를 자모로 나누고, 자모마다 소리 성질을 붙임 */
(function (root) {
  'use strict';
  var JM = root.JM || (root.JM = {});

  var CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  var JUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
  var JONG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

  /* 소리 나는 자리 → 악기 */
  var PLACE = {
    'ㄱ':'velar','ㄲ':'velar','ㅋ':'velar',
    'ㄴ':'alveolar','ㄷ':'alveolar','ㄸ':'alveolar','ㅌ':'alveolar','ㄹ':'alveolar','ㅅ':'alveolar','ㅆ':'alveolar',
    'ㅁ':'bilabial','ㅂ':'bilabial','ㅃ':'bilabial','ㅍ':'bilabial',
    'ㅈ':'palatal','ㅉ':'palatal','ㅊ':'palatal',
    'ㅎ':'glottal','ㅇ':'none'
  };
  /* 소리 내는 방법 → 세기와 질감 */
  var MANNER = {
    'ㄱ':'lenis','ㄷ':'lenis','ㅂ':'lenis','ㅈ':'lenis',
    'ㅋ':'aspirated','ㅌ':'aspirated','ㅍ':'aspirated','ㅊ':'aspirated',
    'ㄲ':'tense','ㄸ':'tense','ㅃ':'tense','ㅉ':'tense',
    'ㅅ':'fricative','ㅆ':'tensefric','ㅎ':'breathy',
    'ㄴ':'nasal','ㅁ':'nasal','ㄹ':'liquid','ㅇ':'none'
  };
  var INST_OF_PLACE = { velar:'wood', alveolar:'pluck', bilabial:'keys', palatal:'glass', glottal:'breath', none:'clear' };

  /* 모음: 옥타브 안의 자리 (0 = 으뜸음, 1 = 한 옥타브 위)
     앞쪽 모음(ㅣ ㅔ ㅐ)은 높게, 뒤쪽 모음(ㅜ ㅗ)은 낮게 */
  var VOWEL = {
    'ㅏ': { pos: 0 },
    'ㅐ': { pos: 0.6, bright: 1 },
    'ㅓ': { pos: -0.2 },
    'ㅔ': { pos: 0.6 },
    'ㅗ': { pos: -0.4 },
    'ㅜ': { pos: -0.6 },
    'ㅡ': { pos: 0.4 },
    'ㅣ': { pos: 1.0 },
    /* y로 시작하는 모음: 기본 모음보다 한 칸 위, 위에서 미끄러져 내려옴 */
    'ㅑ': { base: 'ㅏ', y: 1 },
    'ㅒ': { base: 'ㅐ', y: 1, bright: 1 },
    'ㅕ': { base: 'ㅓ', y: 1 },
    'ㅖ': { base: 'ㅔ', y: 1 },
    'ㅛ': { base: 'ㅗ', y: 1 },
    'ㅠ': { base: 'ㅜ', y: 1 },
    /* 두 모음이 이어지는 소리: 앞 모음에서 뒤 모음으로 미끄러짐 */
    'ㅘ': { from: 'ㅗ', to: 'ㅏ' },
    'ㅙ': { from: 'ㅗ', to: 'ㅐ', bright: 1 },
    'ㅚ': { from: 'ㅗ', to: 'ㅔ' },
    'ㅝ': { from: 'ㅜ', to: 'ㅓ' },
    'ㅞ': { from: 'ㅜ', to: 'ㅔ' },
    'ㅟ': { from: 'ㅜ', to: 'ㅣ' },
    'ㅢ': { from: 'ㅡ', to: 'ㅣ' }
  };

  /* 받침은 일곱 대표음으로 소리 남 */
  var JONG_REP = {
    'ㄱ':'k','ㄲ':'k','ㄳ':'k','ㄺ':'k','ㅋ':'k',
    'ㄴ':'n','ㄵ':'n','ㄶ':'n',
    'ㄷ':'t','ㅅ':'t','ㅆ':'t','ㅈ':'t','ㅊ':'t','ㅌ':'t','ㅎ':'t',
    'ㄹ':'l','ㄼ':'l','ㄽ':'l','ㄾ':'l','ㅀ':'l',
    'ㅁ':'m','ㄻ':'m',
    'ㅂ':'p','ㅄ':'p','ㄿ':'p','ㅍ':'p',
    'ㅇ':'ng'
  };

  var COMPAT_CONS = 'ㄱㄲㄳㄴㄵㄶㄷㄸㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅃㅄㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  var COMPAT_VOW = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';

  function decompose(ch) {
    if (!ch) return null;
    var c = ch.charCodeAt(0);
    if (c >= 0xAC00 && c <= 0xD7A3) {
      var idx = c - 0xAC00;
      return { type: 'syl', cho: CHO[(idx / 588) | 0], jung: JUNG[((idx % 588) / 28) | 0], jong: JONG[idx % 28] };
    }
    if (COMPAT_VOW.indexOf(ch) >= 0) return { type: 'vowel', jung: ch };
    if (COMPAT_CONS.indexOf(ch) >= 0) return { type: 'cons', cho: ch };
    return null;
  }

  function compose(cho, jung, jong) {
    var a = CHO.indexOf(cho), b = JUNG.indexOf(jung), c = JONG.indexOf(jong || '');
    if (a < 0 || b < 0 || c < 0) return '';
    return String.fromCharCode(0xAC00 + a * 588 + b * 28 + c);
  }

  /* 겹자음 단독 글자(ㄳ 같은)는 앞 자음으로 */
  function mainCons(ch) {
    var m = { 'ㄳ':'ㄱ','ㄵ':'ㄴ','ㄶ':'ㄴ','ㄺ':'ㄹ','ㄻ':'ㄹ','ㄼ':'ㄹ','ㄽ':'ㄹ','ㄾ':'ㄹ','ㄿ':'ㄹ','ㅀ':'ㄹ','ㅄ':'ㅂ' };
    return m[ch] || ch;
  }

  function consInfo(ch) {
    ch = mainCons(ch);
    var place = PLACE[ch] || 'none';
    return { ch: ch, place: place, manner: MANNER[ch] || 'none', inst: INST_OF_PLACE[place] };
  }

  /* 모음 → { pos, glidePos, bright } */
  function vowelInfo(v) {
    var d = VOWEL[v];
    if (!d) return { pos: 0 };
    if (d.base) {
      return { pos: VOWEL[d.base].pos, yStep: 1, bright: d.bright || 0 };
    }
    if (d.from) {
      return { pos: VOWEL[d.to].pos, glidePos: VOWEL[d.from].pos, bright: d.bright || 0 };
    }
    return { pos: d.pos, bright: d.bright || 0 };
  }

  JM.hangul = {
    CHO: CHO, JUNG: JUNG, JONG: JONG,
    PLACE: PLACE, MANNER: MANNER, INST_OF_PLACE: INST_OF_PLACE,
    VOWEL: VOWEL, JONG_REP: JONG_REP,
    decompose: decompose, compose: compose, consInfo: consInfo, vowelInfo: vowelInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
