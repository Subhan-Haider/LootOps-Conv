import { lookup } from 'node:dns/promises'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'

const ipv6Global = ipaddr.parseCIDR('2000::/3')
const maxBody = 1024 ** 2
export const crawlerName = 'LootOpsSitemap'

export class SitemapError extends Error {
  constructor(message, status = 422) {
    super(message)
    this.status = status
  }
}

export function publicAddress(address) {
  const ip = ipaddr.process(address)
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(ipv6Global))
}

export function websiteUrl(input, base) {
  if (typeof input !== 'string' || input.length >= 2048 || !input.trim()) return null
  try {
    const url = new URL(input, base)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null
    url.hash = ''
    return url.href.length < 2048 ? url : null
  } catch { return null }
}

export async function readPublicPage(url, signal, robots = false) {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(4000)])
  timeout.throwIfAborted()
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  const family = isIP(hostname)
  if ((!family && !hostname.includes('.')) || /(?:^|\.)(localhost|local|internal|home\.arpa)$/.test(hostname)) {
    throw new SitemapError('Enter a public website URL.', 400)
  }
  const addresses = family ? [{ address: hostname, family }] : await new Promise((resolve, reject) => {
    const cancel = () => reject(timeout.reason)
    timeout.addEventListener('abort', cancel, { once: true })
    lookup(hostname, { all: true }).then(resolve, reject).finally(() => timeout.removeEventListener('abort', cancel))
  })
  timeout.throwIfAborted()
  if (!addresses.length || addresses.some(({ address }) => !publicAddress(address))) {
    throw new SitemapError('Enter a public website URL.', 400)
  }
  // Use the vetted DNS answer for the connection while retaining the original TLS hostname.
  const { address, family: addressFamily } = addresses.find(item => item.family === 4) || addresses[0]
  const request = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const stream = request(url, {
      agent: false,
      family: addressFamily,
      signal: timeout,
      lookup: (_hostname, _options, callback) => callback(null, address, addressFamily),
      headers: {
        'user-agent': crawlerName,
        accept: 'text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.1',
        'accept-encoding': 'identity'
      }
    }, async response => {
      const { statusCode: status, headers } = response
      const type = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase()
      if (status < 200 || status >= 300 || (!robots && !['text/html', 'application/xhtml+xml'].includes(type))) {
        response.destroy()
        resolve({ status, headers, type, body: '' })
        return
      }
      try {
        if (headers['content-encoding'] && headers['content-encoding'] !== 'identity') throw new Error('Unsupported content encoding')
        let bytes = 0
        const chunks = []
        for await (const chunk of response) {
          bytes += chunk.length
          if (bytes > maxBody) throw new Error('Page is too large')
          chunks.push(chunk)
        }
        resolve({ status, headers, type, body: Buffer.concat(chunks).toString('utf8') })
      } catch (error) {
        response.destroy()
        reject(error)
      }
    })
    stream.on('error', reject)
    stream.end()
  })
}
