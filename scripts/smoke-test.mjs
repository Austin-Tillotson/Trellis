// Post-deploy smoke test: checks the live site end to end through CloudFront.
//
//   node scripts/smoke-test.mjs <site-url> [expected-version]
//
// Checks that the site serves the app, deep links fall back to it, /api/health reports the
// database as reachable (and the expected version, if given), GraphQL refuses requests without a
// token, and a demo sign-in gets a token that GraphQL accepts. Retries for a while first: right
// after a deploy, Lambda cold starts and Neon waking up add a few seconds.
//
// The sign-in check needs the Cognito demo users, which the seed creates. In a brand-new
// environment, run the "Reseed demo data" workflow once before this passes.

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

/** Sends a GraphQL query through CloudFront, with an access token if one is given. */
function postGraphql(query, accessToken) {
  return fetch(`${base}/api/graphql`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(accessToken && { authorization: `Bearer ${accessToken}` }),
    },
    body: JSON.stringify({ query }),
  });
}

/** Checks that the API's authorizer refuses a GraphQL request without a token. */
async function checkGraphqlNeedsToken() {
  const res = await postGraphql('{ health { status } }');
  assert(res.status === 401, `/api/graphql without a token: expected 401, got ${res.status}`);
}

/** Signs in as the demo employee, then checks GraphQL knows who that is and reaches the database. */
async function checkSignedInGraphql() {
  const signIn = await fetch(`${base}/api/auth/demo`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'EMPLOYEE' }),
  });
  assert(signIn.status === 200, `/api/auth/demo: expected 200, got ${signIn.status}`);
  const { accessToken } = await signIn.json();

  const res = await postGraphql('{ me { role } health { db } }', accessToken);
  assert(res.status === 200, `/api/graphql: expected 200, got ${res.status}`);
  const { data, errors } = await res.json();
  assert(!errors, `/api/graphql: ${JSON.stringify(errors)}`);
  assert(data?.me?.role === 'EMPLOYEE', `/api/graphql: me.role is ${data?.me?.role}`);
  assert(data?.health?.db === 'ok', `/api/graphql: database is ${data?.health?.db}`);
}

for (let attempt = 1; ; attempt++) {
  try {
    await checkPage('/');
    await checkPage('/smoke-test/deep-link');
    const health = await checkHealth();
    await checkGraphqlNeedsToken();
    await checkSignedInGraphql();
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
