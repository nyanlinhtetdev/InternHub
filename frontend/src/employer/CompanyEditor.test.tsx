import { MemoryRouter } from 'react-router-dom'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { server, apiUrl } from '../test/server'
import { logoutUser, restoreSession, type Session } from '../account/api'
import CompanyEditor from './CompanyEditor'

const company = {
  companyName: 'Test Company',
  companyAddress: 'Kuala Lumpur',
  companyWebsite: 'https://company.test',
  registrationNumber: null,
  contactName: 'Recruiter',
  verificationStatus: 'PENDING',
  createdAt: '2026-01-01T00:00:00Z',
}

test('CO-02: cancelling an edit restores the saved company name', async () => {
  const user = userEvent.setup()
  const onSaved = vi.fn()
  render(<MemoryRouter initialEntries={["/employer/company"]}><CompanyEditor company={company} token="unused" onSaved={onSaved} /></MemoryRouter>)
  await user.click(screen.getByRole('button', { name: 'Edit profile' }))
  const input = screen.getByRole('textbox', { name: 'Company name' })
  expect(input).toHaveValue(company.companyName)
  await user.clear(input)
  await user.type(input, 'Unsaved')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByText(company.companyName)).toBeVisible()
  expect(onSaved).not.toHaveBeenCalled()
})

test('UI-01: a failed save preserves input and an authenticated retry succeeds', async () => {
  const user = userEvent.setup()
  const session: Session = {
    token: 'test.' + btoa(JSON.stringify({ userId: 1, sessionId: 'test-session' })) + '.test',
    user: { id: 1, name: company.contactName, email: 'owner@example.test', role: 'EMPLOYER' },
  }
  const saved = { ...company, companyName: 'Updated Company' }
  server.use(
    http.post(apiUrl + '/auth/logout', () => HttpResponse.json({ success: true })),
    http.post(apiUrl + '/auth/restore', () => HttpResponse.json({ success: true, ...session })),
    http.put(apiUrl + '/employer/profile', () =>
      HttpResponse.json({ success: false, message: 'Save failed' }, { status: 503 }), { once: true }),
    http.put(apiUrl + '/employer/profile', async ({ request }) => {
      expect(request.headers.get('authorization')).toBe('Bearer ' + session.token)
      expect(await request.json()).toMatchObject({ companyName: saved.companyName })
      return HttpResponse.json({ success: true, profile: saved })
    }),
  )
  expect(await restoreSession()).toEqual(session)
  const onSaved = vi.fn()
  render(<MemoryRouter initialEntries={["/employer/company"]}><CompanyEditor company={company} token={session.token} onSaved={onSaved} /></MemoryRouter>)
  await user.click(screen.getByRole('button', { name: 'Edit profile' }))
  const input = screen.getByRole('textbox', { name: 'Company name' })
  await user.clear(input)
  await user.type(input, saved.companyName)
  const save = screen.getByRole('button', { name: 'Save changes' })
  await user.click(save)
  expect(await screen.findByText('Save failed')).toBeVisible()
  expect(input).toHaveValue(saved.companyName)
  expect(onSaved).not.toHaveBeenCalled()
  await user.click(save)
  expect(await screen.findByText('Company details saved.')).toBeVisible()
  expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved)
  await logoutUser(session.token)
})
