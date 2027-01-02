import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { expect, it } from 'vitest';
import CircuitBoard from '../../src/components/CircuitBoard.astro';

it('回路図の「視点を戻す」は、縮小と拡大の前に置く（現れても 2 つの位置が変わらない）', async () => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(CircuitBoard, { props: { id: 'rig', label: '回路図' } });
  const names = [...html.matchAll(/<button\b([^>]*)>([^<]*)/g)].map(
    ([, attrs, text]) => attrs.match(/aria-label="([^"]*)"/)?.[1] ?? text.trim(),
  );
  expect(names).toEqual(['視点を戻す', '縮小', '拡大']);
});
