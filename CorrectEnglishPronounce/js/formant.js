// 音声の短い断片から、声の共鳴周波数（フォルマント F1〜F3）を推定する。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Formant = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // 声の高さごとの分析帯域。声道が短い人ほど共鳴が高いので、広く取る。
  const RATE = { low: 10000, high: 11000, child: 13500 };
  const WINDOW_SEC = 0.035;
  // これより小さい音は、マイクに何も届いていないとみなす。
  const MIN_LEVEL = 0.0002;

  // 窓付きsincで標本化周波数を下げる。末尾（最新の音）を基準に length 個を返す。
  function resample(x, from, to, length) {
    const step = from / to;
    const cut = Math.min(1, to / from) * 0.94;
    const half = Math.ceil(10 / cut);
    const out = new Float64Array(length);
    const start = x.length - 1 - half - (length - 1) * step;
    for (let i = 0; i < length; i++) {
      const c = start + i * step;
      const a = Math.max(0, Math.ceil(c - half));
      const b = Math.min(x.length - 1, Math.floor(c + half));
      let s = 0;
      for (let j = a; j <= b; j++) {
        const t = j - c;
        const p = Math.PI * cut * t;
        const sinc = Math.abs(p) < 1e-9 ? 1 : Math.sin(p) / p;
        s += x[j] * cut * sinc * (0.5 + 0.5 * Math.cos((Math.PI * t) / half));
      }
      out[i] = s;
    }
    return out;
  }

  function rms(x) {
    let s = 0;
    for (let i = 0; i < x.length; i++) s += x[i] * x[i];
    return Math.sqrt(s / x.length);
  }

  // 自己相関で周期性を調べる。母音は周期的、息や雑音はそうでない。
  function periodicity(x, rate) {
    const lo = Math.floor(rate / 420);
    const hi = Math.min(Math.ceil(rate / 70), Math.floor(x.length * 0.6));
    let best = 0;
    let lag = 0;
    for (let k = lo; k <= hi; k++) {
      let xy = 0;
      let xx = 0;
      let yy = 0;
      for (let i = 0; i + k < x.length; i++) {
        xy += x[i] * x[i + k];
        xx += x[i] * x[i];
        yy += x[i + k] * x[i + k];
      }
      const r = xy / Math.sqrt(xx * yy + 1e-20);
      if (r > best) {
        best = r;
        lag = k;
      }
    }
    return { strength: best, pitch: lag ? rate / lag : 0 };
  }

  // Burg法による線形予測係数。[1, a1, a2, ...] を返す。
  function burg(x, order) {
    const n = x.length;
    let f = Float64Array.from(x);
    let b = Float64Array.from(x);
    let a = [1];
    for (let m = 1; m <= order; m++) {
      let num = 0;
      let den = 0;
      for (let i = m; i < n; i++) {
        num += f[i] * b[i - 1];
        den += f[i] * f[i] + b[i - 1] * b[i - 1];
      }
      const k = den > 0 ? (-2 * num) / den : 0;
      const nf = new Float64Array(n);
      const nb = new Float64Array(n);
      for (let i = m; i < n; i++) {
        nf[i] = f[i] + k * b[i - 1];
        nb[i] = b[i - 1] + k * f[i];
      }
      f = nf;
      b = nb;
      const next = new Array(m + 1).fill(0);
      for (let i = 0; i <= m; i++) next[i] = (a[i] || 0) + k * (a[m - i] || 0);
      a = next;
    }
    return a;
  }

  // 多項式の全ての根（Durand–Kerner法）。
  function roots(a) {
    const n = a.length - 1;
    const re = [];
    const im = [];
    for (let i = 0; i < n; i++) {
      const t = (2 * Math.PI * i) / n + 0.4;
      re.push(0.9 * Math.cos(t));
      im.push(0.9 * Math.sin(t));
    }
    for (let it = 0; it < 80; it++) {
      let move = 0;
      for (let i = 0; i < n; i++) {
        let pr = 1;
        let pi = 0;
        for (let k = 1; k <= n; k++) {
          const t = pr * re[i] - pi * im[i] + a[k];
          pi = pr * im[i] + pi * re[i];
          pr = t;
        }
        let qr = 1;
        let qi = 0;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const dr = re[i] - re[j];
          const di = im[i] - im[j];
          const t = qr * dr - qi * di;
          qi = qr * di + qi * dr;
          qr = t;
        }
        const m = qr * qr + qi * qi || 1e-30;
        const sr = (pr * qr + pi * qi) / m;
        const si = (pi * qr - pr * qi) / m;
        re[i] -= sr;
        im[i] -= si;
        move = Math.max(move, Math.abs(sr) + Math.abs(si));
      }
      if (move < 1e-9) break;
    }
    return re.map((r, i) => [r, im[i]]);
  }

  // samples: 直近の音（50ms以上）。level は音の大きさ。
  // f は共鳴周波数で、母音らしくなければ null。
  function analyze(samples, sampleRate, voice) {
    const rate = Math.min(RATE[voice], sampleRate);
    const x = resample(samples, sampleRate, rate, Math.round(rate * WINDOW_SEC));
    const level = rms(x);
    if (level < MIN_LEVEL) return { level, f: null };
    const { strength, pitch } = periodicity(x, rate);
    if (strength < 0.45) return { level, f: null };

    const n = x.length;
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const pre = x[i] - (i ? 0.97 * x[i - 1] : 0);
      w[i] = pre * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1)));
    }
    const order = rate < 9000 ? 8 : 10;
    const peaks = roots(burg(w, order))
      .filter(([, im]) => im > 0)
      .map(([re, im]) => ({
        freq: (Math.atan2(im, re) * rate) / (2 * Math.PI),
        width: (-Math.log(Math.hypot(re, im)) * rate) / Math.PI,
      }))
      .filter((p) => p.freq > 150 && p.freq < rate / 2 - 100 && p.width < 900)
      .sort((p, q) => p.freq - q.freq);
    // F1が1400Hzを超える母音はない。子音や測り間違いなので捨てる。
    if (peaks.length < 2 || peaks[0].freq > 1400) return { level, f: null };
    return { f: [peaks[0].freq, peaks[1].freq, peaks[2] ? peaks[2].freq : 0], pitch, level };
  }

  // 周囲の雑音より十分大きい音だけを通す。マイクの感度は機種で大きく違うので、
  // 固定の音量ではなく、そのとき一番静かだった音との比で決める。
  function createGate() {
    let floor = MIN_LEVEL;
    let last = null;
    return ({ level, f }, now) => {
      // 静かになればすぐ下げる。上げる速さは、雑音なら1秒で2倍、
      // 声らしい音なら10秒で2倍（伸ばした母音を雑音とみなさないため）。
      const up = last === null ? 1 : 2 ** ((now - last) / (f ? 10000 : 1000));
      floor = Math.max(MIN_LEVEL, Math.min(level, floor * up));
      last = now;
      return level > floor * 2.5;
    };
  }

  // 直近の数回分の中央値を取り、瞬間的な測り間違いを捨てる。1回目から値を返す。
  function createSmoother(size) {
    const history = [];
    const median = (v) => {
      const s = v.filter(Boolean).sort((a, b) => a - b);
      return s.length ? s[s.length >> 1] : 0;
    };
    return {
      push(f) {
        history.push(f);
        if (history.length > size) history.shift();
        return [0, 1, 2].map((k) => median(history.map((h) => h[k])));
      },
      reset() {
        history.length = 0;
      },
    };
  }

  return { analyze, createGate, createSmoother, MIN_LEVEL };
});
