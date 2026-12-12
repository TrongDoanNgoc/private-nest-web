import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import {
  createChildSession,
  runSignalCleanup,
  ShutdownTimeoutError,
  signalExitCode,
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

test('signal cleanup resolves a controlled nonzero outcome when shutdown rejects', async () => {
  const outcome = await runSignalCleanup(
    async () => {
      throw new ShutdownTimeoutError()
    },
    signalExitCode('SIGINT'),
    () => 'shutdown_timeout',
  )
  assert.deepEqual(outcome, { exitCode: 1, failure: 'shutdown_timeout' })

  const unexpected = await runSignalCleanup(
    async () => {
      throw new Error('raw detail that must not be printed')
    },
    signalExitCode('SIGTERM'),
    () => 'verify_failed',
  )
  assert.deepEqual(unexpected, { exitCode: 1, failure: 'verify_failed' })
  assert.equal(signalExitCode('SIGINT'), 130)
  assert.equal(signalExitCode('SIGTERM'), 143)
  assert.ok(signalExitCode('SIGTERM') > 0)
})

test('signal cleanup keeps a nonzero status when shutdown succeeds', async () => {
  const outcome = await runSignalCleanup(
    async () => ({ code: null, signal: 'SIGTERM', exited: true }),
    signalExitCode('SIGTERM'),
    () => 'verify_failed',
  )
  assert.deepEqual(outcome, { exitCode: 143, failure: null })

  const notExited = await runSignalCleanup(
    async () => ({ code: null, signal: null, exited: false }),
    signalExitCode('SIGINT'),
    () => 'verify_failed',
  )
  assert.deepEqual(notExited, { exitCode: 1, failure: 'shutdown_timeout' })
})
