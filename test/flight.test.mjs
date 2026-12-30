import test from 'node:test'
import assert from 'node:assert/strict'
import {flightDirector} from '../src/flight.js'

// A restarted WebView can first hear about an already-hidden window. Its
// initial host ticket is authoritative, even if older events arrive later.
test('restore a hidden window before accepting new tray commands',()=>{
  const commits=[]
  const flight=flightDirector({
    draw:()=>assert.fail('an immediate request should not paint a flight'),
    commit:(generation,immediate)=>commits.push([generation,immediate])
  })
  assert.ok(flight.confirmed({generation:8,visible:false,immediate:true}))
  assert.ok(flight.current().hidden)
  flight.request({generation:7,visible:true},false)
  assert.deepEqual(commits,[])
  flight.request({generation:9,visible:true},false)
  assert.deepEqual(commits,[[9,true]])
  assert.ok(flight.confirmed({generation:9,visible:true,immediate:true}))
  assert.equal(flight.current().hidden,false)
  assert.equal(flight.active(),false)
})
