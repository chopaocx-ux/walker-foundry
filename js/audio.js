(function (root) {
  let ctx = null;
  let muted = false;

  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function beep(freq, dur, type, gain, slide) {
    if (muted) return;
    const c = ac();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || "square";
    o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), c.currentTime + dur);
    g.gain.value = gain == null ? 0.04 : gain;
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur);
  }

  function noise(dur, gain) {
    if (muted) return;
    const c = ac();
    const n = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = n;
    const g = c.createGain();
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 900;
    g.gain.value = gain == null ? 0.05 : gain;
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    src.connect(f);
    f.connect(g);
    g.connect(c.destination);
    src.start();
  }

  root.WF = root.WF || {};
  root.WF.sfx = {
    ui() { beep(520, 0.06, "square", 0.03); },
    shot() { beep(180, 0.05, "sawtooth", 0.03, 80); },
    boom() { noise(0.22, 0.08); beep(70, 0.2, "sine", 0.05, 40); },
    hit() { beep(140, 0.04, "triangle", 0.03); },
    ok() { beep(440, 0.08, "square", 0.035); beep(660, 0.1, "square", 0.03); },
    bad() { beep(160, 0.16, "sawtooth", 0.04, 70); },
    step() { noise(0.03, 0.015); },
  };
})(window);
