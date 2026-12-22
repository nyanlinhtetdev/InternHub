import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, expect } from 'vitest'
import { resetAccountStateForTests } from '../account/api'
import { server, unexpected } from './server'

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))

afterEach(() => {
  cleanup()
  server.resetHandlers()
  resetAccountStateForTests()
  window.history.replaceState(null, '', '/')
  // A component may catch fetch errors. Still fail the test for missing mocks.
  expect(unexpected.splice(0)).toEqual([])
})

afterAll(() => server.close())
