import { categories } from '../shared/catalog.js'
import { spawnSync } from 'node:child_process'
export const officeBin = process.env.SOFFICE_PATH || 'soffice'
export const officeEnabled = spawnSync(officeBin, ['--version'], { timeout: 3500, windowsHide: true }).status === 0
export const capabilities = Object.fromEntries(Object.entries(categories).map(([key, group]) => [
  key, Object.fromEntries(group.inputs.flatMap(ext => {
    if (key === 'presentation' && !officeEnabled) return []
    if (key === 'document' && !['txt','md','html'].includes(ext) && !officeEnabled) return []
    const outputs = key === 'archive' && ext !== 'gz' ? group.outputs.filter(out => out !== 'gz') : group.outputs
    return [[ext, outputs]]
  }))
]))

