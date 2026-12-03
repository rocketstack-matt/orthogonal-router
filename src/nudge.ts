import { simplify } from './search.js';
import type { Box, Point } from './types.js';

const EPS = 1e-6;

interface Segment {
    route: number;
    /** The segment runs from points[k] to points[k + 1]. */
    k: number;
    /** y of a horizontal segment, x of a vertical one. */
    pos: number;
    lo: number;
    hi: number;
    /** Where the route goes at the low and the high end: -1 up or left, 1 down or right, 0 it ends there. */
    turnLo: number;
    turnHi: number;
}

export interface RouteEnds {
    source: Box;
    target: Box;
}

/**
 * Spreads apart the segments that lie on the same track and overlap, `spacing` apart, in the order that crosses the
 * fewest other segments, and within the free space between the obstacles beside the track. Horizontal segments
 * first, then vertical ones. An end segment moves its end along the side of its shape.
 */
export function nudge(routes: Point[][], ends: RouteEnds[], obstacles: Box[], spacing: number): Point[][] {
    const moved = routes.map((points) => points.map((p) => ({ ...p })));
    for (const horizontal of [true, false]) spread(moved, ends, obstacles, spacing, horizontal);
    return moved.map(simplify);
}

function spread(routes: Point[][], ends: RouteEnds[], obstacles: Box[], spacing: number, horizontal: boolean) {
    const along = (p: Point) => (horizontal ? p.x : p.y);
    const across = (p: Point) => (horizontal ? p.y : p.x);
    const tracks = new Map<number, Segment[]>();
    routes.forEach((points, route) => {
        for (let k = 0; k + 1 < points.length; k++) {
            const a = points[k];
            const b = points[k + 1];
            if (Math.abs(across(a) - across(b)) > EPS || Math.abs(along(a) - along(b)) < EPS) continue;
            const turn = (end: number, neighbour: number) =>
                neighbour < 0 || neighbour >= points.length ? 0 : Math.sign(across(points[neighbour]) - across(points[end]));
            const forward = along(b) > along(a);
            const segment: Segment = {
                route, k, pos: across(a),
                lo: Math.min(along(a), along(b)),
                hi: Math.max(along(a), along(b)),
                turnLo: forward ? turn(k, k - 1) : turn(k + 1, k + 2),
                turnHi: forward ? turn(k + 1, k + 2) : turn(k, k - 1),
            };
            const key = Math.round(segment.pos * 1000);
            tracks.set(key, [...(tracks.get(key) ?? []), segment]);
        }
    });

    for (const segments of tracks.values()) {
        segments.sort((a, b) => a.lo - b.lo || a.route - b.route);
        let group: Segment[] = [];
        let reach = -Infinity;
        for (const segment of [...segments, undefined]) {
            if (segment && segment.lo < reach - EPS) {
                group.push(segment);
                reach = Math.max(reach, segment.hi);
                continue;
            }
            if (group.length > 1) place(group, routes, ends, obstacles, spacing, horizontal);
            if (!segment) break;
            group = [segment];
            reach = segment.hi;
        }
    }
}

/**
 * Negative when `a` goes before `b`, that is above or to the left. Seen from each end of the shared stretch, the
 * segment that leaves first goes to the side it turns to, so that it does not cross the other.
 */
function order(a: Segment, b: Segment): number {
    const byEnd = (aAt: number, bAt: number, aTurn: number, bTurn: number, firstIsLarger: boolean) => {
        if (Math.abs(aAt - bAt) < EPS) return aTurn - bTurn;
        const aFirst = firstIsLarger ? aAt > bAt : aAt < bAt;
        return aFirst ? aTurn : -bTurn;
    };
    return Math.sign(byEnd(a.lo, b.lo, a.turnLo, b.turnLo, true))
        || Math.sign(byEnd(a.hi, b.hi, a.turnHi, b.turnHi, false))
        || a.route - b.route
        || a.k - b.k;
}

function place(group: Segment[], routes: Point[][], ends: RouteEnds[], obstacles: Box[], spacing: number, horizontal: boolean) {
    const sorted = insertionSort(group, order);
    const pos = group[0].pos;
    const lo = Math.min(...group.map((s) => s.lo));
    const hi = Math.max(...group.map((s) => s.hi));
    // The free channel: from the nearest obstacle on one side of the track to the nearest on the other.
    let low = -Infinity;
    let high = Infinity;
    for (const box of obstacles) {
        const start = horizontal ? box.x : box.y;
        const end = start + (horizontal ? box.width : box.height);
        if (end <= lo + EPS || start >= hi - EPS) continue;
        const near = horizontal ? box.y : box.x;
        const far = near + (horizontal ? box.height : box.width);
        if (far <= pos + EPS) low = Math.max(low, far);
        else if (near >= pos - EPS) high = Math.min(high, near);
    }
    low += spacing;
    high -= spacing;
    const n = sorted.length;
    const step = high - low >= spacing * (n - 1) ? spacing : Math.max(0, (high - low) / (n - 1));
    const half = (step * (n - 1)) / 2;
    const centre = high - low >= 2 * half ? Math.min(Math.max(pos, low + half), high - half) : pos;

    sorted.forEach((segment, i) => {
        const points = routes[segment.route];
        let at = centre - half + i * step;
        // An end segment slides its end along the side of the shape, so it must stay on that side.
        const last = points.length - 2;
        for (const [isEnd, box] of [[segment.k === 0, ends[segment.route].source], [segment.k === last, ends[segment.route].target]] as const) {
            if (!isEnd) continue;
            const from = (horizontal ? box.y : box.x) + 2;
            const to = (horizontal ? box.y + box.height : box.x + box.width) - 2;
            at = Math.min(Math.max(at, from), to);
        }
        for (const p of [points[segment.k], points[segment.k + 1]]) {
            if (horizontal) p.y = at;
            else p.x = at;
        }
    });
}

function insertionSort<T>(items: T[], compare: (a: T, b: T) => number): T[] {
    const sorted: T[] = [];
    for (const item of items) {
        let i = sorted.length;
        while (i > 0 && compare(item, sorted[i - 1]) < 0) i--;
        sorted.splice(i, 0, item);
    }
    return sorted;
}
