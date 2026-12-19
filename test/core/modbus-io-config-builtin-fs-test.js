'use strict'

const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')

describe('IO config filesystem dependency', function () {
  it('watches and closes a file without loading fs-extra', function () {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modbus-io-'))
    const file = path.join(dir, 'io.json')
    fs.writeFileSync(file, '')
    let Node
    let watched = false
    let unwatched = false
    const trackedFs = {
      ...fs,
      watchFile: (...args) => { watched = true; return fs.watchFile(...args) },
      unwatchFile: (...args) => { unwatched = true; return fs.unwatchFile(...args) }
    }
    class Reader extends EventEmitter {
      close () {}
    }
    const ioCore = { LineByLineReader: Reader, internalDebug: () => {} }
    const module = { exports: {} }
    const localRequire = name => {
      if (name === 'fs-extra') throw new Error('undeclared dependency')
      if (name === 'fs') return trackedFs
      if (name === './core/modbus-io-core') return ioCore
      return require(name)
    }
    try {
      const source = fs.readFileSync(require.resolve('../../src/modbus-io-config'), 'utf8')
      vm.runInNewContext(source, { module, require: localRequire, __dirname: path.dirname(require.resolve('../../src/modbus-io-config')) })
      const red = {
        nodes: {
          registerType: (_, constructor) => { Node = constructor },
          createNode: node => {
            const events = new EventEmitter()
            for (const method of ['on', 'removeAllListeners', 'setMaxListeners']) node[method] = events[method].bind(events)
            node.emit = events.emit.bind(events)
            node.warn = () => {}
          }
        }
      }
      module.exports(red)
      const node = new Node({ path: file })
      assert.equal(watched, true)
      let closed = false
      node.emit('close', () => { closed = true })
      assert.equal(unwatched, true)
      assert.equal(closed, true)
    } finally {
      fs.unwatchFile(file)
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
