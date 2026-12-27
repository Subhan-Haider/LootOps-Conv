import { parentPort, workerData } from 'node:worker_threads'
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import { archiveFile, documentFile, encodeImage, failure, processPdf, spreadsheet, transcode, validate } from './engines.js'

const { dir, job } = workerData
const signal = new AbortController()
parentPort.on('message', () => signal.abort())
try {
  for (const file of job.files) await validate(file,file.ext)
  const [file] = job.files
  const { out, options, operation, category } = job
  const destination = join(dir,'result.'+out)
  let result
  if (category === 'image') result = await encodeImage(file.path,out,options)
  if (category === 'pdf') {
    if (operation === 'render') {
      const { renderPdf } = await import('./pdf-render.js')
      result = await renderPdf(file.path,out,options)
    } else result = await processPdf(job.files,operation,options)
  }
  if (category === 'video' || category === 'audio') result = await transcode(file.path,file.ext,out,options,destination,signal.signal, seconds => parentPort.postMessage({ seconds }))
  if (category === 'spreadsheet') result = await spreadsheet(file.path,file.ext,out)
  if (category === 'document' || category === 'presentation') result = await documentFile(file.path,file.ext,out,dir,signal.signal)
  if (category === 'archive') result = await archiveFile(file.path,file.originalname,file.ext,out)
  if (!result?.length) throw failure('The output is empty.')
  if (result.length > 80 * 1024 ** 2) throw failure('The output exceeds 80 MB.')
  await writeFile(destination,result)
  parentPort.postMessage({ result: destination, bytes: result.length })
} catch (error) {
  parentPort.postMessage({ error: error.status ? error.message : 'This file could not be processed. Check that it opens normally and try again.' })
}
parentPort.close()

