/**
 * Promise-with-progress wrapper around the lab worker. One worker for the
 * whole app; requests are multiplexed by id so a running Monte Carlo does not
 * have to finish before the depletion chart can ask a question.
 */

type Handler = {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  onProgress?: (p: unknown) => void
}

let worker: Worker | null = null
const handlers = new Map<number, Handler>()
let nextId = 1

function ensure(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent) => {
    const { id, type, payload, message } = e.data
    const h = handlers.get(id)
    if (!h) return
    if (type === 'progress') h.onProgress?.(payload)
    else if (type === 'done') {
      handlers.delete(id)
      h.resolve(payload)
    } else if (type === 'error') {
      handlers.delete(id)
      h.reject(new Error(message))
    }
  }
  return worker
}

export function ask<T>(
  request: Record<string, unknown>,
  onProgress?: (p: never) => void,
): Promise<T> {
  const w = ensure()
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    handlers.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
      onProgress: onProgress as (p: unknown) => void,
    })
    w.postMessage({ ...request, id })
  })
}
