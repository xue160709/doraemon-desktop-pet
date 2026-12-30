// The same OS rectangle is shared by drag, follow, reminders and display
// changes. Serialize mutations (including the last drag sample), without
// queuing pointer reads, audio or unrelated notifications behind them.
const changes=new Set(['resize_pet','drag_pet','mouse_mode','hit_test'])
export function windowCommands(invoke) {
  let tail=Promise.resolve()
  return (name,args)=>{
    if(!changes.has(name))return invoke(name,args)
    const result=tail.then(()=>invoke(name,args))
    // Only the caller owns the error. Later commands must still be runnable.
    tail=result.catch(()=>{})
    return result
  }
}
