import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import {
  createChildSession,
  ShutdownTimeoutError,
} from '../../scripts/built-boot-child-session.logic'

const nodeBin = process.env.NODE ?? 'node'

test('child session records clean exit before shared shutdown', async () => {
  const child = spawn(nodeBin, ['-e', 'process.exit(9)'], { stdio: 'ignore' })
  const session = createChildSession(child, { shutdownGraceMs: 200, shutdownKillMs: 100 })
  const exit = await session.whenExited()
  assert.equal(exit.exited, true)
  assert.equal(exit.code, 9)
  const shutdown = await session.shutdown()
  assert.equal(shutdown.exited, true)
})

test('shutdown timeout surfaces when child never exits', async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: null,
    stderr: null,
    kill: () => {
      void 0
    },
  })
  const session = createChildSession(child as never, {
    shutdownGraceMs: 1,
    shutdownKillMs: 1,
    sleep: async () => {
      void 0
    },
  })
  await assert.rejects(session.shutdown(), ShutdownTimeoutError)
})

test('spawn failure marks child exited on error', async () => {
  const child = spawn('definitely-not-a-binary-xyz', [], { stdio: 'ignore' })
  const session = createChildSession(child)
  const exit = await session.whenExited()
  assert.equal(exit.exited, true)
  assert.equal(exit.code, 1)
})
