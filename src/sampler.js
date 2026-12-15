import * as T from 'three'
import {heldTrack} from './singing.js'

// Lazy-compiled sampler avoids building interpolants for unplayed clips.
export function lazySampler(model, clip) {
  let tracks
  return (time,bridge) => {
    tracks ??= clip.tracks.map(track => {
      const { nodeName, propertyName } = T.PropertyBinding.parseTrackName(track.name)
      const dst = model.getObjectByName(nodeName)[propertyName]
      return { dst, target:heldTrack(nodeName)?dst.clone():null, curve: track.createInterpolant(), isMorph: propertyName === 'morphTargetInfluences' }
    })
    for (let i = 0; i < tracks.length; i++) {
      const { dst, curve, target, isMorph } = tracks[i]
      if (bridge && target) {
        dst.fromArray(curve.evaluate(bridge.start))
        target.fromArray(curve.evaluate(bridge.end))
        if (dst.isQuaternion) dst.slerp(target,bridge.mix)
        else dst.lerp(target,bridge.mix)
        continue
      }
      const val = curve.evaluate(time)
      if (isMorph) for (let j = 0; j < val.length; j++) dst[j] = val[j]
      else dst.fromArray(val)
    }
  }
}
