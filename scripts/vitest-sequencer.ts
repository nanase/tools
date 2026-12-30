import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { splitShards, WEIGHTS } from './vitest-shards';

export class WeightedSequencer extends BaseSequencer {
  private pathOf(spec: TestSpecification): string {
    return relative(this.ctx.config.root, spec.moduleId).replaceAll('\\', '/');
  }

  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shard = this.ctx.config.shard;
    if (!shard) return files;
    const entries = files.map((spec) => ({ path: this.pathOf(spec), project: spec.project.name, spec }));
    return splitShards(entries, shard.count)[shard.index - 1].map((entry) => entry.spec);
  }

  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    return [...files].sort(
      (a, b) =>
        a.project.config.sequence.groupOrder - b.project.config.sequence.groupOrder ||
        a.project.name.localeCompare(b.project.name) ||
        (WEIGHTS[this.pathOf(b)] ?? 0.45) - (WEIGHTS[this.pathOf(a)] ?? 0.45) ||
        this.pathOf(a).localeCompare(this.pathOf(b)),
    );
  }
}
