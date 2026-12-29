const plain = (value, limit) => String(value || '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)
const markdown = (value, limit) => plain(value, limit).replace(/[\\`*_{}\[\]<>&!#~]/g, char => '\\' + char)
const destination = url => url.replace(/[()\\<>]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase())

export function llmsText({ title, description, sections }) {
  const result = ['# ' + markdown(title, 160)]
  const summary = markdown(description, 280)
  if (summary) result.push('', '> ' + summary)
  for (const [name, pages] of sections) {
    if (!pages.length) continue
    result.push('', '## ' + markdown(name, 80), '')
    for (const page of pages) {
      const label = markdown(page.title, 160) || markdown(page.url, 160)
      const note = markdown(page.description, 240)
      result.push(`- [${label}](${destination(page.url)})${note ? ': ' + note : ''}`)
    }
  }
  return result.join('\n') + '\n'
}
