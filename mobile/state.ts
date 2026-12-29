import {createContext,useContext} from 'react'
import type {Snapshot} from '../src/data/types'
export const Data=createContext<Snapshot>(null!)
export const Day=createContext<{date:string,setDate:(s:string)=>void,league:string,setLeague:(s:string)=>void,isToday:boolean,loading:boolean}>(null!)
export const useSnap=()=>useContext(Data)
export const useDate=()=>useContext(Day)
