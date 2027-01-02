// Fixture tests of the guards, run by e2e/guards/guards.spec.ts in a nested Playwright. Those whose
// titles start with "passes:" must pass; every other one must fail, and only because a guard saw
// what it did — each catches its own errors, so no other assertion can make it fail.
import { createServer } from 'node:http';
import { expect, test } from '../../support/test.ts';

/** A remote address that never answers: TEST-NET-1 is reserved for documentation (RFC 5737). */
const REMOTE = '192.0.2.1';

const PAGE = '<!doctype html><html lang="en"><title>Guards</title><main><h1>Guards</h1></main>';
let timesAsked = 0;
const server = createServer((request, response) => {
  // Seen from outside, a navigation that WebKit loses is one that gets no answer.
  if (request.url === '/lost-once' && ++timesAsked === 1) return;
  response.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    // As on the deployed site until M12: a violation is reported, and nothing is stopped.
    ...(request.url === '/trusted-types' && {
      'content-security-policy-report-only':
        "require-trusted-types-for 'script'; report-to nowhere",
    }),
  });
  response.end(PAGE);
});

test.beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error === undefined) resolve();
      else reject(error);
    });
  });
});

function origin(): string {
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The server is not on TCP.');
  return `http://127.0.0.1:${String(address.port)}`;
}

/** Runs in the page: fetches `url` and says whether the server behind it answered. */
function fetchOutcome(url: string): Promise<string> {
  return fetch(url).then(
    (response) => (response.ok ? 'answered' : 'stopped'),
    () => 'stopped',
  );
}

test('passes: pages, data and requests on loopback', async ({ page, request }) => {
  await page.goto(origin());
  const status = await page.evaluate(async (url) => (await fetch(url)).status, origin());
  const local = await page.evaluate(async () => {
    const blob = URL.createObjectURL(new Blob(['blob']));
    return [await (await fetch('data:text/plain,data')).text(), await (await fetch(blob)).text()];
  });
  // `localhost` bypasses the trap; Playwright resolves it with a lookup function of its own.
  const named = origin().replace('127.0.0.1', 'localhost');
  const fromTest = [await request.get(origin()), await request.get(named)];
  const fromNode = [await fetch(origin()), await fetch(named)];

  expect(status).toBe(200);
  expect(local).toEqual(['data', 'blob']);
  expect(fromTest.map((response) => response.status())).toEqual([200, 200]);
  expect(fromNode.map((response) => response.status)).toEqual([200, 200]);
});

test('passes: a first navigation that WebKit loses is made again', async ({
  page,
  browserName,
}, testInfo) => {
  const isWebKit = browserName === 'webkit';
  timesAsked = isWebKit ? 0 : 1;
  await page.goto(`${origin()}/lost-once`);
  await expect(page.getByRole('heading', { name: 'Guards' })).toBeVisible();
  expect(timesAsked).toBe(2);
  expect(testInfo.annotations).toHaveLength(isWebKit ? 1 : 0);
});

test('fails: console.error', async ({ page }) => {
  await page.goto(origin());
  await page.evaluate(() => {
    console.error('M00-13a deliberate console error');
  });
});

test.describe('in a window that is not private', () => {
  test.use({ normalWindow: true });

  test('passes: a file in the private file system', async ({ page }) => {
    await page.goto(origin());
    const kind = await page.evaluate(async () => (await navigator.storage.getDirectory()).kind);
    expect(kind).toBe('directory');
  });

  test('fails: console.error in a window that is not private', async ({ page }) => {
    await page.goto(origin());
    await page.evaluate(() => {
      console.error('M00-09l deliberate console error');
    });
  });

  test('fails: a fetch to a remote address in a window that is not private', async ({ page }) => {
    await page.goto(origin());
    expect(await page.evaluate(fetchOutcome, `http://${REMOTE}/profile.json`)).toBe('stopped');
  });
});

test('fails: console.warn', async ({ page }) => {
  await page.goto(origin());
  await page.evaluate(() => {
    console.warn('M00-13a deliberate console warning');
  });
});

test('fails: a violation of a policy that only reports', async ({ page }) => {
  await page.goto(`${origin()}/trusted-types`);
  const reported = page.waitForEvent('console', (message) =>
    message.text().startsWith('securitypolicyviolation'),
  );
  const title = await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'document.title = "M01-25"';
    document.head.append(script);
    return document.title;
  });
  expect(title).toBe('M01-25');
  await reported;
});

test('fails: an uncaught error', async ({ page }) => {
  await page.goto(origin());
  const uncaught = page.waitForEvent('pageerror');
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('M00-13a deliberate uncaught error');
    });
  });
  await uncaught;
});

test('fails: an unhandled rejection', async ({ page }) => {
  await page.goto(origin());
  const unhandled = page.waitForEvent('pageerror');
  await page.evaluate(() => {
    void Promise.reject(new Error('M00-13a deliberate unhandled rejection'));
  });
  await unhandled;
});

test('fails: a fetch to a remote address that the page catches', async ({ page }) => {
  await page.goto(origin());
  expect(await page.evaluate(fetchOutcome, `http://${REMOTE}/data.json`)).toBe('stopped');
});

test('fails: a recorded redirect to a remote address', async ({ page }) => {
  await page.goto(origin());
  // Recorded like a DOI lookup: the recording answers, but the hop it points to is live.
  await page.route('**/doi/*', (route) =>
    route.fulfill({ status: 302, headers: { location: `http://${REMOTE}/landing` } }),
  );
  expect(await page.evaluate(fetchOutcome, `${origin()}/doi/10.1000-1`)).toBe('stopped');
});

test('fails: a WebSocket to a remote address in a worker', async ({ page }) => {
  await page.goto(origin());
  const outcome = await page.evaluate((url) => {
    const code = `const socket = new WebSocket(${JSON.stringify(url)});
      socket.addEventListener('close', () => postMessage('stopped'));`;
    const worker = new Worker(URL.createObjectURL(new Blob([code])));
    return new Promise<unknown>((resolve) => {
      worker.addEventListener('message', (event) => {
        resolve(event.data);
      });
    });
  }, `wss://${REMOTE}/socket`);
  expect(outcome).toBe('stopped');
});

test('fails: a request the test sends itself', async ({ request }) => {
  const outcome = await request.get(`http://${REMOTE}/api`).then(
    (response) => (response.ok() ? 'answered' : 'stopped'),
    () => 'stopped',
  );
  expect(outcome).toBe('stopped');
});

test("fails: a fetch from the spec's own Node code that it catches", async () => {
  const outcome = await fetch(`http://${REMOTE}/api`).then(
    () => 'answered',
    () => 'stopped',
  );
  expect(outcome).toBe('stopped');
});

test('fails: a request from a context the test opens itself', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin());
  expect(await page.evaluate(fetchOutcome, `http://${REMOTE}/other.json`)).toBe('stopped');
  await context.close();
});
