import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, expect } from 'vitest'
import { resetAccountStateForTests } from '../account/api'
import { server, unexpected } from './server'

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))

// jsdom lacks the native dialog methods used by CV previews and the chatbot.
Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true },
  close(this: HTMLDialogElement) { this.open = false },
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
  resetAccountStateForTests()
  localStorage.clear()
  sessionStorage.clear()
  delete document.documentElement.dataset.theme
  window.history.replaceState(null, '', '/')
  // A component may catch fetch errors. Still fail the test for missing mocks.
  expect(unexpected.splice(0)).toEqual([])
})

afterAll(() => server.close())
