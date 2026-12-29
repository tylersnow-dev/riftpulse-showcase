import { useState } from 'react'

type Version={id:string;date:string;title:string}
type History={active:string;deployment:string;versions:Version[]}

export default function VersionHistory(){
  const [open,toggle]=useState(false)
  const [history,set]=useState<History>()
  const [selected,select]=useState<Version>()
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  async function load(restore?:Version){
    wait(true);fail('')
    try{
      const response=await fetch('/api/versions',restore?{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:restore.id,current:history?.active,deployment:history?.deployment,confirm:true})
      }:{cache:'no-store'})
      const data=await response.json()
      if(!response.ok)throw Error(data.error||'Version history unavailable.')
      if(restore){location.replace('/?v='+Date.now());return}
      set(data)
    }catch(e){set(undefined);fail((e as Error).message)}
    finally{wait(false);select(undefined)}
  }
  return <section className="versions">
    <button aria-expanded={open} disabled={busy} onClick={()=>{
      toggle(!open);select(undefined);set(undefined)
      if(!open)void load()
    }}>Version history <span>{open?'Close':'Developer ›'}</span></button>
    {open&&<div className="enter">
      {error&&<p role="alert">{error}</p>}
      {busy&&!selected&&<p>Loading versions…</p>}
      {history&&<><p>Restoring changes the app for all beta testers on their next refresh. Accounts and discussions stay intact.</p>
      {history.versions.map((v,i)=><div className="release" key={v.id}>
        <small>{v.date} · {v.id.slice(0,7)}{i===0?' · Latest':''}</small>
        <div className="line"><b>{v.title}</b>
          {history.active===v.id?<span>Active</span>:
            selected!==v&&<button disabled={busy} className="action" onClick={()=>select(v)}>Restore</button>}
        </div>
        {selected===v&&<div className="confirm">
          <p>Switch the entire beta to this version?</p>
          <div className="line"><button disabled={busy} className="action" onClick={()=>select(undefined)}>Cancel</button>
            <button disabled={busy} className="action" onClick={()=>load(v)}>{busy?'Restoring…':'Confirm restore'}</button></div>
        </div>}
      </div>)}</>}
    </div>}
  </section>
}
