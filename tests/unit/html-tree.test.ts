import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'parse5';
import { elements, metaValues, sitemapLocations } from '../../src/integrations/html-tree.ts';

test('metadata reads by name or property, whatever its case, and a missing content reads as empty', () => {
  const nodes = elements(
    parse('<meta NAME="Description" content="A"><meta property="og:title" content="B"><meta name="description">'),
  );
  assert.deepEqual(metaValues(nodes, 'description'), ['A', '']);
  assert.deepEqual(metaValues(nodes, 'og:title'), ['B']);
  assert.deepEqual(metaValues(nodes, 'robots'), []);
});

test('a sitemap lists its locations, and any other document is refused', () => {
  const index =
    '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://example.test/sitemap-0.xml</loc></sitemap></sitemapindex>';
  assert.deepEqual(sitemapLocations(index, 'sitemapindex'), ['https://example.test/sitemap-0.xml']);
  assert.throws(() => sitemapLocations(index, 'urlset'), /Expected urlset XML/);
  assert.throws(() => sitemapLocations('Not found', 'sitemapindex'), /Expected sitemapindex XML/);
});
