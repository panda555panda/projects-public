const test = require('node:test');
const assert = require('node:assert');
const { analyze, createGate, createSmoother } = require('../js/formant.js');
const { accents, locate } = require('../js/vowels.js');
const list = accents.us;

// 声帯の音（パルス列）を共鳴器に通して母音を合成する。
function synth(formants, pitch, rate = 48000, sec = 0.5) {
  const n = Math.round(rate * sec);
  let x = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += pitch / rate;
    if (phase >= 1) {
      phase -= 1;
      x[i] = 1;
    }
  }
  // 声帯音源の傾き（-12dB/oct）と口からの放射（+6dB/oct）
  const p = Math.exp((-2 * Math.PI * 100) / rate);
  let s1 = 0;
  let s2 = 0;
  let prev = 0;
  x = x.map((v) => {
    s1 = v + p * s1;
    s2 = s1 + p * s2;
    const y = s2 - prev;
    prev = s2;
    return y;
  });
  const f3 = formants[2];
  [...formants, f3 * 1.35, f3 * 1.75].forEach((f, k) => {
    const r = Math.exp((-Math.PI * [60, 90, 130, 200, 250][k]) / rate);
    const b = 2 * r * Math.cos((2 * Math.PI * f) / rate);
    let y1 = 0;
    let y2 = 0;
    x = x.map((v) => {
      const y = (1 - b + r * r) * v + b * y1 - r * r * y2;
      y2 = y1;
      y1 = y;
      return y;
    });
  });
  const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return Float32Array.from(x, (v) => (v / peak) * 0.4);
}

function measure(signal, rate, voice) {
  const smooth = createSmoother(5);
  let f = null;
  for (let end = Math.round(rate * 0.2); end <= signal.length; end += Math.round(rate / 60)) {
    const r = analyze(signal.subarray(Math.max(0, end - 4096), end), rate, voice);
    if (r.f) f = smooth.push(r.f);
  }
  return f;
}

for (const accent of ['us', 'uk']) {
  for (const [voice, pitch] of [['low', 120], ['high', 210], ['child', 250]]) {
    for (const v of accents[accent]) {
      test(`${accent} ${voice}: ${v.ipa} (${v.word}) を正しく判定する`, () => {
        const f = measure(synth(v[voice], pitch), 48000, voice);
        assert.ok(f, '母音として検出されない');
        assert.equal(locate(f, voice, accent).ranked[0].vowel.ipa, v.ipa, `F=${f.map(Math.round)}`);
      });
    }
  }
}

test('ɪ と ɛ の中間の音は、その2つの間に来る', () => {
  const [a, b] = ['ɪ', 'ɛ'].map((s) => list.find((v) => v.ipa === s));
  const mid = a.low.map((x, k) => Math.sqrt(x * b.low[k]));
  const r = locate(mid, 'low');
  assert.deepEqual(r.ranked.slice(0, 2).map((e) => e.vowel.ipa).sort(), ['ɛ', 'ɪ'].sort());
  assert.ok(Math.abs(r.ranked[0].weight - r.ranked[1].weight) < 0.1);
  assert.ok(r.y < a.y && r.y > b.y);
});

test('44.1kHzのマイクでも判定できる', () => {
  const v = list[0];
  assert.equal(locate(measure(synth(v.low, 120, 44100), 44100, 'low'), 'low').ranked[0].vowel.ipa, 'i');
});

function noise(level) {
  let seed = 1;
  return Float32Array.from({ length: 4096 }, () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647 - 0.5) * level;
  });
}

test('無音と雑音は母音とみなさない', () => {
  assert.equal(analyze(new Float32Array(4096), 48000, 'low').f, null);
  assert.equal(analyze(noise(0.4), 48000, 'low').f, null);
});

test('感度の低いマイクの小さな声でも判定できる', () => {
  for (const v of list) {
    const quiet = synth(v.low, 120).map((x) => x * 0.02);
    assert.equal(locate(measure(quiet, 48000, 'low'), 'low').ranked[0].vowel.ipa, v.ipa);
  }
});

test('0.1秒の短い母音でも、最初の1回の測定から位置が出る', () => {
  const v = list[0];
  const x = new Float32Array(4096);
  x.set(synth(v.low, 120, 48000, 0.1).subarray(0, 4096));
  const r = analyze(x, 48000, 'low');
  assert.ok(r.f);
  assert.equal(locate(createSmoother(5).push(r.f), 'low').ranked[0].vowel.ipa, 'i');
});

test('周囲の雑音は通さず、それより大きい声だけを通す', () => {
  const gate = createGate();
  const voice = [500, 1500, 2500];
  let t = 0;
  for (; t < 5000; t += 16) gate({ level: 0.001, f: null }, t);
  assert.equal(gate({ level: 0.001, f: null }, t), false);
  // 5秒伸ばし続けても途切れない
  for (const end = t + 5000; t < end; t += 16) assert.equal(gate({ level: 0.005, f: voice }, t), true);
});

test('完全な無音の直後でも、声を雑音とみなさない', () => {
  const gate = createGate();
  let t = 0;
  for (; t < 1000; t += 16) assert.equal(gate({ level: 0, f: null }, t), false);
  for (; t < 6000; t += 16) assert.equal(gate({ level: 0.004, f: [500, 1500, 2500] }, t), true);
});

test('リングの面は、すき間なく1周する', () => {
  for (const vowels of Object.values(accents)) {
    const outer = vowels.filter((v) => !v.inner);
    outer.forEach((v, i) => i && assert.equal(v.from, outer[i - 1].to));
    assert.equal(outer.at(-1).to - outer[0].from, 360);
    assert.equal(vowels.length - outer.length, 2);
  }
});
