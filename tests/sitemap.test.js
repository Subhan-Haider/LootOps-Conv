import assert from 'node:assert/strict'
import { test } from 'node:test'
import { llmsText } from '../server/llms.js'
import { crawlSitemap, sitemapXml } from '../server/sitemap.js'
import { publicAddress, websiteUrl } from '../server/public-web.js'

const start = 'https://example.test/'
const response = (body = '', { status = 200, headers = {}, type = 'text/html' } = {}) => ({ status, headers, type, body })

test('sitemap follows page links, respects indexing rules and escapes XML', async () => {
  const pages = new Map([
    ['/robots.txt', response('User-agent: *\nDisallow: /blocked', { type: 'text/plain' })],
    ['/', response('<title>Example &amp; Co</title><meta name="description" content="Example site"><meta property="og:site_name" content="Example"><a href="/article?a=1&amp;b=2#details">Article</a><a href="/blocked">Blocked</a><a href="/duplicate">Alias</a><a href="/noindex">No index</a><a href="https://other.test/">Other</a>')],
    ['/article?a=1&b=2', response('<a href="/#top">Home</a>')],
    ['/duplicate', response('', { status: 302, headers: { location: '/article?a=1&b=2' } })],
    ['/noindex', response('<meta name="robots" content="noindex"><a href="/public">Public</a>')],
    ['/public', response('')]
  ])
  const fetched = []
  const result = await crawlSitemap(start, AbortSignal.timeout(3000), async url => {
    assert.equal(url.origin, 'https://example.test')
    fetched.push(url.pathname)
    return pages.get(url.pathname + url.search)
  })
  assert.deepEqual(result.pages, [start, start + 'article?a=1&b=2', start + 'public'])
  assert.equal(result.blocked, 1)
  assert.ok(!fetched.includes('/blocked'))
  assert.match(result.xml, /\?a=1&amp;b=2<\/loc>/)
  assert.equal(result.xml, sitemapXml(result.pages))
  assert.deepEqual(result.documents[0], { url: start, title: 'Example & Co', description: 'Example site', siteName: 'Example' })
})

test('sitemap ignores credentials, alternate service ports and non-public destinations', () => {
  for (const url of ['file:///document', 'https://user:pass@example.test/', 'https://example.test:8443/']) assert.equal(websiteUrl(url), null)
  for (const address of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1']) assert.equal(publicAddress(address), false)
  assert.equal(publicAddress('8.8.8.8'), true)
  assert.equal(publicAddress('2606:4700:4700::1111'), true)
})

test('sitemap checks robots.txt before following a website redirect', async () => {
  const used = []
  const result = await crawlSitemap('http://example.test', AbortSignal.timeout(3000), async url => {
    used.push(url.href)
    if (url.pathname === '/robots.txt') return response('', { status: 404 })
    if (url.protocol === 'http:') return response('', { status: 301, headers: { location: 'https://www.example.test/' } })
    return response('<a href="https://other.test/page">Other site</a>')
  })
  assert.deepEqual(used, ['http://example.test/robots.txt', 'http://example.test/', 'https://www.example.test/robots.txt', 'https://www.example.test/'])
  assert.deepEqual(result.pages, ['https://www.example.test/'])
})


test('llms.txt uses Markdown headings and escapes titles, descriptions, and link destinations', () => {
  const output = llmsText({
    title: 'Sample [Site]', description: 'A reference\nwith examples.',
    sections: [['Tools', [{ url: 'https://example.test/page(1)', title: 'Page [1]', description: 'Read <details>.' }]]]
  })
  assert.equal(output, '# Sample \\[Site\\]\n\n> A reference with examples.\n\n## Tools\n\n- [Page \\[1\\]](https://example.test/page%281%29): Read \\<details\\>.\n')
})
