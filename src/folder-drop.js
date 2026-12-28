const MAX_SELECTION=256

async function walk(entry,files){
  if(!entry||files.length>=MAX_SELECTION)return
  if(entry.isFile){
    const file=await new Promise(resolve=>entry.file(resolve,()=>resolve(null)))
    if(file)files.push(file)
    return
  }
  if(!entry.isDirectory)return
  const reader=entry.createReader()
  for(;;){
    const children=await new Promise(resolve=>reader.readEntries(resolve,()=>resolve([])))
    if(!children.length||files.length>=MAX_SELECTION)return
    for(const child of children){
      await walk(child,files)
      if(files.length>=MAX_SELECTION)return
    }
  }
}

export async function droppedFiles(transfer,readFolders){
  const entries=readFolders?[...transfer.items].filter(item=>item.kind==='file').map(item=>item.webkitGetAsEntry?.()).filter(Boolean):[]
  const flat=[...transfer.files]
  if(!entries.some(entry=>entry.isDirectory))return flat
  const files=[]
  for(const entry of entries){
    await walk(entry,files)
    if(files.length>=MAX_SELECTION)break
  }
  return files
}
