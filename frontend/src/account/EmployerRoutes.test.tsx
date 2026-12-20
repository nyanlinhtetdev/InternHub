import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import App from '../App'
import { apiUrl, server } from '../test/server'

const profile = {
  companyName: 'River Labs', contactName: 'May Lin', email: 'may@example.test',
  companyAddress: 'Yangon', companyWebsite: 'https://river.test', registrationNumber: null,
  verificationStatus: 'PENDING', createdAt: '2026-01-01T00:00:00Z',
}
const token = 'test.' + btoa(JSON.stringify({ userId: 1, sessionId: 'portal' })) + '.test'
function session(role = 'EMPLOYER') {
  return HttpResponse.json({ success: true, token, user: {
    id: 1, role, name: profile.contactName, email: profile.email,
  } })
}
const restore = apiUrl + '/auth/restore'
const company = apiUrl + '/employer/profile'
function visit(path: string) {
  window.history.replaceState(null, '', path)
  return render(<App />)
}
const at = (path: string) => waitFor(() => expect(location.pathname).toBe(path))

test('NAV-01: a pending employer reaches the dashboard after session restoration', async () => {
  server.use(
    http.post(restore, () => session()),
    http.get(company, () => HttpResponse.json({ success: true, profile })),
  )
  visit('/')
  expect(screen.getByRole('status')).toHaveTextContent('Loading your account')
  await screen.findByRole('heading', { name: 'Under review' })
  await at('/employer/dashboard')
  expect(screen.queryByRole('button', { name: /submit for review/i })).not.toBeInTheDocument()
})

const guest = () => HttpResponse.json({ success: false }, { status: 401 })
function employer() {
  server.use(
    http.post(restore, () => session()),
    http.get(company, () => HttpResponse.json({ success: true, profile })),
  )
}
const link = (name: string) => screen.getByRole('link', { name })

test('NAV-01: a rejected employer signing in reaches the dashboard', async () => {
  const user = userEvent.setup()
  server.use(
    http.post(restore, guest),
    http.post(apiUrl + '/auth/login', () => session()),
    http.get(company, () => HttpResponse.json({ success: true, profile: { ...profile, verificationStatus: 'REJECTED' } })),
  )
  visit('/login')
  await user.type(await screen.findByLabelText('Email address'), profile.email)
  await user.type(screen.getByLabelText('Password'), 'Example1!')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  await screen.findByText('Company not verified')
  await at('/employer/dashboard')
})

test('NAV-02/04: legacy redirect, keyboard menu, current section and home links', async () => {
  employer()
  const user = userEvent.setup()
  visit('/employer-status')
  await at('/employer/dashboard')
  const menu = screen.getByRole('button', { name: 'Menu' })
  menu.focus()
  await user.keyboard('{Enter}{Tab}')
  expect(link('Dashboard')).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(menu).toHaveFocus()
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  await user.click(menu)
  await user.click(link('Post Internship'))
  await at('/employer/internships/create')
  expect(link('Post Internship')).toHaveAttribute('aria-current', 'page')
  expect(link('My Internships')).not.toHaveAttribute('aria-current')
  await user.click(link('My Internships'))
  await at('/employer/internships')
  await user.click(link('Company Profile'))
  await screen.findByText('Edit profile')
  await user.click(link('InternHub'))
  await at('/employer/dashboard')
  await user.click(link('Settings'))
  await user.click(link('Dashboard'))
  await at('/employer/dashboard')
})

test.each([
  ['guest', '/login', 'Welcome back'],
  ['ADMIN', '/admin', 'Administrator account'],
  ['USER', '/', 'Find your next internship.'],
])('NAV-03: %s cannot access a nested employer page', async (role, destination, text) => {
  server.use(http.post(restore, () => role === 'guest' ? guest() : session(role)))
  if (role === 'USER') {
    server.use(
      http.get(apiUrl + '/profile', () => HttpResponse.json({ success: true, profile: {} })),
      http.get(apiUrl + '/internships', () => HttpResponse.json({ success: true, items: [], total: 0 })),
      http.get(apiUrl + '/bookmarks', () => HttpResponse.json({ success: true, items: [] })),
    )
  }
  visit('/employer/internships/12/edit')
  await screen.findByText(text)
  await at(destination)
  expect(screen.queryByText('Company Profile')).not.toBeInTheDocument()
})

test('NAV-05 ACC-01/02: restored settings, password change and sign-in notice', async () => {
  employer()
  server.use(http.patch(apiUrl + '/profile/password', () => HttpResponse.json({ success: true })))
  const user = userEvent.setup()
  visit('/employer/settings')
  await screen.findByText(profile.email)
  expect(screen.getByText(profile.contactName)).toBeVisible()
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  await at('/employer/settings')
  await user.click(link('Change password'))
  expect(link('Back to account')).toHaveAttribute('href', '/employer/settings')
  await user.type(screen.getByLabelText('Current password'), 'Example1!')
  await user.type(screen.getByLabelText('New password'), 'Example2!')
  await user.type(screen.getByLabelText('Confirm password'), 'Example2!')
  await user.click(screen.getByRole('button', { name: 'Update password' }))
  await screen.findByText('Password changed. Please sign in again.')
  await at('/login')
})

test('NAV-05 ACC-02: sign out protects previous history and a fresh visit', async () => {
  employer()
  let loggedOut = false
  server.use(http.post(apiUrl + '/auth/logout', () => {
    loggedOut = true
    return HttpResponse.json({ success: true })
  }))
  const user = userEvent.setup()
  const app = visit('/employer/dashboard')
  await screen.findByText('Under review')
  await user.click(link('Settings'))
  await user.click(screen.getByRole('button', { name: 'Sign Out' }))
  await screen.findByText('Welcome back')
  expect(loggedOut).toBe(true)
  window.history.back()
  await waitFor(() => expect(window.history.state?.idx).toBe(0))
  await at('/login')
  app.unmount()
  server.use(http.post(restore, guest))
  visit('/employer/settings')
  await screen.findByText('Welcome back')
  await at('/login')
})
