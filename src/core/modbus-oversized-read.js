/**
 Copyright (c) since the year 2016 Klaus Landsdorf (http://plus4nodered.com/)
 All rights reserved.
 node-red-contrib-modbus

 "Allow oversized messages" support on top of the upstream `modbus-serial` package.

 Some devices answer a read with more bytes than requested. `modbus-serial` rejects such
 a reply with a data length error. The former `@openp4nr/modbus-serial` fork accepted it
 through separate `*_deformedReadEnabled` methods, which upstream does not have.
 */
'use strict'
// SOURCE-MAP-REQUIRED

/** Number of data bytes the reply announced: one per 8 coils or two per register. */
function announcedByteCount (data) {
  return typeof data[0] === 'boolean' ? data.length / 8 : data.length * 2
}

function isTruncated (resp) {
  return Boolean(resp.buffer && resp.data) && resp.buffer.length < announcedByteCount(resp.data)
}

function rejectTruncated (resp) {
  if (resp && isTruncated(resp)) {
    throw new Error('Data length error, expected ' + announcedByteCount(resp.data) +
      ' data bytes got ' + resp.buffer.length)
  }
  return resp
}

/** Skips the length check, unless nothing was sent, e.g. because the port is not open. */
function acceptAnyLength (transaction, previous) {
  if (transaction && transaction !== previous) {
    transaction.lengthUnknown = true
  }
}

/**
 * Runs a read that takes its length from the byte count of the reply instead of the
 * requested quantity. Unit ID, CRC, timeout and exception checks stay with modbus-serial.
 *
 * @param {Object} client modbus-serial client
 * @param {Function} sendRead calls one of the client's read methods and returns its promise
 * @returns {Promise<{data: Array, buffer: Buffer}>}
 */
function readOversized (client, sendRead) {
  const port = client._port || {}
  const transactions = client._transactions || {}
  // the write counter of TCP ports moves on while sending, so look the ID up first
  const before = { id: port._transactionIdWrite }
  before.transaction = transactions[before.id]

  const reply = sendRead()
  acceptAnyLength(transactions[before.id], before.transaction)

  return reply.then(rejectTruncated)
}

module.exports = { readOversized }
