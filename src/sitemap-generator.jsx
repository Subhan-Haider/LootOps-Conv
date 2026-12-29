import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Clipboard, Download, Globe } from 'lucide-react'
import { Alert, Crumbs, Field, PageIntro } from './ui.jsx'
import { saveFile } from './client.js'

export default function SitemapGenerator() {
  const [url, setUrl] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const request = useRef(null)

  useEffect(() => () => request.current?.abort(), [])

  async function generate(event) {
    event.preventDefault()
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    setResult(null)
    try {
      const response = await fetch('/api/sitemap', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }), signal: controller.signal
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.xml) throw new Error(data.error || 'Could not generate a sitemap. Try again shortly.')
      setResult(data)
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      if (request.current === controller) {
        request.current = null
        if (!controller.signal.aborted) setBusy(false)
      }
    }
  }

  function cancel() {
    request.current?.abort()
    request.current = null
    setBusy(false)
    setNotice('Crawl cancelled.')
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.xml)
      setNotice('Sitemap copied.')
    } catch { setNotice('Clipboard unavailable. Download the XML or copy it from the preview.') }
  }

  return <main className="page subpage utilities-page sitemap-page">
    <Crumbs items={[[ 'All tools', '/tools' ], [ 'Sitemap Generator' ]]}/>
    <PageIntro title="Sitemap Generator" description="Find publicly linked pages on a website and download an XML sitemap."/>
    <form className="utility-editor" onSubmit={generate}>
      <Field label="Website URL" hint="Start with a homepage or a public page. Each sitemap lists up to 50 pages from one site.">
        <input type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} placeholder="https://example.com" maxLength={2047} required value={url} onChange={event => setUrl(event.target.value)} disabled={busy}/>
      </Field>
      <div className="filter-bar">
        <button type="submit" className="button primary" disabled={busy || !url.trim()}><Globe size={17}/>{busy ? 'Finding pages…' : 'Generate sitemap'}{!busy && <ArrowRight size={16}/>}</button>
        {busy && <button type="button" className="button" onClick={cancel}>Cancel</button>}
      </div>
      {error && <Alert onClose={() => setError('')}>{error}</Alert>}
      {(busy || notice) && <p role="status">{busy ? 'Checking website links and robots.txt…' : notice}</p>}
    </form>
    {result && <section className="related utility-editor sitemap-results" aria-labelledby="sitemap-results-title">
      <div className="section-heading">
        <div><h2 id="sitemap-results-title">Sitemap ready</h2><p role="status">{result.pages.length} {result.pages.length === 1 ? 'page' : 'pages'} found on {new URL(result.origin).hostname}</p></div>
        <div className="filter-bar">
          <button type="button" className="button" onClick={copy}><Clipboard size={16}/> Copy XML</button>
          <button type="button" className="button primary" onClick={() => saveFile(new Blob([result.xml], { type: 'application/xml;charset=utf-8' }), 'sitemap.xml')}><Download size={16}/> Download sitemap.xml</button>
        </div>
      </div>
      {result.limited && <p>The crawl reached a limit. The sitemap includes the pages found so far.</p>}
      {(result.blocked > 0 || result.skipped > 0) && <p>{result.blocked} blocked by robots.txt · {result.skipped} unavailable or skipped</p>}
      <Field label="XML preview"><textarea readOnly rows={12} value={result.xml}/></Field>
    </section>}
  </main>
}
