import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import CustomerHub from './CustomerHub.jsx'

vi.mock('../components/NotificationBell.jsx', () => ({ default: () => null }))

const approvedBooking = {
  id: 21,
  vehicle: { name: 'Duke 250', brand: 'KTM', image: null, pricing_unit: 'day', daily_price: '2500.00' },
  shop_name: 'Banepa Vehicle Rental',
  starts_at: '2026-12-10T09:00:00Z',
  ends_at: '2026-12-12T09:00:00Z',
  status: 'approved',
  payment_status: 'PENDING',
  payment_expires_at: '2026-12-05T05:00:00Z',
  quoted_price: '5000.00',
  created_at: '2026-12-05T04:00:00Z',
  responded_at: '2026-12-05T04:30:00Z',
  duration_units: 2,
  can_cancel: true,
}

function mockCustomerApi(bookings, checkoutData = null) {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const path = String(url)
    const data = path.includes('/esewa/checkout/')
      ? checkoutData
      : path.includes('/bookings/mine/')
      ? bookings
      : path.includes('/bookings/dashboard/')
        ? { total: bookings.length, upcoming: 0, active: 0, completed: 0, pending: 0, awaiting_payment: 1 }
        : { results: [], unread_count: 0 }
    return { ok: true, json: async () => data }
  }))
}

describe('CustomerHub approved payment state', () => {
  beforeEach(() => mockCustomerApi([approvedBooking]))
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows approved bookings as awaiting payment with the deadline', async () => {
    render(<CustomerHub user={{ name: 'Rider', role: 'CUSTOMER' }} accessToken="token" path="/bookings" navigate={vi.fn()} onLogout={vi.fn()} />)

    expect(await screen.findByText('Approved · awaiting payment')).toBeInTheDocument()
    expect(screen.getByText(/Payment due/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /pay with esewa/i })).not.toBeInTheDocument()
  })

  it('shows payment and booking state separately in booking details', async () => {
    render(<CustomerHub user={{ name: 'Rider', role: 'CUSTOMER' }} accessToken="token" path="/bookings/21" navigate={vi.fn()} onLogout={vi.fn()} />)

    expect(await screen.findByText('Payment deadline')).toBeInTheDocument()
    expect(screen.getByText('Payment status')).toBeInTheDocument()
    expect(screen.getByText('Payment pending')).toBeInTheDocument()
    expect(screen.getByText('Approved · awaiting payment')).toBeInTheDocument()
  })

  it('includes awaiting-payment bookings in the customer dashboard count', async () => {
    render(<CustomerHub user={{ name: 'Rider', role: 'CUSTOMER' }} accessToken="token" path="/dashboard" navigate={vi.fn()} onLogout={vi.fn()} />)

    const awaitingPaymentCard = (await screen.findByText('Awaiting payment')).closest('article')
    expect(within(awaitingPaymentCard).getByText('1')).toBeInTheDocument()
  })

  it('posts checkout and submits only the signed backend fields', async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {})
    const fetchMock = vi.fn()
    mockCustomerApi([{ ...approvedBooking, payment_status: null, payment_can_start: true }], {
      checkout_url: 'https://checkout.example.test',
      fields: { total_amount: '5000.00', transaction_uuid: 'rsx-21-uuid', signature: 'signed-value' },
      payment_id: 3,
    })
    fetchMock.mockImplementation(globalThis.fetch)
    vi.stubGlobal('fetch', fetchMock)
    render(<CustomerHub user={{ name: 'Rider', role: 'CUSTOMER' }} accessToken="token" path="/bookings" navigate={vi.fn()} onLogout={vi.fn()} />)

    fireEvent.click(await screen.findByRole('button', { name: 'Pay with eSewa' }))
    expect(screen.getByRole('button', { name: 'Pay with eSewa' })).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledWith('/api/payments/bookings/21/esewa/checkout/', expect.objectContaining({ method: 'POST' }))
    await waitFor(() => expect(submit).toHaveBeenCalledOnce())
    const form = document.querySelector('form[action="https://checkout.example.test"]')
    expect(form.querySelector('[name="signature"]').value).toBe('signed-value')
    expect(form.querySelector('[name="total_amount"]').value).toBe('5000.00')
    submit.mockRestore()
  })
})
