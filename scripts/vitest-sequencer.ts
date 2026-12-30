import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { DEFAULT_WEIGHT, splitShards, WEIGHTS } from './vitest-shards';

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
    if (files.every((spec) => this.ctx.cache.getTestSpecificationResult(spec))) return super.sort(files);
    return [...files].sort(
      (a, b) =>
        a.project.config.sequence.groupOrder - b.project.config.sequence.groupOrder ||
        a.project.name.localeCompare(b.project.name) ||
        (WEIGHTS[this.pathOf(b)] ?? DEFAULT_WEIGHT) - (WEIGHTS[this.pathOf(a)] ?? DEFAULT_WEIGHT) ||
        this.pathOf(a).localeCompare(this.pathOf(b)),
    );
  }
}
