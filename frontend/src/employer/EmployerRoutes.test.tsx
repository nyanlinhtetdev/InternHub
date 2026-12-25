import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import App from '../App'
import { apiUrl, server, unexpected } from '../test/server'
import { analyticsFixture } from '../test/analytics'

const profile = {
  companyName: 'River Labs', contactName: 'May Lin', email: 'may@example.test',
  companyAddress: 'Yangon', companyWebsite: 'https://river.test', registrationNumber: null,
  verificationStatus: 'PENDING', createdAt: '2026-01-01T00:00:00Z',
}
const token = 'test.' + btoa(JSON.stringify({ userId: 1, sessionId: 'portal' })) + '.test'
function session(role = 'EMPLOYER', accessToken = token) {
  return HttpResponse.json({ success: true, token: accessToken, user: {
    id: 1, role, name: profile.contactName, email: profile.email,
  } })
}
const restore = apiUrl + '/auth/restore'
const dashboard = apiUrl + '/employer/dashboard'
const summary = {
  success: true, companyName: profile.companyName, verificationStatus: 'PENDING',
  canCreateDraft: true, canSubmit: false, recent: [],
  counts: { active: 0, pending: 0, drafts: 0, closed: 0, expired: 0 },
}
const adminStats = {
  success: true,
  message: 'Admin dashboard statistics retrieved successfully',
  stats: {
    users: { total: 1, byRole: { USER: 0, EMPLOYER: 0, ADMIN: 1 } },
    employers: {
      total: 0,
      byVerificationStatus: { PENDING: 0, APPROVED: 0, REJECTED: 0 },
    },
    internships: {
      total: 0,
      active: 0,
      byStatus: { PENDING: 0, APPROVED: 0, CLOSED: 0, REMOVED: 0, REJECTED: 0 },
    },
    bookmarks: { total: 0 },
    reports: {
      total: 0,
      byStatus: { OPEN: 0, UNDER_REVIEW: 0, RESOLVED: 0, DISMISSED: 0 },
    },
  },
}
const adminModerationLogs = {
  success: true,
  message: 'Moderation logs retrieved successfully',
  items: [],
  total: 0,
  page: 1,
  pageSize: 5,
}
const company = apiUrl + '/employer/profile'
function visit(path: string) {
  window.history.replaceState(null, '', path)
  return render(<App />)
}
const at = (path: string) => waitFor(() => expect(location.pathname).toBe(path))

test('NAV-01: a pending employer reaches the dashboard after session restoration', async () => {
  employer()
  visit('/')
  expect(screen.getByRole('status')).toHaveTextContent('Loading your account')
  await screen.findByText('Under review')
  await at('/employer/dashboard')
  expect(screen.queryByRole('heading', { name: /quick actions|company profile/i })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /submit for review/i })).not.toBeInTheDocument()
})

const guest = () => HttpResponse.json({ success: false }, { status: 401 })

test('a competing restore retries with the shared browser cookie', async () => {
  employer()
  server.use(http.post(restore, () => HttpResponse.json(
    { success: false, code: 'SESSION_ROTATED' }, { status: 409 }
  ), { once: true }))
  visit('/')
  await screen.findByText('Under review')
  await at('/employer/dashboard')
})

test.each([
  ['Find internships', 'Full name', 'Company name'],
  ['Hire interns', 'Company name', 'Full name'],
])('%s opens only the selected signup form', async (choice, field, excluded) => {
  server.use(http.post(restore, guest))
  visit('/register')
  await userEvent.click(await screen.findByText(choice))
  expect(await screen.findByLabelText(field)).toBeVisible()
  expect(screen.queryByLabelText(excluded)).not.toBeInTheDocument()
  expect(screen.queryByRole('radio')).not.toBeInTheDocument()
})

function employer() {
  server.use(
    http.post(restore, () => session()),
    http.get(dashboard, () => HttpResponse.json(summary)),
    http.get(apiUrl + "/employer/internships", () => HttpResponse.json({ success: true, items: [], total: 0, page: 1, pageSize: 10 })),
    http.get(company, () => HttpResponse.json({ success: true, profile })),
  )
}
const link = (name: string) => screen.getByRole('link', { name })

test('NAV-01: a rejected employer signing in reaches the dashboard', async () => {
  const user = userEvent.setup()
  server.use(
    http.post(restore, guest),
    http.post(apiUrl + '/auth/login', () => session()),
    http.get(dashboard, () => HttpResponse.json({ ...summary, verificationStatus: 'REJECTED' })),
    http.get(company, () => HttpResponse.json({ success: true, profile: { ...profile, verificationStatus: 'REJECTED' } })),
  )
  visit('/login')
  await user.type(await screen.findByLabelText('Email address'), profile.email)
  await user.type(screen.getByLabelText('Password'), 'Example1!')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  await screen.findByText('Company not verified')
  await at('/employer/dashboard')
})

