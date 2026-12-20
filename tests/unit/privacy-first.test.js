const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');

test('shared page generator includes only the approved Cloudflare Web Analytics beacon', () => {
  const generator = fs.readFileSync(path.join(root, 'scripts/sync-site.js'), 'utf8');

  assert.match(generator, /cloudflare-analytics\.js/);
  assert.doesNotMatch(generator, /`\$\{prefix\}analytics\.js`/);
  assert.doesNotMatch(generator, /`\$\{prefix\}cookie-consent\.js`/);
  assert.doesNotMatch(generator, /googletagmanager\.com/);
});

test('Cloudflare beacon loads only on the HTTPS production host', () => {
  const source = fs.readFileSync(path.join(root, 'cloudflare-analytics.js'), 'utf8');
  for (const [protocol, hostname, expected] of [['https:', 'kreativtools.com', true], ['http:', 'kreativtools.com', false], ['http:', '127.0.0.1', false], ['http:', 'localhost', false], ['file:', '', false], ['https:', 'example.com', false]]) {
    const scripts = [];
    const document = { createElement: () => ({ setAttribute(name, value) { this[name] = value; } }), head: { appendChild: (element) => scripts.push(element) } };
    vm.runInNewContext(source, { location: { protocol, hostname }, document });
    assert.equal(scripts.length, Number(expected), `${protocol}//${hostname}`);
    if (expected) {
      assert.equal(scripts[0].src, 'https://static.cloudflareinsights.com/beacon.min.js');
      assert.equal(JSON.parse(scripts[0]['data-cf-beacon']).token, 'f7acecd16c454cfbbb4704b4e665a173');
      assert.equal(scripts[0].type, 'module');
    }
  }
});

test('Google Analytics implementation is not present', () => {
  assert.equal(fs.existsSync(path.join(root, 'analytics.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'cookie-consent.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'worker', 'analytics-worker.mjs')), false);
  assert.equal(fs.existsSync(path.join(root, 'ads.txt')), false);
  assert.equal(fs.existsSync(path.join(root, '.env.example')), false);
});

test('homepage omits the redundant breadcrumb but retains site navigation', () => {
  const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const breadcrumbs = home.match(/<nav class="breadcrumbs(?:\s+[^"]*)?" aria-label="Breadcrumb">/g) || [];
  assert.equal(breadcrumbs.length, 0);
  assert.match(home, /<nav id="primaryNav"/);
});
