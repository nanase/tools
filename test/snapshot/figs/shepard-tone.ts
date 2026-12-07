import { readCols } from '../../../src/lib/gfx/wave-canvas';
import { centText, chordName, drawLevels, drawRing, octText, ShepardSpec } from '../../../src/tools/shepard-tone/fig';
import {
  CHORDS,
  type ChordId,
  noteOf,
  octOf,
  Shepard,
  TIMBRES,
  type TimbreId,
} from '../../../src/tools/shepard-tone/shepard';
import { canvas, type Scenes } from '../support';

interface Opt {
  chord: ChordId;
  timbre: TimbreId;
  dir?: 1 | -1;
  stepped?: boolean;
  moving?: boolean;
  center?: number;
  width?: number;
  pos?: number;
  w?: number;
  /** スペクトログラムも描く（履歴を埋めるのが重いので 2 場面だけ） */
  spec?: boolean;
}

/**
 * 和音・音色・向き・半音ずつ・止めた状態ごとに、スペクトログラム（開いた直後の履歴と、流したあと）・音域ごとの音量・音名の環を描く。
 * 再生しない状態（計算で描く）だけ。分析ノード（AnalyserNode）からの描画は偽の DOM にないので外した
 */
export default (): Scenes => {
  readCols(document.documentElement);
  const scene = (o: Opt) => () => {
    const m = new Shepard(48000);
    m.setChord(CHORDS[o.chord].s);
    m.setTimbre(o.timbre);
    m.dir = o.dir ?? 1;
    m.stepped = o.stepped ?? false;
    m.moving = o.moving ?? true;
    m.rate = 0.5;
    m.center = octOf(o.center ?? 630);
    m.width = o.width ?? 9;
    m.pos = o.pos ?? 0;
    m.vel = m.moving ? m.rate * m.dir : 0;
    if (o.spec) {
      const spec = new ShepardSpec(canvas(o.w ?? 480, 300));
      spec.fill(m);
      spec.draw();
      for (let i = 0; i < 3; i++) {
        m.advance(0.5);
        spec.scroll(0.5, m, null, null, true);
      }
      spec.draw();
    }
    drawLevels(canvas(120, 300), m);
    const note = noteOf(m.shown()),
      name = chordName(m.shown(), CHORDS[o.chord].suffix);
    drawRing(canvas(300, 300), m, CHORDS[o.chord].s, name, '#fafafa');
    return { name, cent: centText(note.cent), oct: octText(m.pos / 12), timbre: TIMBRES[o.timbre].name };
  };
  return {
    'major-sine': scene({ chord: 'major', timbre: 'sine', spec: true }),
    'minor-saw-down': scene({ chord: 'minor', timbre: 'saw', dir: -1, pos: 14.3 }),
    'seventh-strings-stepped': scene({ chord: 'seventh', timbre: 'strings', stepped: true, pos: 5.4, spec: true }),
    'single-bell-held': scene({ chord: 'single', timbre: 'bell', moving: false, pos: 3.2 }),
    'dim7-organ-narrow': scene({ chord: 'dim7', timbre: 'organ', w: 400, center: 1000, width: 5, pos: 20.8 }),
    'aug-tri': scene({ chord: 'aug', timbre: 'tri', pos: 8.6 }),
  };
};
