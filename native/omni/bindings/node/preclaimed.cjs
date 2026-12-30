"use strict";

// Unlike an unstarted async generator, this iterator releases its owned native reader on return or throw
// even before the first next. The generator still batches native items and detaches on its ordinary exit.
function ownedIterator(stream, items) {
  const iterator = items(stream);
  return {
    next: (value) => iterator.next(value),
    async return(value) {
      try {
        return await iterator.return(value);
      } finally {
        stream.detach();
      }
    },
    async throw(error) {
      try {
        return await iterator.throw(error);
      } finally {
        stream.detach();
      }
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  };
}

function makeSpawnWithOutput({ load, start, PipeChild, items, refused }) {
  return async function spawnWithOutput(command, args, options) {
    if (options !== undefined) {
      if (options === null || typeof options !== "object" || Array.isArray(options))
        throw refused("spawnWithOutput requires an options object");
      if (options.pty !== undefined) throw refused("spawnWithOutput requires pipes, not a terminal");
      if (options.text !== undefined && options.text !== false)
        throw refused("spawnWithOutput requires binary output");
      if (options.backpressure !== undefined && options.backpressure !== true)
        throw refused("spawnWithOutput requires backpressure");
    }
    if (typeof load().spawnWithOutput !== "function")
      throw refused("spawnWithOutput requires a compatible native addon");

    const reservation = start("spawnWithOutput", command, args, options);
    let stream;
    try {
      const nativeChild = reservation.takeChild();
      stream = reservation.takeOutput();
      const pair = { child: new PipeChild(nativeChild), output: ownedIterator(stream, items) };
      reservation.commit();
      return pair;
    } catch (error) {
      const failures = [error];
      try {
        stream?.detach();
      } catch (detachError) {
        failures.push(detachError);
      }
      try {
        await reservation.rollback();
      } catch (rollbackError) {
        failures.push(rollbackError);
      }
      if (failures.length !== 1) throw new AggregateError(failures, "preclaimed output handoff cleanup failed");
      throw error;
    }
  };
}

module.exports = { makeSpawnWithOutput };
