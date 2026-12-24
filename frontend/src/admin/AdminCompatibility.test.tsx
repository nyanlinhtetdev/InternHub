import userEvent from '@testing-library/user-event'
import { render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import App from '../App'
import { apiUrl, server, unexpected } from '../test/server'

const token = 'test.' + btoa(JSON.stringify({ userId: 1, sessionId: 'admin' })) + '.test'
const at = (path: string) => waitFor(() => expect(location.pathname).toBe(path))

function visit(path: string) {
  window.history.replaceState(null, '', path)
  return render(<App />)
}

function restore(role: 'ADMIN' | 'EMPLOYER' = 'ADMIN') {
  return http.post(apiUrl + '/auth/restore', () => HttpResponse.json({
    success: true,
    token,
    user: { id: 1, role, name: role === 'ADMIN' ? 'Ada Admin' : 'May Employer', email: `${role.toLowerCase()}@example.test` },
  }))
}

const logs = {
  success: true,
  message: 'Moderation logs retrieved successfully',
  items: [],
  total: 0,
  page: 1,
  pageSize: 5,
}

const stats = {
  success: true,
  message: 'Admin dashboard statistics retrieved successfully',
  stats: {
    users: { total: 10, byRole: { USER: 6, EMPLOYER: 3, ADMIN: 1 } },
    employers: {
      total: 4,
      byVerificationStatus: { PENDING: 1, APPROVED: 2, REJECTED: 0, DEACTIVATED: 1 },
    },
    internships: {
      total: 12,
      active: 4,
      byStatus: { PENDING: 2, APPROVED: 4, REJECTED: 1, CLOSED: 1, REMOVED: 0, DRAFT: 3 },
    },
    bookmarks: { total: 7 },
    reports: {
      total: 2,
      byStatus: { OPEN: 1, UNDER_REVIEW: 1, RESOLVED: 0, DISMISSED: 0 },
    },
  },
}

test('ADM-COMPAT-01: dashboard displays DRAFT and DEACTIVATED counts separately', async () => {
  server.use(
    restore(),
    http.get(apiUrl + '/admin/stats', () => HttpResponse.json(stats)),
    http.get(apiUrl + '/admin/moderation-logs', () => HttpResponse.json(logs)),
  )
  visit('/admin')

  await screen.findByRole('heading', { level: 2, name: 'Dashboard' })
  expect(screen.getByText('DRAFT').parentElement).toHaveTextContent('3')
  expect(screen.getByText('DEACTIVATED').parentElement).toHaveTextContent('1')
  expect(screen.getByText('Active internships').parentElement).toHaveTextContent('4')
  expect(screen.getByText(/private drafts/)).toHaveTextContent('3 private drafts')
  await at('/admin')
})

test('ADM-COMPAT-02: DEACTIVATED employers can be filtered and only explicitly reactivated', async () => {
  const requestedStatuses: Array<string | null> = []
  const deactivated = {
    id: 9,
    userId: 42,
    companyName: 'Deactivated Co',
    companyAddress: 'Yangon',
    companyWebsite: 'https://deactivated.example',
    registrationNumber: null,
    verificationStatus: 'DEACTIVATED',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    user: {
      id: 42,
      name: 'May Lin',
      email: 'may@example.test',
      role: 'EMPLOYER',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
  }
  server.use(
    restore(),
    http.get(apiUrl + '/admin/employers', ({ request }) => {
      const status = new URL(request.url).searchParams.get('status')
      requestedStatuses.push(status)
      return HttpResponse.json({
        success: true,
        message: 'Employers retrieved successfully',
        employers: status === 'DEACTIVATED' ? [deactivated] : [],
      })
    }),
  )
  const user = userEvent.setup()
  visit('/admin/employers')

  await user.click(await screen.findByRole('button', { name: 'DEACTIVATED' }))
  await screen.findByText('Deactivated Co')
  expect(requestedStatuses).toContain('DEACTIVATED')
  expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reactivate' })).toBeEnabled()
  await at('/admin/employers')
})

function visitEmployers() {
  server.use(restore(), http.get(apiUrl + '/admin/employers', ({ request }) => {
    const status = new URL(request.url).searchParams.get('status')
    return HttpResponse.json({ success: true, employers: [{
      id: 9, userId: 42, companyName: 'River Labs', verificationStatus: status,
      user: { name: 'May', email: 'may@example.test', isActive: true },
    }] })
  }))
  visit('/admin/employers')
  return userEvent.setup()
}

const historyUrl = apiUrl + '/admin/employers/42/history'

test('CO-09: history uses account ID, shows previous and updated values, and pages independently of verification', async () => {
  const pages: string[] = []
  server.use(http.get(historyUrl, ({ request }) => {
    const query = new URL(request.url).searchParams
    const page = Number(query.get('page'))
    pages.push(query.toString())
    return HttpResponse.json({ success: true, page, pageSize: 10, total: 11, items: [{
      id: 12 - page, actorId: 42, createdAt: '2026-12-20T10:00:00Z',
      changes: page === 1 ? [
        { field: 'companyName', from: 'Old River', to: 'River Technologies' },
        { field: 'contactName', redacted: true },
      ] : [{ field: 'verificationStatus', from: 'REJECTED', to: 'PENDING' }],
    }] })
  }))
  const user = visitEmployers()
  const open = await screen.findByRole('button', { name: 'View History' })
  expect(pages).toEqual([])
  await user.click(open)
  const history = within(screen.getByRole('region', { name: 'Company history for River Labs' }))
  await history.findByText('Changed by account #42')
  expect(history.getByText('Previous').parentElement).toHaveTextContent('Old River')
  expect(history.getByText('Updated').parentElement).toHaveTextContent('River Technologies')
  expect(history.getByText('Values withheld')).toBeInTheDocument()
  expect(history.getByRole('button', { name: 'Previous page' })).toBeDisabled()
  await user.click(history.getByRole('button', { name: 'Next page' }))
  await history.findByText('Page 2 of 2')
  expect(history.getByText('Verification status')).toBeInTheDocument()
  expect(history.queryByText('Old River')).not.toBeInTheDocument()
  expect(history.getByRole('button', { name: 'Next page' })).toBeDisabled()
  await user.click(history.getByRole('button', { name: 'Previous page' }))
  await history.findByText('Page 1 of 2')
  expect(pages).toEqual(['page=1&pageSize=10', 'page=2&pageSize=10', 'page=1&pageSize=10'])
  await user.click(screen.getByRole('button', { name: 'Hide History' }))
  expect(screen.queryByText('Old River')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Approve' }))
  expect(screen.getByRole('dialog')).toHaveTextContent('Approve employer?')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled()
})

test('CO-09: history loads on demand, handles error, retry and empty state for deactivated employers', async () => {
  let fail = true
  server.use(http.get(historyUrl, () => fail
    ? HttpResponse.json({ success: false, message: 'private server details' }, { status: 500 })
    : HttpResponse.json({ success: true, items: [], total: 0, page: 1, pageSize: 10 })))
  const user = visitEmployers()
  await user.click(await screen.findByRole('button', { name: 'DEACTIVATED' }))
  await screen.findByRole('button', { name: 'Reactivate' })
  expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'View History' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load company history.')
  expect(screen.queryByText(/private server details/)).not.toBeInTheDocument()
  fail = false
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByText('No changes recorded.')
  expect(screen.getByRole('button', { name: 'Reactivate' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'PENDING' }))
  await screen.findByRole('button', { name: 'View History' })
  expect(screen.queryByText('No changes recorded.')).not.toBeInTheDocument()
})

test('CO-09: closing a loading panel discards its response', async () => {
  let finish!: () => void
  const waiting = new Promise<void>(resolve => { finish = resolve })
  server.use(http.get(historyUrl, async () => {
    await waiting
    return HttpResponse.json({ success: true, items: [], total: 0, page: 1, pageSize: 10 })
  }))
  const user = visitEmployers()
  await user.click(await screen.findByRole('button', { name: 'View History' }))
  expect(screen.getByText('Loading company history…')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hide History' }))
  finish()
  expect(screen.queryByRole('region', { name: /Company history/ })).not.toBeInTheDocument()
})

test('ADM-COMPAT-03: private drafts are not rendered and nullable fields are safe', async () => {
  const requestedStatuses: Array<string | null> = []
  server.use(
    restore(),
    http.get(apiUrl + '/admin/internships', ({ request }) => {
      const status = new URL(request.url).searchParams.get('status')
      requestedStatuses.push(status)
      return HttpResponse.json({
        success: true,
        message: 'Internships retrieved successfully',
        internships: [
          {
            id: 1,
            title: 'Private draft title',
            companyName: 'Secret Co',
            location: null,
            workType: null,
            description: 'Private draft description',
            requirements: 'Private draft requirements',
            sourceUrl: 'https://private.example/job',
            deadline: '2027-01-01T00:00:00Z',
            status: 'DRAFT',
            version: 9,
            employerId: 9,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 2,
            title: 'Public pending listing',
            companyName: 'Example Co',
            location: null,
            workType: null,
            description: null,
            requirements: null,
            sourceUrl: 'not-a-url',
            deadline: null,
            status: 'PENDING',
            version: 3,
            employerId: null,
            createdAt: 'not-a-date',
            updatedAt: 'not-a-date',
          },
        ],
      })
    }),
  )
  visit('/admin/internships')

  const card = await screen.findByText('Public pending listing').then((title) => title.closest('article')!)
  expect(requestedStatuses).toEqual(['PENDING'])
  expect(screen.queryByRole('button', { name: 'DRAFT' })).not.toBeInTheDocument()
  expect(screen.queryByText('Private draft title')).not.toBeInTheDocument()
  expect(screen.queryByText('Private draft description')).not.toBeInTheDocument()
  expect(screen.queryByText('Private draft requirements')).not.toBeInTheDocument()
  expect(card).toHaveTextContent('Location not provided')
  expect(card).toHaveTextContent('Work type not provided')
  expect(card).toHaveTextContent('Deadline—')
  expect(card).toHaveTextContent('v3')
  expect(card).toHaveTextContent('Not linked to an employer')
  expect(within(card).getByRole('button', { name: 'Approve & publish' })).toBeDisabled()
  expect(within(card).queryByRole('link')).toBeNull()
  await at('/admin/internships')
})

test('CUR: changing the reviewed form invalidates preview; duplicate keeps input; retry saves pending', async () => {
  const user = userEvent.setup()
  const attempts: unknown[] = []
  const data = {
    title: 'Community Intern', location: 'Yangon', workType: 'REMOTE',
    description: 'Help build apps',
    sourceUrl: 'https://example.test/source',
    deadline: '2099-05-01T05:30:00.000Z',
  }
  server.use(restore(),
    http.post(apiUrl + '/admin/internships', async ({ request }) => {
      attempts.push(await request.json())
      if (attempts.length === 1) return HttpResponse.json({ success: false, code: 'DUPLICATE', message: 'Duplicate listing' }, { status: 409 })
      return HttpResponse.json({ success: true, internship: { ...data, id: 88, status: 'PENDING' } }, { status: 201 })
    }),
    http.get(apiUrl + '/admin/internships', () => HttpResponse.json({ success: true, internships: [] })),
  )
  visit('/admin/internships/new')
  await user.type(await screen.findByLabelText(/Internship title/), '  Community Intern  ')
  await user.type(screen.getByLabelText(/Location/), data.location)
  await user.selectOptions(screen.getByLabelText(/Work type/), data.workType)
  await user.type(screen.getByLabelText(/Original source URL/), data.sourceUrl)
  await user.type(screen.getByLabelText(/Deadline/), '2099-05-01T12:00')
  const description = screen.getByLabelText(/Description/)
  await user.type(description, 'Help build')
  const button = (name: string) => screen.getByRole('button', { name })
  await user.click(button('Validate & Preview'))
  expect(button('Save for review')).toBeEnabled()
  await user.type(description, ' apps')
  expect(screen.queryByText('Save for review')).toBeNull()
  expect(attempts).toEqual([])
  await user.click(button('Validate & Preview'))
  await user.click(button('Save for review'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Duplicate listing')
  expect(description).toHaveValue(data.description)
  await user.click(button('Save for review'))
  await screen.findByText('Internship #88 saved for review.')
  expect(attempts).toEqual([data, data])
})

test.each([
  { action: 'approve', status: 'PENDING', label: 'Approve & publish' },
  { action: 'reject', status: 'PENDING', label: 'Reject' },
  { action: 'close', status: 'APPROVED', label: 'Close' },
  { action: 'remove', status: 'APPROVED', label: 'Remove' },
])('VER: $action sends only reviewed version and reason; conflict requires fresh review', async ({ action, status, label }) => {
  const user = userEvent.setup()
  const row = { id: 9, status, title: 'Pending role',
    companyName: 'Review Co', employerId: 3, publicationAvailable: true, approvalEligibility: { eligible: true },
    deadline: '2099-01-01T00:00:00Z' }
  const calls: unknown[] = []
  server.use(restore(),
    http.get(apiUrl + '/admin/internships', () => HttpResponse.json({ success: true, internships: [{ ...row, version: calls.length ? 5 : 2 }] })),
    http.patch(apiUrl + `/admin/internships/9/${action}`, async ({ request }) => {
      calls.push(await request.json())
      return HttpResponse.json({ success: false, code: 'VERSION_CONFLICT', message: 'Review the new version.' }, { status: 409 })
    }),
  )
  visit('/admin/internships')
  await user.click(await screen.findByRole('button', { name: label }))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByRole('textbox')).toHaveFocus()
  await user.type(dialog.getByRole('textbox'), '  checked  ')
  await user.click(dialog.getByRole('button', { name: /^Confirm/ }))
  await screen.findByText('v5')
  expect(screen.getByRole('alert')).toHaveTextContent('Review the new version.')
  expect(calls).toEqual([{ reason: 'checked', version: 2 }])
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('ADM-COMPAT-04: an employer cannot reach admin pages', async () => {
  server.use(
    restore('EMPLOYER'),
    http.get(apiUrl + '/employer/dashboard', () => HttpResponse.json({
      success: true,
      companyName: 'River Labs',
      verificationStatus: 'PENDING',
      canCreateDraft: true,
      canSubmit: false,
      recent: [],
      counts: { active: 0, pending: 0, drafts: 0, closed: 0, expired: 0 },
    })),
    http.get(apiUrl + '/employer/internships', () => HttpResponse.json({ success: true, items: [], total: 0, page: 1, pageSize: 10 })),
    http.get(apiUrl + '/employer/profile', () => HttpResponse.json({
      success: true,
      profile: {
        companyName: 'River Labs',
        contactName: 'May Lin',
        email: 'may@example.test',
        companyAddress: 'Yangon',
        companyWebsite: 'https://river.test',
        registrationNumber: null,
        verificationStatus: 'PENDING',
        createdAt: '2026-01-01T00:00:00Z',
      },
    })),
  )
  visit('/admin/employers')

  await screen.findByText('Under review')
  await at('/employer/dashboard')
  expect(unexpected.filter((request) => request.includes('/admin/'))).toEqual([])
})

test('Admin can preview and submit a source listing without a deadline', async () => {
  const user = userEvent.setup()
  const data = { title: 'Web intern', location: 'Yangon', workType: 'ONSITE',
    sourceUrl: 'https://example.test/job', description: 'Learn React' }
  let sent: unknown
  server.use(restore(),
    http.post(apiUrl + '/admin/internships', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ success: true, internship: { id: 99, status: 'PENDING' } }, { status: 201 })
    }),
    http.get(apiUrl + '/admin/internships', () => HttpResponse.json({ success: true, internships: [] })),
  )
  visit('/admin/internships/new')
  await user.type(await screen.findByLabelText(/Internship title/), data.title)
  expect(screen.queryByLabelText(/Company name|Requirements|Application link/i)).toBeNull()
  await user.type(screen.getByLabelText(/Location/), data.location)
  await user.selectOptions(screen.getByLabelText(/Work type/), data.workType)
  await user.type(screen.getByLabelText(/Original source URL/), data.sourceUrl)
  await user.type(screen.getByLabelText(/Description/), data.description)
  await user.click(screen.getByRole('button', { name: 'Validate & Preview' }))
  expect(screen.getByText('Listing expires (automatic)').nextElementSibling).toHaveTextContent('23:59 MMT')
  await user.click(screen.getByRole('button', { name: 'Save for review' }))
  await screen.findByText('Internship #99 saved for review.')
  expect(sent).toEqual(data)
})
