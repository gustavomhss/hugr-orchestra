"""Asyncio callers share a native completion stream and never wait on the event loop."""
from __future__ import annotations

import asyncio
from ._child import NativeChild
from ._data import Output
from ._driver import driver
from ._managed import connect as connect
from ._pipeline import Pipeline, pipeline_start
from ._request import run_start


async def run(argv, **options) -> Output:
    await asyncio.sleep(0)
    client = await asyncio.to_thread(driver)
    return await run_start(client, argv, **options).wait()


async def pipe(stages, **options) -> Pipeline:
    await asyncio.sleep(0)
    client = await asyncio.to_thread(driver)
    return await pipeline_start(client, stages, **options).wait()


class Child(NativeChild):
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        try:
            await self.stop()
        finally:
            self.release()

    async def wait(self):
        return await self.context.start(self.api.root_wait_start, self.handle).wait()

    async def stop(self, grace=None):
        return await self._stop(grace).wait()

    async def processes(self):
        return await self._processes().wait()

    async def write(self, data):
        return await self._write(data).wait()

    async def close_stdin(self):
        return await self.context.start(self.api.stdin_close_start, self.handle).wait()

    async def output(self, *, lines=False):
        cursor = self._output(lines)
        try:
            while (item := await self._read(cursor).wait()) is not None:
                yield item
        finally:
            self.api.release(cursor)

    def lines(self):
        return self.output(lines=True)


async def spawn(argv, **options) -> Child:
    await asyncio.sleep(0)
    start = asyncio.create_task(asyncio.to_thread(Child, argv, **options))
    try:
        return await asyncio.shield(start)
    except asyncio.CancelledError:
        child = await asyncio.shield(start)
        async with child:
            raise
