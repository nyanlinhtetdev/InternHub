import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, test } from 'vitest'
import { apiUrl, server } from '../test/server'
import { restoreSession } from '../account/api'
import App from '../App'
import AdminEmployers from './AdminEmployers'
import AdminModerationLogs from './AdminModerationLogs'

const token = 'test.' + btoa(JSON.stringify({ userId: 1, sessionId: 'admin' })) + '.test'

async function seedSession() {
  server.use(http.post(apiUrl + '/auth/restore', () => HttpResponse.json({
    success: true,
    token,
    user: { id: 1, name: 'Admin', email: 'admin@test.com', role: 'ADMIN' },
  })))
  await restoreSession()
}

const employer = (overrides: Record<string, unknown> = {}) => ({
  userId: 42,
  companyName: 'Acme Co',
  companyAddress: 'Yangon',
  companyWebsite: 'https://acme.test',
  contactName: 'May',
  registrationNumber: 'REG-1',
  verificationStatus: 'PENDING',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  user: { id: 42, name: 'May', email: 'may@acme.test', role: 'EMPLOYER', isActive: true },
  ...overrides,
})

function mockEmployersByFilter(map: Record<string, unknown[]>) {
  server.use(
    http.get(apiUrl + '/admin/employers', ({ request }) => {
      const url = new URL(request.url)
      const status = url.searchParams.get('status') ?? 'ALL'
      return HttpResponse.json({ success: true, employers: map[status] ?? map['*'] ?? [] })
    }),
  )
}

beforeEach(async () => {
  await seedSession()
})

test('shows status-aware actions for PENDING employer', async () => {
  mockEmployersByFilter({ PENDING: [employer({ verificationStatus: 'PENDING' })] })
  render(<AdminEmployers token={token} />)
  await screen.findByText('Acme Co')
  expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Reject' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reactivate' })).not.toBeInTheDocument()
})

test('APPROVED employer shows Deactivate only (no ordinary Reject)', async () => {
  const user = userEvent.setup()
  mockEmployersByFilter({ PENDING: [], APPROVED: [employer({ verificationStatus: 'APPROVED' })] })
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'APPROVED' }))
  await screen.findByText('Acme Co')
  expect(screen.getByRole('button', { name: 'Deactivate' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reactivate' })).not.toBeInTheDocument()
})

test('DEACTIVATED employer shows Reactivate only', async () => {
  const user = userEvent.setup()
  mockEmployersByFilter({ PENDING: [], DEACTIVATED: [employer({ verificationStatus: 'DEACTIVATED' })] })
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'DEACTIVATED' }))
  await screen.findByText('Acme Co')
  expect(screen.getByRole('button', { name: 'Reactivate' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument()
})

test('filters include DEACTIVATED and request correct status', async () => {
  const user = userEvent.setup()
  const seen: string[] = []
  server.use(
    http.get(apiUrl + '/admin/employers', ({ request }) => {
      const url = new URL(request.url)
      const status = url.searchParams.get('status') ?? ''
      seen.push(status)
      if (status === 'DEACTIVATED') return HttpResponse.json({ success: true, employers: [employer({ verificationStatus: 'DEACTIVATED' })] })
      return HttpResponse.json({ success: true, employers: [] })
    }),
  )
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'DEACTIVATED' }))
  await screen.findByText('Acme Co')
  expect(seen).toContain('DEACTIVATED')
})

test('deactivate dialog requires reason, trims, submits, and shows success', async () => {
  const user = userEvent.setup()
  let captured: unknown = null
  mockEmployersByFilter({ PENDING: [], APPROVED: [employer({ verificationStatus: 'APPROVED' })] })
  server.use(
    http.patch(apiUrl + '/admin/employers/42/deactivate', async ({ request }) => {
      captured = await request.json()
      return HttpResponse.json({ success: true, message: 'Employer deactivated.', changed: true, employer: employer({ verificationStatus: 'DEACTIVATED' }) })
    }),
  )
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'APPROVED' }))
  await screen.findByText('Acme Co')
  await user.click(screen.getByRole('button', { name: 'Deactivate' }))

  const dialog = screen.getByRole('dialog', { name: 'Deactivate employer' })
  expect(within(dialog).getByText(/hide eligible public listings/i)).toBeInTheDocument()
  const confirm = within(dialog).getByRole('button', { name: 'Confirm deactivation' })
  expect(confirm).toBeDisabled()
  const reason = within(dialog).getByLabelText(/Moderation reason/i)
  await user.type(reason, '   ')
  expect(confirm).toBeDisabled()
  await user.clear(reason)
  await user.type(reason, '  Policy violation  ')
  expect(confirm).toBeEnabled()

  await user.click(confirm)

  await waitFor(() => expect(captured).toEqual({ reason: 'Policy violation' }))
  await screen.findByText('Employer deactivated.')
  expect(screen.queryByText('Acme Co')).not.toBeInTheDocument()
})

