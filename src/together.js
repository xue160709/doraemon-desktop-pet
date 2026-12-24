// Short shared scenes are independent of the real parcel and learned rhythm.
// A choice is a request to act it out. Only a completed scene earns a vote.
const choices={
  together:['InviteSoft','Dance'],
  beside:['Nod','QuietCompany'],
  solve:['PointClue','Nod'],
  comfort:['PointClue','Moved'],
  familiar:['March','Wink'],
  explore:['LookAround','Spin'],
  planned:['March','Nod','Bow'],
  improvise:['March','Spin','Bow']
}
export function sharedScene(key,ending,random) {
  if(!Object.hasOwn(choices,key)) return
  const steps=[...choices[key]]
  if(key==='familiar') steps[1]=({bell:'Cheer',drop:'Balance',head:'Bashful'})[ending]??'Wink'
  if(key==='improvise') steps[1]=['Spin','Whistle','Kick'][Math.floor(random()*3)]
  return {thread:'together',story:'choice',id:steps[0],key,steps,index:0,manual:true}
}
export function nextStep(beat) {
  const index=beat.index+1
  if(index<beat.steps.length) return {...beat,id:beat.steps[index],index}
}
