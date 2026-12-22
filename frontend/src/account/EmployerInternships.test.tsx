import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, test, vi } from 'vitest'
import { server, apiUrl } from '../test/server'
import App from '../App'

const base = '/employer/internships'
const api = apiUrl + base
const token = 'test.' + btoa(JSON.stringify({ userId: 3, sessionId: 'listing' })) + '.test'
const draft = {
  id: 12, title: 'Developer', version: 4, displayStatus: 'DRAFT', status: 'DRAFT',
  actions: ['edit', 'submit', 'delete'], deadline: null, noExperienceRequired: false,
}
const post = (status: string, actions: string[]) => ({ ...draft, status, displayStatus: status, actions })
const detail = (internship: object) => HttpResponse.json({ success: true, internship })
const list = (items: object[], page = 1, total = items.length) =>
  HttpResponse.json({ success: true, items, page, total, pageSize: 10 })
function visit(suffix = '') {
  window.history.replaceState(null, '', base + suffix)
  render(<App />)
  return userEvent.setup()
}
const button = (name: string) => screen.getByRole('button', { name })
const link = (name: string) => screen.getByRole('link', { name })

beforeEach(() => {
  server.use(
    http.post(apiUrl + '/auth/restore', () => HttpResponse.json({
      success: true, token, user: { role: 'EMPLOYER', name: 'Owner', email: 'owner@example.test' },
    })),
    http.get(apiUrl + '/employer/profile', () => HttpResponse.json({ success: true, profile: { verificationStatus: 'APPROVED' } })),
  )
})

test('LIST-01/02: pagination and filters survive a detail visit and reset on search', async () => {
  server.use(http.get(api, ({ request }) => {
    const params = new URL(request.url).searchParams
    if (params.get('title') === 'test' && params.get('status') === 'APPROVED' && !params.has('page')) return list([])
    return list([draft], 2, 11)
  }), http.get(api + '/12', () => detail(draft)))
  const user = visit('?title=Dev&status=DRAFT&page=2')
  const row = await screen.findByRole('link', { name: 'Developer' })
  await user.click(within(row).getByText('Draft'))
  await screen.findByRole('heading', { name: 'Developer' })
  await user.click(link('Back to My Internships'))
  await screen.findByText('Page 2 of 2')
  const search = screen.getByRole('searchbox')
  expect(search).toHaveValue('Dev')
  await user.clear(search)
  await user.type(search, 'test')
  await user.selectOptions(screen.getByLabelText('Status'), 'APPROVED')
  await user.click(button('Search'))
  await screen.findByText('No matching internships')
})

test('LIST-03 SUB-05 APP-06: applicant controls appear only for eligible listings', async () => {
  server.use(http.get(api, () => list([
    draft, ...['PENDING', 'REJECTED', 'APPROVED', 'EXPIRED', 'CLOSED', 'REMOVED'].map((status, i) => ({
      ...post(status, [['withdraw'], ['revise'], ['close']][i] ?? []), title: 'Post ' + i, id: i + 1,
      applicantCount: i >= 2 && i <= 4 ? 7 : undefined,
    })),
  ])))
  visit()
  await screen.findByText('Developer')
  expect(screen.queryByText(/^(Edit|Delete|Withdraw & Edit|Revise & Edit|Close)$/)).not.toBeInTheDocument()
  expect(link('Developer')).toHaveTextContent('Draft')
  expect(link('Post 0')).toHaveTextContent('Pending review')
  expect(screen.getAllByRole('link', { name: /Manage applicants for/i })).toHaveLength(3)
  expect(link('Manage applicants for Post 2')).toHaveAttribute('href', base + '/3/applicants')
  expect(link('Manage applicants for Post 2')).toHaveTextContent('7')
})

