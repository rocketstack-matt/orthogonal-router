// Routes a small architecture and writes it as an SVG: `npm run example` writes docs/example.svg.
import { writeFileSync } from 'node:fs';
import { routeConnectors } from '../dist/index.js';

const shapes = [
    { id: 'web', x: 40, y: 40, width: 140, height: 50 },
    { id: 'mobile', x: 260, y: 40, width: 140, height: 50 },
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
    { id: 'db-audit', source: { shape: 'db', sides: ['right'] }, target: { shape: 'audit' } },
    { id: 'web-audit', source: { shape: 'web', sides: ['top'] }, target: { shape: 'audit', sides: ['top'] } },
];

const { routes, failed } = routeConnectors(shapes, connectors, { buffer: 12, spacing: 14 });

const labels = {
    web: 'Web app', mobile: 'Mobile app', backend: 'Backend (cluster)', api: 'API', cache: 'Cache',
    auth: 'Auth', orders: 'Orders', db: 'Database', audit: 'Audit log',
};
const box = (s) => s.kind === 'cluster'
    ? `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="12" fill="#f8fafc" stroke="#94a3b8" stroke-width="2" stroke-dasharray="6 4"/>
  <text x="${s.x + 12}" y="${s.y + 22}" font-size="13" fill="#64748b">${labels[s.id]}</text>`
    : `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="8" fill="#ffffff" stroke="#334155" stroke-width="2"/>
  <text x="${s.x + s.width / 2}" y="${s.y + s.height / 2 + 5}" font-size="14" font-weight="600" text-anchor="middle" fill="#0f172a">${labels[s.id]}</text>`;
const line = (points) =>
    `<polyline points="${points.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arrow)"/>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 470" width="840" height="470" font-family="Helvetica, Arial, sans-serif">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/>
    </marker>
  </defs>
  <rect width="840" height="470" fill="#ffffff"/>
  ${shapes.filter((s) => s.kind === 'cluster').map(box).join('\n  ')}
  ${[...routes.values()].map(line).join('\n  ')}
  ${shapes.filter((s) => s.kind !== 'cluster').map(box).join('\n  ')}
</svg>
`;

writeFileSync(new URL('../docs/example.svg', import.meta.url), svg);
console.log(`routed ${routes.size} connectors, failed: ${failed.length ? failed.join(', ') : 'none'}`);
