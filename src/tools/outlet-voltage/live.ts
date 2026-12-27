/** 図の中の、毎フレーム変わる所: 部屋の電圧と状態・家電の見た目・電流の点・テスタの表示 */
import { $$, setText } from '@lib/ui/dom';
import type { Fx } from './appliances';
import { type Circuit, LEAK_ROOM, ROOMS, type RoomIndex } from './circuit';
import { instant, rms } from './phasor';
import type { Scene } from './scene';
import { GRADE, volts } from './words';

/** 点の道筋に流れる電流がこれより小さければ、点を出さない [A] */
const FLOW_MIN = 0.02;
/** 羽根の回る速さ。位相 1 rad あたりの角度 [°] */
const SPIN = 160;

/** 図の中の、書き換える要素 */
export class Live {
  private readonly volts: HTMLElement[];
  private readonly states: HTMLElement[];
  private readonly parts: { el: HTMLElement; kind: Fx; room: RoomIndex }[];
  private readonly flows: HTMLElement[];
  private readonly meter: Element | null;

  constructor(
    box: HTMLElement,
    private readonly c: Circuit,
    private readonly scene: Scene,
  ) {
    this.volts = ROOMS.flatMap((i) => $$(`[data-volts="${i}"]`, box));
    this.states = ROOMS.flatMap((i) => $$(`[data-state="${i}"]`, box));
    this.parts = $$('[data-fx]', box).map((el) => ({
      el,
      kind: el.dataset.fx as Fx,
      room: Number(el.dataset.room) as RoomIndex,
    }));
    this.flows = $$('.ov-flow', box);
    this.meter = box.querySelector('[data-meter]');
  }

  /** 位相 th [rad] の見た目にする */
  update(th: number): void {
    const { c } = this;
    for (const i of ROOMS) {
      const grade = c.roomGrade(i),
        bad = !c.tripped && grade !== 'ok',
        leaking = c.leaking && i === LEAK_ROOM,
        state = leaking
          ? `漏電・外箱 ${volts(c.leak.volts)}`
          : c.tripped
            ? '停電'
            : c.broken[i]
              ? '故障・押すと交換'
              : c.on[i]
                ? GRADE[grade]
                : bad
                  ? `オフ・${GRADE[grade]}`
                  : 'オフ';
      setText(this.volts[i], volts(rms(c.roomVoltage(i))));
      this.volts[i].setAttribute('fill', bad ? 'var(--warn)' : 'var(--ink)');
      setText(this.states[i], state);
      this.states[i].setAttribute('fill', bad || leaking ? 'var(--warn)' : 'var(--ink-3)');
    }
    /* 家電にかかる電圧の、定格に対する割合。明るさと熱は電力（割合の 2 乗）で変える */
    const ratio = ROOMS.map((i) => (c.works(i) ? rms(c.roomVoltage(i)) / c.rooms[i].nominal : 0));
    for (const { el, kind, room } of this.parts)
      show(el, kind, { k: ratio[room], damage: c.tripped ? 0 : c.damage(room), th });
    this.scene.flows.forEach(({ current }, k) => {
      const a = current(),
        m = rms(a),
        on = m > FLOW_MIN,
        /* 点の振れ幅。大きい電流でも隣の点と区別できるように、平方根で抑える */
        swing = on ? (Math.min(34, 13 * Math.sqrt(m)) / m / Math.SQRT2) * instant(a, th - Math.PI / 2) : 0;
      this.flows[k].setAttribute('stroke-dashoffset', swing.toFixed(1));
      this.flows[k].setAttribute('opacity', on ? '.95' : '0');
    });
    setText(this.meter, rms(c.measured).toFixed(1));
  }
}

/** 家電の絵 1 つ分の状態。k は定格に対する電圧の割合、damage は壊れるまでの進み、th は位相 */
interface Look {
  k: number;
  damage: number;
  th: number;
}
function show(el: HTMLElement, kind: Fx, { k, damage, th }: Look): void {
  if (kind === 'spin') {
    el.setAttribute('transform', `rotate(${k > 0.3 ? ((th * SPIN) % 360).toFixed(1) : 20})`);
    return;
  }
  /* 過電圧では明るさが不安定になる。明滅は 1 秒に 2 回まで */
  const waver = k && damage ? 1 - 0.4 * damage * (0.5 + 0.5 * Math.sin(6 * th)) : 1,
    power = k * k,
    opacity = {
      shade: 0.7 * power,
      rod: 0.85 * power,
      glow: 0.55 * power,
      show: k > 0.7 ? 1 : k * 0.5,
      glitch: k && damage ? 0.35 + 0.65 * damage : 0,
      smoke: Math.max(0, (damage - 0.3) / 0.7),
    }[kind];
  el.setAttribute('opacity', (Math.min(1, opacity) * (kind === 'smoke' ? 1 : waver)).toFixed(3));
  if (kind === 'glitch') el.setAttribute('transform', `translate(0 ${(0.09 * Math.sin(3 * th)).toFixed(3)})`);
  if (kind !== 'glow') return;
  const r = Number(el.dataset.r) * (0.75 + Math.min(1, 0.25 * power));
  el.setAttribute('rx', r.toFixed(1));
  el.setAttribute('ry', (r * 0.8).toFixed(1));
}
