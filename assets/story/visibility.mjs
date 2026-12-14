// A clock for the two reversible clips. It is independent of Three and
// native window APIs. Time values are seconds, rotor angles are radians.
// During flight, exclusively sample frame.id at frame.time; do not apply a
// new generic pose crossfade when frame.id changes on an interruption.
export function visibilityFlight(visible = true) {
  const duration = 2.2
  let phase = visible ? 0 : duration
  let velocity = 0
  let wanted = !!visible
  let generation = 0
  let angle = -Math.PI / 30
  let running = false
  const turns = p => {
    const u = Math.min(1, Math.max(0, (p - .18) / .54))
    return 4.75 * (.54 * u ** 3 * (1 - .5 * u) + Math.max(0, p - .72))
  }
  const frame = (finished = false) => ({
    id: wanted ? 'FlyIn' : 'FlyOut',
    time: wanted ? duration - phase : phase,
    rotor: angle, moving: running, wantVisible: wanted,
    hidden: !running && !wanted, generation, finished
  })
  function request(nextVisible) {
    const next = !!nextVisible
    if (next !== wanted) {
      wanted = next
      generation++
      if (!running) {
        velocity = next ? -1 : 1
        angle = -Math.PI / 30
      }
      running = true
    }
    return frame()
  }
  function advance(dt) {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Expected a nonnegative duration in seconds')
    if (!running) return frame()
    // Braking takes at most 50 ms. Keep propeller rotation forward even
    // while the body reverses, without allowing a stale hide callback.
    while (dt > 0 && running) {
      const step = Math.min(dt, 1/120)
      const direction = wanted ? -1 : 1
      const nextSpeed = velocity + Math.min(20 * step, Math.max(-20 * step, direction - velocity))
      const old = phase
      phase = Math.min(duration, Math.max(0, phase + .5 * (velocity + nextSpeed) * step))
      const progress = Math.abs(turns(phase) - turns(old))
      const u = Math.min(1, Math.max(0, ((phase + old)*.5 - .18) / .54))
      const spin = 4.75 * u * u * (3 - 2*u)
      angle += 2 * Math.PI * (progress + spin * Math.max(0, step - Math.abs(phase - old)))
      velocity = nextSpeed
      if (wanted ? phase < 1e-9 : phase >= duration - 1e-9) {
        phase = wanted ? 0 : duration
        velocity = 0
        running = false
      }
      dt -= step
    }
    return frame(!running)
  }
  return { request, advance, current: () => frame(),
    isCurrent: ticket => ticket === generation,
    applyRotor(spinNode) { spinNode.rotation.y = angle } }
}
