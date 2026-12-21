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

test('ADM-COMPAT-02: DEACTIVATED employers can be filtered but not reactivated', async () => {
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
  expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Reject' })).toBeDisabled()
  expect(screen.getByText(/Reactivation requires a dedicated workflow/)).toBeInTheDocument()
  await at('/admin/employers')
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
            noExperienceRequired: false,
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
            noExperienceRequired: false,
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
  expect(within(card).queryByRole('link')).toBeNull()
  await at('/admin/internships')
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

  await screen.findByRole('heading', { name: 'Under review' })
  await at('/employer/dashboard')
  expect(unexpected.filter((request) => request.includes('/admin/'))).toEqual([])
})