test('reactivate dialog requires reason and submits', async () => {
  const user = userEvent.setup()
  let captured: unknown = null
  mockEmployersByFilter({ PENDING: [], DEACTIVATED: [employer({ verificationStatus: 'DEACTIVATED' })] })
  server.use(
    http.patch(apiUrl + '/admin/employers/42/reactivate', async ({ request }) => {
      captured = await request.json()
      return HttpResponse.json({ success: true, message: 'Employer reactivated.', changed: true, employer: employer({ verificationStatus: 'APPROVED' }) })
    }),
  )
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'DEACTIVATED' }))
  await screen.findByRole('button', { name: 'Reactivate' })
  await user.click(screen.getByRole('button', { name: 'Reactivate' }))
  const dialog = screen.getByRole('dialog', { name: 'Reactivate employer' })
  expect(within(dialog).getByText(/Only otherwise eligible listings become available again/i)).toBeInTheDocument()
  const reason = within(dialog).getByLabelText(/Moderation reason/i)
  await user.type(reason, 'Issue resolved')
  await user.click(within(dialog).getByRole('button', { name: 'Confirm reactivation' }))
  await waitFor(() => expect(captured).toEqual({ reason: 'Issue resolved' }))
  await screen.findByText('Employer reactivated.')
  expect(screen.queryByText('Acme Co')).not.toBeInTheDocument()
})

test('idempotent changed=false shows no-new-audit message and synchronizes the current filter', async () => {
  const user = userEvent.setup()
  mockEmployersByFilter({ PENDING: [], DEACTIVATED: [employer({ verificationStatus: 'DEACTIVATED' })] })
  server.use(
    http.patch(apiUrl + '/admin/employers/42/reactivate', () => HttpResponse.json({ success: true, message: 'Employer is already approved.', changed: false, employer: employer({ verificationStatus: 'APPROVED' }) })),
  )
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'DEACTIVATED' }))
  await screen.findByRole('button', { name: 'Reactivate' })
  await user.click(screen.getByRole('button', { name: 'Reactivate' }))
  const dialog = screen.getByRole('dialog', { name: 'Reactivate employer' })
  await user.type(within(dialog).getByLabelText(/Moderation reason/i), 'noop')
  await user.click(within(dialog).getByRole('button', { name: 'Confirm reactivation' }))
  await screen.findByText('Employer is already approved.')
  expect(screen.queryByText('Acme Co')).not.toBeInTheDocument()
})

test('409 conflict shows message and refreshes stale state', async () => {
  const user = userEvent.setup()
  mockEmployersByFilter({ ALL: [employer({ verificationStatus: 'APPROVED' })] })
  server.use(
    http.patch(apiUrl + '/admin/employers/42/deactivate', () => HttpResponse.json({ success: false, code: 'CONFLICT', message: 'Employer verification status changed. Refresh and retry.' }, { status: 409 })),
  )
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'All' }))
  await screen.findByRole('button', { name: 'Deactivate' })
  await user.click(screen.getByRole('button', { name: 'Deactivate' }))
  const dialog = screen.getByRole('dialog', { name: 'Deactivate employer' })
  await user.type(within(dialog).getByLabelText(/Moderation reason/i), 'reason')
  // refresh after conflict returns DEACTIVATED
  mockEmployersByFilter({ ALL: [employer({ verificationStatus: 'DEACTIVATED' })] })
  await user.click(within(dialog).getByRole('button', { name: 'Confirm deactivation' }))
  await screen.findByText(/updated by another action/i)
  await screen.findByRole('button', { name: 'Reactivate' })
  expect(screen.getByRole('alert')).toHaveFocus()
})

test('400 validation keeps dialog open and shows error', async () => {
  const user = userEvent.setup()
  mockEmployersByFilter({ PENDING: [], APPROVED: [employer({ verificationStatus: 'APPROVED' })] })
  server.use(
    http.patch(apiUrl + '/admin/employers/42/deactivate', () => HttpResponse.json({ success: false, code: 'VALIDATION_ERROR', message: 'Reason is required.' }, { status: 400 })),
  )
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'APPROVED' }))
  await user.click(screen.getByRole('button', { name: 'Deactivate' }))
  const dialog = screen.getByRole('dialog', { name: 'Deactivate employer' })
  await user.type(within(dialog).getByLabelText(/Moderation reason/i), 'reason')
  await user.click(within(dialog).getByRole('button', { name: 'Confirm deactivation' }))
  await within(dialog).findByText('Reason is required.')
  expect(within(dialog).getByRole('textbox')).toHaveValue('reason')
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Reason is required.')
  expect(screen.getByRole('dialog', { name: 'Deactivate employer' })).toBeInTheDocument()
})

