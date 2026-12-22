// A stored ZIP keeps the editable files byte-for-byte. No package or upload.
function archive(entries) {
  const encoder=new TextEncoder()
  const local=[],central=[]
  const now=new Date()
  const time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1)
  const date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate()
  let offset=0,size=0
  function fields(length) {
    const raw=new Uint8Array(length), view=new DataView(raw.buffer)
    return {raw,u16:(i,n)=>view.setUint16(i,n,true),u32:(i,n)=>view.setUint32(i,n,true)}
  }
  for (const [name,text] of Object.entries(entries)){
    const filename=encoder.encode(name),bytes=encoder.encode(text)
    let crc=-1
    for (const byte of bytes) {
      crc^=byte
      for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
    }
    const head=fields(30)
    head.u32(0,0x04034b50)
    head.u16(4,20);head.u16(6,0x800);head.u16(10,time);head.u16(12,date)
    head.u32(14,~crc);head.u32(18,bytes.length);head.u32(22,bytes.length)
    head.u16(26,filename.length)
    const file=fields(46)
    file.u32(0,0x02014b50);file.u16(4,20)
    file.raw.set(head.raw.subarray(4),6)
    file.u32(42,offset)
    local.push(head.raw,filename,bytes)
    central.push(file.raw,filename)
    offset+=30+filename.length+bytes.length
    size+=46+filename.length
  }
  const end=fields(22)
  end.u32(0,0x06054b50);end.u16(8,central.length/2);end.u16(10,central.length/2)
  end.u32(12,size);end.u32(16,offset)
  return new Blob([...local,...central,end.raw],{type:'application/zip'})
}
$('download').onclick=()=>{
  const entries={...project}
  for(const name of files)entries[name]=source(name)
  const a=document.createElement('a')
  a.download='dead-shift.zip'
  a.href=URL.createObjectURL(archive(entries))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
