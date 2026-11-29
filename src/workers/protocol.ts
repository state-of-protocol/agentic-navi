/** Susun atur Float64Array keadaan navigasi (worker → UI). */
export const S = {
  LON: 0, LAT: 1, BEARING: 2, SPEED: 3, TO_NEXT: 4, NEXT_KIND: 5,
  STATUS: 6, REMAINING: 7, SEG: 8, ALONG: 9, SIZE: 10,
} as const;

export const STATUS = { GPS: 0, DEAD_RECKONING: 1, OFF_ROUTE: 2, FREE: 3 } as const;
export const KIND = { NONE: 0, LEFT: 1, RIGHT: 2, ARRIVE: 3 } as const;

export interface Fix {
  lon: number;
  lat: number;
  /** ketepatan (m) */
  acc: number;
  /** m/s atau null */
  speed: number | null;
  /** darjah atau null */
  heading: number | null;
  /** epoch ms */
  ts: number;
}

export type ToWorker =
  | { type: 'route'; coords: [number, number][] | null }
  | { type: 'fix'; fix: Fix };

export type FromWorker =
  | { type: 'state'; buf: Float64Array }
  | { type: 'route-info'; length: number; maneuvers: number };
