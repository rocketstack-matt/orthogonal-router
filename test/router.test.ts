import { describe, expect, it } from 'vitest';
import { routeConnectors, spreadRoutes, type Box, type Point, type Shape } from '../src/index.ts';

const crosses = (a: Point, b: Point, box: Box) =>
    Math.max(a.x, b.x) > box.x + 0.5 && Math.min(a.x, b.x) < box.x + box.width - 0.5
    && Math.max(a.y, b.y) > box.y + 0.5 && Math.min(a.y, b.y) < box.y + box.height - 0.5;

const onBorder = (p: Point, b: Box) =>
    ((Math.abs(p.x - b.x) < 0.5 || Math.abs(p.x - b.x - b.width) < 0.5) && p.y >= b.y - 0.5 && p.y <= b.y + b.height + 0.5)
    || ((Math.abs(p.y - b.y) < 0.5 || Math.abs(p.y - b.y - b.height) < 0.5) && p.x >= b.x - 0.5 && p.x <= b.x + b.width + 0.5);

function check(shapes: Shape[], route: Point[], source: string, target: string) {
    const byId = new Map(shapes.map((s) => [s.id, s]));
    expect(onBorder(route[0], byId.get(source)!), 'starts on the source border').toBe(true);
    expect(onBorder(route[route.length - 1], byId.get(target)!), 'ends on the target border').toBe(true);
    for (let i = 0; i + 1 < route.length; i++) {
        const [a, b] = [route[i], route[i + 1]];
        expect(Math.abs(a.x - b.x) < 1e-6 || Math.abs(a.y - b.y) < 1e-6, `segment ${i} is orthogonal`).toBe(true);
        for (const s of shapes) {
            if (s.kind === 'cluster' || s.id === source || s.id === target) continue;
            expect(crosses(a, b, s), `segment ${i} crosses ${s.id}`).toBe(false);
        }
    }
}

