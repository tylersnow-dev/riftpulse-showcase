import {fileURLToPath} from 'node:url'
import react from '@vitejs/plugin-react'
const here = name => fileURLToPath(new URL(name,import.meta.url))
export default {
  base:'./',plugins:[react()],
  define:{'import.meta.env.VITE_DATA_SOURCE':'window.__riftSource'},
  resolve:{alias:[
    {find:/^\.\.\/App$/,replacement:here('./state.ts')},
    {find:/^\.\.\/Community$/,replacement:here('./Discussion.tsx')}
  ]},build:{target:'safari15',chunkSizeWarningLimit:800}
}
