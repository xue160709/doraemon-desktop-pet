// A view through the opening, not a slice through the actor. For a fragment
// beyond the threshold, trace its sight line to the door and keep only rays
// through the opening. The jambs and swinging panel still write normal depth.
export function doorMask(model, manifest, {row, scene, parent}) {
  const opening = row.aperture
  const planeNode = scene.getObjectByName(opening.plane)
  const anchor = scene.getObjectByName(row.root)
  const tracks = new Map(manifest.clips.filter(c => c.portal).map(c => [c.id,{...c.portal,duration:c.duration}]))
  const point = model.position.clone()
  const doorway = {value: planeNode.matrixWorld.clone()}
  const focus = {value: point.clone()}
  const ground = {value: point.clone()}
  const windowBounds = {value: [opening.halfWidth, opening.height, 0]}
  const backdrop = scene.getObjectByName(opening.backdrop)
  const hooks = new Map(), meshes = [], parked = new Map()
  let active = false, shade = 1
  model.traverse(node => { if (node.isSkinnedMesh) meshes.push(node) })
  function prepare() {
    // Only the forward sky surface is pushed to the far depth. It shares
    // geometry and material with the reverse view in the source GLB.
    const original = backdrop.material
    const distant = original.clone()
    distant.customProgramCacheKey = () => 'door-sky-v3'
    distant.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {storyDoor: doorway, storyWindow: windowBounds, storyGround: ground})
      shader.vertexShader = 'uniform mat4 storyDoor; uniform vec3 storyWindow, storyGround; varying vec2 gateShade;\n' +
        shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          gl_Position.z = 0.99999 * gl_Position.w;
          gateShade = vec2(8.0);
          if (storyWindow.z > 0.0 && storyGround.z < 0.0) {
            vec3 foot = storyGround;
            if (isOrthographic) foot = mix(vec3(0.0, .385, 0.0), foot, storyWindow.z);
            vec3 eye = isOrthographic
              ? mat3(storyDoor) * vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])
              : (storyDoor * vec4(cameraPosition, 1.0)).xyz - foot;
            vec2 shadowCenter = foot.xy - foot.z * eye.xy / max(eye.z, .00001);
            gateShade = (position.xy + vec2(0.0, .5 * storyWindow.y) - shadowCenter)
              / (vec2(.235,.039) * storyWindow.z);
          }`)
      shader.fragmentShader = 'varying vec2 gateShade;\n' + shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight *= 1.0 - .31 * exp(-dot(gateShade,gateShade));\n#include <opaque_fragment>')
    }
    backdrop.material = distant
    hooks.set(backdrop, () => { backdrop.material = original; distant.dispose() })
    for (const mesh of meshes) {
      for (const material of [].concat(mesh.material)) {
        if (hooks.has(material)) continue
        const compile = material.onBeforeCompile, key = material.customProgramCacheKey
        const cache = key.call(material)
        hooks.set(material, () => {
          material.onBeforeCompile = compile
          material.customProgramCacheKey = key
          material.needsUpdate = true
        })
        material.customProgramCacheKey = () => cache + '/door-window-v2'
        material.onBeforeCompile = function(shader, renderer) {
          compile.call(this, shader, renderer)
          Object.assign(shader.uniforms, {storyDoor: doorway, storyFocus: focus, storyWindow: windowBounds})
          const link = 'uniform vec3 storyWindow; varying vec3 gatePosition; varying vec3 gateView;\n'
          shader.vertexShader = link + 'uniform mat4 storyDoor; uniform vec3 storyFocus;\n' +
            shader.vertexShader.replace('#include <project_vertex>', `
              #include <project_vertex>
              gatePosition = vec3(0.0, 0.0, 1.0);
              gateView = vec3(0.0);
              if (storyWindow.z > 0.0) {
                vec3 worldGatePoint = (modelMatrix * vec4(transformed, 1.0)).xyz;
                // The studio camera is orthographic. Apply one perspective
                // factor to the whole rig beyond the door, around its horizon.
                if (isOrthographic && storyWindow.z < 1.0) {
                  worldGatePoint = mix(storyFocus, worldGatePoint, storyWindow.z);
                  gl_Position = projectionMatrix * viewMatrix * vec4(worldGatePoint, 1.0);
                }
                gatePosition = (storyDoor * vec4(worldGatePoint, 1.0)).xyz;
                vec3 observer = isOrthographic ? vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])
                                               : cameraPosition - worldGatePoint;
                gateView = mat3(storyDoor) * observer;
              }`)
          shader.fragmentShader = link + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
            #include <clipping_planes_fragment>
            if (gatePosition.z < 0.0) {
              if (gateView.z <= 0.000001) discard;
              vec2 hit = gatePosition.xy - gatePosition.z * gateView.xy / gateView.z;
              if (abs(hit.x) > storyWindow.x || hit.y < 0.0 || hit.y > storyWindow.y) discard;
            }`).replace('#include <opaque_fragment>', `
              outgoingLight = mix(outgoingLight, vec3(0.70, 0.92, 1.0),
                0.12 * smoothstep(0.01, 0.52, -gatePosition.z));
              #include <opaque_fragment>`)
        }
        material.needsUpdate = true
      }
    }
  }
  function park(hide) {
    if (hide && !parked.size) {
      for (const node of meshes) { parked.set(node,node.visible); node.visible = false }
    } else if (!hide && parked.size) {
      for (const [node, visible] of parked) node.visible = visible
      parked.clear()
    }
  }
  function set(id, t) {
    const config = tracks.get(id)
    if (!config && !active) return
    // glTF time keys are float32. The actual last key of DoorOut can be
    // 6.8000001907, just past the 6.8 s manifest boundary.
    if (config) t = Math.min(config.duration, Math.max(0, t))
    active = !!config
    windowBounds.value[2] = 0
    shade = 1
    const hide = config && t >= config.hidden[0] && t <= config.hidden[1]
    park(hide)
    if (!active) return
    // Remove the tiny sub-frame motion that linear interpolation of a
    // translation and a rotating parent would otherwise introduce.
    const inv = parent.quaternion.clone().invert()
    anchor.position.fromArray(opening.center).sub(parent.position).applyQuaternion(inv)
    anchor.quaternion.fromArray(opening.rotation).premultiply(inv)
    scene.updateMatrixWorld(true)
    if (!hooks.size) prepare()
    if (hide) { shade = 0; return }
    if (t < config.cross[0] || t > config.cross[1]) return
    doorway.value.copy(planeNode.matrixWorld).invert()
    const depth = point.setFromMatrixPosition(parent.matrixWorld).applyMatrix4(doorway.value).z
    ground.value.set(point.x,0,depth)
    focus.value.set(0,.385,0).applyMatrix4(planeNode.matrixWorld)
    const far = Math.max(0,-depth)
    windowBounds.value[2] = 1/(1+.74*far*far/(far+.085))
    const u = Math.max(0,Math.min(1,(depth+.16)/.37))
    shade = u*u*(3-2*u)
  }
  function placeShadow(shadow) {
    const [pool, right, left] = shadow.children
    pool.position.set(active ? parent.position.x : 0, 0, active ? parent.position.z : 0)
    for (const part of [pool, right, left]) part.material.opacity *= shade
  }
  return { set, placeShadow, dispose() {
    set(null,0)
    for (const undo of hooks.values()) undo()
    hooks.clear()
  } }
}
