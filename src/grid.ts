import type { Box, Point } from './types.js';

const PRECISION = 1000;
export const round = (value: number): number => Math.round(value * PRECISION) / PRECISION;

/** Strictly inside: a point on the border is outside, so a route may run along it. */
const inside = (box: Box, x: number, y: number): boolean =>
    x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;

/** A numeric key for a bucket: fast to hash, and exact for any bucket index a diagram can have. */
const bucketKey = (cx: number, cy: number): number => cx * 4_194_304 + cy;

/** A bucket index of boxes, for the many point tests of a search. */
class BoxIndex {
    private readonly buckets = new Map<number, number[]>();
    private readonly cell: number;

    constructor(private readonly boxes: Box[]) {
        const sizes = boxes.map((box) => Math.max(box.width, box.height)).sort((a, b) => a - b);
        this.cell = Math.max(32, sizes[sizes.length >> 1] ?? 32);
        boxes.forEach((box, i) => {
            for (let cx = Math.floor(box.x / this.cell); cx <= Math.floor((box.x + box.width) / this.cell); cx++) {
                for (let cy = Math.floor(box.y / this.cell); cy <= Math.floor((box.y + box.height) / this.cell); cy++) {
                    const key = bucketKey(cx, cy);
                    const bucket = this.buckets.get(key);
                    if (bucket) bucket.push(i);
                    else this.buckets.set(key, [i]);
                }
            }
        });
    }

    some(x: number, y: number): boolean {
        const bucket = this.buckets.get(bucketKey(Math.floor(x / this.cell), Math.floor(y / this.cell)));
        if (!bucket) return false;
        for (const i of bucket) if (inside(this.boxes[i], x, y)) return true;
        return false;
    }

    /** The indexes of the boxes around the point. */
    around(x: number, y: number): number[] {
        const bucket = this.buckets.get(bucketKey(Math.floor(x / this.cell), Math.floor(y / this.cell)));
        return bucket ? bucket.filter((i) => inside(this.boxes[i], x, y)) : [];
    }
}

/**
 * The sparse orthogonal visibility grid: lines through the edges of each obstacle grown by the buffer, the edges of
 * each cluster and the ports. A route runs along these lines and turns where they cross. As no obstacle edge lies
 * between two neighbouring lines, a step between them is free when its midpoint is outside every obstacle.
 */
export class Grid {
    readonly xs: number[];
    readonly ys: number[];
    private readonly xIndex: Map<number, number>;
    private readonly yIndex: Map<number, number>;
    private readonly obstacles: BoxIndex;
    private readonly clusterIndex: BoxIndex;
    /** Per node and direction: 0 not known yet, else 1 + the clusters a step enters, or -1 when the step is blocked. */
    private readonly steps: Int16Array;
    /** Search state that every search on this grid reuses, so that a search does not allocate the whole grid. */
    readonly scratch: { stamp: number; stamps: Uint32Array; best: Float64Array; parent: Int32Array };

