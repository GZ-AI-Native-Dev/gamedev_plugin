import { scoreGrid } from '../kit/ga-score.mjs';

export const layers = ['main', 'bass', 'pulse', 'answer'];
export const outcomes = ['win', 'lose', 'level-up'];

const voices = {
  nylon:  { wave: 'triangle7', attack: .007, decay: .19, sustain: .20, release: .16, cutoff: 2850 },
  round:  { wave: 'sine3', attack: .012, decay: .18, sustain: .43, release: .11, cutoff: 850 },
  brush:  { wave: 'triangle11', attack: .010, decay: .06, sustain: .03, release: .04, cutoff: 2100 },
  felt:   { wave: 'sine5', attack: .018, decay: .32, sustain: .23, release: .24, cutoff: 1950 },
  muted:  { wave: 'square5', attack: .023, decay: .17, sustain: .23, release: .16, cutoff: 1200 },
  edge:   { wave: 'triangle5', attack: .008, decay: .16, sustain: .54, release: .10, cutoff: 1550 },
  drum:   { membrane: true, attack: .004, decay: .16, sustain: .015, release: .10, cutoff: 700 },
  mallet: { fm: 2.7, attack: .006, decay: .14, sustain: .13, release: .12, cutoff: 3900 },
  block:  { fm: 2.1, attack: .003, decay: .055, sustain: .02, release: .05, cutoff: 3750 },
  glass:  { fm: 2.015, attack: .05, decay: .37, sustain: .30, release: .28, cutoff: 3350 },
  hush:   { wave: 'sine2', attack: .07, decay: .29, sustain: .50, release: .23, cutoff: 1000 },
  brass:  { wave: 'sawtooth7', attack: .05, decay: .19, sustain: .55, release: .22, cutoff: 1350 },
  chip:   { wave: 'square7', attack: .007, decay: .095, sustain: .39, release: .06, cutoff: 2750 },
};

function makeVoice(Tone, context, profile, pan) {
  const { wave, fm, membrane, attack, decay, sustain, release, cutoff } = voices[profile];
  const envelope = { attack, decay, sustain, release };
  const synth = membrane
    ? new Tone.MembraneSynth({ context, pitchDecay: .035, octaves: 2.5, envelope })
    : fm
      ? new Tone.FMSynth({ context, envelope, harmonicity: fm, modulationIndex: 1.6,
        modulationEnvelope: { attack: .009, decay: .11, sustain: .18, release: .10 } })
      : new Tone.Synth({ context, oscillator: { type: wave }, envelope });
  const filter = new Tone.Filter({ context, frequency: cutoff, type: 'lowpass', Q: .35 });
  const panner = new Tone.Panner({ context, pan }).toDestination();
  synth.chain(filter, panner);
  return { synth, release, dispose: () => [synth, filter, panner].forEach(node => node.dispose()) };
}

function note(voice, pitch, time, duration, velocity, end) {
  const gate = Math.min(duration, end - time - voice.release - .018);
  if (gate > .015) voice.synth.triggerAttackRelease(pitch, gate, time, velocity);
}

async function render(Tone, frames, sampleRate, write) {
  const context = new Tone.OfflineContext(2, (frames + .25) / sampleRate, sampleRate);
  const tracks = [];
  try {
    write((profile, pan = 0) => {
      const voice = makeVoice(Tone, context, profile, pan);
      tracks.push(voice);
      return voice;
    });
    return (await context.render(false)).get();
  } finally {
    tracks.forEach(track => track.dispose());
    await context.close();
  }
}

