// @vitest-environment node
import { expect, test, vi } from 'vitest'

import { daemonProxy } from '../vite.config'

test.each(['proxyReq', 'proxyReqWs'])(
  '%s only forwards the local board origin as the daemon',
  (event) => {
    const target = 'http://127.0.0.1:8765'
    const options = daemonProxy(target)
    const on = vi.fn()
    options.configure!(
      { on } as unknown as Parameters<NonNullable<typeof options.configure>>[0],
      options,
    )
    const handler = on.mock.calls.find(([name]) => name === event)![1]
    const setHeader = vi.fn()
    const host = 'localhost:5173'
    for (const origin of [undefined, 'null', 'https://example.org', 'http://localhost:5174']) {
      handler({ setHeader }, { headers: { host, origin } })
    }
    handler({ setHeader }, { headers: { host: 'example.org', origin: 'https://example.org' } })
    expect(setHeader).not.toHaveBeenCalled()
    handler({ setHeader }, { headers: { host, origin: 'http://localhost:5173' } })
    expect(setHeader).toHaveBeenCalledExactlyOnceWith('origin', target)
  },
)
