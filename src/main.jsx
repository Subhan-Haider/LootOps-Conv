import React, { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, useLocation, useParams } from 'react-router-dom'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import { categories, pdfOperations } from '../shared/catalog.js'
import { externalPages } from '../shared/site-links.js'
import { Footer, Header } from './ui.jsx'
import { fallbackMatrix } from './client.js'
import { Home } from './converter.jsx'
import SitemapGenerator from './sitemap-generator.jsx'
import { Admin, ApiDocs, Batch, Category, Formats, HistoryPage, InfoPage, SettingsPage, Tools, Utilities } from './pages.jsx'
import './styles.css'
const Studio = lazy(() => import('./studio.jsx'))
const VisualEditor = lazy(() => import('./visual-editor.jsx'))

function App() {
  const location = useLocation()
  const [matrix, setMatrix] = useState(fallbackMatrix)
  const [theme, changeTheme] = useState(() => localStorage.getItem('fileform-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('fileform-theme', theme)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#12141a' : '#f8f9fc')
  }, [theme])
  useEffect(() => { fetch('/api/capabilities').then(response => response.ok ? response.json() : null).then(data => { if (data?.matrix) setMatrix(data.matrix) }).catch(() => { }) }, [])
  useEffect(() => {
    const names = { '/': 'File Converter', '/studio': 'Image Studio', '/editor': 'Visual Editor', '/tools': 'All Tools', '/sitemap-generator': 'Sitemap Generator', '/llms-txt-generator': 'llms.txt Generator', '/formats': 'Supported Formats', '/api-docs': 'API Documentation', '/admin': 'Admin Dashboard', '/developer': 'Developer Dashboard' }
    const parts = location.pathname.split('/').filter(Boolean)
    const pair = parts[0]?.match(/^([a-z0-9]+)-to-([a-z0-9]+)$/)
    const tool = parts[0] === 'tools' ? (parts[2] ? pdfOperations.find(([key]) => key === parts[2])?.[1] : categories[parts[1]]?.title) : null
    const title = names[location.pathname] || tool || (pair ? pair[1].toUpperCase() + ' to ' + pair[2].toUpperCase() : (parts[0] || 'File Converter').replace(/(^.|-.)/g, text => text.replace('-', ' ').toUpperCase()))
    document.title = title + ' · LootOps Convert'
    document.querySelector('meta[name=description]')?.setAttribute('content', title + ' in the LootOps Convert file conversion workspace.')
    let canonical = document.querySelector('link[rel=canonical]')
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.append(canonical) }
    canonical.href = location.pathname
    if (!location.hash) window.scrollTo(0, 0)
  }, [location.pathname])
  return <><a href="#content" className="skip-link">Skip to content</a><Header theme={theme} toggleTheme={() => changeTheme(theme === 'dark' ? 'light' : 'dark')} /><div id="content" className="site-content">
    <Routes>
      <Route path="/" element={<Home matrix={matrix} />} />
      <Route path="/studio" element={<Suspense fallback={<main className="page subpage"><h1>Image Studio</h1><p role="status">Loading editor…</p></main>}><Studio /></Suspense>} />
      <Route path="/batch" element={<Batch matrix={matrix} />} />
      <Route path="/editor" element={<Suspense fallback={<main className="page subpage"><h1>Visual Editor</h1><p role="status">Loading canvas…</p></main>}><VisualEditor /></Suspense>} />
      <Route path="/tools" element={<Tools matrix={matrix} />} />
      <Route path="/tools/:kind" element={<ToolRoute matrix={matrix} />} />
      <Route path="/tools/pdf/:operation" element={<PdfRoute matrix={matrix} />} />
      <Route path="/formats" element={<Formats matrix={matrix} />} />
      <Route path="/history" element={<HistoryPage />} />
      <Route path="/settings" element={<SettingsPage theme={theme} setTheme={changeTheme} />} />
      <Route path="/api-docs" element={<ApiDocs />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="/developer" element={<Admin developer />} />
      <Route path="/utilities" element={<Utilities />} />
      <Route path="/sitemap-generator" element={<SitemapGenerator key="sitemap" />} />
      <Route path="/llms-txt-generator" element={<SitemapGenerator key="llms" format="llms" />} />
      {['faq', 'terms'].map(kind => <Route key={kind} path={'/' + kind} element={<InfoPage kind={kind} />} />)}
      {Object.entries(externalPages).map(([path, url]) => <Route key={path} path={path} element={<ExternalRedirect url={url} />} />)}
      <Route path="/:pair" element={<PairRoute matrix={matrix} />} />
      <Route path="*" element={<Missing />} />
    </Routes></div><Footer /></>
}
function ExternalRedirect({ url }) {
  useEffect(() => { window.location.replace(url) }, [url])
  return <main className="page subpage narrow"><h1>Redirecting…</h1><p>Continue to <a className="text-action" href={url}>{new URL(url).hostname}</a>.</p></main>
}
function ToolRoute({ matrix }) {
  const { kind } = useParams()
  return Object.hasOwn(categories, kind) ? <Category key={kind} kind={kind} matrix={matrix} /> : <Missing />
}
function PdfRoute({ matrix }) {
  const { operation } = useParams()
  return pdfOperations.some(([key]) => key === operation) ? <Category key={operation} kind="pdf" operation={operation} matrix={matrix} /> : <Missing />
}
function PairRoute({ matrix }) {
  const { pair } = useParams()
  const found = pair.match(/^([a-z0-9]+)-to-([a-z0-9]+)$/)
  if (!found) return <Missing />
  const [, from, to] = found
  const kind = Object.keys(matrix).find(key => matrix[key][from]?.includes(to))
  return kind ? <Category key={pair} kind={kind} from={from} to={to} matrix={matrix} /> : <Missing />
}
function Missing() {
  return <main className="page subpage"><div className="empty missing"><h1>Page unavailable</h1><p>This tool or conversion is unavailable on this installation.</p><Link className="button primary" to="/tools">Browse tools</Link></div></main>
}
createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>)
