import { allJobs, exploreJobs, runExplore, runJob } from './engine';
import { scored } from './guard';
import { pool, save } from './set';

export const TEST_PARTS = 8;
export const EXPLORE_PARTS = 12;

export function testPart(part: number): void {
  scored('engine', `exact tests, part ${part}`, async () => save(`tests-${part}.json`, await pool(allJobs().filter((_job, i) => i % TEST_PARTS === part), 4, runJob)));
}
export function explorePart(part: number): void {
  scored('explore', `exploring, part ${part}`, async () => save(`explore-${part}.json`, await pool(exploreJobs().filter((_job, i) => i % EXPLORE_PARTS === part), 3, runExplore)));
}
