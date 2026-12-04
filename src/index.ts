import { Grid } from './grid.js';
import { nudge, type RouteEnds } from './nudge.js';
import { portsOf, search, windowAround, type Port } from './search.js';
import type { Connector, Point, RouteResult, RouterOptions, Shape, Side } from './types.js';

export type { Box, Connector, ConnectorEnd, Point, RouteResult, RouterOptions, Shape, Side } from './types.js';

const ALL_SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

const DEFAULTS: Required<RouterOptions> = {
    buffer: 8,
    bendPenalty: 40,
    clusterCrossingPenalty: 400,
    spacing: 6,
    maxExpansions: 200_000,
    windowMargin: 400,
    spread: true,
    routeOnly: [],
};

/**
 * Routes each connector in right angles from a side of its source shape to a side of its target shape, around the
 * obstacles. Each connector is routed on its own, so a change to one connector moves no other route except where
 * they share a track. Then the segments that share a track are spread apart.
 *
 * Where the shapes are too close for the buffer, the connector is routed again with half the buffer, then with none.
 */
export function routeConnectors(shapes: Shape[], connectors: Connector[], options: RouterOptions = {}): RouteResult {
    const o = { ...DEFAULTS, ...options };
    const byId = new Map(shapes.map((shape) => [shape.id, shape]));
    const obstacles = shapes.filter((shape) => (shape.kind ?? 'obstacle') === 'obstacle');
    const clusters = shapes.filter((shape) => shape.kind === 'cluster');
    const costs = { bend: o.bendPenalty, cluster: o.clusterCrossingPenalty, maxExpansions: o.maxExpansions };

    const valid = connectors.filter((c) => byId.has(c.source.shape) && byId.has(c.target.shape) && c.source.shape !== c.target.shape);
    const failed = connectors.filter((c) => !valid.includes(c) && (!options.routeOnly || options.routeOnly.includes(c.id))).map((c) => c.id);
    const portsAt = (buffer: number, end: Connector['source']) => portsOf(byId.get(end.shape)!, end.sides ?? ALL_SIDES, buffer);

    const grids = new Map<number, Grid>();
    const gridFor = (buffer: number) => {
        let grid = grids.get(buffer);
        if (!grid) {
            const ports: Port[] = valid.flatMap((c) => [...portsAt(buffer, c.source), ...portsAt(buffer, c.target)]);
            grid = new Grid(obstacles, clusters, buffer, ports.map((port) => port.out));
            grids.set(buffer, grid);
        }
        return grid;
    };
    const buffers = [...new Set([o.buffer, o.buffer / 2, 0])];

    const only = options.routeOnly ? new Set(options.routeOnly) : undefined;
    const routed: { id: string; points: Point[]; ends: RouteEnds }[] = [];
    for (const connector of only ? valid.filter((c) => only.has(c.id)) : valid) {
        let points: Point[] | undefined;
        for (const buffer of buffers) {
            const grid = gridFor(buffer);
            const sources = portsAt(buffer, connector.source).filter((port) => !grid.blocked(port.out.x, port.out.y));
            const targets = portsAt(buffer, connector.target).filter((port) => !grid.blocked(port.out.x, port.out.y));
            // A port that the buffer of a shape beside it covers leads nowhere, and a search without ports would
            // look through the whole grid before it gives up.
            if (sources.length === 0 || targets.length === 0) continue;
            // Near its ends first, which is where nearly every route lies, then anywhere.
            points = search(grid, sources, targets, costs, windowAround([...sources, ...targets], o.windowMargin))
                ?? search(grid, sources, targets, costs);
            if (points) break;
        }
        if (!points) {
            failed.push(connector.id);
            continue;
        }
        routed.push({ id: connector.id, points, ends: { source: byId.get(connector.source.shape)!, target: byId.get(connector.target.shape)! } });
    }

    const routes = new Map(routed.map((r) => [r.id, r.points]));
    return { routes: o.spread ? spreadRoutes(shapes, connectors, routes, options) : routes, failed };
}

/**
 * Spreads apart the segments that share a track, `spacing` apart, as `routeConnectors` does. Use it to join routes
 * that were routed in parts with `spread: false`, for example in several workers.
 */
export function spreadRoutes(shapes: Shape[], connectors: Connector[], routes: Map<string, Point[]>, options: RouterOptions = {}): Map<string, Point[]> {
    const spacing = options.spacing ?? DEFAULTS.spacing;
    const byId = new Map(shapes.map((shape) => [shape.id, shape]));
    const obstacles = shapes.filter((shape) => (shape.kind ?? 'obstacle') === 'obstacle');
    const routed = connectors.filter((c) => routes.has(c.id));
    const nudged = nudge(
        routed.map((c) => routes.get(c.id)!),
        routed.map((c) => ({ source: byId.get(c.source.shape)!, target: byId.get(c.target.shape)! })),
        obstacles,
        spacing,
    );
    return new Map(routed.map((c, i) => [c.id, nudged[i]]));
}
