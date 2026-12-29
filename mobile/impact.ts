import { useEffect, useState } from 'react'
import { eventSnapshot } from '../src/data/grid'
import type { PlayerLine, Snapshot, TeamLine } from '../src/data/types'

// Center each component on teammates, including in low-kill games.
export function impact(line: PlayerLine, side: TeamLine) {
  const sum = (field: 'kills'|'assists'|'deaths'|'damage'|'gold') => side.players.reduce((n,p)=>n+(p[field]||0),0)
  const n = side.players.length
  const kills = sum('kills'), deaths = sum('deaths'), damage = sum('damage'), gold = sum('gold')
  const involvement = (line.kills+line.assists-(kills+sum('assists'))/n)/(kills+3)
  const finishing = (line.kills-kills/n)/(kills+3)
  const survival = (deaths/n-line.deaths)/(deaths+3)
  const efficiency = damage && gold ? line.damage/damage-line.gold/gold : 0
  return Math.round(Math.max(0,Math.min(100,50+60*involvement+40*finishing+55*survival+25*efficiency))*10)/10
}

const requests = new Map<string,Promise<Snapshot>>()
function tournament(event:string) {
  const hit = requests.get(event)
  if (hit) return hit
  const task = eventSnapshot(event)
  requests.set(event,task)
  if(requests.size>4)requests.delete(requests.keys().next().value!)
  task.then(s=>{
    if (s.matches.some(m=>m.state!=='completed')) setTimeout(()=>requests.delete(event),60000)
  },()=>requests.delete(event))
  return task
}

export function useEvent(event:string) {
  const [result,set] = useState<{event:string,snap?:Snapshot,error?:boolean}>()
  const [attempt,retry] = useState(0)
  useEffect(()=>{
    if (!event) return
    let alive = true
    let timer:ReturnType<typeof setTimeout>
    tournament(event).then(snap=>{
      if (!alive) return
      set({event,snap})
      if(snap.matches.some(m=>m.state==='live')) timer=setTimeout(()=>retry(n=>n+1),62000)
    },()=>{if(alive)set({event,error:true})})
    return ()=>{alive=false;clearTimeout(timer)}
  },[event,attempt])
  return {...(result?.event===event ? result : {}),reload:()=>{
    requests.delete(event)
    set(undefined)
    retry(n=>n+1)
  }}
}
