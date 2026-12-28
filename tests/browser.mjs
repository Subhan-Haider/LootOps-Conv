import { chromium } from 'playwright'
import axe from 'axe-core'
import { PDFDocument } from 'pdf-lib'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { unzipSync } from 'fflate'
const base=process.env.FILEFORM_TEST_URL||'http://127.0.0.1:8787'
const artifacts=resolve(process.env.FILEFORM_SCREENSHOTS||'test-results')
await mkdir(artifacts,{recursive:true})
async function installedChromium(){
  if(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE)return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
  if(process.platform!=='win32')return undefined
  const cache=join(homedir(),'.cache/puppeteer/chrome-headless-shell')
  const dirs=await readdir(cache).catch(()=>[])
  return dirs.length?join(cache,dirs.at(-1),'chrome-headless-shell-win64','chrome-headless-shell.exe'):undefined
}
const browser=await chromium.launch({executablePath:await installedChromium()})
const pages=['/','/tools','/batch','/tools/image','/tools/pdf','/tools/pdf/merge','/tools/pdf/split','/tools/pdf/extract','/tools/pdf/remove','/tools/pdf/reorder','/tools/pdf/rotate','/tools/pdf/number','/tools/pdf/watermark','/tools/pdf/compress','/tools/video','/tools/audio','/tools/document','/tools/spreadsheet','/tools/presentation','/tools/archive','/studio','/studio?sample=1','/editor','/editor?sample=1','/png-to-jpg','/pdf-to-png','/mp4-to-mp3','/formats','/history','/admin','/developer','/api-docs','/settings','/utilities','/about','/contact','/help','/faq','/privacy','/terms','/unsupported-to-invalid']
const fixture=await readFile('public/alpine-lake.jpg')
const testFolder=await mkdtemp(join(tmpdir(),'fileform-ui-folder-'))
await mkdir(join(testFolder,'nested'))
await writeFile(join(testFolder,'first.jpg'),fixture)
await writeFile(join(testFolder,'nested','second.jpg'),fixture)
const errors=[], audited=new Set(['/','/studio?sample=1','/api-docs','/admin','/utilities'])
try{
  for(const [profile,width,height] of [['desktop',1440,900],['tablet',768,1080],['mobile',390,844]]){
    const context=await browser.newContext({viewport:{width,height},colorScheme:'light',acceptDownloads:true})
    const page=await context.newPage()
    page.on('pageerror',error=>errors.push(page.url()+': '+error.message))
    for(const [index,route] of pages.entries()){
      await page.goto(base+route)
      await page.locator('h1').first().waitFor()
      await page.evaluate(()=>document.fonts.ready)
      if(route==='/studio?sample=1')await page.getByText('Preview ready').waitFor()
      if(route==='/editor?sample=1')await page.getByRole('region',{name:'Editing canvas'}).locator('canvas').first().waitFor()
      assert.equal(await page.locator('h1').count(),1,profile+' '+route)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),profile+' overflow at '+route)
      const name=route==='/'?'home':route.replace(/^\//,'').replace(/[/?=]/g,'-')
      await page.screenshot({path:join(artifacts,profile+'-'+name+'.png'),fullPage:true,animations:'disabled'})
      if(audited.has(route)){
        await page.evaluate(axe.source)
        const audit=await page.evaluate(()=>window.axe.run({runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}))
        assert.deepEqual(audit.violations.map(item=>[item.id,item.nodes.map(node=>node.target)]),[],profile+' accessibility '+route)
      }
      if(index===0){
        await page.getByRole('button',{name:'Switch to dark mode'}).click()
        assert.equal(await page.locator('html').getAttribute('data-theme'),'dark')
        await page.screenshot({path:join(artifacts,profile+'-home-dark.png'),animations:'disabled'})
        await page.getByRole('button',{name:'Switch to light mode'}).click()
      }
    }
    await page.goto(base+'/')
    await page.getByLabel('Upload files').setInputFiles({name:'mountain.jpg',mimeType:'image/jpeg',buffer:fixture})
    await page.getByRole('combobox',{name:'Output for mountain.jpg',exact:true}).selectOption('webp')
    await page.getByRole('button',{name:'Convert',exact:true}).click()
    await page.getByRole('button',{name:'Download mountain.webp'}).waitFor({timeout:25000})
    const downloaded=page.waitForEvent('download')
    await page.getByRole('button',{name:'Download mountain.webp'}).click()
    assert.equal((await downloaded).suggestedFilename(),'mountain.webp')
    await page.screenshot({path:join(artifacts,profile+'-converted.png'),fullPage:true})
    await page.goto(base+'/studio?sample=1')
    await page.getByText('Preview ready').waitFor()
    await page.getByRole('button',{name:'Compare',exact:true}).click()
    await page.getByRole('slider',{name:'Before and after divider'}).focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.getByRole('slider',{name:'Before and after divider'}).inputValue(),'51')
    await page.getByText('Resize',{exact:true}).click()
    await page.getByLabel('Dimensions preset').selectOption({label:'512 × 512'})
    await page.getByText('512 × 512 px').waitFor()
    await page.getByRole('button',{name:'Undo',exact:true}).click()
    await page.getByText('1440 × 960 px').waitFor()
    await page.getByRole('button',{name:'Redo',exact:true}).click()
    await page.getByText('512 × 512 px').waitFor()
    await page.screenshot({path:join(artifacts,profile+'-studio-compare.png'),fullPage:true})
    const studioDownload=page.waitForEvent('download')
    await page.getByRole('button',{name:'Convert & download'}).click()
    assert.equal((await studioDownload).suggestedFilename(),'alpine-lake.webp')
    await page.goto(base+'/history')
    await page.getByText('alpine-lake.webp',{exact:true}).waitFor()
    if(profile==='mobile'){
      await page.getByRole('button',{name:'Toggle menu'}).click()
      await page.keyboard.press('Escape')
      assert.equal(await page.getByRole('button',{name:'Toggle menu'}).getAttribute('aria-expanded'),'false')
      await page.keyboard.press('Enter')
      assert.equal(await page.locator(':focus').textContent(),'Convert')
      assert.ok(await page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'History'}).isVisible())
      await page.getByRole('navigation',{name:'Primary'}).getByRole('link',{name:'All tools'}).click()
      await page.getByRole('heading',{name:'All tools',exact:true}).waitFor()
    }
    if(profile==='desktop'){
      await page.goto(base+'/')
      await page.getByLabel('Upload folder').setInputFiles(testFolder)
      await page.getByText('first.jpg',{exact:true}).waitFor()
      await page.getByText('second.jpg',{exact:true}).waitFor()
      await page.getByRole('combobox',{name:'Output format',exact:true}).selectOption('webp')
      await page.getByRole('button',{name:'Convert',exact:true}).click()
      await page.getByRole('button',{name:'Download second.webp'}).waitFor()
      const zipped=page.waitForEvent('download')
      await page.getByRole('button',{name:'Download ZIP',exact:true}).click()
      const archive=await unzipSync(await readFile(await (await zipped).path()))
      assert.deepEqual(Object.keys(archive).sort(),['first.webp','second.webp'])
      await page.screenshot({path:join(artifacts,'desktop-folder-complete.png'),fullPage:true})
      const wav=Buffer.alloc(44+32000)
      wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16)
      wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40)
      await page.goto(base+'/tools/audio')
      await page.getByLabel('Upload files').setInputFiles({name:'quiet.wav',mimeType:'audio/wav',buffer:wav})
      await page.getByRole('combobox',{name:'Output for quiet.wav',exact:true}).selectOption('wav')
      await page.getByRole('button',{name:'Preview source quiet.wav',exact:true}).click()
      await page.getByRole('slider',{name:'Playhead position',exact:true}).waitFor()
      await page.getByRole('slider',{name:'Start handle',exact:true}).focus()
      await page.keyboard.press('ArrowRight')
      assert.equal(await page.getByRole('spinbutton',{name:'Trim start',exact:false}).inputValue(),'0.01')
      await page.getByRole('dialog').getByRole('spinbutton',{name:'Trim end',exact:false}).fill('0.75')
      await page.getByRole('dialog').getByRole('spinbutton',{name:'Trim start',exact:false}).fill('0.25')
      await page.screenshot({path:join(artifacts,'desktop-audio-trim.png'),fullPage:true})
      await page.getByRole('button',{name:'Use trim range',exact:true}).click()
      assert.equal(await page.getByRole('spinbutton',{name:'Duration',exact:false}).inputValue(),'0.5')
      await page.getByRole('button',{name:'Convert',exact:true}).click()
      const audioOutput=page.waitForEvent('download')
      await page.getByRole('button',{name:'Download quiet.wav',exact:true}).click()
      const audio=await readFile(await (await audioOutput).path())
      const audioData=audio.indexOf(Buffer.from('data'),36)
      assert.ok(audioData>0&&audio.readUInt32LE(audioData+4)===16000,'audio output contains 0.5 seconds at 16 kHz mono')
      const doc=await PDFDocument.create()
      doc.addPage([240,160]).drawText('PDF preview',{x:15,y:40,size:16})
      await page.goto(base+'/tools/pdf/rotate')
      await page.getByLabel('Upload files').setInputFiles({name:'preview.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())})
      await page.getByRole('button',{name:'Run tool'}).click()
      await page.getByRole('button',{name:'Preview preview.pdf'}).click()
      await page.getByRole('img',{name:'Preview of PDF page 1'}).waitFor()
      await page.getByText('Page 1 of 1',{exact:true}).waitFor()
      await page.screenshot({path:join(artifacts,'desktop-pdf-preview.png')})
      await page.goto(base+'/utilities')
      await page.getByLabel('Text or URL').fill('https://example.com/fileform')
      await page.getByRole('button',{name:'Generate QR code'}).click()
      await page.getByRole('img',{name:'Generated QR code'}).waitFor()
      const qrDownload=page.waitForEvent('download')
      await page.getByRole('button',{name:'Download PNG'}).click()
      const downloadedQr=await qrDownload
      const qrPath=await downloadedQr.path()
      await page.getByRole('combobox',{name:'Data tool'}).selectOption('scan')
      await page.getByLabel('Upload files').setInputFiles(qrPath)
      await page.waitForFunction(()=>[...document.querySelectorAll('textarea')].some(node=>node.value==='https://example.com/fileform'))
    }
    if(profile==='desktop'&&process.env.FILEFORM_TEST_ADMIN){
      await page.goto(base+'/admin')
      await page.getByLabel('Admin token').fill(process.env.FILEFORM_TEST_ADMIN)
      await page.getByRole('button',{name:'Open dashboard'}).click()
      await page.getByRole('heading',{name:'Recent jobs'}).waitFor()
      await page.screenshot({path:join(artifacts,'desktop-admin-authenticated.png'),fullPage:true})
    }
    await context.close()
  }
  const narrow=await browser.newPage({viewport:{width:320,height:760},hasTouch:true,isMobile:true,colorScheme:'dark'})
  for(const route of ['/','/studio?sample=1','/api-docs','/admin']){
    await narrow.goto(base+route)
    if(route.includes('sample'))await narrow.getByText('Preview ready').waitFor()
    assert.ok(await narrow.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'320px overflow at '+route)
    await narrow.screenshot({path:join(artifacts,'narrow-'+(route==='/'?'home':route.replace(/^\//,'').replace(/[/?=]/g,'-'))+'.png'),fullPage:true})
  }
  await narrow.close()
  assert.deepEqual(errors,[])
  console.log('Verified '+pages.length+' routes/states in 3 viewport sizes, batch UI, image export and responsive navigation.')
}finally{await browser.close();await rm(testFolder,{recursive:true,force:true})}