describe('routeConnectors', () => {
    it('goes around an obstacle between the two ends', () => {
        const shapes: Shape[] = [
            { id: 'a', x: 0, y: 0, width: 100, height: 50 },
            { id: 'wall', x: 150, y: -100, width: 40, height: 250 },
            { id: 'b', x: 250, y: 0, width: 100, height: 50 },
        ];
        const { routes, failed } = routeConnectors(shapes, [{ id: 'e', source: { shape: 'a' }, target: { shape: 'b' } }]);
        expect(failed).toEqual([]);
        check(shapes, routes.get('e')!, 'a', 'b');
    });

    it('draws a straight line when nothing is in the way', () => {
        const shapes: Shape[] = [
            { id: 'a', x: 0, y: 0, width: 100, height: 50 },
            { id: 'b', x: 0, y: 200, width: 100, height: 50 },
        ];
        const { routes } = routeConnectors(shapes, [{ id: 'e', source: { shape: 'a' }, target: { shape: 'b' } }]);
        expect(routes.get('e')).toEqual([{ x: 50, y: 50 }, { x: 50, y: 200 }]);
    });

    it('keeps to the sides it is given', () => {
        const shapes: Shape[] = [
            { id: 'a', x: 0, y: 0, width: 100, height: 50 },
            { id: 'b', x: 300, y: 0, width: 100, height: 50 },
        ];
        const { routes } = routeConnectors(shapes, [{ id: 'e', source: { shape: 'a', sides: ['bottom'] }, target: { shape: 'b', sides: ['bottom'] } }]);
        const r = routes.get('e')!;
        expect(r[0].y).toBe(50);
        expect(r[r.length - 1].y).toBe(50);
        check(shapes, r, 'a', 'b');
    });

    it('goes around a cluster that it does not start or end in', () => {
        const shapes: Shape[] = [
            { id: 'a', x: 0, y: 0, width: 100, height: 50 },
            { id: 'group', kind: 'cluster', x: 150, y: -50, width: 100, height: 150 },
            { id: 'b', x: 300, y: 0, width: 100, height: 50 },
        ];
        const { routes } = routeConnectors(shapes, [{ id: 'e', source: { shape: 'a' }, target: { shape: 'b' } }]);
        const r = routes.get('e')!;
        const group = shapes[1];
        for (let i = 0; i + 1 < r.length; i++) expect(crosses(r[i], r[i + 1], group), `segment ${i} enters the cluster`).toBe(false);
    });

    it('spreads apart connectors that would share a track', () => {
        const shapes: Shape[] = [
            { id: 'a', x: 0, y: 0, width: 200, height: 50 },
            { id: 'b', x: 0, y: 300, width: 200, height: 50 },
            { id: 'c', x: 300, y: 0, width: 200, height: 50 },
            { id: 'd', x: 300, y: 300, width: 200, height: 50 },
        ];
        const connectors = [
            { id: 'ad', source: { shape: 'a', sides: ['bottom' as const] }, target: { shape: 'd', sides: ['top' as const] } },
            { id: 'bc', source: { shape: 'b', sides: ['top' as const] }, target: { shape: 'c', sides: ['bottom' as const] } },
        ];
        const { routes } = routeConnectors(shapes, connectors);
        const horizontal = (r: Point[]) => r.slice(1).flatMap((p, i) => (Math.abs(p.y - r[i].y) < 1e-6 && Math.abs(p.x - r[i].x) > 1e-6 ? [p.y] : []));
        const ys = [...horizontal(routes.get('ad')!), ...horizontal(routes.get('bc')!)];
        expect(new Set(ys).size).toBe(ys.length);
        for (const c of connectors) check(shapes, routes.get(c.id)!, c.source.shape, c.target.shape);
    });

    it('reports a connector with an unknown shape or a loop', () => {
        const shapes: Shape[] = [{ id: 'a', x: 0, y: 0, width: 10, height: 10 }];
        const { failed } = routeConnectors(shapes, [
            { id: 'missing', source: { shape: 'a' }, target: { shape: 'x' } },
            { id: 'loop', source: { shape: 'a' }, target: { shape: 'a' } },
        ]);
        expect(failed.sort()).toEqual(['loop', 'missing']);
    });

    it('routes between shapes closer than the buffer', () => {
        const shapes: Shape[] = [
            { id: 'a', x: 0, y: 0, width: 100, height: 50 },
            { id: 'b', x: 0, y: 54, width: 100, height: 50 },
        ];
        const { routes, failed } = routeConnectors(shapes, [{ id: 'e', source: { shape: 'a' }, target: { shape: 'b' } }]);
        expect(failed).toEqual([]);
        check(shapes, routes.get('e')!, 'a', 'b');
    });

    it('routes a grid of 100 shapes with 150 connectors around every shape, the same each time', () => {
        const shapes: Shape[] = [];
        for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) shapes.push({ id: `n${i}-${j}`, x: j * 180, y: i * 120, width: 120, height: 60 });
        let seed = 7;
        const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
        const connectors = Array.from({ length: 150 }, (_, k) => {
            const s = shapes[Math.floor(rand() * 100)].id;
            let t = s;
            while (t === s) t = shapes[Math.floor(rand() * 100)].id;
            return { id: `e${k}`, source: { shape: s }, target: { shape: t } };
        });
        const first = routeConnectors(shapes, connectors);
        expect(first.failed).toEqual([]);
        for (const c of connectors) check(shapes, first.routes.get(c.id)!, c.source.shape, c.target.shape);
        expect(routeConnectors(shapes, connectors).routes).toEqual(first.routes);
    });

    it('gives the same routes when the connectors are routed in parts and then spread', () => {
        // Three lines leave the same side of a and share a track, so the spread moves them. Each part alone would
        // build a grid without the ports of the other part.
        const shapes: Shape[] = [
            { id: 'a', x: 0, y: 0, width: 100, height: 50 },
            { id: 'b', x: 300, y: 200, width: 100, height: 50 },
            { id: 'c', x: 300, y: 320, width: 100, height: 50 },
            { id: 'd', x: 160, y: 120, width: 60, height: 300 },
            { id: 'e', x: 450, y: -150, width: 100, height: 50 },
        ];
        const connectors = [
            { id: 'ab', source: { shape: 'a' }, target: { shape: 'b' } },
            { id: 'ac', source: { shape: 'a' }, target: { shape: 'c' } },
            { id: 'ae', source: { shape: 'a' }, target: { shape: 'e' } },
            { id: 'cb', source: { shape: 'c' }, target: { shape: 'b' } },
        ];
        const whole = routeConnectors(shapes, connectors);
        const parts = [['ab', 'cb'], ['ac', 'ae']].map((routeOnly) => routeConnectors(shapes, connectors, { spread: false, routeOnly }));
        const joined = new Map(parts.flatMap((part) => [...part.routes]));
        expect(parts.flatMap((part) => part.failed)).toEqual([]);
        expect([...parts[0].routes.keys()].sort()).toEqual(['ab', 'cb']);
        expect(spreadRoutes(shapes, connectors, joined)).toEqual(whole.routes);
    });
});
