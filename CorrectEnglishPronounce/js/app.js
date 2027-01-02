(function () {
  const { accents, locate } = Vowels;
  const R = 178; // 外側の面の中央
  const INNER = 104;
  const OUTER = 280;
  const $ = (id) => document.getElementById(id);
  const picked = (name) => document.querySelector(`[name=${name}]:checked`).value;
  const color = (v, alpha) => v.inner
    ? `color-mix(in srgb, var(--soft) ${Math.round(alpha * 100)}%, var(--bg))`
    : `color-mix(in srgb, oklch(var(--ringL) var(--ringC) ${v.hue}) ${Math.round(alpha * 100)}%, var(--bg))`;
  const px = (p) => [p.x * R, -p.y * R];

  function svg(tag, attrs, parent, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    if (text) el.textContent = text;
    parent.append(el);
    return el;
  }

  const polar = (r, deg) => {
    const t = (deg * Math.PI) / 180;
    return `${(Math.cos(t) * r).toFixed(2)} ${(-Math.sin(t) * r).toFixed(2)}`;
  };

  let faces = new Map();

  function drawRing() {
    $('faces').replaceChildren();
    $('names').replaceChildren();
    faces = new Map();
    for (const v of accents[picked('accent')]) {
      const top = v.inner === 'top';
      const d = v.inner
        ? `M${polar(INNER, 0)}A${INNER} ${INNER} 0 0 ${top ? 0 : 1} ${polar(INNER, 180)}Z`
        : `M${polar(INNER, v.from)}L${polar(OUTER, v.from)}A${OUTER} ${OUTER} 0 0 0 ${polar(OUTER, v.to)}L${polar(INNER, v.to)}A${INNER} ${INNER} 0 0 1 ${polar(INNER, v.from)}Z`;
      faces.set(v.ipa, { v, el: svg('path', { class: 'face', d }, $('faces')) });
      // 名前は、マークが通る面の中央を避けて外側に寄せる
      const [x, y] = v.inner ? [0, top ? -68 : 58] : [v.x * 232, -v.y * 232];
      svg('text', { class: 'sym ipa', x, y: y - 9 }, $('names'), v.ipa);
      svg('text', { class: 'word', x, y: y + 20 }, $('names'), v.word);
    }
    svg('text', { class: 'axis', x: 0, y: -297 }, $('names'), '口を閉じる');
    svg('text', { class: 'axis', x: 0, y: 298 }, $('names'), '口を開く');
    svg('text', { class: 'axis', transform: 'translate(-297 0) rotate(-90)' }, $('names'), '舌が前');
    svg('text', { class: 'axis', transform: 'translate(297 0) rotate(90)' }, $('names'), '舌が後ろ');
    light([]);
  }

  // 近い母音の面ほど濃くする
  function light(ranked) {
    for (const { v, el } of faces.values()) {
      const hit = ranked.find((r) => r.vowel === v);
      el.style.fill = color(v, 0.26 + 0.7 * (hit ? hit.weight : 0));
    }
  }

  function describe(ranked) {
    const [a, b] = ranked;
    if (a.weight >= 0.6 || b.weight < a.weight * 0.45) {
      return { big: a.vowel.ipa, note: `${a.vowel.word} の母音に近い音です。` };
    }
    const side = a.weight - b.weight < 0.12 ? 'ほぼ中間' : `間で、${a.vowel.word} 寄り`;
    return { big: `${a.vowel.ipa} – ${b.vowel.ipa}`, note: `${a.vowel.word} と ${b.vowel.word} の${side}の音です。` };
  }

  const smoother = Formant.createSmoother(5);
  const mark = $('mark');
  let dot = null;
  let trail = [];
  let source = null; // 再生中の音（マイクまたは音声ファイル）
  let lastFrame = 0;
  let lastVoice = 0;
  let lastSound = 0;
  let lastText = 0;

  function show(f, now) {
    const r = locate(f, picked('voice'), picked('accent'));
    // 約50ミリ秒で追いつく速さで、今の音の位置へ滑らせる
    const k = dot ? 1 - Math.exp(-Math.min(100, now - lastFrame) / 50) : 1;
    dot = dot || { x: r.x, y: r.y };
    dot = { x: dot.x + (r.x - dot.x) * k, y: dot.y + (r.y - dot.y) * k };
    const [x, y] = px(dot);
    mark.setAttribute('cx', x);
    mark.setAttribute('cy', y);
    mark.setAttribute('opacity', 1);
    light(r.ranked);

    trail.push([x, y]);
    if (trail.length > 30) trail.shift();
    $('trail').replaceChildren();
    trail.forEach(([cx, cy], i) => svg('circle', { cx, cy, r: 2 + (i / 30) * 5, opacity: (i / trail.length) * 0.4 }, $('trail')));

    if (now - lastText < 100) return;
    lastText = now;
    const t = describe(r.ranked);
    $('big').textContent = t.big;
    $('note').textContent = t.note;
    $('hz').textContent = `F1 ${Math.round(f[0])} Hz、F2 ${Math.round(f[1])} Hz`;
    $('bars').replaceChildren(...r.ranked.slice(0, 3).map(({ vowel, weight }) => {
      const li = document.createElement('li');
      const s = document.createElement('span');
      s.className = 'ipa';
      s.textContent = vowel.ipa;
      const w = document.createElement('span');
      const bar = document.createElement('i');
      bar.style.width = `${weight * 100}%`;
      bar.style.background = color(vowel, 1);
      w.append(bar);
      const n = document.createElement('b');
      n.textContent = `${Math.round(weight * 100)}%`;
      li.append(s, w, n);
      return li;
    }));
  }

  // 声が途切れたら、マークは最後の位置に薄く残す
  function rest() {
    smoother.reset();
    trail = [];
    $('trail').replaceChildren();
    if (dot) mark.setAttribute('opacity', 0.45);
  }

  function clear() {
    rest();
    dot = null;
    mark.setAttribute('opacity', 0);
    light([]);
    for (const id of ['big', 'hz', 'bars']) $(id).textContent = '';
  }

  function loop() {
    source.raf = requestAnimationFrame(loop);
    const now = performance.now();
    source.node.getFloatTimeDomainData(source.buf);
    const r = Formant.analyze(source.buf, source.ctx.sampleRate, picked('voice'));
    const db = 20 * Math.log10(r.level + 1e-9);
    $('level').style.width = `${Math.max(0, Math.min(100, ((db + 74) / 60) * 100))}%`;
    const open = source.gate(r, now);
    if (r.level >= Formant.MIN_LEVEL) lastSound = now;
    if (open && r.f) {
      show(smoother.push(r.f), now);
      lastVoice = now;
    } else if (now - lastVoice > 120) {
      rest();
      // 反応しない理由を伝える
      if (source.mic && now - lastVoice > 3000 && now - lastText > 1000) {
        lastText = now;
        $('note').textContent = now - lastSound > 2000
          ? 'マイクに音が届いていません。パソコンやスマホの入力マイクの設定を確認してください。'
          : '音は届いていますが、母音として読み取れていません。声を少し大きくするか、マイクに近づいてください。';
      }
    }
    lastFrame = now;
  }

  function newContext() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
    const node = ctx.createAnalyser();
    node.fftSize = 4096;
    return { ctx, node, buf: new Float32Array(4096), raf: 0, end() {} };
  }

  function run(s) {
    source = s;
    clear();
    lastVoice = lastSound = lastFrame = performance.now();
    $('go').textContent = s.mic ? 'マイクを停止' : '再生を停止';
    loop();
  }

  async function startMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      $('note').textContent = 'このページではマイクを使えません。https:// のURLか、パソコンのChromeで開いてください。';
      return;
    }
    const s = newContext();
    $('go').disabled = $('file').disabled = true;
    try {
      // 通話用の音声補正は母音の特徴を変えてしまうので切る
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      s.ctx.createMediaStreamSource(stream).connect(s.node);
      stream.getAudioTracks()[0].onended = stop;
      s.mic = true;
      s.gate = Formant.createGate();
      s.end = () => stream.getTracks().forEach((t) => t.stop());
      run(s);
      $('note').textContent = '声を出してください。';
    } catch (e) {
      s.ctx.close();
      $('note').textContent = e.name === 'NotAllowedError'
        ? 'マイクが許可されていません。ブラウザの設定でこのページのマイクを許可してから、もう一度開始してください。'
        : e.name === 'NotFoundError'
          ? 'マイクが見つかりません。接続を確認してください。'
          : `マイクを開始できません（${e.name}）。ほかのアプリがマイクを使っていないか確認してください。`;
    }
    $('go').disabled = $('file').disabled = false;
  }

  // 公開されているお手本の録音などを再生し、マイクと同じ方法で判定する
  async function startFile(file) {
    stop();
    const s = newContext();
    $('go').disabled = $('file').disabled = true;
    try {
      const audio = await s.ctx.decodeAudioData(await file.arrayBuffer());
      const player = s.ctx.createBufferSource();
      player.buffer = audio;
      player.connect(s.node);
      player.connect(s.ctx.destination);
      s.gate = () => true;
      s.end = () => {
        player.onended = null;
        player.stop();
      };
      player.onended = stop;
      player.start();
      run(s);
      $('note').textContent = `${file.name} を再生しています。`;
    } catch {
      s.ctx.close();
      $('note').textContent = `${file.name} を読み込めません。mp3、m4a、wav のファイルを選んでください。`;
    }
    $('go').disabled = $('file').disabled = false;
  }

  function stop() {
    if (!source) return;
    cancelAnimationFrame(source.raf);
    source.end();
    source.ctx.close();
    source = null;
    rest();
    $('level').style.width = 0;
    $('go').textContent = 'マイクを開始';
  }

  // 選択を端末に覚えておく
  for (const name of ['accent', 'voice']) {
    document.querySelectorAll(`[name=${name}]`).forEach((el) => {
      try {
        if (localStorage.getItem(name) === el.value) el.checked = true;
      } catch {}
      el.addEventListener('change', () => {
        try {
          localStorage.setItem(name, el.value);
        } catch {}
        refresh();
      });
    });
  }

  function refresh() {
    clear();
    drawRing();
    $('guess').hidden = !(picked('accent') === 'uk' && picked('voice') === 'child');
  }

  refresh();
  $('go').addEventListener('click', () => (source ? stop() : startMic()));
  $('file').addEventListener('change', (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) startFile(file);
  });
  document.addEventListener('visibilitychange', () => document.hidden && stop());
})();
