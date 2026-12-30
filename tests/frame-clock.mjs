// Serialize into the browser before loading a built pet. The simulated
// display clock controls only animation frames and their timestamps. Browser
// screenshots, WebGL and native Web Animations continue on the host.
export function displayClock() {
  if(location.pathname!=='/')return
  const callbacks=new Map()
  let stamp=1000,id=0
  window.requestAnimationFrame=fn=>{callbacks.set(++id,fn);return id}
  window.cancelAnimationFrame=key=>callbacks.delete(key)
  performance.now=()=>stamp
  window.runFrames=async (n,hz=60)=>{
    for(let i=0;i<n;i++){
      stamp+=1000/hz
      const pending=[...callbacks.values()]
      callbacks.clear()
      for(const cb of pending)cb(stamp)
      for(let j=0;j<10;j++)await Promise.resolve()
    }
  }
}
