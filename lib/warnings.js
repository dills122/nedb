/**
 * Report a problem that has no callback or promise to go to. It is emitted as a `warning` event on the datastore, and
 * printed if nobody listens.
 * @param {Datastore} db - The datastore which has the problem
 * @param {string} type - Kind of problem, e.g. `unhandled-error`
 * @param {string} message - Must not contain document contents, since logs often end up elsewhere
 * @param {object} [details = {}] Added to the event, for listeners only
 * @private
 */
const warn = (db, type, message, details = {}) => {
  // From a timer, so that a listener which throws can't interrupt NeDB's own code
  setTimeout(() => {
    if (db.listenerCount('warning') > 0) db.emit('warning', { type, message, filename: db.filename, ...details })
    // Browser bundlers provide an incomplete `process`, or none
    else if (typeof process !== 'undefined' && typeof process.emitWarning === 'function') process.emitWarning(message, { type: 'NeDBWarning', code: type })
    else console.warn(`NeDBWarning: ${message}`)
  }, 0)
}

module.exports = warn
