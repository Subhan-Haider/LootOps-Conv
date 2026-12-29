import { categories, pdfOperations } from '../shared/catalog.js'

const pages = {
  '/': ['File Converter', 'Convert files, edit images, and organize PDFs in one workspace.'],
  '/tools': ['All Tools', 'Browse image, PDF, video, audio, document, spreadsheet, presentation, and archive tools.'],
  '/studio': ['Image Studio', 'Adjust, resize, watermark, compare, and export images in your browser.'],
  '/editor': ['Visual Editor', 'Move, resize, and rotate layers on images and PDF pages, then export.'],
  '/batch': ['Batch Converter', 'Set output formats per file and download completed conversions in a ZIP.'],
  '/formats': ['Supported Formats', 'See the file format compatibility matrix for this installation.'],
  '/api-docs': ['Conversion API', 'Get API authentication, endpoints, examples, errors, and conversion limits.'],
  '/history': ['Conversion History', 'Review recent file conversions saved in this browser.'],
  '/settings': ['Settings', 'Manage appearance and find developer settings.'],
  '/admin': ['Admin Dashboard', 'View server conversion jobs and resource usage.'],
  '/developer': ['Developer Dashboard', 'Configure LootOps Conv API access and locate service metrics.'],
  '/sitemap-generator':['Sitemap Generator','Crawl a public website and download an XML sitemap of discovered pages.'],
  '/llms-txt-generator':['llms.txt Generator','Create a Markdown index of public website pages and download llms.txt.'],
  '/utilities': ['Text and Data Utilities', 'Format JSON, encode Base64, convert colors, and work with QR codes.'],
  '/faq': ['Frequently Asked Questions', 'Answers about conversion options, file retention, and supported formats.'],
  '/terms': ['Terms of Use', 'Read the terms for submitting and processing files with LootOps Conv.']
}
const excluded = new Set(['/admin', '/developer', '/history', '/settings'])
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
export const publicOrigin = /^https?:\/\/[a-z0-9.:-]+$/i.test(process.env.PUBLIC_ORIGIN || '') ? process.env.PUBLIC_ORIGIN : ''
export function metadata(path, capabilities) {
  if (Object.hasOwn(pages, path)) return { data: pages[path], indexable: !excluded.has(path) }
  const [, section, kind, key] = path.split('/')
  if (section === 'tools' && Object.hasOwn(categories, kind)) {
    if (!key) return { data: [categories[kind].title, categories[kind].description], indexable: kind === 'pdf' || Object.keys(capabilities[kind]).length > 0 }
    const operation = kind === 'pdf' && pdfOperations.find(([id]) => id === key)
    if (operation) return { data: operation.slice(1), indexable: true }
  }
  const match = path.match(/^\/([a-z0-9]+)-to-([a-z0-9]+)$/)
  if (match) {
    const [, from, to] = match
    const group = Object.values(capabilities).find(formats => Array.isArray(formats[from]) && formats[from].includes(to))
    if (group) return { data: [from.toUpperCase() + ' to ' + to.toUpperCase(), 'Convert ' + from.toUpperCase() + ' files to ' + to.toUpperCase() + ' and download the result.'], indexable: from !== to }
  }
  return { data: ['Page unavailable', 'This conversion or page is unavailable on this installation.'], indexable: false, missing: true }
}
export function decorate(template, path, record) {
  const [title, description] = record.data.map(escape)
  const canonical = escape(publicOrigin + path)
  const tags = [
    '<link rel="canonical" href="' + canonical + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:title" content="' + title + ' · LootOps Conv">',
    '<meta property="og:description" content="' + description + '">',
    '<meta property="og:url" content="' + canonical + '">'
  ]
  if (!record.indexable) tags.push('<meta name="robots" content="noindex">')
  return template.replace(/<title>.*?<\/title>/, '<title>' + title + ' · LootOps Conv</title>').replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + description + '">').replace('</head>', tags.join('\n') + '\n</head>')
}
export function sitemapRoutes(capabilities) {
  const paths = Object.values(capabilities).flatMap(group => Object.entries(group).flatMap(([from, list]) => list.filter(to => from !== to).map(to => '/' + from + '-to-' + to)))
  return [...new Set([...Object.keys(pages), ...Object.keys(categories).map(key => '/tools/' + key), ...pdfOperations.map(([key]) => '/tools/pdf/' + key), ...paths])].filter(path => metadata(path, capabilities).indexable)
}