test('cancel sends no request', async () => {
  const user = userEvent.setup()
  let called = false
  mockEmployersByFilter({ PENDING: [], APPROVED: [employer({ verificationStatus: 'APPROVED' })] })
  server.use(
    http.patch(apiUrl + '/admin/employers/42/deactivate', () => { called = true; return HttpResponse.json({ success: true }) }),
  )
  render(<AdminEmployers token={token} />)
  await screen.findByText('No employers found')
  await user.click(screen.getByRole('button', { name: 'APPROVED' }))
  await user.click(screen.getByRole('button', { name: 'Deactivate' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(called).toBe(false)
})

async function openApproved() {
  const user = userEvent.setup()
  mockEmployersByFilter({ ALL: [employer({ verificationStatus: 'APPROVED' })] })
  render(<AdminEmployers token={token} />)
  await user.click(screen.getByRole('button', { name: 'All' }))
  const trigger = await screen.findByRole('button', { name: 'Deactivate' })
  trigger.focus()
  await user.keyboard('{Enter}')
  const dialog = screen.getByRole('dialog', { name: 'Deactivate employer' })
  const reason = within(dialog).getByRole('textbox', { name: /Moderation reason.*required/ })
  const confirm = within(dialog).getByRole('button', { name: 'Confirm deactivation' })
  return { user, trigger, dialog, reason, confirm }
}

test('REJECTED allows only ordinary approval', async () => {
  const user = userEvent.setup()
  mockEmployersByFilter({ REJECTED: [employer({ verificationStatus: 'REJECTED' })] })
  render(<AdminEmployers token={token} />)
  await user.click(screen.getByRole('button', { name: 'REJECTED' }))
  expect(await screen.findByRole('button', { name: 'Approve' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: /^(Reject|Reactivate|Deactivate)$/ })).toBeNull()
})

test('a terminal 401 on an admin action clears the session and leaves the protected route', async () => {
  const user = userEvent.setup()
  window.history.replaceState(null, '', '/admin/employers')
  mockEmployersByFilter({ APPROVED: [employer({ verificationStatus: 'APPROVED' })] })
  server.use(http.patch(apiUrl + '/admin/employers/42/deactivate', () =>
    HttpResponse.json({ success: false, message: 'private server details' }, { status: 401 })))
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'APPROVED' }))
  await user.click(await screen.findByRole('button', { name: 'Deactivate' }))
  await user.type(screen.getByRole('textbox'), 'review')
  await user.click(screen.getByRole('button', { name: 'Confirm deactivation' }))
  await screen.findByRole('button', { name: 'Sign in' })
  expect(location.pathname).toBe('/login')
  expect(screen.queryByText(/private server details|Acme Co/)).toBeNull()
})

test.each([
  ['DEACTIVATION_REQUIRED', /must be deactivated explicitly/],
  ['DEACTIVATION_NOT_ALLOWED', /Only an approved employer/],
  ['REACTIVATION_NOT_ALLOWED', /Only a deactivated employer/],
  ['DEACTIVATED_TRANSITION_BLOCKED', /ordinary approve/],
])('a stale %s response is mapped by code and refreshes without a success message', async (code, expected) => {
  const { user, reason, confirm } = await openApproved()
  server.use(http.patch(apiUrl + '/admin/employers/42/deactivate', () =>
    HttpResponse.json({ success: false, code, message: 'private server details' }, { status: 409 })))
  mockEmployersByFilter({ ALL: [employer({ verificationStatus: 'DEACTIVATED' })] })
  await user.type(reason, 'check')
  await user.click(confirm)
  await screen.findByRole('button', { name: 'Reactivate' })
  expect(screen.getByRole('alert')).toHaveTextContent(expected)
  expect(screen.queryByText(/private server details|successfully/)).toBeNull()
})

test('focus stays inside dialog in both directions, Escape restores trigger, reason resets', async () => {
  const { user, trigger, dialog, reason, confirm } = await openApproved()
  expect(reason).toHaveFocus()
  expect(dialog).toHaveAccessibleDescription(/Acme Co.*may@acme.test.*hide eligible/)
  await user.type(reason, '   ')
  expect(reason).toHaveAttribute('aria-invalid', 'true')
  expect(within(dialog).getByRole('alert')).toHaveTextContent('A reason is required')
  await user.clear(reason)
  await user.paste('x'.repeat(1001))
  expect(reason).toHaveValue('x'.repeat(1000))
  expect(reason).toHaveAccessibleDescription(/1000\/1000/)
  expect(confirm).toBeEnabled()
  await user.tab({ shift: true })
  const close = within(dialog).getByRole('button', { name: 'Close' })
  expect(close).toHaveFocus()
  await user.tab({ shift: true })
  expect(confirm).toHaveFocus()
  await user.tab()
  expect(close).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(trigger).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('textbox')).toHaveValue('')
})