test('deactivated employer sees applicant management unavailable on eligible listing', async () => {
  server.use(
    http.get(api + '/12', () => detail(post('APPROVED', ['close']))),
    http.get(apiUrl + '/employer/profile', () => HttpResponse.json({ success: true, profile: { verificationStatus: 'DEACTIVATED' } })),
  )
  visit('/12')
  await screen.findByRole('heading', { name: 'Developer' })
  expect(await screen.findByText('Applicant management is unavailable while your company is deactivated.')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Manage Applicants' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
  server.use(http.get(apiUrl + '/employer/profile', () => HttpResponse.json({ success: true, profile: { verificationStatus: 'APPROVED' } })))
  fireEvent(window, new Event('focus'))
  expect(await screen.findByRole('link', { name: 'Manage Applicants' })).toHaveAttribute('href', base + '/12/applicants')
  expect(button('Close')).toBeEnabled()
})

test('failed profile check fails closed, then retry restores verified controls', async () => {
  server.use(
    http.get(api + '/12', () => detail(post('APPROVED', ['close']))),
    http.get(apiUrl + '/employer/profile', () => HttpResponse.error(), { once: true }),
  )
  const user = visit('/12')
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to verify recruitment access')
  expect(screen.queryByText('Manage Applicants')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
  await user.click(button('Retry'))
  expect(await screen.findByRole('link', { name: 'Manage Applicants' })).toBeVisible()
})

test('direct applicant URL handles forbidden access without disclosing server text or signing out', async () => {
  server.use(http.get(api + '/12/applicants', () =>
    HttpResponse.json({ success: false, message: 'private server details' }, { status: 403 })))
  visit('/12/applicants')
  expect(await screen.findByRole('alert')).toHaveTextContent('Applicant access is restricted')
  expect(screen.queryByText(/private server details|Download CV/)).toBeNull()
  expect(link('Back to My Internships')).toHaveAttribute('href', base)
  expect(link('Company Profile')).toBeInTheDocument()
})

test('APP-06: direct applicant URL loads applicant management for the internship', async () => {
  server.use(http.get(api + '/12/applicants', () => HttpResponse.json({
    success: true,
    internship: {
      id: 12,
      title: 'Developer',
      companyName: 'Test Company',
      location: 'Yangon',
      workType: 'REMOTE',
      deadline: '2099-04-01T03:30:00.000Z',
      status: 'APPROVED',
      displayStatus: 'APPROVED',
    },
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  })))
  visit('/12/applicants')
  await screen.findByText('No applicants yet')
  expect(link('Back to My Internships')).toHaveAttribute('href', base)
})

test('DFT-01: unverified employer saves only a title and cannot submit', async () => {
  server.use(
    http.get(apiUrl + '/employer/profile', () => HttpResponse.json({ success: true, profile: { verificationStatus: 'PENDING' } })),
    http.post(api, async ({ request }) => {
      expect(await request.json()).toEqual({ title: 'Developer' })
      return detail({ ...draft, actions: ['edit', 'delete'] })
    }),
    http.get(api + '/12', () => detail({ ...draft, actions: ['edit', 'delete'] })),
  )
  const user = visit('/create')
  await user.type(await screen.findByLabelText('Title'), 'Developer')
  expect(button('Submit for Review')).toBeDisabled()
  await user.click(button('Save as Draft'))
  await screen.findByRole('heading', { name: 'Developer' })
  expect(location.pathname).toBe(base + '/12')
})

test('SUB-01/02 API-02: validate, create once and reuse the saved version after a failed submission', async () => {
  let creates = 0
  let attempts = 0
  const pending = post('PENDING', ['withdraw'])
  server.use(
    http.get(apiUrl + '/employer/profile', () => HttpResponse.json({ success: true, profile: { verificationStatus: 'APPROVED' } })),
    http.post(api, async ({ request }) => {
      creates++
      expect(await request.json()).toMatchObject({
        deadline: '2099-04-01T03:30:00.000Z', workType: 'REMOTE',
      })
      return detail(draft)
    }),
    http.patch(api + '/12/submit', async ({ request }) => {
      attempts++
      expect(await request.json()).toMatchObject({ version: 4 })
      return attempts === 1 ? HttpResponse.json({ success: false, message: 'Check fields',
        fields: { location: 'Choose a different location' } }, { status: 400 }) : detail(pending)
    }),
    http.get(api + '/12', () => detail(pending)),
  )
  const user = visit('/create')
  await user.type(await screen.findByLabelText('Title'), 'Developer')
  await user.click(button('Submit for Review'))
  expect(creates).toBe(0)
  for (const [label, value] of [['Location', 'Yangon'], ['Description', 'Build'], ['Requirements', 'JS']]) {
    await user.type(screen.getByLabelText(label), value)
  }
  await user.selectOptions(screen.getByLabelText('Work type'), 'REMOTE')
  expect(screen.queryByLabelText('No experience required')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(/Deadline/), { target: { value: '2099-04-01T10:00' } })
  await user.click(button('Submit for Review'))
  await screen.findByText('Choose a different location')
  expect(screen.getByLabelText('Title')).toHaveValue('Developer')
  await user.type(screen.getByLabelText('Location'), ' City')
  await user.click(button('Submit for Review'))
  await screen.findByText('Withdraw & Edit')
  expect(creates).toBe(1)
  expect(attempts).toBe(2)
})

test('VER-05: stale save keeps input until explicit reload', async () => {
  server.use(http.get(api + '/12', () => detail(draft)),
    http.put(api + '/12', async ({ request }) => {
      expect(await request.json()).toMatchObject({ version: 4, title: 'Developer II' })
      return HttpResponse.json({ success: false, message: 'Listing changed' }, { status: 409 })
    }))
  const user = visit('/12/edit')
  await user.type(await screen.findByLabelText('Title'), ' II')
  await user.click(button('Save as Draft'))
  await screen.findByText('Reload listing')
  expect(screen.getByLabelText('Title')).toHaveValue('Developer II')
  await user.click(button('Reload listing'))
  await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Developer'))
})

test('VER-03: approval wins withdrawal, show current locked listing', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  server.use(http.get(api + '/12', () => detail(post('PENDING', ['withdraw'])), { once: true }),
    http.patch(api + '/12/withdraw', () => HttpResponse.json({ success: false }, { status: 409 })),
    http.get(api + '/12', () => detail(post('APPROVED', ['close']))))
  const user = visit('/12')
  await user.click(await screen.findByText('Withdraw & Edit'))
  await screen.findByText('Approved', { selector: 'span' })
  expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
  expect(screen.getByText(/cannot be edited/i)).toBeVisible()
})

test.each([['PENDING', 'withdraw', 'Withdraw & Edit'], ['REJECTED', 'revise', 'Revise & Edit']])(
  'SUB-03/04: %s returns to draft before editing', async (status, action, label) => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let changed = false
    server.use(
      http.patch(api + '/12/' + action, async ({ request }) => {
        expect(await request.json()).toEqual({ version: 4 })
        changed = true
        return detail(draft)
      }),
      http.get(api + '/12', () => detail(changed ? draft : post(status, [action]))))
    const user = visit('/12')
    await user.click(await screen.findByText(label))
    expect(await screen.findByLabelText('Title')).toHaveValue('Developer')
    expect(location.pathname).toBe(base + '/12/edit')
  })

