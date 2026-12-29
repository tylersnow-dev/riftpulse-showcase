import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import './community.css'

type Thread = { name:string|null, likes:number, liked:number, comments:{id:number,name:string,stamp:number,body:string,likes:number,liked:number,root:number|null,parent:number|null,replyingTo:string|null}[] }
async function api(play='', data?:object):Promise<Thread>{
  const r=await fetch('/api/community?play='+encodeURIComponent(play), data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  if(!r.headers.get('content-type')?.includes('application/json')) throw Error('Community unavailable. Try again later.')
  const result=await r.json()
  if(!r.ok) throw Error(result.error||'Please try again.')
  return result
}
export const Account=createContext<{name:string|null,open:(mode?:'register')=>void}>({name:null,open:()=>{}})
export function Accounts({children}:{children:ReactNode}){
  const [name,setName]=useState<string|null>(null)
  const [register,setRegister]=useState(false)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const sessionChanged = useRef(false)
  useEffect(()=>{
    let active = true
    api().then(r=>{if(active && !sessionChanged.current)setName(r.name)}).catch(()=>{})
    return ()=>{active = false}
  },[])
  function open(mode?: 'register'){setError('');setRegister(mode==='register');dialog.current?.showModal()}
  return <Account.Provider value={{name,open}}>
    {children}
    <dialog className="community auth" ref={dialog} onClose={()=>dialog.current?.querySelector('form')?.reset()}>
      <button className="close" aria-label="Close" onClick={()=>dialog.current?.close()}>×</button>
      <h2>RiftPulse</h2>
      <h1>{name?'@'+name:register?'Create an account':'Sign in'}</h1>
      <form onSubmit={async e=>{
        e.preventDefault()
        const form=new FormData(e.currentTarget)
        setBusy(true);setError('')
        try{
          const result=await api('',{action:name?'logout':register?'register':'login',...Object.fromEntries(form)})
          sessionChanged.current = true
          setName(result.name);dialog.current?.close()
        }catch(err){setError((err as Error).message)}finally{setBusy(false)}
      }}>
        {!name && <>
          <label>Username<input name="name" autoComplete="username" required pattern="[a-zA-Z0-9_]{3,20}" maxLength={20}/></label>
          {register && <small>3–20 letters, numbers or underscores. Your username is public.</small>}
          <label>Password<input name="password" type="password" autoComplete={register?'new-password':'current-password'} required minLength={12} maxLength={128}/></label>
          {register && <small>Use at least 12 characters.</small>}
        </>}
        {error&&<p role="alert">{error}</p>}
        <button disabled={busy} className="primary">{name?'Sign out':register?'Create account':'Sign in'}</button>
        {!name&&<button type="button" disabled={busy} onClick={()=>{setRegister(!register);setError('')}}>{register?'Already registered? Sign in':'New here? Create account'}</button>}
      </form>
    </dialog>
  </Account.Provider>
}
export function AccountButton(){
  const {name,open}=useContext(Account)
  return <button className="account" onClick={()=>open()}>{name?'@'+name:'Sign in'}</button>
}
export function Discussion({play,joinInApp=false,shareHash,onThread}:{play:string,joinInApp?:boolean,shareHash?:string,onThread?:(play:string,t:Thread)=>void}){
  const shareUrl = shareHash ? new URL('#'+shareHash, location.href).href : location.href
  const {name,open}=useContext(Account)
  const [thread,set]=useState<Thread>()
  const [replyTo,choose]=useState<number|null>(null)
  const [draft,edit]=useState('')
  const [body,write]=useState('')
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const [copied,copy]=useState(false)
  const seq=useRef(0)
  useEffect(()=>{
    const n=++seq.current
    fail('')
    api(play).then(t=>{if(n===seq.current){set(t);onThread?.(play,t)}}).catch(e=>{if(n===seq.current)fail(e.message)})
    return ()=>{seq.current++}
  },[play,name,onThread])
  async function send(action:string,id?:number){
    if(!name&&action)return open()
    const n=++seq.current
    wait(true);fail('')
    try{
      const t=await api(play,action?{action,id,body:action==='reply'?draft:action==='comment'?body:undefined}:undefined)
      onThread?.(play,t)
      if(n===seq.current){set(t);if(action==='comment')write('')
        if(action==='reply'||(action==='delete'&&replyTo===id)){choose(null);edit('')}}
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  return <section className="community card">
    <div className="actions">
      <button aria-pressed={!!thread?.liked} disabled={busy||!thread} onClick={()=>send(thread?.liked?'unlike':'like')}>{thread?.liked?'♥ Liked':'♡ Like'} · {thread?.likes??0}</button>
      <button onClick={async()=>{try{await navigator.clipboard.writeText(shareUrl);copy(true);setTimeout(()=>copy(false),2000)}catch{window.prompt('Copy this link',shareUrl)}}}>{copied?'Copied!':'Copy link'}</button>
    </div>
    <div className="actions"><h2>Comments</h2>{joinInApp && name && <button onClick={()=>open()}>@{name}</button>}<button disabled={busy} onClick={()=>send('')}>Refresh</button></div>
    {error&&<p role="alert">{error}</p>}
    {name?<form onSubmit={e=>{e.preventDefault();send('comment')}}>
      <textarea aria-label="Comment" placeholder={joinInApp ? "Add a comment..." : "What stood out about this play?"} value={body} maxLength={500} onChange={e=>write(e.target.value)}/>
      <div className="actions"><small>@{name} · {body.length}/500</small><button className="primary" disabled={busy||!body.trim()}>Post</button></div>
    </form>:<button className="primary" onClick={()=>open(joinInApp ? 'register' : undefined)}>
        {joinInApp ? 'Comment' : 'Sign in to join the discussion'}
      </button>}
    {thread?.comments.length===0&&<p className="muted">No comments yet. Start the conversation.</p>}
    {thread?.name===name && thread?.comments.map(c=><article key={c.id} className={c.root?'nested':''}>
      {!c.body?<small>Comment deleted</small>:<>
      <b>{joinInApp?<a href={'#/fan/'+c.name}>@{c.name}</a>:'@'+c.name}</b> <small>{new Date(c.stamp).toLocaleString()}</small>
      <p>{c.parent && <span className="reply-target">{c.replyingTo?'@'+c.replyingTo:'In reply to a deleted comment'} </span>}{c.body}</p>
      <div className="responses">
        <button disabled={busy} aria-pressed={!!c.liked} onClick={()=>send(c.liked?'unlikeComment':'likeComment',c.id)}>
          {c.liked?'\u2665 Liked':'\u2661 Like'} &middot; {c.likes}
        </button>
        <button disabled={busy} onClick={()=>{
          if(!name)return open()
          if(replyTo!==c.id&&draft.trim()&&!confirm('Discard your current reply?'))return
          if(replyTo!==c.id)edit('')
          choose(c.id)
        }}>Reply</button>
        {c.name===name&&<button className="remove" disabled={busy} onClick={()=>{if(confirm('Delete this comment?'))send('delete',c.id)}}>Delete</button>}
      </div>
      {replyTo===c.id&&name&&<form onSubmit={e=>{e.preventDefault();send('reply',c.id)}}>
        <label>Replying to @{c.name}
          <textarea autoFocus disabled={busy} placeholder="Write a reply..." value={draft} maxLength={500} onChange={e=>edit(e.target.value)}/>
        </label>
        <div className="responses">
          <small>{draft.length}/500</small>
          <button type="button" disabled={busy} onClick={()=>{choose(null);edit('')}}>Cancel</button>
          <button className="primary" disabled={busy||!draft.trim()}>Post reply</button>
        </div>
      </form>}
      </>}
    </article>)}
  </section>
}
