'use strict'

const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const registerRead = require('../../src/modbus-read')

function createReadNode (showStatusActivities = false) {
  const client = new EventEmitter()
  client.registerForModbus = () => {}
  const statuses = []
  let Read
  const RED = {
    settings: {},
    nodes: {
      createNode (node) {
        node.status = status => statuses.push(status)
        node.on = () => {}
      },
      getNode: () => client,
      registerType: (type, constructor) => { Read = constructor }
    },
    httpAdmin: { post: () => {} },
    auth: { needsPermission: () => () => {} }
  }
  registerRead(RED)
  const node = new Read({ server: 'client', rate: 1, rateUnit: 's', showStatusActivities })
  statuses.length = 0
  return { client, node, statuses }
}

describe('Modbus read status updates', function () {
  it('only emits a repeated active status once and emits again after a transition', function () {
    const { client, node, statuses } = createReadNode()
    for (let i = 0; i < 100; i++) client.emit('mbactive')
    assert.equal(statuses.length, 1)
    assert.equal(node.statusText, statuses[0].text)
    client.emit('mberror')
    client.emit('mberror')
    client.emit('mbactive')
    client.emit('mbactive')
    assert.equal(statuses.length, 3)
    assert.equal(statuses[0].text, statuses[2].text)
    assert.notEqual(statuses[0].text, statuses[1].text)
  })

  it('updates when the displayed rate changes', function () {
    const { client, node, statuses } = createReadNode()
    client.emit('mbactive')
    node.rate = 2
    client.emit('mbactive')
    client.emit('mbactive')
    assert.equal(statuses.length, 2)
    assert.notEqual(statuses[0].text, statuses[1].text)
  })

  it('deduplicates activity statuses when activity display is enabled', function () {
    const { client, statuses } = createReadNode(true)
    client.emit('mbinit')
    client.emit('mbinit')
    client.emit('mbqueue')
    client.emit('mbqueue')
    client.emit('mbactive')
    client.emit('mbactive')
    assert.equal(statuses.length, 3)
  })
})
