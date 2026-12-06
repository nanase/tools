import { SceneView } from '../../../src/tools/spatial-audio/fig';
import { buildPlace, kindOf, type Placed, SCENES, sceneSpace } from '../../../src/tools/spatial-audio/model';
import { canvas, type Scenes } from '../support';

/** 用意された 7 つの場面を、client.ts の useScene と同じ手順で描く。選択・再生中・狭い画面・当たり判定も */
export default (): Scenes => {
  const out: Scenes = {};
  for (const sc of SCENES) {
    out[sc.id] = () => {
      const place = buildPlace(kindOf(sc.place), sceneSpace(sc));
      const srcs: Placed[] = sc.srcs.map((p) => ({ ...p, db: p.db ?? 0 }));
      const obs = (sc.obs ?? []).map((o) => ({ ...o }));
      const cv = canvas(700, 400),
        view = new SceneView(cv);
      view.recolor();
      view.draw(
        place,
        srcs,
        sc.lis,
        0,
        srcs.map(() => false),
        obs,
        obs.length ? 0 : -1,
      );
      view.draw(
        place,
        srcs,
        sc.lis,
        srcs.length - 1,
        srcs.map(() => true),
        obs,
        obs.length - 1,
      );
      /* 狭い画面では、図の高さを場所の縦横比に合わせる */
      const narrow = canvas(360, 400),
        nv = new SceneView(narrow);
      nv.draw(place, srcs, sc.lis, 0, [], obs);
      const at = (x: number, y: number) => view.hit(x, y, srcs, sc.lis, obs);
      return {
        grid: [view.gridStep(), nv.gridStep()],
        narrowH: narrow.style.height,
        hits: [
          at(view.sx(srcs[0].x), view.sy(srcs[0].y)),
          at(view.sx(sc.lis.x), view.sy(sc.lis.y)),
          at(view.sx(sc.lis.x) + 40, view.sy(sc.lis.y)),
          obs.length ? at(view.sx(obs[0].x), view.sy(obs[0].y)) : null,
          at(1, 1),
        ],
        angle: view.angleAt(view.sx(sc.lis.x) + 30, view.sy(sc.lis.y) - 30, sc.lis),
        world: view.toWorld(100, 100),
      };
    };
  }
  return out;
};
