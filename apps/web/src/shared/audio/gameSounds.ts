type AudioContextConstructor = new () => AudioContext;

let audioContext: AudioContext | null = null;
let musicRequested = false;
let musicTimer: number | null = null;
let musicNextLoopAt = 0;
let musicMaster: GainNode | null = null;
const musicOscillators = new Set<OscillatorNode>();

const MUSIC_BEAT_SECONDS = 60 / 112;
const MUSIC_LOOP_BEATS = 16;
const MUSIC_LOOP_SECONDS = MUSIC_BEAT_SECONDS * MUSIC_LOOP_BEATS;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;

  const AudioContextClass =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: AudioContextConstructor })
      .webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!audioContext || audioContext.state === 'closed') {
    try {
      audioContext = new AudioContextClass();
    } catch {
      return null;
    }
  }
  return audioContext;
}

/**
 * Browsers only allow sound after a user gesture. The room installs this
 * listener once and keeps the same context while moving between game stages.
 */
export function enableGameAudio(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const removeListeners = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  const unlock = () => {
    const context = getAudioContext();
    if (!context) return;
    if (context.state === 'running') {
      beginGameMusic(context);
      removeListeners();
      return;
    }
    void context
      .resume()
      .then(() => {
        beginGameMusic(context);
        removeListeners();
      })
      .catch(() => {
        // Mantém os listeners para tentar novamente no próximo gesto.
      });
  };

  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  return removeListeners;
}

function musicBus(context: AudioContext): GainNode {
  if (musicMaster) return musicMaster;

  musicMaster = context.createGain();
  musicMaster.gain.setValueAtTime(0.72, context.currentTime);
  musicMaster.connect(context.destination);
  return musicMaster;
}

function musicTone(
  context: AudioContext,
  frequency: number,
  startsAt: number,
  durationSeconds: number,
  volume: number,
  type: OscillatorType,
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const endsAt = startsAt + durationSeconds;
  const attackEndsAt = Math.min(startsAt + 0.035, endsAt);

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startsAt);
  gain.gain.setValueAtTime(0.0001, startsAt);
  gain.gain.exponentialRampToValueAtTime(volume, attackEndsAt);
  gain.gain.exponentialRampToValueAtTime(0.0001, endsAt);

  oscillator.connect(gain);
  gain.connect(musicBus(context));
  musicOscillators.add(oscillator);
  oscillator.onended = () => musicOscillators.delete(oscillator);
  oscillator.start(startsAt);
  oscillator.stop(endsAt + 0.02);
}

/**
 * Loop original em dó maior: quatro compassos (C, Am, F, G), com baixo,
 * arpejo e uma melodia curta. O volume fica abaixo dos sinais da partida.
 */
function scheduleMusicLoop(context: AudioContext, startsAt: number) {
  const chords = [
    { notes: [261.63, 329.63, 392], root: 130.81 },
    { notes: [220, 261.63, 329.63], root: 110 },
    { notes: [174.61, 220, 261.63], root: 87.31 },
    { notes: [196, 246.94, 293.66], root: 98 },
  ];
  const melody = [
    659.25,
    null,
    783.99,
    659.25,
    523.25,
    null,
    659.25,
    null,
    698.46,
    null,
    659.25,
    523.25,
    587.33,
    null,
    392,
    null,
  ];
  const arpeggio = [0, 1, 2, 1, 0, 1, 2, 1];

  chords.forEach((chord, barIndex) => {
    const barStartsAt = startsAt + barIndex * 4 * MUSIC_BEAT_SECONDS;

    chord.notes.forEach((frequency) => {
      musicTone(
        context,
        frequency,
        barStartsAt,
        MUSIC_BEAT_SECONDS * 3.85,
        0.008,
        'sine',
      );
    });

    [0, 2].forEach((beat) => {
      musicTone(
        context,
        chord.root,
        barStartsAt + beat * MUSIC_BEAT_SECONDS,
        MUSIC_BEAT_SECONDS * 0.8,
        0.026,
        'triangle',
      );
    });

    arpeggio.forEach((noteIndex, step) => {
      musicTone(
        context,
        chord.notes[noteIndex] * 2,
        barStartsAt + step * MUSIC_BEAT_SECONDS * 0.5,
        MUSIC_BEAT_SECONDS * 0.32,
        0.01,
        'sine',
      );
    });
  });

  melody.forEach((frequency, beat) => {
    if (!frequency) return;
    musicTone(
      context,
      frequency,
      startsAt + beat * MUSIC_BEAT_SECONDS,
      MUSIC_BEAT_SECONDS * 0.62,
      0.014,
      'triangle',
    );
  });
}

