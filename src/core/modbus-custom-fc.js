/**
 Copyright (c) since the year 2016 Klaus Landsdorf (http://plus4nodered.com/)
 All rights reserved.
 node-red-contrib-modbus

 Custom function code support on top of the upstream `modbus-serial` package.

 The former `@openp4nr/modbus-serial` fork exposed `client.sendCustomFc(unitid, fc,
 requestCard, responseCard)`. Upstream only offers `client.writeCustomFC(unitid, fc,
 bytes, callback)`, which sends raw PDU data bytes. (Its promise wrapper
 `customFunction(fc, bytes)` always uses the client's current unit ID, so the callback
 form is used here to keep the per-message unit ID.)
 This module encodes the request card into bytes and decodes the reply with the
 response card, so the Flex-FC node keeps its argument-map behaviour.
 */
'use strict'
// SOURCE-MAP-REQUIRED

const TYPES = {
  uint8be: { size: 1, read: 'readUInt8', write: 'writeUInt8' },
  uint16be: { size: 2, read: 'readUInt16BE', write: 'writeUInt16BE' },
  uint32be: { size: 4, read: 'readUInt32BE', write: 'writeUInt32BE' }
}

function typeOf (arg) {
  const type = TYPES[String(arg && arg.type).toLowerCase()]
  if (!type) {
    throw new Error('Unsupported argument type: ' + (arg && arg.type))
  }
  return type
}

function toNumber (value) {
  if (typeof value === 'string') {
    return value.trim().toLowerCase().startsWith('0x') ? parseInt(value, 16) : parseInt(value, 10)
  }
  return Number(value)
}

function asCard (card) {
  return Array.isArray(card) ? card : []
}

/**
 * Builds the PDU data bytes (everything after the function code) from a request card.
 * @param {Array} requestCard argument objects { name, data, offset, type }
 * @returns {Buffer}
 */
function encodeRequest (requestCard) {
  const args = asCard(requestCard)
  let length = 0
  for (const arg of args) {
    length = Math.max(length, toNumber(arg.offset) + typeOf(arg).size)
  }

  const buffer = Buffer.alloc(length)
  for (const arg of args) {
    const type = typeOf(arg)
    buffer[type.write](toNumber(arg.data) || 0, toNumber(arg.offset))
  }
  return buffer
}

/**
 * Maps the reply data bytes (everything after the function code) to named values.
 * Fields that lie beyond the end of the reply are left out.
 * @param {Buffer} data reply bytes
 * @param {Array} responseCard argument objects { name, offset, type }
 * @returns {Object}
 */
function decodeResponse (data, responseCard) {
  const result = {}
  for (const arg of asCard(responseCard)) {
    const type = typeOf(arg)
    const offset = toNumber(arg.offset)
    if (offset + type.size <= data.length) {
      result[arg.name] = data[type.read](offset)
    }
  }
  return result
}

/**
 * Sends a custom function code request and decodes the answer.
 * Resolves with `{ data: { <name>: value }, buffer }` where `buffer` holds the raw reply
 * bytes after the function code.
 *
 * `modbus-serial` only hands raw bytes back for FC 65-72 and 100-110; standard codes are
 * run through their own parsers (losing e.g. the byte count) and any other code never
 * calls back. So the raw reply frame `[unit, fc, ...pdu, crc]` that every port emits is
 * captured here, while modbus-serial still reports timeouts, Modbus exceptions, CRC and
 * address errors through the callback.
 */
function sendCustomFc (client, unitid, fc, requestCard, responseCard) {
  return new Promise(function (resolve, reject) {
    const unit = toNumber(unitid)
    const code = toNumber(fc)
    let request
    try {
      request = Array.from(encodeRequest(requestCard))
    } catch (err) {
      return reject(err)
    }

    const port = client._port
    const transactionId = port ? port._transactionIdWrite : undefined
    let settled = false
    let onFrame = null

    function finish (err, frame) {
      if (settled) return
      settled = true
      if (port && typeof port.removeListener === 'function') {
        port.removeListener('data', onFrame)
      }
      if (err) return reject(err)
      const raw = Buffer.from(frame.subarray(2, frame.length - 2))
      resolve({ data: decodeResponse(raw, responseCard), buffer: raw })
    }

    onFrame = function (frame) {
      if (!Buffer.isBuffer(frame) || frame.length < 4) return
      if (port._transactionIdRead !== transactionId) return
      if (frame.readUInt8(0) !== unit || frame.readUInt8(1) !== code) return
      finish(null, frame)
    }

    if (port && typeof port.on === 'function') {
      port.on('data', onFrame)
    }

    client.writeCustomFC(unit, code, request, function (err) {
      // successful replies are taken from the captured frame (see above)
      if (err) finish(err)
    })
  })
}

module.exports = {
  encodeRequest,
  decodeResponse,
  sendCustomFc
}
