// ==========================================
// P1-3：即時慶祝微互動（Celebrate）文案與輕量 Web Audio 提示音
// ==========================================

export const CELEBRATE_QUOTES = [
  'Nice！今天也替自己投下了一票',
  '有動就是贏，飛輪繼續轉',
  '微小的累積，正在長出穩定的力量',
  '太棒了！保持慣性比完美更重要',
  '今天也溫柔地守住了自己的節奏',
  '飛輪輕輕轉動中，為自己喝采',
  '完成比完美更有力量，做得好！',
];

let lastQuoteIdx = -1;

export const pickCelebrateQuote = () => {
  if (CELEBRATE_QUOTES.length === 0) return '飛輪繼續轉！';
  let idx = Math.floor(Math.random() * CELEBRATE_QUOTES.length);
  if (idx === lastQuoteIdx) {
    idx = (idx + 1) % CELEBRATE_QUOTES.length;
  }
  lastQuoteIdx = idx;
  return CELEBRATE_QUOTES[idx];
};

let sharedAudioCtx = null;

// 不依賴外部音檔的輕量柔和雙音（C5 -> E5 晨曦和弦，低音量不刺耳）
export const playCelebrateChime = (variant = 'standard') => {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }

    const now = sharedAudioCtx.currentTime;
    const notes = variant === 'standard' ? [523.25, 659.25] : [440, 523.25];

    notes.forEach((freq, i) => {
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.075);

      gain.gain.setValueAtTime(0.001, now + i * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.055, now + i * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.22);

      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.24);
    });
  } catch {
    // 瀏覽器音訊限制時靜默略過，不影響打卡流暢度
  }
};
