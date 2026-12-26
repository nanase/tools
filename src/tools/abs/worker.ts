/** 走りの計算をメインスレッドの外で行う。氷や雪の上では、樽の計算に時間がかかる */
import { type Job, ride } from './trip';

self.onmessage = (e: MessageEvent<Job>) => postMessage(ride(e.data));
