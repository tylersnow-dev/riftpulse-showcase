import VersionHistory from './VersionHistory'
import { useContext, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Account } from '../src/Community'

type Fan={canRestore?:boolean;stats:string;share:boolean;favorites:{id:string;handle:string;date:string}[]}
async function request(user:string,body?:object):Promise<Fan>{
  const response=await fetch('/api/profile'+(user?'?user='+encodeURIComponent(user):''),
    body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
  const result=await response.json()
  if(!response.ok)throw Error(result.error)
  return result
}

function useFan(user=''){
  const {name,open}=useContext(Account)
  const key=user?'public:'+user:name
  const [record,set]=useState<{key:string|null,fan:Fan}>()
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  useEffect(()=>{
    let active=true
    set(undefined);fail('')
    if(key)request(user).then(fan=>{if(active)set({key,fan})}).catch(()=>{if(active)fail('Profile unavailable. Try signing in again.')})
    function refresh(e:Event){
      const detail=(e as CustomEvent<{key:string;fan:Fan}>).detail
      if(detail.key===key)set(detail)
    }
    window.addEventListener('profile-update',refresh)
    return ()=>{active=false;window.removeEventListener('profile-update',refresh)}
  },[key,user])
  async function save(body:object){
    wait(true);fail('')
    try{
      const fan=await request('',body)
      window.dispatchEvent(new CustomEvent('profile-update',{detail:{key,fan}}))
      return true
    }
    catch(e){fail((e as Error).message);return false}
    finally{wait(false)}
  }
  return {name,open,fan:record?.key===key?record.fan:undefined,error,busy,save}
}

export function Favorite({id,handle,date}:{id:string;handle:string;date:string}){
  const {fan,name,busy,save,error,open}=useFan()
  const on=!!fan?.favorites.some(f=>f.id===id)
  return <div><button className="action" disabled={busy||!!name&&!fan} aria-pressed={on}
    onClick={()=>name?save({action:'favorite',id,handle,date,on:!on}):open()}>
    {on?'★ Saved':'☆ Favorite'}</button>{error&&<small role="alert">{error}</small>}</div>
}

export function Profile(){
  const {user=''}=useParams()
  const {fan,name,open,save,busy,error}=useFan(user)
  const [saved,notify]=useState(false)
  if(!name)return <section className="fan"><h1>My account</h1>
    <p>The beta supports favorite players, shared stats and discussions. Accounts are disabled in this showcase.</p></section>
  return <section className="fan">
    <div className="line"><h1>@{user||name}</h1>{user?<Link to="/account">My account</Link>:<button className="action" onClick={()=>open()}>Sign out</button>}</div>
    {!user&&fan?.canRestore&&<VersionHistory/>}
    {error&&<p role="alert">{error}</p>}
    {!fan&&!error&&<p>Loading profile…</p>}
    {fan&&<>
      {user?<><h3>Player stats</h3><p>{fan.stats||'No stats shared yet.'}</p></>:
        <form onChange={()=>notify(false)} onSubmit={async e=>{
          e.preventDefault()
          const fields=new FormData(e.currentTarget)
          notify(await save({action:'profile',stats:fields.get('stats'),share:fields.has('share')}))
        }}>
          <label>My stats · public to beta members
            <textarea name="stats" rows={3} maxLength={160} defaultValue={fan.stats} placeholder="Rank, main role, win rate…"/>
          </label>
          <label><input type="checkbox" name="share" defaultChecked={fan.share}/> Share my favorite players</label>
          <div className="line"><button className="action" disabled={busy}>{saved?'Saved ✓':'Save profile'}</button>
            <Link to={'/fan/'+name}>View public profile ›</Link></div>
        </form>}
      {(!user||fan.share)&&<><h3>Favorite players · {fan.favorites.length}</h3>
        {!fan.favorites.length&&!user&&<p>Tap ☆ Favorite on a player’s game page to save them here.</p>}
        {fan.favorites.map(f=><div className="line favorite-row" key={f.id}>
          <Link to={'/player/'+encodeURIComponent(f.id)+'?saved=1&date='+f.date}>{f.handle} ›</Link>
          {!user&&<button className="action" disabled={busy} onClick={()=>save({...f,action:'favorite',on:false})}>Remove</button>}
        </div>)}</>}
    </>}
  </section>
}