/** Render two opening bars, one eight-bar loop and two closing bars per stem. */
export async function composeMood(Tone, mood, sampleRate) {
  const grid = scoreGrid({ ...mood, fadeBeats: 1 }, sampleRate);
  const { bar, barFrames } = grid;
  const beat = bar / mood.beatsPerBar;
  const directions = [...mood.harmony.slice(0, 2), ...mood.harmony, mood.harmony.at(-1), mood.ending];
  const frames = directions.length * barFrames;
  const stems = {};
  for (const [index, layer] of layers.entries()) {
    stems[layer] = await render(Tone, frames, sampleRate, make => {
      const profile = mood.palette[index];
      const voice = make(profile, layer === 'answer' ? .25 : 0);
      const warm = layer === 'main' ? make(profile, -.32) : null;
      const bright = layer === 'main' ? make(profile, .32) : null;
      directions.forEach((chord, i) => {
        const [root, ...tones] = chord.split(' ');
        const at = i * bar;
        // Leave a short breath at each section boundary. Notes elsewhere may ring into the next bar.
        const end = at + bar * ([1, 9, 11].includes(i) ? 1 : 1.13);
        const inLoop = i >= 2 && i < 10;
        const barNotes = mood.melody[(i + 6) % 8];
        if (layer === 'main') {
          const sequence = inLoop ? barNotes : i === 11 ? [[0, tones[1], 1.6]] : mood.melody[i % 8].slice(0, 2);
          for (const [offset, pitch, length] of sequence) {
            note(voice, pitch, at + offset * beat, length * beat, i < 2 ? .29 : .43, end);
          }
          mood.arpeggio.forEach((offset, j) => {
            if (!inLoop && j > 2) return;
            note(j % 2 ? warm : bright, tones[(j + i) % tones.length], at + offset * beat + .021 * (j % 2),
              (i === 11 ? 1.4 : .58) * beat, [.22, .13, .18, .11][j % 4], end);
          });
        }
        if (layer === 'bass') {
          const offsets = inLoop ? mood.bass : [0];
          offsets.forEach((offset, j) => {
            const pitch = j % 3 === 2 ? Tone.Frequency(root).transpose(7).toFrequency() : root;
            note(voice, pitch, at + offset * beat, .58 * beat, j === 0 ? .54 : .33, end);
          });
        }
        if (layer === 'pulse' && inLoop) {
          mood.pulse.forEach((offset, j) => {
            const pitch = profile === 'drum' ? [54, 83, 63][j % 3] : [167, 256, 325][j % 3];
            note(voice, pitch, at + offset * beat, .12 * beat, j === 0 ? .53 : [.26, .35][j % 2], end);
          });
        }
        if (layer === 'answer' && inLoop) {
          const [offset, pitch, duration] = barNotes.at(-1);
          const interval = i % 2 ? -12 : -5;
          note(voice, Tone.Frequency(pitch).transpose(interval).toFrequency(),
            at + Math.min(mood.beatsPerBar - .45, offset + .42) * beat, duration * beat, .33, end);
        }
      });
    });
  }

  const stingers = {};
  for (const [index, outcome] of outcomes.entries()) {
    const notes = mood.calls[index].split(' ');
    const unit = Math.min(.22, beat * (outcome === 'level-up' ? .28 : .37));
    const duration = unit * (notes.length + 1) + .58;
    stingers[outcome] = await render(Tone, Math.ceil(duration * sampleRate), sampleRate, make => {
      const lead = make(mood.palette[0], -.12);
      const support = make(mood.palette[1], .12);
      const accent = make(mood.palette[3], .29);
      const end = duration - .02;
      notes.forEach((pitch, j) => {
        const final = j === notes.length - 1;
        const at = j * unit;
        note(lead, pitch, at, final ? .44 : unit * .9, final ? .86 : .75, end);
        if (j === 0 || final) note(support, Tone.Frequency(pitch).transpose(-12).toFrequency(), at, .42, .6, end);
        if (final) note(accent, Tone.Frequency(pitch).transpose(outcome === 'lose' ? -7 : -5).toFrequency(),
          at + .045, .28, .58, end);
      });
    });
  }
  return { stems, stingers, bar, loopStart: 2 * bar, loopEnd: 10 * bar, end: 12 * bar };
}