test('NAV-02/04: employer index redirect, keyboard menu, current section and home links', async () => {
  employer()
  const user = userEvent.setup()
  visit('/employer')
  await at('/employer/dashboard')
  await screen.findByRole('heading', { name: 'Welcome, River Labs' })
  expect(link('Overview')).toHaveAttribute('aria-current', 'page')
  const menu = screen.getByRole('button', { name: 'Menu' })
  menu.focus()
  await user.keyboard('{Enter}{Tab}')
  expect(link('Overview')).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(menu).toHaveFocus()
  expect(menu).toHaveAttribute('aria-expanded', 'false')
  await user.click(menu)
  await user.click(link('Internships'))
  await at('/employer/internships')
  await user.click(await screen.findByRole('link', { name: 'Create draft' }))
  await at('/employer/internships/create')
  expect(link('Internships')).toHaveAttribute('aria-current', 'page')
  expect(link('Overview')).not.toHaveAttribute('aria-current')
  await user.click(link('Company Profile'))
  await screen.findByText('Edit profile')
  await user.click(link('InternHub'))
  await at('/employer/dashboard')
  await user.click(link('Settings'))
  await user.click(link('Overview'))
  await at('/employer/dashboard')
})

test('NAV-03: ADMIN cannot access a nested employer page', async () => {
  server.use(
    http.post(restore, () => session('ADMIN')),
    http.get(apiUrl + '/admin/stats', () => HttpResponse.json(adminStats)),
    http.get(apiUrl + '/admin/moderation-logs', ({ request }) => {
      const url = new URL(request.url)
      expect(url.searchParams.get('page')).toBe('1')
      expect(url.searchParams.get('pageSize')).toBe('5')
      return HttpResponse.json(adminModerationLogs)
    }),
  )
  visit('/employer/internships/12/edit')

  await screen.findByRole('heading', { level: 1, name: 'Admin Portal' })
  await screen.findByRole('heading', { level: 2, name: 'Dashboard' })
  await screen.findByText('No moderation activity recorded yet.')
  await at('/admin')

  expect(screen.queryByText('Company Profile')).not.toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Employer' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Menu' })).not.toBeInTheDocument()
  expect(unexpected.filter((request) => request.includes('/employer/'))).toEqual([])
  expect(unexpected).toEqual([])
})

test.each([
  ['guest', '/login', 'Your future starts with an opportunity.'],
  ['USER', '/', 'Ready for your next step?'],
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
  await screen.findByText('Your future starts with an opportunity.')
  expect(loggedOut).toBe(true)
  window.history.back()
  await waitFor(() => expect(window.history.state?.idx).toBe(0))
  await at('/login')
  app.unmount()
  server.use(http.post(restore, guest))
  visit('/employer/settings')
  await screen.findByText('Your future starts with an opportunity.')
  await at('/login')
})

test('NAV-05: expired access token renews without leaving Company Profile', async () => {
  const renewed = token + 'renewed'
  server.use(
    http.post(restore, () => session(), { once: true }),
    http.post(restore, () => session('EMPLOYER', renewed)),
    http.get(company, ({ request }) => {
      if (request.headers.get('Authorization') === 'Bearer ' + renewed) {
        return HttpResponse.json({ success: true, profile })
      }
      return HttpResponse.json({ success: false, code: 'ACCESS_TOKEN_EXPIRED' }, { status: 401 })
    }),
  )
  visit('/employer/company')
  await screen.findByText('Edit profile')
  await at('/employer/company')
  expect(link('Company Profile')).toHaveAttribute('aria-current', 'page')
})

test('NAV-02: signed-out visitors still see the public landing page', async () => {
  server.use(http.post(restore, guest))
  visit('/')
  await screen.findByText('Log in to find internships')
  await at('/')
})