test('double click during a pending action sends one authenticated PATCH, cannot cancel, refreshes open history', async () => {
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  const calls: unknown[] = []
  let reads = 0
  server.use(
    http.patch(apiUrl + '/admin/employers/42/deactivate', async ({ request }) => {
      calls.push([request.headers.get('Authorization'), await request.json()])
      await gate
      return HttpResponse.json({ success: true, changed: true, message: 'Employer deactivated.', employer: employer({ verificationStatus: 'DEACTIVATED' }) })
    }),
    http.get(apiUrl + '/admin/employers/42/history', () => {
      reads++
      const items = reads === 1 ? [] : [{ id: 1, actorId: 7, createdAt: '2026-01-01T01:00:00Z',
        changes: [{ field: 'verificationStatus', from: 'APPROVED', to: 'DEACTIVATED' }] }]
      return HttpResponse.json({ success: true, items, total: items.length, page: 1, pageSize: 10 })
    }),
  )
  const { user, trigger } = await openApproved()
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: 'View History' }))
  await screen.findByText('No changes recorded.')
  await user.click(trigger)
  await user.type(screen.getByRole('textbox'), '  checked  ')
  await user.dblClick(screen.getByRole('button', { name: 'Confirm deactivation' }))
  expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  await user.keyboard('{Escape}')
  expect(screen.getByRole('dialog')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Reactivate' })).toBeNull()
  finish()
  await screen.findByRole('button', { name: 'Reactivate' })
  expect(calls).toEqual([['Bearer ' + token, { reason: 'checked' }]])
  const panel = within(screen.getByRole('region', { name: /Company history/ }))
  expect((await panel.findByText('Previous')).parentElement).toHaveTextContent('APPROVED')
  expect(panel.getByText('Updated').parentElement).toHaveTextContent('DEACTIVATED')
  expect(reads).toBe(2)
})

test.each([
  [401, /session has expired/], [403, /permission/], [404, /profile not found/],
  [500, /Unable to update/], [0, /Unable to update/],
] as const)('safe error %i preserves the confirmed state and reason', async (status, message) => {
  let calls = 0
  server.use(http.patch(apiUrl + '/admin/employers/42/deactivate', () => {
    if (++calls === 1) return status ? HttpResponse.json({ success: false, message: 'private server details' }, { status }) : HttpResponse.error()
    return HttpResponse.json({ success: true, changed: true, message: 'Employer deactivated.', employer: employer({ verificationStatus: 'DEACTIVATED' }) })
  }))
  const { user, trigger, dialog, reason, confirm } = await openApproved()
  await user.type(reason, 'keep this')
  await user.click(confirm)
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(message)
  expect(screen.queryByText(/private server details/)).toBeNull()
  expect(reason).toHaveValue('keep this')
  expect(trigger).toBeInTheDocument()
  if (!status || status === 500) {
    await user.click(confirm)
    await screen.findByRole('button', { name: 'Reactivate' })
    expect(calls).toBe(2)
  }
})

test.each([
  ['DEACTIVATE_EMPLOYER', 'Employer deactivated', 'APPROVED', 'DEACTIVATED'],
  ['REACTIVATE_EMPLOYER', 'Employer reactivated', 'DEACTIVATED', 'APPROVED'],
])('filter and inspect %s with status and authorized reason', async (actionType, label, previousStatus, newStatus) => {
  const user = userEvent.setup()
  server.use(http.get(apiUrl + '/admin/moderation-logs', ({ request }) => {
    const params = new URL(request.url).searchParams
    const items = params.get('actionType') === actionType && params.get('targetType') === 'EMPLOYER' &&
      params.get('page') === '1' && params.get('pageSize') === '10' ? [{
        id: 3, actionType, targetId: 42, targetType: 'EMPLOYER', previousStatus, newStatus,
        reason: 'Review complete', admin: { name: 'Moderator', passwordHash: 'private' }, createdAt: '2026-01-01T00:00:00Z',
      }] : []
    return HttpResponse.json({ success: true, items, total: items.length, page: 1, pageSize: 10 })
  }))
  render(<AdminModerationLogs token={token} />)
  await user.selectOptions(screen.getByRole('combobox', { name: /Action type/ }), actionType)
  await user.selectOptions(screen.getByRole('combobox', { name: /Target type/ }), 'EMPLOYER')
  const row = within(await screen.findByRole('article'))
  expect(row.getByText(label)).toBeVisible()
  expect(row.getByText('Employer #42')).toBeVisible()
  expect(row.getByText(`${previousStatus} → ${newStatus}`)).toBeVisible()
  await user.click(row.getByRole('button', { name: 'View details' }))
  expect(within(screen.getByRole('dialog')).getByText('Review complete')).toBeVisible()
  expect(screen.queryByText('private')).toBeNull()
})