function beginGameMusic(context: AudioContext) {
  if (!musicRequested || context.state !== 'running' || musicTimer !== null) return;

  musicNextLoopAt = context.currentTime + 0.08;
  scheduleMusicLoop(context, musicNextLoopAt);
  musicNextLoopAt += MUSIC_LOOP_SECONDS;

  musicTimer = window.setInterval(() => {
    if (!musicRequested || context.state !== 'running') return;
    if (musicNextLoopAt < context.currentTime - 0.1) {
      musicNextLoopAt = context.currentTime + 0.08;
    }
    while (musicNextLoopAt < context.currentTime + 1.5) {
      scheduleMusicLoop(context, musicNextLoopAt);
      musicNextLoopAt += MUSIC_LOOP_SECONDS;
    }
  }, 500);
}

/** Inicia ou agenda a música assim que o navegador liberar o áudio. */
export function startGameMusic() {
  musicRequested = true;
  if (audioContext?.state === 'running') beginGameMusic(audioContext);
}

/** Para somente a trilha; os efeitos sonoros continuam disponíveis. */
export function stopGameMusic() {
  musicRequested = false;
  musicNextLoopAt = 0;
  if (musicTimer !== null) {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }

  const context = audioContext;
  const master = musicMaster;
  const oscillators = [...musicOscillators];
  musicMaster = null;
  musicOscillators.clear();
  if (!context || !master) return;

  const stopsAt = context.currentTime + 0.1;
  master.gain.cancelScheduledValues(context.currentTime);
  master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), context.currentTime);
  master.gain.exponentialRampToValueAtTime(0.0001, stopsAt);
  oscillators.forEach((oscillator) => {
    try {
      oscillator.stop(stopsAt);
    } catch {
      // O nó pode ter terminado naturalmente entre a cópia e esta chamada.
    }
  });
  window.setTimeout(() => master.disconnect(), 140);
}

function tone(
  context: AudioContext,
  frequency: number,
  offsetSeconds: number,
  durationSeconds: number,
  volume: number,
  type: OscillatorType,
) {
  const startsAt = context.currentTime + offsetSeconds;
  const endsAt = startsAt + durationSeconds;
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startsAt);
  gain.gain.setValueAtTime(0.0001, startsAt);
  gain.gain.exponentialRampToValueAtTime(volume, startsAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, endsAt);

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startsAt);
  oscillator.stop(endsAt + 0.02);
}

function withRunningAudio(render: (context: AudioContext) => void) {
  const context = audioContext;
  if (!context || context.state !== 'running' || document.hidden) return;
  render(context);
}

/** Confirmação curta e ascendente para um palpite correto. */
export function playCorrectGuessSound() {
  withRunningAudio((context) => {
    tone(context, 523.25, 0, 0.13, 0.045, 'sine');
    tone(context, 659.25, 0.09, 0.14, 0.04, 'sine');
    tone(context, 783.99, 0.18, 0.2, 0.035, 'triangle');
  });
}

/** Duas notas descendentes sinalizam que o tempo do quadro terminou. */
export function playRoundFinishedSound() {
  withRunningAudio((context) => {
    tone(context, 392, 0, 0.18, 0.04, 'triangle');
    tone(context, 293.66, 0.14, 0.3, 0.045, 'sine');
  });
}

/** Pequena fanfarra, distinta dos sinais usados durante a rodada. */
export function playWinnersSound() {
  withRunningAudio((context) => {
    tone(context, 523.25, 0, 0.18, 0.04, 'triangle');
    tone(context, 659.25, 0.11, 0.2, 0.04, 'triangle');
    tone(context, 783.99, 0.22, 0.22, 0.045, 'triangle');
    tone(context, 1046.5, 0.36, 0.48, 0.05, 'sine');
    tone(context, 261.63, 0.36, 0.5, 0.025, 'sine');
  });
}