    constructor(obstacles: Box[], private readonly clusters: Box[], buffer: number, ports: Point[]) {
        const grown = obstacles.map((box) => ({
            x: box.x - buffer,
            y: box.y - buffer,
            width: box.width + 2 * buffer,
            height: box.height + 2 * buffer,
        }));
        this.obstacles = new BoxIndex(grown);
        this.clusterIndex = new BoxIndex(clusters);
        const xs = new Set<number>();
        const ys = new Set<number>();
        const all = [...grown, ...clusters];
        for (const box of all) {
            xs.add(round(box.x)).add(round(box.x + box.width));
            ys.add(round(box.y)).add(round(box.y + box.height));
        }
        // Just inside and just outside each cluster, so a route need not run on its border.
        for (const box of clusters) {
            const gap = Math.max(buffer, 4);
            xs.add(round(box.x - gap)).add(round(box.x + gap)).add(round(box.x + box.width - gap)).add(round(box.x + box.width + gap));
            ys.add(round(box.y - gap)).add(round(box.y + gap)).add(round(box.y + box.height - gap)).add(round(box.y + box.height + gap));
        }
        for (const port of ports) {
            xs.add(round(port.x));
            ys.add(round(port.y));
        }
        // A ring outside everything, so a route can always go round.
        if (all.length) {
            const margin = 4 * Math.max(buffer, 8);
            xs.add(round(Math.min(...all.map((b) => b.x)) - margin)).add(round(Math.max(...all.map((b) => b.x + b.width)) + margin));
            ys.add(round(Math.min(...all.map((b) => b.y)) - margin)).add(round(Math.max(...all.map((b) => b.y + b.height)) + margin));
        }
        this.xs = [...xs].sort((a, b) => a - b);
        this.ys = [...ys].sort((a, b) => a - b);
        this.xIndex = new Map(this.xs.map((x, i) => [x, i]));
        this.yIndex = new Map(this.ys.map((y, i) => [y, i]));
        const nodes = this.xs.length * this.ys.length;
        this.steps = new Int16Array(nodes * 4);
        this.scratch = { stamp: 0, stamps: new Uint32Array(nodes * 4), best: new Float64Array(nodes * 4), parent: new Int32Array(nodes * 4) };
    }

    /**
     * The clusters that the step from a node in a direction enters, or -1 when an obstacle blocks the step or the
     * grid ends there. A step between neighbouring lines is free when its midpoint is outside every obstacle.
     */
    stepCost(node: number, direction: number): number {
        const slot = node * 4 + direction;
        const known = this.steps[slot];
        if (known !== 0) return known < 0 ? -1 : known - 1;
        const next = this.step(node, direction);
        let result = -1;
        if (next !== undefined) {
            const width = this.xs.length;
            const ax = this.xs[node % width];
            const ay = this.ys[Math.floor(node / width)];
            const bx = this.xs[next % width];
            const by = this.ys[Math.floor(next / width)];
            if (!this.obstacles.some((ax + bx) / 2, (ay + by) / 2)) result = this.entries({ x: ax, y: ay }, { x: bx, y: by });
        }
        this.steps[slot] = result < 0 ? -1 : result + 1;
        return result;
    }

    /** The grid node of a point that lies on two grid lines. */
    node(point: Point): number | undefined {
        const xi = this.xIndex.get(round(point.x));
        const yi = this.yIndex.get(round(point.y));
        return xi === undefined || yi === undefined ? undefined : yi * this.xs.length + xi;
    }

    point(node: number): Point {
        return { x: this.xs[node % this.xs.length], y: this.ys[Math.floor(node / this.xs.length)] };
    }

    /** The neighbour in a direction (0 right, 1 down, 2 left, 3 up), or undefined at the edge of the grid. */
    step(node: number, direction: number): number | undefined {
        const width = this.xs.length;
        const xi = node % width;
        const yi = Math.floor(node / width);
        switch (direction) {
            case 0: return xi + 1 < width ? node + 1 : undefined;
            case 1: return yi + 1 < this.ys.length ? node + width : undefined;
            case 2: return xi > 0 ? node - 1 : undefined;
            default: return yi > 0 ? node - width : undefined;
        }
    }

    blocked(x: number, y: number): boolean {
        return this.obstacles.some(x, y);
    }

    /** The clusters that a step from `from` to `to` enters: those around its midpoint but not around its start. */
    entries(from: Point, to: Point): number {
        if (this.clusters.length === 0) return 0;
        let count = 0;
        for (const i of this.clusterIndex.around((from.x + to.x) / 2, (from.y + to.y) / 2)) {
            if (!inside(this.clusters[i], from.x, from.y)) count++;
        }
        return count;
    }

    /** The indexes of the clusters around the point. */
    clustersAround(point: Point): number[] {
        return this.clusters.length === 0 ? [] : this.clusterIndex.around(point.x, point.y);
    }

    /** True when the cluster with this index is around the point. */
    inCluster(index: number, point: Point): boolean {
        return inside(this.clusters[index], point.x, point.y);
    }
}
