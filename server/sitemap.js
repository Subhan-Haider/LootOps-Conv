import { Parser } from 'htmlparser2'
import robotsParser from 'robots-parser'
import { setTimeout as delay } from 'node:timers/promises'
import { crawlerName, readPublicPage, SitemapError, websiteUrl } from './public-web.js'

const maxPages = 50
const maxRequests = 70
const maxLinks = 250
const redirects = new Set([301, 302, 303, 307, 308])
const alias = hostname => hostname.replace(/^www\./, '')
const words = value => String(value || '').toLowerCase().split(/[,\s]+/)
const escapeXml = value => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char])

export function sitemapXml(urls) {
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(url => `  <url><loc>${escapeXml(url)}</loc></url>`), '</urlset>', ''].join('\n')
}

function parsePage(html, header) {
  const links = [], rules = new Set(words(header))
  let base, canonical, title = '', description = '', siteName = '', readingTitle = false
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === 'title' && !title) readingTitle = true
      if (name === 'base' && attrs.href && !base) base = attrs.href
      if (name === 'meta') {
        const meta = attrs.name?.toLowerCase()
        if (['robots', crawlerName.toLowerCase()].includes(meta)) for (const rule of words(attrs.content)) rules.add(rule)
        if (meta === 'description' && !description) description = attrs.content?.slice(0, 320) || ''
        if (attrs.property?.toLowerCase() === 'og:site_name' && !siteName) siteName = attrs.content?.slice(0, 180) || ''
      }
      if (name === 'link' && words(attrs.rel).includes('canonical') && !canonical) canonical = attrs.href
      if (name === 'a' && attrs.href && links.length < maxLinks && !words(attrs.rel).includes('nofollow')) links.push(attrs.href)
    },
    ontext(value) { if (readingTitle && title.length < 180) title += value.slice(0, 180 - title.length) },
    onclosetag(name) { if (name === 'title') readingTitle = false }
  })
  parser.end(html)
  return { links, rules, base, canonical, title, description, siteName }
}

export async function crawlSitemap(input, signal, read = readPublicPage) {
  const value = typeof input === 'string' ? input.trim() : ''
  const start = websiteUrl(value && (/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : 'https://' + value))
  if (!start) throw new SitemapError('Enter a valid HTTP or HTTPS website URL.', 400)
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(28_000)])
  const robotsByOrigin = new Map()
  const visited = new Set(), documents = new Map(), queue = [start], scheduled = new Set([start.href])
  let origin, requests = 0, blocked = 0, skipped = 0, limited = false

  async function load(url, robots = false) {
    timeout.throwIfAborted()
    if (requests >= maxRequests) {
      limited = true
      throw new SitemapError('The crawl reached its request limit.')
    }
    if (requests++) await delay(100, undefined, { signal: timeout })
    return read(url, timeout, robots)
  }

  async function loadRobots(siteOrigin) {
    const robotsUrl = new URL('/robots.txt', siteOrigin)
    let current = robotsUrl
    for (let hop = 0; hop < 5; hop++) {
      const response = await load(current, true)
      if ([404, 410].includes(response.status)) return robotsParser(robotsUrl.href, '')
      if (response.status >= 200 && response.status < 300 && response.type !== 'text/html') return robotsParser(robotsUrl.href, response.body)
      const next = redirects.has(response.status) && websiteUrl(response.headers.location, current)
      if (!next || alias(next.hostname) !== alias(robotsUrl.hostname)) break
      current = next
    }
    throw new SitemapError('This website’s robots.txt could not be checked.')
  }

  async function visit(initial) {
    let url = initial
    for (let hop = 0; hop < 5; hop++) {
      if (visited.has(url.href)) return
      visited.add(url.href)
      if (!robotsByOrigin.has(url.origin)) robotsByOrigin.set(url.origin, loadRobots(url.origin))
      const robots = await robotsByOrigin.get(url.origin)
      if (robots.isAllowed(url.href, crawlerName) === false) {
        blocked++
        return
      }
      const response = await load(url)
      if (redirects.has(response.status)) {
        const next = websiteUrl(response.headers.location, url)
        if (!next || (origin ? next.origin !== origin : alias(next.hostname) !== alias(start.hostname))) break
        url = next
        continue
      }
      if (response.status >= 200 && response.status < 300 && ['text/html', 'application/xhtml+xml'].includes(response.type)) return { url, response }
      break
    }
    skipped++
  }

  function enqueue(url) {
    if (!url || url.origin !== origin || scheduled.has(url.href) || visited.has(url.href)) return
    if (scheduled.size >= maxLinks) {
      limited = true
      return
    }
    queue.push(url)
    scheduled.add(url.href)
  }

  for (let index = 0; index < queue.length && documents.size < maxPages && !timeout.aborted && requests < maxRequests; index++) {
    try {
      const page = await visit(queue[index])
      if (!page) continue
      const { url, response } = page
      origin ||= url.origin
      const { links, rules, base, canonical, title, description, siteName } = parsePage(response.body, response.headers['x-robots-tag'])
      const baseUrl = websiteUrl(base, url) || url
      const preferred = websiteUrl(canonical, baseUrl)
      if (preferred && preferred.href !== url.href) enqueue(preferred)
      else if (!rules.has('noindex') && !rules.has('none')) documents.set(url.href, { url: url.href, title, description, siteName })
      if (!rules.has('nofollow') && !rules.has('none')) for (const link of links) enqueue(websiteUrl(link, baseUrl))
    } catch (error) {
      if (index === 0 && !timeout.aborted) {
        if (error instanceof SitemapError) throw error
        throw new SitemapError('Could not reach that website. Check the address and try again.')
      }
      skipped++
    }
  }
  signal.throwIfAborted()
  if (!documents.size) throw new SitemapError(blocked ? 'No indexable pages were found. The website’s robots.txt blocked crawling.' : 'No indexable pages were found at that address.')
  const pages = [...documents.keys()]
  limited ||= timeout.aborted || requests >= maxRequests || pages.length >= maxPages
  return { origin, pages, blocked, skipped, limited, xml: sitemapXml(pages), documents: [...documents.values()] }
}