test.each([['Delete', 'DRAFT', 'delete'], ['Close', 'APPROVED', 'close']])(
  'DFT-03 CLS-01: %s requires confirmation and sends displayed version', async (label, status, action) => {
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    let changed = false
    const mutate = async ({ request }: { request: Request }) => {
      expect(await request.json()).toEqual({ version: 4 })
      changed = true
      return action === 'delete' ? HttpResponse.json({ success: true, deleted: true }) : detail(post('CLOSED', []))
    }
    server.use(http.get(api, () => list(changed ? [] : [post(status, [action])])),
      http.get(api + '/12', () => detail(changed ? post('CLOSED', []) : post(status, [action]))),
      http.delete(api + '/12', mutate), http.patch(api + '/12/close', mutate))
    const user = visit('/12')
    await user.click(await screen.findByText(label))
    expect(changed).toBe(false)
    await user.click(button(label))
    await waitFor(() => expect(changed).toBe(true))
    await waitFor(() => expect(screen.queryByText(label)).not.toBeInTheDocument())
  })

test('DFT-02 SUB-05: direct edit of approved post stays locked', async () => {
  server.use(http.get(api + '/12', () => detail(post('APPROVED', ['close']))))
  visit('/12/edit')
  await screen.findByText(/cannot be edited/i)
  expect(screen.queryByText('Save as Draft')).not.toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Close' })).toBeVisible()
})

test('DFT-02 CLS-03: an old deadline can be corrected and saved as a draft', async () => {
  let updated = { ...draft, deadline: '2000-01-01T00:00:00.000Z', location: 'Yangon' }
  server.use(http.get(api + '/12', () => detail(updated)),
    http.put(api + '/12', async ({ request }) => {
      const values = await request.json() as typeof updated
      expect(values.version).toBe(4)
      updated = { ...updated, ...values, version: 5 }
      return detail(updated)
    }))
  const user = visit('/12/edit')
  await screen.findByLabelText('Title')
  expect(screen.getByLabelText(/Deadline.*Myanmar/)).toHaveValue('2000-01-01T06:30')
  await user.click(button('Submit for Review'))
  await screen.findByText('Choose a future deadline.')
  fireEvent.change(screen.getByLabelText(/Deadline/), { target: { value: '2099-01-22T08:00' } })
  await user.clear(screen.getByLabelText('Location'))
  await user.click(button('Save as Draft'))
  await screen.findByText('Draft saved.')
  expect(updated.location).toBeNull()
  expect(updated.deadline).toBe('2099-01-22T01:30:00.000Z')
})
