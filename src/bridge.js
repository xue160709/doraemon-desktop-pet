import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen, emitTo } from '@tauri-apps/api/event'

export const desktop = isTauri()
export const native = (name,args) => desktop ? invoke(name,args) : Promise.resolve()

// The development page puts both views in one tab. The application uses
// independent webviews, with the pet as the sole owner of playback state.
export async function on(name,callback) {
  if(desktop) return listen(name,event=>callback(event.payload))
  window.addEventListener(name,e=>callback(e.detail))
}
// A language change can recreate either WebView while the native cursor
// remains active. Subscribe first so a late snapshot cannot undo a toggle.
export async function observeHand(callback) {
  let changed=false
  const unlisten=await on('hand-state',value=>{changed=true;callback(value)})
  if(desktop) {
    const active=await native('hand_status').catch(()=>undefined)
    if(!changed && typeof active==='boolean')callback(active?1:0)
  }
  return unlisten
}
function send(target,name,detail) {
  if(desktop) return emitTo(target,name,detail)
  window.dispatchEvent(new CustomEvent(name,{detail}))
}
export const dispatch = (type,value) => send('pet','pet-command',{type,value})
export const showActivity = () => send('panel','show-activity',true)
export const restartUpdate = version => send('panel','update-restart',version)
export const publish = state => send('panel','pet-state',{...state})
export const publishProgress = ({serial,elapsed}) => send('panel','pet-progress',{serial,elapsed})
export function pocket(open) {
  if(desktop) return native('pocket',{open})
  document.querySelector('#pocket').hidden = !open
  send('pet','pocket-visible',open)
}
