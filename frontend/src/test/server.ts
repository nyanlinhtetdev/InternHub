import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

export const apiUrl = import.meta.env.VITE_API_URL
export const unexpected: string[] = []

// Per-test server.use() handlers take precedence over this fallback.
export const server = setupServer(
  http.all('*', ({ request }) => {
    unexpected.push(request.method + ' ' + request.url)
    return HttpResponse.error()
  }),
)
