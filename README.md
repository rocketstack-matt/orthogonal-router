# orthogonal-router

Routes connectors between rectangles in right angles, around obstacles, and spreads apart the lines that share a track. It has no dependencies and is licensed under Apache-2.0.

```sh
npm install orthogonal-router
```

## Example

A small architecture: two clients, a backend group with four services, and an audit log outside the group.

![Eight connectors routed around the boxes of a small architecture](docs/example.svg)

```js
import { routeConnectors } from 'orthogonal-router';

const shapes = [
    { id: 'web', x: 40, y: 40, width: 140, height: 50 },
    { id: 'mobile', x: 260, y: 40, width: 140, height: 50 },
    // A group drawn around other shapes. Connectors may cross it, at a cost.
    { id: 'backend', kind: 'cluster', x: 20, y: 150, width: 560, height: 290 },
    { id: 'api', x: 60, y: 200, width: 140, height: 50 },
    { id: 'cache', x: 230, y: 290, width: 140, height: 50 },
    { id: 'auth', x: 400, y: 200, width: 140, height: 50 },
    { id: 'orders', x: 60, y: 370, width: 140, height: 50 },
    { id: 'db', x: 400, y: 370, width: 140, height: 50 },
    { id: 'audit', x: 660, y: 40, width: 140, height: 50 },
];

const connectors = [
    { id: 'web-api', source: { shape: 'web' }, target: { shape: 'api' } },
    { id: 'mobile-api', source: { shape: 'mobile' }, target: { shape: 'api' } },
    { id: 'api-auth', source: { shape: 'api' }, target: { shape: 'auth' } },
    { id: 'api-db', source: { shape: 'api' }, target: { shape: 'db' } },
    { id: 'orders-db', source: { shape: 'orders' }, target: { shape: 'db' } },
    { id: 'auth-db', source: { shape: 'auth' }, target: { shape: 'db' } },
    // `sides` limits where a connector may attach.
    { id: 'db-audit', source: { shape: 'db', sides: ['right'] }, target: { shape: 'audit' } },
    { id: 'web-audit', source: { shape: 'web', sides: ['top'] }, target: { shape: 'audit', sides: ['top'] } },
];

const { routes, failed } = routeConnectors(shapes, connectors, { buffer: 12, spacing: 14 });

// Each route is a list of points from the border of the source to the border of the target, so it draws as a polyline.
const lines = [...routes.values()].map(
    (points) => `<polyline points="${points.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#2563eb"/>`,
);
```

In the diagram:

- **API → Database** goes around **Cache**, which is an obstacle.
- **API → Auth** and **API → Database** leave the same side of **API**, and **Orders → Database** and **API → Database** enter the same side of **Database**. The router spreads them `spacing` apart.
- **Database → Audit log** may leave only the right side of **Database**, and **Web app → Audit log** may use only the top sides, so it runs above the top row.
- **Mobile app → API** and **Web app → API** cross into the **Backend** cluster once each, as **API** is in it.

`npm run example` runs [examples/architecture.mjs](examples/architecture.mjs), which routes this architecture and writes the diagram to `docs/example.svg`. CI fails when the diagram no longer matches the router's output.

## How it works

- An `obstacle` shape (the default) is never crossed. A `cluster` shape, such as a group drawn around other shapes, may be crossed, at a cost for each entry.
- Each connector attaches to the middle of a side. `sides` limits which sides it may use.
- The search is A* over a sparse orthogonal visibility grid, with a cost for length, bends and cluster entries. Then the segments that share a track are spread `spacing` apart, in the order that crosses the fewest other segments.
- The result is deterministic: the same input gives the same routes.

## Options

| Option | Default | |
|---|---|---|
| `buffer` | 8 | Clear space around each obstacle |
| `bendPenalty` | 40 | Cost of a bend |
| `clusterCrossingPenalty` | 400 | Cost of each cluster entry |
| `spacing` | 6 | Distance between parallel segments on one track |
| `maxExpansions` | 200000 | Search limit for one connector |
| `windowMargin` | 400 | How far a route may first stray from the box around its ends; the whole diagram is searched only when that area has no route |
| `spread` | true | Spread apart the segments that share a track; set false when you route in parts |
| `routeOnly` | all | Route only the connectors with these ids; the others still shape the grid |

## Routing in parts

Each connector is routed on its own, so a large diagram can be routed in several workers. Give each worker all the connectors, with `spread: false` and its part in `routeOnly`. Then join the parts and call `spreadRoutes(shapes, connectors, routes, options)` once. The result is the same as one `routeConnectors` call.

## Releasing

1. Set the new version in `package.json` with `npm version <version> --no-git-tag-version`, and merge it to `main`.
2. Publish a GitHub release with the tag `v<version>`, for example `v0.2.0`.

The `Publish` workflow then checks that the tag matches the version, runs the tests and the build, and publishes the package to npm with provenance. It uses npm trusted publishing, so it needs no npm token. The package's trusted publisher on npmjs.com must name this repository and the workflow file `publish.yml`.
