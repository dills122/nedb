/**
 * Executes operations one at a time, in the order they were pushed. Operations that need the database to be loaded wait until
 * it is, and let the others pass.
 * @private
 */
class Executor {
  /**
   * Instantiates a new Executor.
   */
  constructor () {
    /**
     * If this.ready is `false`, then every task pushed will wait until this.processBuffer is called.
     * @type {boolean}
     * @private
     */
    this.ready = false
    /**
     * Start of the linked list of tasks. It isn't a task itself. Taking the first element out of an array is slow if the array
     * is long.
     * @type {{next: ?object}}
     * @private
     */
    this._head = { next: null }
    /**
     * Last task of the list, or its start if there is none.
     * @type {{next: ?object}}
     * @private
     */
    this._last = this._head
    /**
     * Resolves when no task is left that can run. `null` if none is running.
     * @type {?Promise<void>}
     * @private
     */
    this._running = null
  }

  /**
   * If executor is ready, queue task (and process it if executor was idle)
   * If not, buffer task for later processing
   * @param {AsyncFunction} task Function to execute
   * @param {boolean} [forceQueuing = false] Optional (defaults to false) force executor to queue task even if it is not ready
   * @return {Promise<*>}
   * @async
   * @see Executor#push
   */
  pushAsync (task, forceQueuing = false) {
    return new Promise((resolve, reject) => {
      this._last.next = { task, canRun: this.ready || forceQueuing, resolve, reject, next: null }
      this._last = this._last.next
      this._start()
    })
  }

  /**
   * Let all waiting tasks run, each at the place where it was pushed
   * Automatically sets executor as ready
   */
  processBuffer () {
    this.ready = true
    for (let item = this._head.next; item; item = item.next) item.canRun = true
    this._start()
  }

  /**
   * Removes all tasks which can't run yet
   */
  resetBuffer () {
    this._last = this._head
    for (let item = this._head.next; item; item = item.next) {
      if (!item.canRun) continue
      this._last.next = item
      this._last = item
    }
    this._last.next = null
  }

  /**
   * Wait until no task is left that can run
   * @return {Promise<void>}
   */
  async drainAsync () {
    await this._running
  }

  /**
   * Start running tasks, unless that is already going on
   * @private
   */
  _start () {
    if (!this._running) this._running = this._runAsync()
  }

  /**
   * Run tasks until none is left that can run
   * @return {Promise<void>}
   * @private
   */
  async _runAsync () {
    await null // A task never starts before the call that pushed it has returned

    for (let item = this._takeNext(); item; item = this._takeNext()) {
      try {
        item.resolve(await item.task())
      } catch (err) {
        item.reject(err)
      }
    }
    this._running = null
  }

  /**
   * Take the first task that can run out of the list
   * @return {?{task: AsyncFunction, resolve: function(*), reject: function(Error)}}
   * @private
   */
  _takeNext () {
    let previous = this._head
    while (previous.next && !previous.next.canRun) previous = previous.next

    const item = previous.next
    if (item) {
      previous.next = item.next
      if (item === this._last) this._last = previous
    }
    return item
  }
}

// Interface
module.exports = Executor
