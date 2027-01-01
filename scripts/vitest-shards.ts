/** 遅いテストの所要時間の目安 [秒] */
export const DEFAULT_WEIGHT = 0.4208;
export const WEIGHTS: Record<string, number> = {
  'test/fm-radio.test.ts': 31.76,
  'test/pages/live-region.test.ts': 26.41,
  'test/signal-intersection.test.ts': 26.06,
  'test/snapshot/calc-3.test.ts': 20.93,
  'test/pages/markup.test.ts': 20.25,
  'test/battery.test.ts': 19.13,
  'test/vvvf-brake.test.ts': 19.12,
  'test/train-signal.test.ts': 18.75,
  'test/pages/cite.test.ts': 18.09,
  'test/scripts/heavy-lock.test.ts': 16.09,
  'test/roundabout.test.ts': 16.03,
  'test/geyser.test.ts': 15.93,
  'test/scripts/local-checks.test.ts': 15.83,
  'test/halo-figure.test.ts': 14.98,
  'test/gps.test.ts': 14.78,
  'test/road-curve.test.ts': 14.68,
  'test/lib/card-art.test.ts': 11.96,
  'test/movable-bridge.test.ts': 11.81,
  'test/image-file-error.test.ts': 11.79,
  'test/wire-heating.test.ts': 11.5,
  'test/am-radio-detect.test.ts': 11.33,
  'test/lib/db-complex.test.ts': 11.3,
  'test/cassette-tape.test.ts': 10.93,
  'test/snow-crystal.test.ts': 10.65,
  'test/elevator.test.ts': 10.16,
  'test/scripts/repo-lock.test.ts': 10.03,
  'test/spatial-audio-scenery.test.ts': 8.31,
  'test/am-radio-link.test.ts': 7.8,
  'test/audio-corruption.test.ts': 7.73,
  'test/snapshot/calc-2.test.ts': 7.66,
  'test/rolling-shutter.test.ts': 7.63,
  'test/gl-loss-pages.test.ts': 7.35,
  'test/snapshot/fig-3.test.ts': 7.31,
  'test/halo.test.ts': 7.31,
  'test/analog-tv.test.ts': 7.3,
  'test/abs.test.ts': 7.29,
  'test/vvvf-inverter.test.ts': 7.07,
  'test/voice.test.ts': 7.06,
  'test/piece-switch.test.ts': 6.93,
  'test/sky-color.test.ts': 6.86,
  'test/snapshot/calc-1.test.ts': 6.6,
  'test/wifi.test.ts': 6.55,
  'test/wire-heating-board-neck.test.ts': 6.36,
  'test/cosmic-velocity.test.ts': 6.05,
  'test/autofocus.test.ts': 6.03,
  'test/pendulum-clock-esc-brocot-mesh.test.ts': 5.98,
  'test/piano.test.ts': 5.96,
  'test/piano-score.test.ts': 5.85,
  'test/n-body.test.ts': 5.75,
  'test/vvvf-presence.test.ts': 5.74,
  'test/piano-rig.test.ts': 5.7,
  'test/snapshot/fig-4.test.ts': 5.59,
  'test/piano-action-judge.test.ts': 5.58,
  'test/clustering.test.ts': 5.43,
  'test/sort.test.ts': 5.43,
  'test/impact.test.ts': 5.39,
  'test/snapshot/fig-2.test.ts': 5.38,
  'test/snapshot/calc-4.test.ts': 5.37,
  'test/network-topology.test.ts': 5.31,
  'test/record.test.ts': 5.19,
  'test/mp3.test.ts': 5.09,
  'test/cd.test.ts': 5.06,
  'test/thunder-waveform.test.ts': 5.05,
  'test/snapshot/fig-1.test.ts': 4.99,
  'test/fm-radio-place.test.ts': 4.95,
  'test/wire-heating-board-melt.test.ts': 4.56,
  'test/solar-top.test.ts': 4.51,
  'test/violin-sound-b.test.ts': 4.49,
  'test/video-compression.test.ts': 4.45,
  'test/piano-action-live.test.ts': 4.44,
  'test/maxwell-demon-rooms.test.ts': 4.38,
  'test/vvvf-switch-b.test.ts': 4.36,
  'test/guitar.test.ts': 4.35,
  'test/sunrise-sky-labels.test.ts': 4.23,
  'test/vvvf-switch-a.test.ts': 4.22,
  'test/thunder-channel.test.ts': 4.15,
  'test/scripts/headless.test.ts': 4.11,
  'test/piano-vary.test.ts': 4.1,
  'test/engine.test.ts': 4.09,
  'test/piano-action-live-retap.test.ts': 4.09,
  'test/png.test.ts': 4.08,
  'test/lib/rng.test.ts': 3.91,
  'test/demosaic.test.ts': 3.9,
  'test/solar.test.ts': 3.86,
  'test/chord-progression-coaster.test.ts': 3.79,
  'test/maxwell-demon.test.ts': 3.79,
  'test/image-corruption.test.ts': 3.69,
  'test/lib/play-clock.test.ts': 3.68,
  'test/lib/geo-site.test.ts': 3.67,
  'test/noise.test.ts': 3.6,
  'test/rhythm-machine.test.ts': 3.5,
  'test/trumpet.test.ts': 3.46,
  'test/lib/rng-xorshift128.test.ts': 3.41,
  'test/pendulum-clock-esc-graham.test.ts': 3.37,
  'test/jjy-decoder.test.ts': 3.35,
  'test/shepard-tone.test.ts': 3.16,
  'test/level-crossing.test.ts': 3.06,
  'test/piano-hit.test.ts': 3,
};

export interface ShardFile {
  path: string;
  project: string;
}

/** 重いファイルから、合計時間の短い組へ入れる */
export function splitShards<T extends ShardFile>(files: readonly T[], count: number): T[][] {
  const shards: T[][] = Array.from({ length: count }, () => []);
  const totals = new Map<string, number[]>();
  const weight = (f: T) => WEIGHTS[f.path] ?? DEFAULT_WEIGHT;
  const key = (f: T) => `${f.project}\0${f.path}`;
  for (const f of [...files].sort(
    (a, b) => weight(b) - weight(a) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0),
  )) {
    const project = totals.get(f.project) ?? Array.from({ length: count }, () => 0);
    const i = project.indexOf(Math.min(...project));
    shards[i].push(f);
    project[i] += weight(f);
    totals.set(f.project, project);
  }
  return shards;
}
