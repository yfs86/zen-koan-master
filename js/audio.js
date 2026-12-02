/**
 * 禪堂 Web Audio API 高擬真清音與持續靜心伴音引擎（零外部音檔依賴）
 * 支援三種持續靜心背景聲場：
 * - guqin：山寺古琴・空靈五聲
 * - rain：禪院聽雨・遠磬
 * - wind：松風清磬・木魚
 */
window.ZenAudio = (function () {
  const MUTE_KEY = "zen_koan_muted";
  const AMBIENT_KEY = "zen_koan_ambient";
  const TRACK_KEY = "zen_koan_ambient_track";
  const VOL_KEY = "zen_koan_ambient_vol";

  const VALID_TRACKS = ["guqin", "rain", "wind"];

  let ctx = null;
  let muted = localStorage.getItem(MUTE_KEY) === "true";
  // 預設開啟靜心伴音（除非使用者明確關閉過）
  let ambientOn = localStorage.getItem(AMBIENT_KEY) !== "false";
  let ambientTrack = localStorage.getItem(TRACK_KEY);
  if (!VALID_TRACKS.includes(ambientTrack)) {
    ambientTrack = "guqin";
  }

  let ambientVolume = parseFloat(localStorage.getItem(VOL_KEY));
  if (Number.isNaN(ambientVolume) || ambientVolume < 0 || ambientVolume > 1) {
    ambientVolume = 0.65;
  }

  // 持續聲場節點追蹤
  let ambientMasterGain = null;
  let activeNodes = [];
  let activeTimers = [];
  let isAmbientRunning = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function createNoiseBuffer(audioCtx, duration, warm = false) {
    const bufferSize = Math.floor(audioCtx.sampleRate * duration);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      if (warm) {
        // 近似粉紅／棕噪音，聽感溫潤不刺耳
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + white * 0.5362) * 0.045;
      } else {
        data[i] = white;
      }
    }
    return buffer;
  }

  /**
   * 清脆引磬：銅磬槌擊瞬態 + 多重泛音 + 細微拍頻餘韻
   */
  function playBell(volumeScale = 1.0, destNode = null) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const out = destNode || c.destination;

    const strikeNoise = c.createBufferSource();
    strikeNoise.buffer = createNoiseBuffer(c, 0.03);
    const hp = c.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.setValueAtTime(3400, now);
    hp.Q.setValueAtTime(3.5, now);

    const nGain = c.createGain();
    nGain.gain.setValueAtTime(0.22 * volumeScale, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    strikeNoise.connect(hp);
    hp.connect(nGain);
    nGain.connect(out);
    strikeNoise.start(now);

    const partials = [
      { freq: 880, gain: 0.18, decay: 3.4 },
      { freq: 881.8, gain: 0.10, decay: 3.3 },
      { freq: 1764, gain: 0.09, decay: 2.3 },
      { freq: 2432, gain: 0.05, decay: 1.5 },
      { freq: 3528, gain: 0.025, decay: 0.9 }
    ];

    partials.forEach((p) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(p.freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(p.gain * volumeScale, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + p.decay + 0.06);
    });
  }

  /**
   * 清圓木魚：空腔木質共振 + 木槌輕叩瞬態
   */
  function playWoodblock(volumeScale = 1.0, destNode = null) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const out = destNode || c.destination;

    const click = c.createBufferSource();
    click.buffer = createNoiseBuffer(c, 0.025);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1950, now);
    bp.Q.setValueAtTime(4.0, now);

    const cGain = c.createGain();
    cGain.gain.setValueAtTime(0.26 * volumeScale, now);
    cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    click.connect(bp);
    bp.connect(cGain);
    cGain.connect(out);
    click.start(now);

    const body1 = c.createOscillator();
    const g1 = c.createGain();
    body1.type = "sine";
    body1.frequency.setValueAtTime(560, now);
    body1.frequency.exponentialRampToValueAtTime(445, now + 0.065);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.exponentialRampToValueAtTime(0.30 * volumeScale, now + 0.004);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.145);
    body1.connect(g1);
    g1.connect(out);
    body1.start(now);
    body1.stop(now + 0.16);

    const body2 = c.createOscillator();
    const g2 = c.createGain();
    body2.type = "triangle";
    body2.frequency.setValueAtTime(980, now);
    body2.frequency.exponentialRampToValueAtTime(810, now + 0.045);
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.exponentialRampToValueAtTime(0.13 * volumeScale, now + 0.003);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    body2.connect(g2);
    g2.connect(out);
    body2.start(now);
    body2.stop(now + 0.1);
  }

  /** 香板警醒 */
  function playStrike() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    const noise = c.createBufferSource();
    noise.buffer = createNoiseBuffer(c, 0.18);
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1550, now);
    filter.Q.setValueAtTime(1.5, now);

    const nGain = c.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(c.destination);
    noise.start(now);

    const thud = c.createOscillator();
    const tGain = c.createGain();
    thud.type = "sine";
    thud.frequency.setValueAtTime(195, now);
    thud.frequency.exponentialRampToValueAtTime(72, now + 0.12);
    tGain.gain.setValueAtTime(0.32, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    thud.connect(tGain);
    tGain.connect(c.destination);
    thud.start(now);
    thud.stop(now + 0.17);
  }

  /** 斟茶水聲 */
  function playTea() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    const noise = c.createBufferSource();
    noise.buffer = createNoiseBuffer(c, 0.6);
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1050, now);
    bp.frequency.linearRampToValueAtTime(1900, now + 0.5);
    bp.Q.setValueAtTime(3.6, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.13, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(c.destination);
    noise.start(now);
  }

  /** 單音古琴撥弦合成（宮商角徵羽五聲） */
  function playGuqinPluck(c, dest, freq, volume = 0.085) {
    const now = c.currentTime;

    const osc1 = c.createOscillator();
    const osc2 = c.createOscillator();
    const lp = c.createBiquadFilter();
    const g = c.createGain();

    osc1.type = "triangle";
    osc2.type = "sine";
    // 微小滑音模擬指腹按弦韻味
    osc1.frequency.setValueAtTime(freq * 0.992, now);
    osc1.frequency.exponentialRampToValueAtTime(freq, now + 0.08);
    osc2.frequency.setValueAtTime(freq * 2, now);

    lp.type = "lowpass";
    lp.frequency.setValueAtTime(freq * 4.5, now);
    lp.frequency.exponentialRampToValueAtTime(freq * 1.3, now + 2.4);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(volume, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);

    const g2 = c.createGain();
    g2.gain.setValueAtTime(0.28, now);

    osc1.connect(lp);
    osc2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(dest);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 4.0);
    osc2.stop(now + 4.0);
  }

  function stopAmbientLoop() {
    activeTimers.forEach((id) => clearTimeout(id));
    activeTimers = [];
    activeNodes.forEach((node) => {
      try {
        if (typeof node.stop === "function") node.stop();
        node.disconnect();
      } catch (_) {}
    });
    activeNodes = [];
    if (ambientMasterGain) {
      try {
        ambientMasterGain.disconnect();
      } catch (_) {}
      ambientMasterGain = null;
    }
    isAmbientRunning = false;
  }

  function startAmbientLoop() {
    stopAmbientLoop();
    if (muted || !ambientOn) return;
    const c = ensureContext();
    if (!c) return;

    const now = c.currentTime;
    ambientMasterGain = c.createGain();
    ambientMasterGain.gain.setValueAtTime(0.0001, now);
    ambientMasterGain.gain.linearRampToValueAtTime(ambientVolume, now + 1.6);
    ambientMasterGain.connect(c.destination);
    isAmbientRunning = true;

    if (ambientTrack === "guqin") {
      // 1. 溫潤底層共鳴鋪墊（D3 + A3 極輕音缽和弦）
      [146.83, 220.0].forEach((freq, idx) => {
        const osc = c.createOscillator();
        const padGain = c.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now);
        padGain.gain.setValueAtTime(idx === 0 ? 0.032 : 0.018, now);
        osc.connect(padGain);
        padGain.connect(ambientMasterGain);
        osc.start(now);
        activeNodes.push(osc, padGain);
      });

      // 2. D 宮五聲音階漫彈
      const pentatonic = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25];
      let lastIdx = 2;
      const scheduleNote = () => {
        if (!isAmbientRunning || muted || !ambientOn) return;
        const step = Math.floor(Math.random() * 3) - 1;
        lastIdx = Math.max(0, Math.min(pentatonic.length - 1, lastIdx + step));
        if (Math.random() < 0.35) {
          lastIdx = Math.floor(Math.random() * pentatonic.length);
        }
        playGuqinPluck(c, ambientMasterGain, pentatonic[lastIdx], 0.075 + Math.random() * 0.025);
        const nextMs = 3000 + Math.random() * 3600;
        activeTimers.push(setTimeout(scheduleNote, nextMs));
      };
      activeTimers.push(setTimeout(scheduleNote, 350));

      // 3. 偶爾遠處銅磬輕響
      const scheduleBell = () => {
        if (!isAmbientRunning || muted || !ambientOn) return;
        playBell(0.28, ambientMasterGain);
        activeTimers.push(setTimeout(scheduleBell, 24000 + Math.random() * 12000));
      };
      activeTimers.push(setTimeout(scheduleBell, 9000));
    } else if (ambientTrack === "rain") {
      // 禪院細雨聲場：兩層溫潤濾波噪音 + LFO 細微波動
      const rainBuf = createNoiseBuffer(c, 5.0, true);
      const rainSrc = c.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;

      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(950, now);
      bp.Q.setValueAtTime(0.55, now);

      const rainGain = c.createGain();
      rainGain.gain.setValueAtTime(0.28, now);

      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      lfo.frequency.setValueAtTime(0.11, now);
      lfoGain.gain.setValueAtTime(0.06, now);
      lfo.connect(lfoGain);
      lfoGain.connect(rainGain.gain);

      rainSrc.connect(bp);
      bp.connect(rainGain);
      rainGain.connect(ambientMasterGain);
      rainSrc.start(now);
      lfo.start(now);
      activeNodes.push(rainSrc, bp, rainGain, lfo, lfoGain);

      // 偶爾遠磬入雨聲
      const scheduleBell = () => {
        if (!isAmbientRunning || muted || !ambientOn) return;
        playBell(0.32, ambientMasterGain);
        activeTimers.push(setTimeout(scheduleBell, 20000 + Math.random() * 12000));
      };
      activeTimers.push(setTimeout(scheduleBell, 1800));
    } else {
      // wind：松風清磬與極緩木魚
      const windBuf = createNoiseBuffer(c, 5.0, true);
      const windSrc = c.createBufferSource();
      windSrc.buffer = windBuf;
      windSrc.loop = true;

      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(420, now);

      const windGain = c.createGain();
      windGain.gain.setValueAtTime(0.22, now);

      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      lfo.frequency.setValueAtTime(0.08, now);
      lfoGain.gain.setValueAtTime(140, now);
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);

      windSrc.connect(lp);
      lp.connect(windGain);
      windGain.connect(ambientMasterGain);
      windSrc.start(now);
      lfo.start(now);
      activeNodes.push(windSrc, lp, windGain, lfo, lfoGain);

      const scheduleBell = () => {
        if (!isAmbientRunning || muted || !ambientOn) return;
        playBell(0.35, ambientMasterGain);
        activeTimers.push(setTimeout(scheduleBell, 18000 + Math.random() * 10000));
      };
      activeTimers.push(setTimeout(scheduleBell, 1200));

      const scheduleSoftWood = () => {
        if (!isAmbientRunning || muted || !ambientOn) return;
        playWoodblock(0.22, ambientMasterGain);
        activeTimers.push(setTimeout(scheduleSoftWood, 7500 + Math.random() * 5500));
      };
      activeTimers.push(setTimeout(scheduleSoftWood, 4800));
    }
  }

  function playByMood(mood) {
    switch (mood) {
      case "strike":
        playStrike();
        break;
      case "tea":
        playTea();
        break;
      case "sharp":
        playWoodblock(0.92);
        break;
      case "calm":
      case "smile":
        playBell(0.62);
        break;
      case "finger":
      default:
        playWoodblock(0.78);
        break;
    }
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    muted = !muted;
    localStorage.setItem(MUTE_KEY, String(muted));
    if (muted) {
      stopAmbientLoop();
    } else {
      playBell(0.7);
      if (ambientOn) {
        startAmbientLoop();
      }
    }
    return muted;
  }

  function isAmbientOn() {
    return ambientOn;
  }

  function toggleAmbient() {
    ambientOn = !ambientOn;
    localStorage.setItem(AMBIENT_KEY, String(ambientOn));
    if (ambientOn) {
      if (muted) {
        muted = false;
        localStorage.setItem(MUTE_KEY, "false");
      }
      startAmbientLoop();
    } else {
      stopAmbientLoop();
    }
    return ambientOn;
  }

  function getAmbientTrack() {
    return ambientTrack;
  }

  function setAmbientTrack(trackId) {
    if (!VALID_TRACKS.includes(trackId)) return ambientTrack;
    ambientTrack = trackId;
    localStorage.setItem(TRACK_KEY, ambientTrack);
    if (!muted && ambientOn) {
      startAmbientLoop();
    }
    return ambientTrack;
  }

  function getAmbientVolume() {
    return ambientVolume;
  }

  function setAmbientVolume(val) {
    const num = Math.max(0, Math.min(1, Number(val)));
    ambientVolume = num;
    localStorage.setItem(VOL_KEY, String(num));
    if (ambientMasterGain && ctx) {
      ambientMasterGain.gain.setTargetAtTime(num, ctx.currentTime, 0.08);
    }
    return ambientVolume;
  }

  /** 使用者首次互動時解鎖瀏覽器音訊並啟動持續靜心伴音 */
  function unlockAndStart() {
    if (muted) return false;
    const c = ensureContext();
    if (!c) return false;
    if (ambientOn && !isAmbientRunning) {
      startAmbientLoop();
      return true;
    }
    return false;
  }

  return {
    playBell,
    playWoodblock,
    playStrike,
    playTea,
    playByMood,
    isMuted,
    toggleMute,
    isAmbientOn,
    toggleAmbient,
    getAmbientTrack,
    setAmbientTrack,
    getAmbientVolume,
    setAmbientVolume,
    unlockAndStart
  };
})();
