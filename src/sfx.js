/* 洗车模拟器 · WebAudio 实时合成音效（零音频文件） */
window.WASH = window.WASH || {};
(function (W) {
  var actx = null, noiseBuf = null;
  var spraySrc = null, sprayGain = null;

  function ensure() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
      noiseBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 1.0), actx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  function tone(f1, f2, dur, type, vol, delay) {
    var ac = ensure(); if (!ac) return;
    var t0 = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f1, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.08, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  W.SFX = {
    ensure: ensure,
    coin: function () { tone(980, 1480, 0.09, 'sine', 0.06); },
    // 金泥块：清脆闪亮的三连音
    gold: function () { tone(1320, 1760, 0.08, 'triangle', 0.07); tone(1760, 2200, 0.1, 'triangle', 0.06, 0.07); tone(2200, 2640, 0.14, 'sine', 0.05, 0.15); },
    // 贵客包场：小号角
    vip: function () { tone(523, 523, 0.1, 'triangle', 0.07); tone(659, 659, 0.1, 'triangle', 0.07, 0.1); tone(784, 1046, 0.26, 'triangle', 0.08, 0.2); },
    buy: function () { tone(520, 780, 0.12, 'triangle', 0.08); tone(780, 1040, 0.14, 'triangle', 0.06, 0.08); },
    deny: function () { tone(220, 160, 0.12, 'square', 0.04); },
    settle: function (perfect) {
      if (perfect) {
        tone(660, 660, 0.1, 'triangle', 0.07);
        tone(880, 880, 0.1, 'triangle', 0.07, 0.1);
        tone(1100, 1320, 0.22, 'triangle', 0.08, 0.2);
      } else {
        tone(520, 660, 0.1, 'triangle', 0.06);
        tone(660, 660, 0.14, 'triangle', 0.06, 0.1);
      }
    },
    chapter: function () {
      tone(523, 523, 0.12, 'triangle', 0.08);
      tone(659, 659, 0.12, 'triangle', 0.08, 0.12);
      tone(784, 784, 0.12, 'triangle', 0.08, 0.24);
      tone(1046, 1300, 0.3, 'triangle', 0.09, 0.36);
    },
    // 一个部位洗净的小提示音
    stage: function () {
      tone(784, 784, 0.09, 'triangle', 0.07);
      tone(988, 1175, 0.16, 'triangle', 0.07, 0.08);
    },
    // 卷帘门：下落哗啦声 + 落地哐当 + 拉起
    shutter: function () {
      var ac = ensure(); if (!ac) return;
      var t0 = ac.currentTime;
      var src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      var bp = ac.createBiquadFilter(); bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, t0);
      bp.frequency.linearRampToValueAtTime(260, t0 + 0.55);
      bp.Q.value = 1.2;
      var g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.62);
      src.connect(bp); bp.connect(g); g.connect(ac.destination);
      src.start(t0); src.stop(t0 + 0.66);
      tone(150, 60, 0.16, 'square', 0.07, 0.58);
      tone(90, 50, 0.2, 'sine', 0.08, 0.58);
      tone(240, 330, 0.5, 'triangle', 0.03, 1.55);
    },
    // 水声：白噪声循环过带通
    spray: function (on) {
      var ac = ensure(); if (!ac) return;
      if (on) {
        if (!spraySrc) {
          spraySrc = ac.createBufferSource();
          spraySrc.buffer = noiseBuf; spraySrc.loop = true;
          var bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.7;
          sprayGain = ac.createGain(); sprayGain.gain.value = 0.0001;
          spraySrc.connect(bp); bp.connect(sprayGain); sprayGain.connect(ac.destination);
          spraySrc.start();
        }
        var t = ac.currentTime;
        sprayGain.gain.cancelScheduledValues(t);
        sprayGain.gain.setTargetAtTime(0.05, t, 0.03);
      } else if (sprayGain) {
        var t2 = ac.currentTime;
        sprayGain.gain.cancelScheduledValues(t2);
        sprayGain.gain.setTargetAtTime(0.0001, t2, 0.05);
      }
    }
  };
})(window.WASH);