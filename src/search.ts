import type { Grid } from './grid.js';
import { MinHeap } from './heap.js';
import type { Box, Point, Side } from './types.js';

/** Directions: 0 right, 1 down, 2 left, 3 up. */
export const OUTWARD: Record<Side, number> = { right: 0, bottom: 1, left: 2, top: 3 };
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
/** Weights the estimate a little, so that of the many routes with the same cost the search follows the one nearest the target. A route is at most 0.1% longer than the cheapest. */
const TIE_BREAK = 1.001;

export interface Port {
    side: Side;
    /** The middle of the side, on the shape's border. */
    at: Point;
    /** `at` moved out by the buffer: where the route leaves the stub. */
    out: Point;
}

export function portsOf(box: Box, sides: Side[], buffer: number): Port[] {
    return sides.map((side) => {
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const at = side === 'top' ? { x: cx, y: box.y }
            : side === 'bottom' ? { x: cx, y: box.y + box.height }
                : side === 'left' ? { x: box.x, y: cy } : { x: box.x + box.width, y: cy };
        const d = OUTWARD[side];
        return { side, at, out: { x: at.x + DX[d] * buffer, y: at.y + DY[d] * buffer } };
    });
}

export interface SearchCosts {
    bend: number;
    cluster: number;
    maxExpansions: number;
}

/** The area a search may use. */
export interface Window {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

/** The box around the ports, grown by `margin` on each side. */
export function windowAround(ports: Port[], margin: number): Window {
    const xs = ports.map((p) => p.out.x);
    const ys = ports.map((p) => p.out.y);
    return { x0: Math.min(...xs) - margin, y0: Math.min(...ys) - margin, x1: Math.max(...xs) + margin, y1: Math.max(...ys) + margin };
}

/**
 * The cheapest route, by length plus a cost for each bend and cluster entry, from a source port to a target port. A*
 * over (grid node, direction) states: the heuristic is the Manhattan distance to the nearest target port.
 */
export function search(grid: Grid, sources: Port[], targets: Port[], costs: SearchCosts, window?: Window): Point[] | undefined {
    const goals = new Map<number, Port[]>();
    for (const port of targets) {
        const node = grid.node(port.out);
        if (node === undefined) continue;
        goals.set(node, [...(goals.get(node) ?? []), port]);
    }
    if (goals.size === 0) return undefined;
    // A route must enter each cluster that is around every target port and not around its current point, so those
    // entries are part of a lower bound on the cost still to come. With nested clusters this keeps the search local.
    const [first, ...rest] = targets.map((t) => grid.clustersAround(t.out));
    const targetClusters = (first ?? []).filter((i) => rest.every((around) => around.includes(i)));
    const heuristic = (p: Point) => {
        let entries = 0;
        for (const i of targetClusters) if (!grid.inCluster(i, p)) entries++;
        return Math.min(...targets.map((t) => Math.abs(t.out.x - p.x) + Math.abs(t.out.y - p.y))) + costs.cluster * entries;
    };

    // A state is node * 4 + direction. A finished route is a state with the target port encoded past the states.
    const best = new Map<number, number>();
    const parent = new Map<number, number>();
    const heap = new MinHeap();
    const stateCount = grid.xs.length * grid.ys.length * 4;
    const finished = new Map<number, { state: number; port: Port }>();
    const sourceOf = new Map<number, Port>();

    for (const port of sources) {
        const node = grid.node(port.out);
        if (node === undefined) continue;
        const state = node * 4 + OUTWARD[port.side];
        if (best.has(state)) continue;
        best.set(state, 0);
        sourceOf.set(state, port);
        heap.push(state, heuristic(port.out));
    }

    let expansions = 0;
    for (let state = heap.pop(); state !== undefined; state = heap.pop()) {
        if (state >= stateCount) {
            const { state: last, port } = finished.get(state)!;
            return rebuild(grid, parent, sourceOf, last, port);
        }
        if (++expansions > costs.maxExpansions) return undefined;
        const node = Math.floor(state / 4);
        const direction = state % 4;
        const cost = best.get(state)!;
        const here = grid.point(node);

        for (const port of goals.get(node) ?? []) {
            const inward = (OUTWARD[port.side] + 2) % 4;
            const total = cost + (direction === inward ? 0 : costs.bend);
            const done = stateCount + finished.size;
            finished.set(done, { state, port });
            heap.push(done, total);
        }

        for (let turn = 0; turn < 4; turn++) {
            if (turn === (direction + 2) % 4) continue;
            const next = grid.step(node, turn);
            if (next === undefined) continue;
            const there = grid.point(next);
            if (window && (there.x < window.x0 || there.x > window.x1 || there.y < window.y0 || there.y > window.y1)) continue;
            if (grid.blocked((here.x + there.x) / 2, (here.y + there.y) / 2)) continue;
            const nextCost = cost + Math.abs(there.x - here.x) + Math.abs(there.y - here.y)
                + (turn === direction ? 0 : costs.bend) + costs.cluster * grid.entries(here, there);
            const nextState = next * 4 + turn;
            const known = best.get(nextState);
            if (known !== undefined && known <= nextCost) continue;
            best.set(nextState, nextCost);
            parent.set(nextState, state);
            heap.push(nextState, nextCost + TIE_BREAK * heuristic(there));
        }
    }
    return undefined;
}

function rebuild(grid: Grid, parent: Map<number, number>, sourceOf: Map<number, Port>, last: number, target: Port): Point[] {
    const nodes: Point[] = [];
    let state = last;
    while (parent.has(state)) {
        nodes.push(grid.point(Math.floor(state / 4)));
        state = parent.get(state)!;
    }
    nodes.push(grid.point(Math.floor(state / 4)));
    nodes.reverse();
    const source = sourceOf.get(state)!;
    return simplify([{ ...source.at }, ...nodes, { ...target.at }]);
}

/** Without repeated points and without points in the middle of a straight line. */
export function simplify(points: Point[]): Point[] {
    const distinct = points.filter((p, i) => i === 0 || Math.abs(p.x - points[i - 1].x) > 1e-6 || Math.abs(p.y - points[i - 1].y) > 1e-6);
    return distinct.filter((p, i) => {
        if (i === 0 || i === distinct.length - 1) return true;
        const a = distinct[i - 1];
        const b = distinct[i + 1];
        return !((Math.abs(a.x - p.x) < 1e-6 && Math.abs(b.x - p.x) < 1e-6) || (Math.abs(a.y - p.y) < 1e-6 && Math.abs(b.y - p.y) < 1e-6));
    });
}
