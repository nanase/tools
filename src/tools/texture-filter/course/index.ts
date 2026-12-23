/** 選べるコース。先頭が初めに出すコース */
import { AVENUE } from './avenue';
import { CITY } from './city';
import { COAST } from './coast';
import type { Course } from './course';
import { HILLS } from './hills';

export const COURSES = { coast: COAST, hills: HILLS, city: CITY, avenue: AVENUE } as const satisfies Record<
  string,
  Course
>;
export type CourseId = keyof typeof COURSES;
