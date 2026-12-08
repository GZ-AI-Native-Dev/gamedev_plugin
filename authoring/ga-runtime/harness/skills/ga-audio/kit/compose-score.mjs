import { scoreGrid } from './ga-score.mjs';

// An original example phrase on a D pedal. Each row specifies a motif, spacing and octave.
const MOTIF = ['D4', 'A4', 'F4', 'E4'];
const VARIATIONS = {
  title: { notes: MOTIF, spacing: 0.50, octave: 0, wave: 'triangle', pad: 'A3' },
  menu: { notes: MOTIF.slice(0, 2), spacing: 1, octave: 0, wave: 'sine', pad: 'A3' },
  explore: { notes: MOTIF, spacing: 0.50, octave: 0, wave: 'sine', pad: 'F3' },
  tension: { notes: MOTIF.slice(0, 2), spacing: 0.375, octave: 0, wave: 'triangle', pad: 'F3' },
  crisis: { notes: MOTIF, spacing: 0.5, octave: 1, wave: 'triangle', pad: 'E3' },
  win: { notes: [...MOTIF.slice(0, 3), 'D5'], spacing: 0.75, octave: 0, wave: 'triangle', pad: 'A3' },
  loss: { notes: MOTIF.slice(2), spacing: 1, octave: -1, wave: 'sine', pad: 'F3' },
};

export async function composeScore(Tone, grid, arrangements, sampleRate) {
  const { bar, barFrames } = scoreGrid(grid, sampleRate);
  const beat = bar / grid.beatsPerBar;
  const result = {};
  for (const [id, variation] of Object.entries(arrangements)) {
    const { notes, spacing, octave, wave, pad } = VARIATIONS[variation];
    const parts = {
      pad: { wave: 'sine', level: 0.32, notes: [[pad, 0, 0.85 * bar]] },
      bass: { wave: 'sine', level: 0.23, notes: [['D2', 0, 0.6 * bar]] },
      pulse: { wave: 'triangle', level: 0.10, notes: [[70, 0, 0.10 * beat], [105, bar / 2, 0.10 * beat]] },
      lead: { wave, level: 0.20, notes: notes.map((note, i) => [
        Tone.Frequency(note).transpose(octave * 12).toFrequency(),
        i * spacing * bar / 4, 0.35 * beat,
      ]) },
    };
    const stems = await Promise.all(Object.entries(parts).map(async ([name, part]) => {
      // Allocate an exact frame count and leave space for the envelope to decay at the seam.
      const context = new Tone.OfflineContext(1, (2 * barFrames + 0.25) / sampleRate, sampleRate);
      const synth = new Tone.Synth({ context, oscillator: { type: part.wave },
        envelope: { attack: 0.012, decay: 0.04, sustain: 0.55, release: Math.min(0.07, 0.1 * bar) } });
      synth.toDestination();
      for (let i = 0; i < 2; i++) {
        for (const [pitch, offset, duration] of part.notes) {
          // The second bar answers the opening phrase in each variation.
          const note = name === 'lead' && i === 1 && offset > 0 ? pitch / 2 : pitch;
          synth.triggerAttackRelease(note, duration, i * bar + offset, part.level);
        }
      }
      const rendered = await context.render(false);
      synth.dispose();
      return [name, rendered.get()];
    }));
    result[id] = Object.fromEntries(stems);
  }
  return result;
}
