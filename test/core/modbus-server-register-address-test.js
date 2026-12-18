'use strict'

const assert = require('assert')
const core = require('../../src/core/modbus-server-core')

describe('Modbus server register addresses (#599)', function () {
  for (const register of ['holding', 'input']) {
    it(`writes a scalar to the requested 16-bit ${register} address`, function () {
      const memory = Buffer.alloc(32)
      const node = { modbusServer: { [register]: memory }, error: err => { throw err } }
      core.writeToServerMemory(node, { payload: { register, address: 1, value: 0x1234 } })
      assert.strictEqual(memory.readUInt16BE(0), 0)
      assert.strictEqual(memory.readUInt16BE(2), 0x1234)
      assert.strictEqual(memory.readUInt16BE(4), 0)
    })

    it(`copies raw register bytes at the requested ${register} address`, function () {
      const memory = Buffer.alloc(32, 0x55)
      const node = { modbusServer: { [register]: memory }, error: err => { throw err } }
      core.writeToServerMemory(node, { payload: { register, address: 3, value: [0x12, 0x34, 0xab, 0xcd] } })
      assert.deepStrictEqual(memory.subarray(4, 12), Buffer.from([0x55, 0x55, 0x12, 0x34, 0xab, 0xcd, 0x55, 0x55]))
    })
  }
})
