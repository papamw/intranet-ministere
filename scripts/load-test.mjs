#!/usr/bin/env node
// Test de charge reproductible (ENF-01, ENF-02) : N connexions simultanées, chacune parcourt les pages courantes.
//   BASE=http://localhost:8080 LOAD_ID=<matricule> LOAD_PASSWORD=<mot de passe> [USERS=100] [ROUNDS=10] [THINK_MS=4000] [RAMP_MS=10000] node scripts/load-test.mjs
// Tous les utilisateurs virtuels partagent un compte : lancer l'API avec RATE_LIMIT_FACTOR=100 (limites par compte).
// THINK_MS=0 : saturation, sans temps de lecture. Sans dépendance. Le compte doit avoir changé son mot de passe provisoire. Ne jamais lancer sur la production.
const BASE = process.env.BASE ?? 'http://localhost:8080';
const ID = process.env.LOAD_ID;
const PASSWORD = process.env.LOAD_PASSWORD;
const USERS = Number(process.env.USERS ?? 100);
const ROUNDS = Number(process.env.ROUNDS ?? 10);
// Temps de lecture entre deux pages (un agent ne clique pas sans arrêt) ; 0 = saturation.
const THINK_MS = Number(process.env.THINK_MS ?? 4000);
// Arrivée étalée des agents (RAMP_MS) : 0 = tout le monde se connecte à la même milliseconde.
const RAMP_MS = Number(process.env.RAMP_MS ?? 10000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!ID || !PASSWORD) {
  console.error('LOAD_ID et LOAD_PASSWORD sont requis.');
  process.exit(2);
}

const samples = new Map(); // nom -> [ms]
const errors = new Map();
const record = (name, ms, ok) => {
  (samples.get(name) ?? samples.set(name, []).get(name)).push(ms);
  if (!ok) errors.set(name, (errors.get(name) ?? 0) + 1);
};
async function timed(name, url, init) {
  const t = performance.now();
  try {
    const res = await fetch(BASE + url, init);
    await res.arrayBuffer();
    record(name, performance.now() - t, res.ok);
    return res;
  } catch {
    record(name, performance.now() - t, false);
    return null;
  }
}
const pct = (arr, p) =>
  arr.slice().sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))];

async function user() {
  if (RAMP_MS) await sleep(Math.random() * RAMP_MS);
  const res = await timed('POST /api/auth/login', '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier: ID, password: PASSWORD }),
  });
  const cookie = res?.headers
    .getSetCookie?.()
    .map((c) => c.split(';')[0])
    .join('; ');
  if (!cookie) return;
  const get = (name, url) => timed(name, url, { headers: { cookie } });
  for (let i = 0; i < ROUNDS; i++) {
    await get('GET /api/menu', '/api/menu');
    await get('GET /api/news', '/api/news');
    await get('GET /api/documents/spaces', '/api/documents/spaces');
    await get('GET /api/tools', '/api/tools');
    await get('GET /api/applications', '/api/applications');
    await get('SEARCH /api/search', '/api/search?q=reunion');
    await get('GET /api/directory', '/api/directory?q=a');
    await get('GET / (page)', '/');
    if (THINK_MS) await sleep(THINK_MS * (0.5 + Math.random()));
  }
}

const start = performance.now();
await Promise.all(Array.from({ length: USERS }, user));
const total = (performance.now() - start) / 1000;

let failed = false;
console.log(
  `\n${USERS} utilisateurs × ${ROUNDS} pages, lecture ${THINK_MS} ms, ${total.toFixed(1)} s\n`,
);
console.log(
  'requête'.padEnd(26),
  'n'.padStart(6),
  'p50'.padStart(7),
  'p95'.padStart(7),
  'p99'.padStart(7),
  'erreurs'.padStart(8),
);
for (const [name, a] of [...samples].sort()) {
  const e = errors.get(name) ?? 0;
  const p95 = pct(a, 95);
  const limit = name.startsWith('SEARCH') ? 1000 : name.includes('(page)') ? 2000 : 300;
  const bad = p95 > limit || e > 0;
  failed ||= bad;
  console.log(
    name.padEnd(26),
    String(a.length).padStart(6),
    pct(a, 50).toFixed(0).padStart(7),
    p95.toFixed(0).padStart(7),
    pct(a, 99).toFixed(0).padStart(7),
    String(e).padStart(8),
    bad ? `  ← dépasse ${limit} ms ou erreurs` : '',
  );
}
console.log(
  failed
    ? '\nÉCHEC : seuil ENF-02 dépassé ou erreurs.'
    : '\nOK : ENF-01 et ENF-02 respectés sur ce matériel.',
);
process.exit(failed ? 1 : 0);
