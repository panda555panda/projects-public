// 英語の母音の基準値（F1, F2, F3 / Hz）。
// us: Peterson & Barney (1952) の76人分の実測値を、話者グループごとに平均したもの。
// uk: Deterding (1997) 表2。BBCの話し手、男女5人ずつの平均。子どもの実測値はないので、
//     女性の値にアメリカ英語の「子ども÷女性」の比を掛けた推定値を使う。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Vowels = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const us = [
    { ipa: 'i', word: 'beat', hue: 262, low: [267, 2294, 2937], high: [310, 2783, 3312], child: [360, 3178, 3763] },
    { ipa: 'ɪ', word: 'bit', hue: 217, low: [392, 1993, 2569], high: [441, 2474, 3063], child: [534, 2744, 3604] },
    { ipa: 'ɛ', word: 'bet', hue: 172, low: [526, 1854, 2481], high: [608, 2334, 2999], child: [700, 2616, 3564] },
    { ipa: 'æ', word: 'bat', hue: 127, low: [664, 1727, 2420], high: [863, 2049, 2832], child: [1017, 2334, 3366] },
    { ipa: 'ɑ', word: 'hot', hue: 82, low: [718, 1091, 2442], high: [864, 1229, 2783], child: [1030, 1383, 3188] },
    { ipa: 'ɔ', word: 'bought', hue: 45, low: [568, 836, 2403], high: [587, 915, 2736], child: [694, 1064, 3263] },
    { ipa: 'ʊ', word: 'book', hue: 12, low: [437, 1023, 2245], high: [469, 1162, 2685], child: [560, 1402, 3332] },
    { ipa: 'u', word: 'boot', hue: 322, low: [307, 876, 2239], high: [378, 961, 2666], child: [432, 1193, 3250] },
    { ipa: 'ɝ', word: 'bird', inner: 'top', low: [489, 1360, 1709], high: [503, 1641, 1977], child: [569, 1806, 2194] },
    { ipa: 'ʌ', word: 'but', inner: 'bottom', low: [631, 1192, 2377], high: [758, 1409, 2768], child: [855, 1592, 3328] },
  ];

  // like は、子どもの推定に使うアメリカ英語の母音。
  const uk = [
    { ipa: 'iː', word: 'beat', like: 'i', hue: 262, low: [280, 2249, 2765], high: [303, 2654, 3203] },
    { ipa: 'ɪ', word: 'bit', like: 'ɪ', hue: 217, low: [367, 1757, 2556], high: [384, 2174, 2962] },
    { ipa: 'e', word: 'bet', like: 'ɛ', hue: 172, low: [494, 1650, 2547], high: [719, 2063, 2997] },
    { ipa: 'æ', word: 'bat', like: 'æ', hue: 127, low: [690, 1550, 2463], high: [1018, 1799, 2869] },
    { ipa: 'ɑː', word: 'bath', like: 'ɑ', hue: 88, low: [646, 1155, 2490], high: [910, 1316, 2841] },
    { ipa: 'ɒ', word: 'hot', like: 'ɑ', hue: 62, low: [558, 1047, 2481], high: [751, 1215, 2790] },
    { ipa: 'ɔː', word: 'bought', like: 'ɔ', hue: 36, low: [415, 828, 2619], high: [389, 888, 2796] },
    { ipa: 'ʊ', word: 'book', like: 'ʊ', hue: 8, low: [379, 1173, 2445], high: [410, 1340, 2697] },
    { ipa: 'uː', word: 'boot', like: 'u', hue: 322, low: [316, 1191, 2408], high: [328, 1437, 2674] },
    { ipa: 'ɜː', word: 'bird', like: 'ɝ', inner: 'top', low: [478, 1436, 2488], high: [606, 1695, 2839] },
    { ipa: 'ʌ', word: 'but', like: 'ʌ', inner: 'bottom', low: [644, 1259, 2551], high: [914, 1459, 2831] },
  ];
  for (const v of uk) {
    const ref = us.find((u) => u.ipa === v.like);
    v.child = v.high.map((hz, k) => Math.round((hz * ref.child[k]) / ref.high[k]));
  }

  // x, y はリング上の位置（中心が0、外側の面の中央が半径1、yは上が正）。
  // 上ほど口が閉じ、下ほど開く。左ほど舌が前、右ほど後ろ。from〜to は面の角度（度）。
  for (const list of [us, uk]) {
    const outer = list.filter((v) => !v.inner);
    const step = 360 / outer.length;
    outer.forEach((v, i) => {
      v.from = 90 + step * i;
      v.to = v.from + step;
      const r = ((v.from + step / 2) * Math.PI) / 180;
      v.x = Math.cos(r);
      v.y = Math.sin(r);
    });
    for (const v of list.filter((e) => e.inner)) {
      v.x = 0;
      v.y = v.inner === 'top' ? 0.24 : -0.24;
    }
  }
  const accents = { us, uk };

  // 同じ母音でも人によってばらつく幅（対数Hzの標準偏差の目安）。
  const SPREAD = [0.12, 0.1, 0.16];

  // 測った共鳴周波数が各母音にどれだけ近いかを、合計1の重みで返す。
  // 位置は重みの平均なので、2つの母音の中間の音は2点の間に来る。
  function locate(f, voice, accent = 'us') {
    const list = accents[accent];
    const d = list.map((v) => {
      let s = 0;
      for (let k = 0; k < 3; k++) {
        if (!f[k]) continue;
        const z = Math.log(f[k] / v[voice][k]) / SPREAD[k];
        s += z * z;
      }
      return Math.sqrt(s);
    });
    // 近い3つの母音だけで混ぜる。4番目との差を使うので、候補が入れ替わっても位置は飛ばない。
    const fourth = [...d].sort((a, b) => a - b)[3];
    const raw = d.map((x) => (Math.max(0, fourth - x) / (x + 0.05)) ** 2);
    const sum = raw.reduce((a, b) => a + b, 0);
    const weights = raw.map((w) => w / sum);
    let x = 0;
    let y = 0;
    weights.forEach((w, i) => {
      x += w * list[i].x;
      y += w * list[i].y;
    });
    const ranked = list
      .map((v, i) => ({ vowel: v, weight: weights[i] }))
      .sort((a, b) => b.weight - a.weight);
    return { x, y, ranked, distance: Math.min(...d) };
  }

  return { accents, locate };
});
