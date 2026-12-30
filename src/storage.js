// WebKit can throw on the storage getter itself, e.g. during a profile
// migration. Keep the UI usable and distinguish a blocked read from a new user.
export function textStore(area) {
  return {
    get(key,unavailable=null) {
      try {return globalThis[area].getItem(key)} catch {return unavailable}
    },
    set(key,value) {
      try {
        if(value==null) globalThis[area].removeItem(key)
        else globalThis[area].setItem(key,value)
        return true
      } catch {return false}
    }
  }
}

export const local=textStore('localStorage')
export const session=textStore('sessionStorage')
export function readJSON(key,fallback=null) {
  const raw=local.get(key)
  try {return raw==null?fallback:JSON.parse(raw)} catch {return fallback}
}
export function writeJSON(key,value) {
  try {return local.set(key,value==null?null:JSON.stringify(value))} catch {return false}
}
