// Post-deploy smoke test: checks the live site end to end through CloudFront.
//
//   node scripts/smoke-test.mjs <site-url> [expected-version]
//
// Checks that the site serves the app, deep links fall back to it, /api/health reports the
// database as reachable (and the expected version, if given), GraphQL answers, and the demo
// sign-in route is wired up. Retries for a while first: right after a deploy, Lambda cold starts
// and Neon waking up add a few seconds.

const [siteUrl, expectedVersion] = process.argv.slice(2);
if (!siteUrl) {
  console.error('Usage: node scripts/smoke-test.mjs <site-url> [expected-version]');
  process.exit(2);
}
const base = siteUrl.replace(/\/+$/, '');

const ATTEMPTS = 10;
const DELAY_MS = 6_000;

/** Fails a check with a readable message. */
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** Fetches a page and checks it's the app's HTML shell. */
async function checkPage(path) {
  const res = await fetch(`${base}${path}`);
  const body = await res.text();
  assert(res.status === 200, `${path}: expected 200, got ${res.status}`);
  assert(body.includes('<div id="root">'), `${path}: response isn't the app's index.html`);
}

/** Checks /api/health: up, database reachable, and running the expected version. */
async function checkHealth() {
  const res = await fetch(`${base}/api/health`);
  assert(res.status === 200, `/api/health: expected 200, got ${res.status}`);
  const health = await res.json();
  assert(health.status === 'ok', `/api/health: status is ${health.status}`);
  assert(health.db === 'ok', `/api/health: database is ${health.db}`);
  if (expectedVersion) {
    assert(
      health.version === expectedVersion,
      `/api/health: version is ${health.version}, expected ${expectedVersion}`,
    );
  }
  return health;
}

/** Checks that a GraphQL query reaches the API through CloudFront and returns data. */
async function checkGraphql() {
  const res = await fetch(`${base}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: '{ health { status db } }' }),
  });
  assert(res.status === 200, `/api/graphql: expected 200, got ${res.status}`);
  const { data, errors } = await res.json();
  assert(!errors, `/api/graphql: ${JSON.stringify(errors)}`);
  assert(data?.health?.db === 'ok', `/api/graphql: database is ${data?.health?.db}`);
}

/**
 * Checks that demo sign-in reaches its Lambda. Sends an invalid role, which the Lambda rejects with
 * 400 before touching Cognito, so this works even before the seed has created the demo users.
 */
async function checkDemoSignInRoute() {
  const res = await fetch(`${base}/api/auth/demo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'SMOKE_TEST' }),
  });
  assert(res.status === 400, `/api/auth/demo: expected 400 for a bad role, got ${res.status}`);
}

for (let attempt = 1; ; attempt++) {
  try {
    await checkPage('/');
    await checkPage('/smoke-test/deep-link');
    const health = await checkHealth();
    await checkGraphql();
    await checkDemoSignInRoute();
    console.log(`Smoke test passed: ${base} is serving version ${health.version}.`);
    break;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (attempt >= ATTEMPTS) {
      console.error(`Smoke test failed after ${ATTEMPTS} attempts: ${message}`);
      process.exit(1);
    }
    console.log(`Attempt ${attempt} failed (${message}); retrying in ${DELAY_MS / 1000}s…`);
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
  }
}