test('DASH-01/02/03: dashboard links to details and analytics loads application performance', async () => {
  employer()
  const counts = { active: 7, pending: 3, drafts: 4, closed: 2, expired: 1 }
  const recent = Array.from({ length: 5 }, (_, i) => ({
    id: 30 - i, title: 'Role ' + i, displayStatus: i === 0 ? 'EXPIRED' : 'APPROVED',
    createdAt: '2026-01-01T00:00:00Z',
  }))
  server.use(http.get(dashboard, () => HttpResponse.json({
    ...summary, counts, recent, canSubmit: true, verificationStatus: 'APPROVED',
    applications: { total: 2, awaiting: 1, recent: [
      { id: 15, applicantName: 'Jo Tan', internship: { id: 30, title: 'Role 0' }, createdAt: recent[0].createdAt },
    ] },
  })))
  visit('/employer/dashboard')
  await screen.findByText('Verified')
  expect(screen.getByRole('heading', { name: profile.companyName })).toBeVisible()
  for (const item of recent) expect(link(item.title)).toHaveAttribute('href', '/employer/internships/' + item.id)
  expect(link('Role 0')).toHaveTextContent('Expired')
  expect(link('View all')).toHaveAttribute('href', '/employer/internships')
  expect(screen.getByText('1 awaiting review')).toBeVisible()
  expect(screen.getByText('Jo Tan').closest('a')).toHaveAttribute('href', '/employer/internships/30/applicants?application=15')

  server.use(http.get(apiUrl + '/employer/analytics', () => HttpResponse.json({ success: true, ...analyticsFixture })))
  await userEvent.setup().click(link('Analytics'))
  await at('/employer/analytics')
  await screen.findByRole('heading', { name: 'Internship performance' })
  expect(screen.getByRole('img', { name: '8 applications in this period' })).toBeVisible()
  expect(screen.getAllByRole('link', { name: 'View applicants →' })[0]).toHaveAttribute('href', '/employer/internships/30/applicants')
})

test('DASH-03 UI-01: dashboard loading, failure, retry and empty state', async () => {
  employer()
  const user = userEvent.setup()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  server.use(http.get(dashboard, async () => {
    await gate
    return HttpResponse.json({ success: false }, { status: 503 })
  }, { once: true }))
  visit('/employer/dashboard')
  await screen.findByText('Loading dashboard...')
  release()
  await screen.findByRole('alert')
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByText('No internships yet')
  for (const draft of screen.getAllByRole('link', { name: 'Create draft' })) {
    expect(draft).toHaveAttribute('href', '/employer/internships/create')
  }
})

test('CO-01/02/07: edit URL, cancel, save corrections then explicitly resubmit', async () => {
  employer()
  const user = userEvent.setup()
  let saved = { ...profile, verificationStatus: 'REJECTED' }
  server.use(
    http.get(company, () => HttpResponse.json({ success: true, profile: saved })),
    http.put(company, async ({ request }) => {
      saved = { ...saved, ...await request.json() as object }
      return HttpResponse.json({ success: true, profile: saved })
    }),
    http.post(company + '/resubmit', () => {
      saved.verificationStatus = 'PENDING'
      return HttpResponse.json({ success: true, profile: saved })
    }),
  )
  visit('/employer/company')
  await user.click(await screen.findByText('Edit profile'))
  await at('/employer/company/edit')
  const input = await screen.findByLabelText('Company name')
  expect(input).toHaveValue(profile.companyName)
  await user.clear(input)
  await user.click(screen.getByText('Cancel'))
  await at('/employer/company')
  await user.click(await screen.findByText('Edit profile'))
  await user.type(await screen.findByLabelText('Company name'), ' Ltd')
  await user.click(screen.getByText('Save changes'))
  await at('/employer/company')
  await screen.findByRole('heading', { name: 'River Labs Ltd' })
  expect(saved.verificationStatus).toBe('REJECTED')
  await user.click(await screen.findByRole('button', { name: 'Resubmit for review' }))
  await screen.findByText('Under review')
  expect(screen.queryByText('Resubmit for review')).not.toBeInTheDocument()
})

test('CO-04/05: focus refresh reflects a changed decision without signing in again', async () => {
  employer()
  visit('/employer/dashboard')
  await screen.findByText('Under review')
  server.use(http.get(dashboard, () => HttpResponse.json({
    ...summary, verificationStatus: 'APPROVED', canSubmit: true,
  })))
  window.dispatchEvent(new Event('focus'))
  await screen.findByText('Verified')
})

test('CO-02 UI-01: direct edit validates fields and keeps input through a failed focus refresh', async () => {
  employer()
  const user = userEvent.setup()
  visit('/employer/company/edit')
  const name = await screen.findByLabelText('Company name')
  await user.clear(name)
  await user.type(name, '   ')
  await user.click(screen.getByText('Save changes'))
  await screen.findByText('Company name is required.')
  await user.type(name, 'Test Firm')
  const site = screen.getByLabelText('Website or social URL')
  await user.clear(site)
  await user.type(site, 'ftp://example.test')
  await user.click(screen.getByText('Save changes'))
  await screen.findByText(/Enter an HTTP or HTTPS/)
  server.use(http.get(company, () => HttpResponse.json({ success: false }, { status: 503 }), { once: true }))
  window.dispatchEvent(new Event('focus'))
  await user.click(await screen.findByText('Retry'))
  await screen.findByText('Under review')
  expect(screen.getByLabelText('Company name')).toHaveValue('   Test Firm')
  expect(screen.getByLabelText('Website or social URL')).toHaveValue('ftp://example.test')
})
