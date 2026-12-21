// A session wait can be silent for the entire turn. Its event stream can be
// quiet while a child works. Let runTurn's signal own both lifetimes, without
// changing Bun's idle timer for submissions, history or permission requests.
export const turnFetch = Object.assign(
  (input: string | URL | Request, init?: RequestInit) => {
    if (init?.signal && input instanceof URL) {
      const waiting = init.method === "POST" && /^\/api\/session\/[^/]+\/wait$/.test(input.pathname)
      const streaming = init.method === "GET" && /^\/api\/session\/[^/]+\/event$/.test(input.pathname)
      if (waiting || streaming) {
        const options = { ...init, timeout: false as const }
        return fetch(input, options)
      }
    }
    return fetch(input, init)
  },
  { preconnect: fetch.preconnect },
) satisfies typeof globalThis.fetch
