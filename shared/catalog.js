export const categories = {
  image: { label: 'Images', title: 'Image Converter', description: 'Change formats, compress images, or open them in Image Studio.', inputs: ['jpg','png','webp','avif','gif','tiff','bmp'], outputs: ['jpg','png','webp','avif','gif','tiff','pdf','bmp','ico'] },
  pdf: { label: 'PDF', title: 'PDF Tools', description: 'Merge, extract, rotate, and stamp PDF pages.', inputs: ['pdf'], outputs: ['pdf','txt','png','jpg'] },
  video: { label: 'Video', title: 'Video Converter', description: 'Convert video, adjust resolution, or extract the audio track.', inputs: ['mp4','mov','avi','mkv','webm','wmv','flv','mpeg','m4v','3gp'], outputs: ['mp4','webm','mkv','mov','gif','mp3','wav'] },
  audio: { label: 'Audio', title: 'Audio Converter', description: 'Choose an audio format, trim a clip, or adjust its recording settings.', inputs: ['mp3','wav','aac','flac','ogg','m4a','wma','opus','aiff'], outputs: ['mp3','wav','flac','ogg','m4a','opus','aac','aiff'] },
  document: { label: 'Documents', title: 'Document Converter', description: 'Transform text and web documents. Office formats appear when an office engine is available.', inputs: ['txt','md','html','rtf','odt','doc','docx'], outputs: ['txt','html','pdf'] },
  spreadsheet: { label: 'Spreadsheets', title: 'Spreadsheet Converter', description: 'Export tabular data between Excel, CSV, TSV, and JSON.', inputs: ['xlsx','csv','tsv','json'], outputs: ['xlsx','csv','tsv','json'] },
  presentation: { label: 'Presentations', title: 'Presentation Converter', description: 'Export slides as a shareable PDF with the LibreOffice engine.', inputs: ['ppt','pptx','odp'], outputs: ['pdf'] },
  archive: { label: 'Archives', title: 'Archive Converter', description: 'Repack supported archives or package individual files for delivery.', inputs: ['zip','gz','tar'], outputs: ['zip','gz','tar'] }
}
const aliases = new Map(Object.entries({jpeg:'jpg',tif:'tiff',heif:'heic',htm:'html',wave:'wav',markdown:'md',mpg:'mpeg',aif:'aiff'}))
export function normalize(ext='') {
  const key=String(ext).toLowerCase()
  return aliases.get(key)||key
}
export const extension = name => normalize(name.includes('.') ? name.split('.').at(-1) : '')
export const formatLabel = value => value ? value.toUpperCase() : 'Auto'
export const pdfOperations = [
  ['merge','Merge PDF','Combine documents in queue order.'],
  ['extract','Extract pages','Export a selection of pages to a PDF.'],
  ['split','Split PDF','Download individual pages in a ZIP.'],
  ['remove','Delete pages','Remove a selection of pages.'],
  ['reorder','Reorder pages','Set a new page order.'],
  ['rotate','Rotate pages','Turn pages in 90-degree steps.'],
  ['number','Add page numbers','Number pages in the footer.'],
  ['watermark','Watermark PDF','Stamp each page with custom text.'],
  ['compress','Optimize PDF','Rewrite using compressed object streams.']
]
export const browserOutputs = ['jpg','png','webp','bmp','ico','pdf']
export const browserInput = ['jpg','png','webp','avif','gif','bmp']
export function formatsFor(ext, capability, preferred) {
  if (!capability) return []
  if (preferred && Array.isArray(capability[preferred]?.[ext])) return capability[preferred][ext]
  const primary = Object.values(capability).find(group => Array.isArray(group[ext]))
  return primary?.[ext] || []
}
export function categoryFor(ext) {
  return Object.keys(categories).find(key => categories[key].inputs.includes(ext))
}
export function asBytes(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(2) + ' MB'
  return (bytes / 1024 ** 3).toFixed(1) + ' GB'
}

