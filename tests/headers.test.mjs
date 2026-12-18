import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the Content Security Policy allows the inline script of index.html, and only it', () => {
  const scripts = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const policy = read('public/_headers').match(/Content-Security-Policy: (.*)/)[1];
  const allowed = [...policy.matchAll(/'(sha256-[^']+)'/g)].map((m) => m[1]);
  const hashes = scripts.map((code) => `sha256-${createHash('sha256').update(code).digest('base64')}`);
  assert.deepEqual(allowed, hashes);
});

test('index.html has no inline event handler, which the policy would refuse', () => {
  assert.doesNotMatch(read('index.html'), /\son[a-z]+=/i);
});

test('the policy refuses framing, plugins and code from elsewhere', () => {
  const policy = read('public/_headers').match(/Content-Security-Policy: (.*)/)[1];
  assert.match(policy, /frame-ancestors 'none'/);
  assert.match(policy, /object-src 'none'/);
  assert.doesNotMatch(policy.match(/script-src ([^;]*)/)[1], /https:|'unsafe-inline'|'unsafe-eval'/);
});

test('the app asks search engines and crawlers to stay away', () => {
  assert.match(read('public/_headers'), /X-Robots-Tag: noindex, nofollow/);
  assert.match(read('index.html'), /<meta name="robots" content="noindex, nofollow/);
  assert.match(read('public/robots.txt'), /User-agent: \*\nDisallow: \/\n/);
});

test('map tiles send the site origin, without which OpenStreetMap refuses them', () => {
  const map = read('src/components/MapView.tsx');
  assert.match(map, /referrerPolicy: 'strict-origin'/);
});
