# orthogonal-router

Routes connectors between rectangles in right angles, around obstacles, and spreads apart the lines that share a track. It has no dependencies and is licensed under Apache-2.0.

```ts
import { routeConnectors } from 'orthogonal-router';

const { routes, failed } = routeConnectors(
    [
        { id: 'a', x: 0, y: 0, width: 120, height: 60 },
        { id: 'b', x: 400, y: 200, width: 120, height: 60 },
        { id: 'group', kind: 'cluster', x: 380, y: 180, width: 160, height: 100 },
    ],
    [{ id: 'a-b', source: { shape: 'a' }, target: { shape: 'b' } }],
);
// routes.get('a-b'): the points from the border of `a` to the border of `b`
```

- An `obstacle` shape (the default) is never crossed. A `cluster` shape, such as a group drawn around other shapes, may be crossed, at a cost for each entry.
- Each connector attaches to the middle of a side. `sides` limits which sides it may use.
- The search is A* over a sparse orthogonal visibility grid, with a cost for length, bends and cluster entries. Then the segments that share a track are spread `spacing` apart, in the order that crosses the fewest other segments.
- The result is deterministic: the same input gives the same routes.

| Option | Default | |
|---|---|---|
| `buffer` | 8 | Clear space around each obstacle |
| `bendPenalty` | 40 | Cost of a bend |
| `clusterCrossingPenalty` | 400 | Cost of each cluster entry |
| `spacing` | 6 | Distance between parallel segments on one track |
| `maxExpansions` | 200000 | Search limit for one connector |
| `windowMargin` | 400 | How far a route may first stray from the box around its ends; the whole diagram is searched only when that area has no route |
