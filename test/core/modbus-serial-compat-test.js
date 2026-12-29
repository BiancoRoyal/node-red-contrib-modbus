/**
 * Behaviour that the former @openp4nr/modbus-serial fork provided and upstream
 * modbus-serial does not. Runs against a real socket: mocked clients hid missing methods.
 **/
'use strict'

const assert = require('assert')
const net = require('net')
const ModbusRTU = require('modbus-serial')
const coreClient = require('../../src/core/modbus-client-core')

describe('modbus-serial compatibility over TCP', function () {
  let server
  let client
  let replyPdu
  const sockets = new Set()

  beforeEach(async function () {
    server = net.createServer(function (socket) {
      sockets.add(socket)
      socket.on('error', function () {})
      socket.on('data', function (request) {
        const header = Buffer.from(request.subarray(0, 7))
        header.writeUInt16BE(replyPdu.length + 1, 4)
        socket.write(Buffer.concat([header, Buffer.from(replyPdu)]))
      })
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    client = new ModbusRTU()
    await client.connectTCP('127.0.0.1', { port: server.address().port })
    client.setID(1)
    client.setTimeout(1000)
  })

  afterEach(function (done) {
    client.close(function () {})
    sockets.forEach((socket) => socket.destroy())
    sockets.clear()
    server.close(done)
  })

  function run (method, payload) {
    const node = { client, activateSending: async () => {}, modbusErrorHandling () {} }
    return new Promise(function (resolve, reject) {
      coreClient[method](node, { payload }, resolve, reject)
    })
  }

  const read = (fc, quantity, enableDeformedMessages) =>
    run('readModbusByFunctionCode', { fc, unitid: 1, address: 0, quantity, enableDeformedMessages })

  const bits = [true, false, true, false, false, false, false, false]
  const cases = [
    { fc: 1, quantity: 8, reply: [1, 2, 5, 5], data: bits.concat(bits) },
    { fc: 2, quantity: 8, reply: [2, 2, 5, 5], data: bits.concat(bits) },
    { fc: 3, quantity: 1, reply: [3, 4, 0, 7, 0, 8], data: [7, 8] },
    { fc: 4, quantity: 1, reply: [4, 4, 0, 7, 0, 8], data: [7, 8] }
  ]

  cases.forEach(function ({ fc, quantity, reply, data }) {
    it(`FC${fc} accepts an oversized reply when the option is on`, async function () {
      replyPdu = reply
      assert.deepStrictEqual((await read(fc, quantity, true)).data, data)
    })

    it(`FC${fc} rejects an oversized reply when the option is off`, async function () {
      replyPdu = reply
      await assert.rejects(read(fc, quantity, false), /Data length error/)
    })
  })

  it('still rejects truncated replies when the option is on', async function () {
    replyPdu = [1, 8, 5]
    await assert.rejects(read(1, 8, true), /Data length error/)
    replyPdu = [3, 8, 0, 7]
    await assert.rejects(read(3, 1, true))
  })

  it('still reports Modbus exceptions when the option is on', async function () {
    replyPdu = [0x83, 2]
    await assert.rejects(read(3, 1, true), /Modbus exception 2/)
  })

  it('reports a closed port when the option is on', async function () {
    await new Promise((resolve) => client.close(resolve))
    await assert.rejects(read(3, 1, true), /Port Not Open/)
  })

  it('returns the Flex-FC reply as a flat map of response card names', async function () {
    replyPdu = [3, 2, 0x12, 0x34]
    const resp = await run('sendCustomFunctionCode', {
      unitid: 1,
      fc: 3,
      requestCard: [
        { name: 'address', data: 0, offset: 0, type: 'uint16be' },
        { name: 'quantity', data: 1, offset: 2, type: 'uint16be' }
      ],
      responseCard: [
        { name: 'byteCount', offset: 0, type: 'uint8be' },
        { name: 'register', offset: 1, type: 'uint16be' }
      ]
    })
    assert.deepStrictEqual(resp, { byteCount: 2, register: 0x1234 })
  })
})
