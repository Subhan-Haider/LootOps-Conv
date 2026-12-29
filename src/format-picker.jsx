import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Search } from 'lucide-react'
import { categories, categoryFor, formatLabel } from '../shared/catalog.js'

function groupFormats(formats) {
  const groups = new Map()
  for (const format of formats) {
    const category = categoryFor(format) ||
      Object.keys(categories).find(key => categories[key].outputs.includes(format)) || 'other'
    if (!groups.has(category)) groups.set(category, [])
    groups.get(category).push(format)
  }
  return [...groups].map(([key, items]) => ({
    key,
    label: categories[key]?.label || 'Other',
    formats: items.sort()
  })).sort((a, b) => a.label.localeCompare(b.label))
}

export default function FormatPicker({ label, formats, value, onChange, placeholder, preferred, disabled }) {
  const id = useId()
  const trigger = useRef(null)
  const panel = useRef(null)
  const search = useRef(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const groups = groupFormats(formats)
  const current = groups.find(group => group.key === category) || groups[0]
  const display = value ? formatLabel(value) : placeholder
  const term = query.trim().toLowerCase()
  const matches = term
    ? groups.flatMap(group => group.formats.filter(format => format.includes(term) || group.label.toLowerCase().includes(term)))
    : current?.formats || []

  function position() {
    if (!trigger.current || !panel.current) return
    const anchor = trigger.current.getBoundingClientRect()
    const popup = panel.current
    const viewport = window.visualViewport
    const viewWidth = viewport?.width || window.innerWidth
    const viewHeight = viewport?.height || window.innerHeight
    const viewLeft = viewport?.offsetLeft || 0
    const viewTop = viewport?.offsetTop || 0
    const viewBottom = viewTop + viewHeight
    const gutter = 12
    const gap = 6
    const compact = matchMedia('(max-width: 650px), (pointer: coarse)').matches
    if (compact) {
      const width = Math.min(480, Math.max(0, viewWidth - gutter * 2))
      popup.style.width = width + 'px'
      popup.style.maxHeight = Math.max(0, Math.min(520, viewHeight - gutter * 2)) + 'px'
      const height = popup.getBoundingClientRect().height
      popup.style.left = viewLeft + (viewWidth - width) / 2 + 'px'
      popup.style.top = Math.max(viewTop + gutter, viewBottom - height - gutter) + 'px'
      return
    }
    popup.style.width = ''
    const below = viewBottom - anchor.bottom - gap - gutter
    const above = anchor.top - viewTop - gap - gutter
    popup.style.maxHeight = Math.min(430, viewHeight - gutter * 2) + 'px'
    const desiredHeight = popup.getBoundingClientRect().height
    const placeBelow = below >= desiredHeight || below >= above
    const room = placeBelow ? below : above
    popup.style.maxHeight = Math.min(430, Math.max(0, room, Math.min(160, viewHeight - gutter * 2))) + 'px'
    const { width, height } = popup.getBoundingClientRect()
    const left = Math.max(viewLeft + gutter, Math.min(anchor.left, viewLeft + viewWidth - width - gutter))
    const top = placeBelow ? anchor.bottom + gap : anchor.top - height - gap
    popup.style.left = left + 'px'
    popup.style.top = Math.max(viewTop + gutter, Math.min(top, viewBottom - height - gutter)) + 'px'
  }

  useEffect(() => {
    if (!open) return
    position()
    const compact = matchMedia('(max-width: 650px), (pointer: coarse)').matches
    if (compact) panel.current?.focus({ preventScroll: true })
    else search.current?.focus({ preventScroll: true })
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    window.visualViewport?.addEventListener('resize', position)
    window.visualViewport?.addEventListener('scroll', position)
    const observer = new ResizeObserver(position)
    if (panel.current) observer.observe(panel.current)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      window.visualViewport?.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('scroll', position)
      observer.disconnect()
    }
  }, [open])

  useEffect(() => {
    if (disabled && panel.current?.matches(':popover-open')) panel.current.hidePopover()
  }, [disabled])

  function select(format) {
    onChange(format)
    panel.current.hidePopover()
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }

  function prepare() {
    if (panel.current.matches(':popover-open')) return
    setQuery('')
    setCategory((groups.find(group => group.formats.includes(value)) ||
      groups.find(group => group.key === preferred) || groups[0])?.key || '')
  }

  return <div className="select-wrap format-picker">
    <button ref={trigger} type="button" className="format-picker-trigger" popoverTarget={id}
      aria-label={label+': '+display} aria-haspopup="dialog" aria-expanded={open}
      disabled={disabled} onClick={prepare}>
      <span>{display}</span>
      <ChevronDown size={15} aria-hidden="true"/>
    </button>
    <div ref={panel} id={id} popover="auto" role="dialog" aria-label={label} tabIndex={-1}
      className="format-picker-panel" onToggle={event => setOpen(event.newState === 'open')}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          panel.current.hidePopover()
          setOpen(false)
          trigger.current.focus({ preventScroll: true })
        }
      }}>
      <label className="format-picker-search">
        <Search size={18} aria-hidden="true"/>
        <input ref={search} type="search" aria-label="Search formats" placeholder="Search formats"
          value={query} onChange={event => setQuery(event.target.value)}/>
      </label>
      <div className="format-picker-body">
        <div className="format-picker-categories" role="group" aria-label="Format categories">
          {groups.map(group => <button type="button" key={group.key}
            aria-pressed={!term && current?.key === group.key} onClick={() => { setCategory(group.key); setQuery('') }}>
            {group.label}<ChevronRight size={15} aria-hidden="true"/>
          </button>)}
        </div>
        <div className="format-picker-results" role="group" aria-label="Available formats">
          {matches.length ? matches.map(format => <button type="button" key={format}
            aria-pressed={format === value} onClick={() => select(format)}>
            {formatLabel(format)}{format === value && <Check size={12} aria-hidden="true"/>}
          </button>) : <p className="format-picker-empty">No matching formats</p>}
        </div>
      </div>
      {placeholder && <button type="button" className="format-picker-reset" onClick={() => select('')}>
        {placeholder}{!value && <Check size={14} aria-hidden="true"/>}
      </button>}
    </div>
  </div>
}
