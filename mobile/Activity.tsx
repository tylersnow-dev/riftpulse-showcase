import { useEffect, useReducer, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { PlayItem } from '../src/pages/Match'
import type { Play, Game } from '../src/data/types'

type Count = {likes:number;comments:number;limited:boolean}
type Thread = {likes:number;comments:{body:string;root:number|null;id:number}[]}
const cache = new Map<string,{total:Count;stamp:number}>()
const changed = new EventTarget()
function remember(key:string,total:Count){
  cache.delete(key)
  cache.set(key,{total,stamp:Date.now()})
  if(cache.size>500)cache.delete(cache.keys().next().value!)
}

export function publishCounts(key:string,t:Thread){
  remember(key,{likes:t.likes,comments:t.comments.filter(c=>c.body).length,
    limited:new Set(t.comments.map(c=>c.root??c.id)).size>=100})
  changed.dispatchEvent(new Event('update'))
}

function Activity({total}:{total?:Count}){
  const suffix=total?.limited?'+':''
  return <span className="activity" aria-label={total?total.likes+(total.likes===1?' like, ':' likes, ')+total.comments+suffix+(total.comments===1&&!suffix?' comment':' comments'):'Counts unavailable'}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3 12C-2 5 7-1 12 6c5-7 14-1 9 6Z"/></svg>
    {total?.likes??'–'}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11a9 9 0 0 1-12 8.5L3 21l1.5-5A9 9 0 1 1 21 11Z"/></svg>
    {total?total.comments+suffix:'–'}
  </span>
}

export function Timeline({plays,game,source}:{plays:Play[];game:Game;source:string}){
  const keys=plays.map(p=>JSON.stringify([source,p.matchId,game.number,p.id]))
  const signature=JSON.stringify(keys)
  const [,render]=useReducer(x=>x+1,0)
  const [attempt,retry]=useReducer(x=>x+1,0)
  const [failed,fail]=useState(false)
  useEffect(()=>{
    if(source==='demo')return
    const ac=new AbortController()
    const signal=ac.signal
    changed.addEventListener('update',render)
    let loading=false
    async function refresh(){
      if(loading || document.hidden || signal.aborted)return
      loading=true
      const list:string[]=JSON.parse(signature)
      const pending=list.filter(k=>Date.now()-(cache.get(k)?.stamp??0)>30000)
      let error=false
      for(let i=0;i<pending.length&&!signal.aborted;){
        const native=Capacitor.isNativePlatform()
        const batch=pending.slice(i,i+(native?1:12))
        i+=batch.length
        const before=batch.map(k=>cache.get(k))
        try{
          if(native){
            const r=await fetch('/api/community?play='+encodeURIComponent(batch[0]),{signal})
            if(!r.ok)throw Error()
            const t=await r.json()
            if(!signal.aborted&&cache.get(batch[0])===before[0])publishCounts(batch[0],t)
          }else{
            const query=new URLSearchParams(batch.map(k=>['play',k]))
            const r=await fetch(new URL('api/counts?'+query,document.baseURI),{signal})
            if(!r.ok)throw Error()
            const data:Record<string,Count>=await r.json()
            if(signal.aborted)return
            batch.forEach((k,j)=>{
              if(cache.get(k)!==before[j])return
              if(data[k])remember(k,data[k])
              else error=true
            })
            render()
          }
        }catch{error=true}
      }
      loading=false
      if(!signal.aborted)fail(error)
    }
    void refresh()
    const timer=setInterval(refresh,60000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{
      ac.abort()
      clearInterval(timer)
      changed.removeEventListener('update',render)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[signature,attempt,source])
  return <>
    {failed&&<button className="action" onClick={retry}>Retry activity counts</button>}
    <ol className="timeline">
      {!plays.length&&<li>No plays recorded yet.</li>}
      {plays.map((p,i)=><PlayItem key={p.id} play={p} game={game} activity={<Activity total={source==='demo'?{likes:0,comments:0,limited:false}:cache.get(keys[i])?.total}/>}/>)}
    </ol>
  </>
}
