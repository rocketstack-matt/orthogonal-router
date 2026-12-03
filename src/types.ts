export interface Point {
    x: number;
    y: number;
}

export interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

export type Side = 'top' | 'right' | 'bottom' | 'left';

export interface Shape extends Box {
    id: string;
    /**
     * `obstacle` (the default): connectors go around the shape.
     * `cluster`: a group drawn around other shapes. Connectors may cross it, but each entry costs
     * `clusterCrossingPenalty`, so a connector goes around a cluster that it does not start or end in.
     */
    kind?: 'obstacle' | 'cluster';
}

export interface ConnectorEnd {
    /** The id of the shape. */
    shape: string;
    /** The sides the connector may attach to. Default: all four. */
    sides?: Side[];
}

export interface Connector {
    id: string;
    source: ConnectorEnd;
    target: ConnectorEnd;
}

export interface RouterOptions {
    /** The clear space kept around each obstacle. Default 8. */
    buffer?: number;
    /** The cost of a bend, in the same units as length. Default 40. */
    bendPenalty?: number;
    /** The cost of each entry into a cluster. Default 400. */
    clusterCrossingPenalty?: number;
    /** The distance between parallel segments that share a track. Default 6. */
    spacing?: number;
    /** The search steps allowed for one connector before it fails. Default 200000. */
    maxExpansions?: number;
    /**
     * How far a route may first stray from the box around its ends. Only when no route lies in that area does the
     * search use the whole diagram. Default 400.
     */
    windowMargin?: number;
}

export interface RouteResult {
    /** Each routed connector's points, from the source shape's border to the target shape's border. */
    routes: Map<string, Point[]>;
    /** The connectors with no route: an unknown shape, a loop, or no path. */
    failed: string[];
}
