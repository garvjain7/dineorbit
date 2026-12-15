import { useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { CartLine } from '../../core/menu'
import { formatMoney } from '../../core/money'
import { selectGuestBill, selectGuestDishView, selectGuestExtras, selectGuestHelp, selectGuestMenuView, selectGuestOrderConfirmation, selectGuestOrderStatus, selectGuestSplitPreview, selectOpenVisitId, selectTableByNumber } from '../../core/selectors'
import { useDineOrbitStore } from '../../core/store'
import { subscribeToClock } from '../../core/clock'
import { LiveUpdateToast } from '../../ui/LiveUpdateToast'
import { MiniGames } from './games/MiniGames'

type GuestStage = 'menu' | 'cart' | 'placed' | 'help' | 'bill' | 'pay' | 'receipt' | 'rating'
type GuestOverlay = 'wifi' | 'rewards' | 'quiz' | 'games' | undefined
const GUEST_ORDER_SESSION_KEY = 'dineorbit:guest-order:v1'

function restoreGuestOrderId(): string | undefined {
  try {
    const savedId = sessionStorage.getItem(GUEST_ORDER_SESSION_KEY)
    if (savedId && useDineOrbitStore.getState().domain.orders[savedId]) return savedId
    if (savedId) sessionStorage.removeItem(GUEST_ORDER_SESSION_KEY)
  } catch { /* Keep the menu usable when session storage is unavailable. */ }
  return undefined
}

function DishIllustration({ name, image, large = false }: { name: string; image?: string; large?: boolean }) {
  if (image) return <img className={`dish-photo${large ? ' is-large' : ''}`} src={image} alt={name} />
  return <svg className={`dish-illustration${large ? ' is-large' : ''}`} viewBox="0 0 120 88" role="img" aria-label={`${name} illustration; food photograph can be added later`}>
    <ellipse cx="60" cy="64" rx="49" ry="15" fill="currentColor" opacity=".08" />
    <path d="M19 43c4 19 18 29 41 29s37-10 41-29H19Z" fill="currentColor" opacity=".14" />
    <ellipse cx="60" cy="42" rx="41" ry="20" fill="currentColor" opacity=".2" />
    <ellipse cx="60" cy="39" rx="32" ry="14" fill="currentColor" opacity=".22" />
    <path d="M43 39c4-10 13-12 19-5 5-6 14-4 17 3-6 9-14 12-23 10-6-1-10-4-13-8Z" fill="currentColor" opacity=".74" />
    <path d="M60 39c-1-8 4-14 12-15M60 39c-7-6-14-5-19-1M61 39c5-4 11-4 17-2" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
}

export function GuestMenu() {
  const store = useDineOrbitStore
  const placeOrder = store(state => state.placeOrder)
  const startSession = store(state => state.startSession)
  const callForHelp = store(state => state.callForHelp)
  const setGuestDiners = store(state => state.setGuestDiners)
  const setGuestTip = store(state => state.setGuestTip)
  const payGuestShare = store(state => state.payGuestShare)
  const rateVisit = store(state => state.rateVisit)
  const domain = store(state => state.domain)
  const [search] = useSearchParams()
  const tableRef = search.get('tableRef') ?? undefined
  const [cartLines, setCartLines] = useState<CartLine[]>([])
  const [instructions, setInstructions] = useState('')
  const [orderId, setOrderId] = useState<string | undefined>(restoreGuestOrderId)
  const [stage, setStage] = useState<GuestStage>(() => orderId ? 'placed' : 'menu')
  const [categoryId, setCategoryId] = useState('all')
  const [query, setQuery] = useState('')
  const [sheetId, setSheetId] = useState<string>()
  const [sheetHalf, setSheetHalf] = useState(false)
  const [visitId, setVisitId] = useState<string>()
  const [sessionTableId, setSessionTableId] = useState<string>()
  const [tableNumber, setTableNumber] = useState('')
  const [confirmDeliveryOpen, setConfirmDeliveryOpen] = useState(false)
  const [customerEmail, setCustomerEmail] = useState('')
  const [customerMobile, setCustomerMobile] = useState('')
  const [otp, setOtp] = useState<string[]>(Array(6).fill(''))
  const otpInputs = useRef<Array<HTMLInputElement | null>>([])
  const [otpChallengeId, setOtpChallengeId] = useState<string>()
  const [customerVerified, setCustomerVerified] = useState(false)
  const [customerLoginOpen, setCustomerLoginOpen] = useState(false)
  const [otpBusy, setOtpBusy] = useState(false)
  const [otpFeedback, setOtpFeedback] = useState('')
  const [otpHasError, setOtpHasError] = useState(false)
  const [overlay, setOverlay] = useState<GuestOverlay>()
  const [wifiPasswordVisible, setWifiPasswordVisible] = useState(true)
  const [clockNow, setClockNow] = useState(() => Date.now())
  const [dinerNames, setDinerNames] = useState<string[]>([''])
  const [selectedDinerId, setSelectedDinerId] = useState<string>()
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('')
  const [billFeedback, setBillFeedback] = useState('')
  const [billEmailStatus, setBillEmailStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [billEmailFeedback, setBillEmailFeedback] = useState('')
  const [paymentBusy, setPaymentBusy] = useState(false)
  const [ratingReturnStage, setRatingReturnStage] = useState<GuestStage>('placed')
  const [ratingFeedback, setRatingFeedback] = useState('')
  const [quizIndex, setQuizIndex] = useState(0)
  const [quizScore, setQuizScore] = useState(0)
  const [quizDone, setQuizDone] = useState(false)
  const [message, setMessage] = useState('')
  const view = selectGuestMenuView(domain, tableRef, search.get('r') ?? undefined, categoryId, query, cartLines)
  const sheet = selectGuestDishView(domain, sheetId)
  const confirmation = selectGuestOrderConfirmation(domain, orderId)
  const orderStatus = selectGuestOrderStatus(domain, orderId, clockNow)
  const guestBill = selectGuestBill(domain, confirmation?.visitId)
  const guestExtras = selectGuestExtras(domain, confirmation?.visitId)
  const rewardsPreview = guestExtras.rewards
  const quizContent = guestExtras.quiz
  const splitCount = Math.max(1, dinerNames.length)
  const splitPreview = selectGuestSplitPreview(domain, confirmation?.visitId, splitCount, guestBill?.visit.tipPercent ?? 0)
  const activeStage: GuestStage = stage === 'placed' && !confirmation ? 'menu' : guestBill?.paid && (stage === 'bill' || stage === 'pay') ? 'receipt' : stage
  const guestTableId = confirmation?.tableId
  const guestVisitActive = Boolean(confirmation?.visitId && guestTableId && domain.occupiedVisitByTable[guestTableId] === confirmation.visitId)
  const guestHelp = selectGuestHelp(domain, guestVisitActive ? guestTableId : undefined)
  const cartTableNumber = Number(tableNumber)
  const cartTable = selectTableByNumber(domain, cartTableNumber)
  const cartVisitId = cartTable?.id === sessionTableId ? visitId : undefined

  useEffect(() => subscribeToClock(setClockNow), [])

  useEffect(() => {
    if (!sheetId || sheet) return
    const handle = globalThis.setTimeout(() => setSheetId(current => current === sheetId ? undefined : current), 0)
    return () => globalThis.clearTimeout(handle)
  }, [sheet, sheetId])
  useEffect(() => {
    if (!sheet) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setSheetId(undefined) }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sheet])
  useEffect(() => {
    if (orderId && !domain.orders[orderId]) {
      try { sessionStorage.removeItem(GUEST_ORDER_SESSION_KEY) } catch { /* Ignore unavailable session storage. */ }
    }
  }, [domain.orders, orderId])
  useEffect(() => {
    if (otpChallengeId) otpInputs.current[0]?.focus()
  }, [otpChallengeId])

  function addItem(itemId: string, half = false) {
    setCartLines(current => {
      const existing = current.find(line => line.itemId === itemId && Boolean(line.half) === half)
      return existing
        ? current.map(line => line.itemId === itemId && Boolean(line.half) === half ? { ...line, quantity: line.quantity + 1 } : line)
        : [...current, { itemId, quantity: 1, ...(half ? { half: true } : {}) }]
    })
    setMessage('Added to your order.')
  }

  function changeQuantity(itemId: string, half: boolean, change: number) {
    setCartLines(current => current.flatMap(line => {
      if (line.itemId !== itemId || Boolean(line.half) !== half) return [line]
      const quantity = line.quantity + change
      return quantity > 0 ? [{ ...line, quantity }] : []
    }))
  }
  function cartQuantity(itemId: string): number { return cartLines.filter(line => line.itemId === itemId).reduce((sum, line) => sum + line.quantity, 0) }

  function submitOrder(verifiedNow = false) {
    if ((!customerVerified && !verifiedNow) || !cartTable || !cartVisitId) return
    const result = placeOrder(cartLines.map(line => ({ ...line, instructions: instructions.trim() || undefined })), cartTable.id, cartVisitId)
    if (result.ok) {
      setOrderId(result.value)
      try { sessionStorage.setItem(GUEST_ORDER_SESSION_KEY, result.value) } catch { /* The order remains available until this page closes. */ }
      setCartLines([])
      setStage('placed')
      setMessage('')
    } else setMessage(result.error)
  }
  async function requestCustomerOtp() {
    const email = customerEmail.trim()
    const digits = customerMobile.replace(/\D/g, '')
    if (!/^\S+@\S+\.\S+$/.test(email)) { setOtpFeedback('Enter a valid email address.'); setOtpHasError(true); return }
    if (digits.length < 7 || digits.length > 15) { setOtpFeedback('Enter a valid mobile number including the country code.'); setOtpHasError(true); return }
    setOtpBusy(true)
    setOtpFeedback('Sending a verification code to your email…')
    setOtpHasError(false)
    try {
      const response = await fetch('/api/guest-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'send', email, mobile: customerMobile }) })
      const result = await response.json() as { challengeId?: string; error?: string }
      if (!response.ok || !result.challengeId) throw new Error(result.error ?? 'We could not send the code. Try again.')
      setOtpChallengeId(result.challengeId)
      setOtp(Array(6).fill(''))
      setOtpFeedback('')
    } catch (error) {
      setOtpFeedback(error instanceof Error ? error.message : 'We could not send the code. Try again.')
      setOtpHasError(true)
    } finally { setOtpBusy(false) }
  }
  async function confirmCustomerOtp() {
    if (!otpChallengeId) return
    setOtpBusy(true)
    try {
      const response = await fetch('/api/guest-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'verify', challengeId: otpChallengeId, email: customerEmail, mobile: customerMobile, otp: otp.join('') }) })
      const result = await response.json() as { verified?: boolean; error?: string }
      if (!response.ok || !result.verified) throw new Error(result.error ?? 'That code is incorrect or expired.')
      setCustomerVerified(true)
      setOtpChallengeId(undefined)
      setCustomerLoginOpen(false)
      setOtpFeedback('Email verified. Placing your order…')
      setOtpHasError(false)
      submitOrder(true)
    } catch (error) {
      setOtpFeedback(error instanceof Error ? error.message : 'That code is incorrect or expired. Request a new code and try again.')
      setOtpHasError(true)
    } finally { setOtpBusy(false) }
  }
  function updateOtp(index: number, rawValue: string) {
    const digits = rawValue.replace(/\D/g, '')
    if (!digits) { setOtp(current => current.map((digit, position) => position === index ? '' : digit)); return }
    if (digits.length > 1) {
      const pasted = digits.slice(0, 6)
      setOtp(Array.from({ length: 6 }, (_, position) => pasted[position] ?? ''))
      otpInputs.current[Math.min(pasted.length, 6) - 1]?.focus()
      return
    }
    setOtp(current => current.map((digit, position) => position === index ? digits : digit))
    otpInputs.current[Math.min(index + 1, 5)]?.focus()
  }
  function handleOtpKeyDown(index: number, event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); otpInputs.current[index - 1]?.focus() }
    if (event.key === 'ArrowRight' && index < 5) { event.preventDefault(); otpInputs.current[index + 1]?.focus() }
    if (event.key === 'Backspace') {
      event.preventDefault()
      if (otp[index]) setOtp(current => current.map((digit, position) => position === index ? '' : digit))
      else if (index > 0) {
        setOtp(current => current.map((digit, position) => position === index - 1 ? '' : digit))
        otpInputs.current[index - 1]?.focus()
      }
    }
  }
  function pasteOtp(event: ClipboardEvent<HTMLInputElement>) {
    const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!digits) return
    event.preventDefault()
    setOtp(Array.from({ length: 6 }, (_, index) => digits[index] ?? ''))
    otpInputs.current[Math.min(digits.length, 6) - 1]?.focus()
  }
  function confirmTableNumber() {
    if (!cartTable) return
    setConfirmDeliveryOpen(true)
  }
  function acceptDeliveryTable() {
    if (!cartTable) return
    setSessionTableId(cartTable.id); setVisitId(undefined); setConfirmDeliveryOpen(false); setMessage('Table number confirmed. You may edit it before placing your order.')
  }
  function requestPlaceOrder() {
    if (!cartTable || !view.cart.canPlace) return
    let visitToUse = cartVisitId
    if (!visitToUse) {
      const currentState = useDineOrbitStore.getState().domain
      visitToUse = selectOpenVisitId(currentState, cartTable.id) ?? startSession(cartTable.id)
      if (!visitToUse) { setMessage('Could not confirm this table. Please check the number or ask a waiter.'); return }
      setSessionTableId(cartTable.id); setVisitId(visitToUse)
    }
    if (customerVerified) submitOrder()
    else setCustomerLoginOpen(true)
  }
  function requestHelp(kind: 'call' | 'water' | 'napkins' | 'bill') {
    if (!guestTableId) return
    const result = callForHelp(guestTableId, kind)
    setMessage(result.ok ? 'Your request has been sent.' : result.error)
  }
  function openBill() {
    if (!confirmation?.visitId || !guestVisitActive) return
    if (guestBill?.paid) { setStage('receipt'); return }
    const activeNames = guestBill?.diners.map(diner => diner.name) ?? []
    setDinerNames(activeNames.length ? activeNames : [''])
    setSelectedDinerId(guestBill?.diners[0]?.id)
    setSelectedPaymentMethod(guestBill?.paymentMethods[0] ?? '')
    setBillFeedback('')
    if (guestTableId && !domain.help[guestTableId]) callForHelp(guestTableId, 'bill')
    setStage('bill')
  }
  function openRating() {
    if (!confirmation?.visitId || guestBill?.visit.rated !== undefined) return
    setRatingReturnStage(activeStage)
    setRatingFeedback('')
    setStage('rating')
  }
  function changeSplitCount(count: number) {
    const nextCount = Math.min(12, Math.max(1, count))
    setDinerNames(current => Array.from({ length: nextCount }, (_, index) => current[index] ?? ''))
  }
  function continueToPayment() {
    const visitId = confirmation?.visitId
    if (!visitId) return
    if (dinerNames.some(name => !name.trim())) { setBillFeedback('Enter a name for each person sharing the bill.'); return }
    if (!guestBill?.visit.payments.length) {
      const result = setGuestDiners(visitId, dinerNames)
      if (!result.ok) { setBillFeedback(result.error); return }
    }
    const savedDiners = useDineOrbitStore.getState().domain.visits[visitId]?.diners ?? []
    setSelectedDinerId(current => current && savedDiners.some(diner => diner.id === current) ? current : savedDiners[0]?.id)
    setSelectedPaymentMethod(current => current || guestBill?.paymentMethods[0] || '')
    setBillFeedback('')
    setStage('pay')
  }
  async function sendBillCopy() {
    const currentVisitId = confirmation?.visitId
    const email = customerEmail.trim()
    if (!currentVisitId || !/^\S+@\S+\.\S+$/.test(email)) {
      setBillEmailStatus('error')
      setBillEmailFeedback('Enter a valid email address for your bill copy.')
      return
    }
    const currentBill = selectGuestBill(useDineOrbitStore.getState().domain, currentVisitId)
    if (!currentBill) return
    const amountPaid = currentBill.payments.filter(payment => payment.status === 'paid').reduce((total, payment) => total + payment.amount, 0)
    const hasCashPending = currentBill.payments.some(payment => payment.status === 'cash-pending')
    const paymentStatus = hasCashPending ? 'cash-pending' : amountPaid >= currentBill.amountDue ? 'confirmed' : 'partially-paid'
    setBillEmailStatus('sending')
    setBillEmailFeedback('Sending your itemized bill…')
    try {
      const response = await fetch('/api/guest-bill', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          restaurantName: currentBill.bill.restaurantName,
          tableName: confirmation?.tableName ?? 'Guest table',
          orderNumber: String(confirmation?.orderNumber ?? ''),
          currency: view.currency,
          lines: currentBill.lines.map(line => ({ name: line.name, quantity: line.quantity, unitPrice: line.price, total: line.lineTotal })),
          subtotal: currentBill.bill.subtotal,
          serviceCharge: currentBill.bill.serviceCharge,
          tax: currentBill.bill.tax,
          tip: currentBill.tipTotal,
          total: currentBill.amountDue,
          amountPaid: Math.min(amountPaid, currentBill.amountDue),
          paymentMethod: selectedPaymentMethod || 'Demo payment',
          paymentStatus,
        }),
      })
      const data = await response.json() as { error?: string }
      if (!response.ok) throw new Error(data.error || 'We could not send the bill email.')
      setBillEmailStatus('sent')
      setBillEmailFeedback(`Bill copy sent to ${email}. Check your inbox and Spam folder.`)
    } catch (error) {
      setBillEmailStatus('error')
      setBillEmailFeedback(error instanceof Error ? error.message : 'We could not send the bill email. You can retry without paying again.')
    }
  }
  async function submitPayment() {
    if (!confirmation?.visitId || !selectedDinerId || !selectedPaymentMethod || paymentBusy) return
    if (!/^\S+@\S+\.\S+$/.test(customerEmail.trim())) {
      setBillFeedback('Enter a valid email address to receive your bill copy.')
      return
    }
    setPaymentBusy(true)
    const result = payGuestShare(confirmation.visitId, selectedDinerId, selectedPaymentMethod)
    if (!result.ok) {
      setBillFeedback(result.error)
      setPaymentBusy(false)
      return
    }
    setBillFeedback(selectedPaymentMethod.toLocaleLowerCase() === 'cash' ? 'Cash payment is waiting for the waiter to confirm it.' : 'Payment confirmed in this demo.')
    await sendBillCopy()
    setPaymentBusy(false)
  }
  function submitRating(stars: number) {
    if (!confirmation?.visitId) return
    const result = rateVisit(confirmation.visitId, stars)
    setRatingFeedback(result.ok ? 'Thanks for rating your restaurant experience.' : result.error)
  }
  async function copyWifiPassword() {
    try {
      await navigator.clipboard.writeText(guestExtras.wifi.password)
      setMessage('Wi-Fi password copied.')
    } catch { setMessage('Copy is unavailable in this browser. You can enter the password shown here.') }
  }
  function answerQuiz(answerIndex: number) {
    const question = quizContent[quizIndex]
    if (!question) return
    const correct = answerIndex === question.answerIndex
    if (correct) setQuizScore(score => score + 1)
    if (quizIndex + 1 >= quizContent.length) setQuizDone(true)
    else setQuizIndex(index => index + 1)
  }

  if (!view.table) return <main className="guest-page"><section className="guest-empty"><p className="eyebrow">DineOrbit</p><h1>Menu unavailable</h1><p>Please try scanning the restaurant’s QR code again.</p></section></main>

  return <main className={`guest-page${guestVisitActive ? ' has-active-visit' : ''}`}>
    <LiveUpdateToast role="Guest" guestTableId={guestVisitActive ? guestTableId : undefined} />
    {guestVisitActive && confirmation && orderStatus && <div className="guest-order-island" role="status" aria-live="polite"><span className="guest-order-island-dot" aria-hidden="true" /><span>{confirmation.tableName} · Order #{confirmation.orderNumber}</span><strong>{orderStatus.label}</strong></div>}
    <header className="guest-header">
      <div className="guest-header-row"><div><p className="eyebrow">Guest menu</p><h1>{view.restaurantName}</h1></div><span className="guest-table-chip">{view.table?.tableNumber !== undefined ? `Table ${view.table.tableNumber}` : view.table?.name ?? 'Menu'}</span></div>
      {activeStage === 'menu' && <p>Choose something you’ll enjoy.</p>}
    </header>

    {activeStage === 'menu' && <>
      <label className="search-field"><span>Search the menu</span><input type="search" placeholder="Dish or ingredient" aria-label="Search the menu" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <nav className="category-filter" aria-label="Menu categories">
        <button type="button" className={categoryId === 'all' ? 'category-chip is-selected' : 'category-chip'} aria-pressed={categoryId === 'all'} onClick={() => setCategoryId('all')}>All</button>
        {view.categories.map(category => <button type="button" className={categoryId === category.id ? 'category-chip is-selected' : 'category-chip'} aria-pressed={categoryId === category.id} key={category.id} onClick={() => setCategoryId(category.id)}>{category.name}</button>)}
      </nav>
      <section className="guest-menu" aria-label="Menu">
        {view.items.map(item => <article className={`guest-dish${item.available ? '' : ' is-unavailable'}`} key={item.id}>
          <button type="button" className="dish-details" onClick={() => { setSheetHalf(false); setSheetId(item.id) }} disabled={!item.available} aria-label={`View ${item.name}`}>
            <DishIllustration name={item.name} image={item.image} />
            <span className="dish-description"><strong>{item.name}</strong><small>{item.description ?? ''}</small><span className="dish-price">{formatMoney(item.price, view.currency)}</span></span>
          </button>
          {item.available ? cartQuantity(item.id) > 0 ? <div className="dish-quantity" aria-label={`Quantity of ${item.name}`}><button type="button" aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item.id, false, -1)}>−</button><span aria-live="polite">{cartQuantity(item.id)}</span><button type="button" aria-label={`Add one ${item.name}`} onClick={() => changeQuantity(item.id, false, 1)}>+</button></div> : <button type="button" className="add-button" aria-label={`Add ${item.name}`} onClick={() => addItem(item.id)}>Add</button> : <span className="dish-unavailable-label">Unavailable</span>}
        </article>)}
        {view.items.length === 0 && <p className="guest-empty-result">No dishes match. Try another search or category.</p>}
      </section>
      {cartLines.length > 0 && <div className="cart-dock"><div><strong>Your order</strong><span>{cartLines.reduce((sum, line) => sum + line.quantity, 0)} items · {formatMoney(view.cart.subtotal, view.currency)}</span></div><button type="button" className="primary-button" disabled={!view.cart.canPlace} onClick={() => setStage('cart')}>Review order</button></div>}
    </>}

    {activeStage === 'cart' && <section className="cart-screen" aria-labelledby="cart-title">
      <button className="back-link" type="button" onClick={() => setStage('menu')}>← Menu</button>
      <p className="eyebrow">Order details</p><h2 id="cart-title">Review your order</h2>
      {customerLoginOpen && !customerVerified && <div className="customer-otp-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !otpBusy) setCustomerLoginOpen(false) }}><section className="customer-otp-panel" role="dialog" aria-modal="true" aria-labelledby="customer-login-title"><button type="button" className="close-button" disabled={otpBusy} aria-label="Close email verification" onClick={() => setCustomerLoginOpen(false)}>Close</button><p className="eyebrow">Email verification</p><h3 id="customer-login-title">Verify your email</h3><p>We’ll email you a six-digit OTP. Enter it here to verify your email.</p>
        <label>Email<input type="email" autoComplete="email" required value={customerEmail} disabled={otpBusy || Boolean(otpChallengeId)} onChange={event => { setCustomerEmail(event.target.value); setCustomerVerified(false); setOtpFeedback('') }} /></label>
        <label>Mobile number<input type="tel" autoComplete="tel" inputMode="tel" required value={customerMobile} disabled={otpBusy || Boolean(otpChallengeId)} onChange={event => { setCustomerMobile(event.target.value); setCustomerVerified(false); setOtpFeedback('') }} /></label>
        {!otpChallengeId && <button type="button" className="primary-button" disabled={otpBusy} onClick={requestCustomerOtp}>{otpBusy ? 'Sending OTP…' : 'Verify email via OTP'}</button>}
        {otpChallengeId && <><p className="otp-spam-hint" role="status">We sent a six-digit OTP to {customerEmail}. Enter it below to verify your email. It expires in five minutes. If you don’t see it, check your Spam folder.</p><div className="otp-digit-group" role="group" aria-label="Six-digit one-time password">{Array.from({ length: 6 }, (_, index) => <input key={index} ref={element => { otpInputs.current[index] = element }} className="otp-digit" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete={index === 0 ? 'one-time-code' : 'off'} aria-label={`OTP digit ${index + 1} of 6`} maxLength={index === 0 ? 6 : 1} value={otp[index]} disabled={otpBusy} onChange={event => updateOtp(index, event.target.value)} onKeyDown={event => handleOtpKeyDown(index, event)} onPaste={pasteOtp} />)}</div><div className="workspace-actions"><button type="button" className="primary-button" disabled={otpBusy || otp.some(digit => !digit)} onClick={confirmCustomerOtp}>{otpBusy ? 'Verifying…' : 'Verify OTP and place order'}</button></div></>}
        {otpFeedback && <p className={otpHasError ? 'error-text' : 'form-status'} role="status">{otpFeedback}</p>}
      </section></div>}
      <label className="table-number-field"><span>Enter your table number</span><input type="number" inputMode="numeric" min="1" step="1" required aria-label="Enter your table number" value={tableNumber} onChange={event => { setTableNumber(event.target.value); setSessionTableId(undefined); setVisitId(undefined); setMessage('') }} /></label>
      {cartTable && <p className="table-number-confirmation">Ordering for table {cartTableNumber} · {cartTable.name}</p>}
      {tableNumber && !cartTable && <p className="error-text" role="status">Enter a table number shown at your table.</p>}
      {!cartVisitId && <button type="button" className="quiet-button" disabled={!cartTable} onClick={confirmTableNumber}>Confirm table number</button>}
      {cartVisitId && <p className="form-status" role="status">Table confirmed. You can change the number until placing your order.</p>}
      <div className="cart-lines">{cartLines.map(line => {
        const item = view.cart.lines.find(entry => entry.item.id === line.itemId && entry.half === Boolean(line.half))
        const blocked = view.cart.blocked.find(entry => entry.itemId === line.itemId)
        return <article className="cart-line" key={`${line.itemId}-${line.half ? 'half' : 'full'}`}>
          <div className="cart-line-copy"><strong>{item?.item.name ?? line.itemId}</strong><span>{line.half ? 'Half' : 'Full'} · {item ? formatMoney(item.unitPrice, view.currency) : blocked?.reason}</span></div>
          <div className="quantity-control" aria-label={`Quantity of ${item?.item.name ?? line.itemId}`}><button type="button" aria-label={`Remove one ${item?.item.name ?? line.itemId}`} onClick={() => changeQuantity(line.itemId, Boolean(line.half), -1)}>−</button><span aria-live="polite">{line.quantity}</span><button type="button" aria-label={`Add one ${item?.item.name ?? line.itemId}`} onClick={() => changeQuantity(line.itemId, Boolean(line.half), 1)}>+</button></div>
          <strong className="cart-line-total">{item ? formatMoney(item.total, view.currency) : 'Unavailable'}</strong>
          {blocked && <p className="error-text">{blocked.reason}</p>}
        </article>
      })}</div>
      <label className="food-instructions">Instructions for the kitchen (optional)<textarea maxLength={240} rows={3} value={instructions} placeholder="e.g. Keep the dishes mild; bring sauces on the side" onChange={event => setInstructions(event.target.value)} /></label>
      <div className="cart-total-row"><span>Subtotal</span><strong>{formatMoney(view.cart.subtotal, view.currency)}</strong></div>
      <p className="cart-note">Your order is sent to the kitchen when you place it.</p>
      <button type="button" className="primary-button place-order-button" disabled={!view.cart.canPlace || !cartTable || sessionTableId !== cartTable.id} onClick={requestPlaceOrder}>Place order</button>
      {message && <p className="error-text" role="status">{message}</p>}
      {confirmDeliveryOpen && <div className="guest-overlay-backdrop" role="presentation"><section className="guest-overlay-panel delivery-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delivery-confirm-title"><h2 id="delivery-confirm-title">Confirm delivery table</h2><p>Your food will be delivered to <strong>{cartTable?.name}</strong> (table {cartTableNumber}). Is this correct?</p><p>You can change the table number before placing the order. Tables may have other guests ordering too.</p><div className="workspace-actions"><button type="button" className="primary-button" onClick={acceptDeliveryTable}>Yes, this is my table</button><button type="button" className="quiet-button" onClick={() => setConfirmDeliveryOpen(false)}>Check number</button></div></section></div>}
    </section>}

    {activeStage === 'placed' && confirmation && <section className="placed-screen waiting-screen" aria-labelledby="placed-title" aria-live="polite">
      <p className="eyebrow">Order confirmed · {confirmation.restaurantName}</p><h2 id="placed-title">{orderStatus?.label === 'Eating' ? 'Enjoy your meal' : orderStatus?.label === 'Ready' ? 'Your food is ready' : 'Your order is being prepared'}</h2>
      <div className="waiting-status" role="status"><span className="status-dot" aria-hidden="true" /><div><strong>{orderStatus?.label ?? 'Ordered'}</strong><p>{orderStatus?.detail ?? 'Your order is with the team.'}</p></div></div>
      {orderStatus && <div className={`waiting-timer${orderStatus.preparedAt ? ' is-stopped' : ''}`} aria-label={`${orderStatus.preparedAt ? 'Preparation took' : 'Time waiting'} ${orderStatus.elapsedLabel}`}><span>{orderStatus.preparedAt ? 'Prepared in' : 'Time waiting'}</span><strong>{orderStatus.elapsedLabel}</strong><small>{orderStatus.preparedAt ? 'Timer stopped when the kitchen marked it ready.' : 'Timer started when you placed this order.'}</small></div>}
      <div className="placed-summary"><div><span>Table</span><strong>{confirmation.tableName}</strong></div><div><span>Order</span><strong>#{confirmation.orderNumber}</strong></div><div><span>Items</span><strong>{confirmation.itemCount}</strong></div><div><span>Order total</span><strong data-testid="frozen-bill">{formatMoney(confirmation.total, confirmation.currency)}</strong></div></div>
      <p className="order-updates-indicator"><span className="live-update-dot" aria-hidden="true" />Order updates on</p>
      <section className="waiting-actions" aria-label="While you wait">
        <h3>While you wait</h3><div className="waiting-action-grid">
          <button type="button" onClick={() => setOverlay('wifi')}><span aria-hidden="true">Wi‑Fi</span><small>Get connected</small></button>
          {rewardsPreview && <button type="button" onClick={() => setOverlay('rewards')}><span>Rewards</span><small>{rewardsPreview.earned} points on this bill</small></button>}
          <button type="button" onClick={() => { setQuizIndex(0); setQuizScore(0); setQuizDone(false); setOverlay('quiz') }}><span>Spice quiz</span><small>A quick table game</small></button>
          <button type="button" onClick={() => setOverlay('games')}><span>Play games</span><small>Three quick mini-games</small></button>
          {guestBill?.visit.rated === undefined && <button type="button" onClick={openRating}><span>Give a rating</span><small>Restaurant, food, or service</small></button>}
          <button type="button" className="waiting-bill-action" onClick={openBill}><span>Request bill</span><small>View the bill now</small></button>
        </div>
      </section>
      {guestVisitActive && !guestBill?.paid && <button type="button" className="quiet-button" onClick={() => { setCartLines([]); setStage('menu') }}>Add to your order</button>}
      {!guestVisitActive && <button type="button" className="primary-button" onClick={() => { try { sessionStorage.removeItem(GUEST_ORDER_SESSION_KEY) } catch { /* Ignore unavailable session storage. */ } setOrderId(undefined); setVisitId(undefined); setSessionTableId(undefined); setTableNumber(''); setCartLines([]); setStage('menu') }}>Start another visit</button>}
    </section>}

    {activeStage === 'help' && <section className="help-screen" aria-labelledby="help-title">
      <button className="back-link" type="button" onClick={() => { setMessage(''); setStage('placed') }}>← Order status</button>
      <p className="eyebrow">Table service</p><h2 id="help-title">Need something?</h2>
      <p className="help-intro">Send a request to the team and we’ll update you here.</p>
      <button className="call-waiter-button" type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('call')} aria-label="Call waiter">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span>{guestHelp?.kindLabel === 'Waiter requested' ? 'Waiter requested' : 'Call waiter'}</span>
      </button>
      <div className="guest-quick-requests" aria-label="Quick table requests">
        <button type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('water')}>Water</button>
        <button type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('napkins')}>Napkins</button>
        <button type="button" disabled={Boolean(guestHelp)} onClick={() => requestHelp('bill')}>Bill</button>
      </div>
      {guestHelp && <div className="guest-help-status" role="status"><span className="status-dot" aria-hidden="true" /><div><strong>{guestHelp.statusLabel}</strong><p>{guestHelp.kindLabel}</p></div></div>}
      {message && <p className="form-status" role="status">{message}</p>}
    </section>}

    {activeStage === 'bill' && guestBill && <section className="guest-bill-screen" aria-labelledby="bill-title">
      <button className="back-link" type="button" onClick={() => setStage('placed')}>← Order status</button>
      <p className="eyebrow">{confirmation?.tableName} · Order {confirmation?.orderNumber}</p><h2 id="bill-title">Your bill</h2>
      {!guestBill.canPay && <p className="bill-availability-note">You can review the bill now. Payment is available after all ordered food has been served.</p>}
      <div className="guest-bill-lines">{guestBill.lines.map((line, index) => <div className="guest-bill-line" key={`${line.orderNumber}:${line.id}:${index}`}><span><strong>{line.name}</strong><small>{line.quantity} × {formatMoney(line.price, view.currency)}</small></span><strong>{formatMoney(line.lineTotal, view.currency)}</strong></div>)}</div>
      <div className="guest-bill-totals"><p><span>Subtotal</span><strong>{formatMoney(guestBill.bill.subtotal, view.currency)}</strong></p>{guestBill.bill.serviceCharge > 0 && <p><span>Service charge</span><strong>{formatMoney(guestBill.bill.serviceCharge, view.currency)}</strong></p>}{guestBill.bill.tax > 0 && <p><span>Tax</span><strong>{formatMoney(guestBill.bill.tax, view.currency)}</strong></p>}<p className="guest-bill-total"><span>Total</span><strong>{formatMoney(guestBill.bill.total, view.currency)}</strong></p></div>
      <section className="bill-split-section" aria-labelledby="split-title">
        <div className="bill-section-heading"><div><p className="eyebrow">Split bill</p><h3 id="split-title">How many are paying?</h3></div><span>{splitCount} {splitCount === 1 ? 'person' : 'people'}</span></div>
        <div className="split-count-options" role="group" aria-label="Number of people sharing the bill">{[1, 2, 3].map(count => <button key={count} type="button" className={splitCount === count ? 'is-selected' : ''} aria-pressed={splitCount === count} disabled={Boolean(guestBill.visit.payments.length)} onClick={() => changeSplitCount(count)}>{count === 1 ? '1 person' : `${count} people`}</button>)}</div>
        <div className="split-count-custom"><span>{splitCount > 3 ? `${splitCount} people` : 'Need more people?'}</span><div><button type="button" aria-label="Remove a person from the split" disabled={splitCount <= 1 || Boolean(guestBill.visit.payments.length)} onClick={() => changeSplitCount(splitCount - 1)}>−</button><button type="button" aria-label="Add a person to the split" disabled={splitCount >= 12 || Boolean(guestBill.visit.payments.length)} onClick={() => changeSplitCount(splitCount + 1)}>+</button></div></div>
        <div className="split-name-fields">{dinerNames.map((name, index) => <label key={index}>Person {index + 1}<input value={name} maxLength={40} disabled={Boolean(guestBill.visit.payments.length)} placeholder="Enter name" onChange={event => setDinerNames(current => current.map((entry, position) => position === index ? event.target.value : entry))} /></label>)}</div>
        <p className="split-formula">Formula: (bill total + tip) ÷ {splitCount}. Any rounding remainder is added to the first share.</p>
      </section>
      <section className="bill-tip-section" aria-labelledby="tip-title"><div className="bill-section-heading"><div><p className="eyebrow">Optional</p><h3 id="tip-title">Add a tip</h3></div></div><div className="tip-options" role="group" aria-label="Choose a tip">{[0, ...guestBill.tipOptions.filter(percent => percent > 0)].map(percent => <button key={percent} type="button" className={(guestBill.visit.tipPercent === percent ? 'is-selected ' : '') + (percent === 0 ? 'tip-none' : '')} aria-pressed={guestBill.visit.tipPercent === percent} disabled={Boolean(guestBill.visit.payments.length)} onClick={() => { const result = setGuestTip(confirmation!.visitId!, percent); if (!result.ok) setBillFeedback(result.error) }}>{percent === 0 ? 'No tip' : `${percent}%`}</button>)}</div></section>
      {splitPreview.map((share, index) => <p className="split-preview-line" key={share.number}><span>{dinerNames[index]?.trim() || `Person ${share.number}`}</span><strong>{formatMoney(share.amount, view.currency)}</strong></p>)}
      {billFeedback && <p className="form-status" role="status">{billFeedback}</p>}
      <button type="button" className="primary-button" disabled={!guestBill.canPay || Boolean(guestBill.visit.payments.length && guestBill.visit.diners.length === 0)} onClick={continueToPayment}>{splitCount === 1 ? 'Pay full bill' : `Continue with ${splitCount}-way split`}</button>
    </section>}

    {activeStage === 'pay' && guestBill && <section className="guest-pay-screen" aria-labelledby="pay-title">
      <button className="back-link" type="button" disabled={Boolean(guestBill.visit.payments.length)} onClick={() => setStage('bill')}>← Bill details</button>
      <p className="eyebrow">Secure your share</p><h2 id="pay-title">Pay at the table</h2>
      {!guestBill.canPay && <p className="bill-availability-note">Payment becomes available after the waiter serves all your food.</p>}
      <section className="payer-shares" aria-label="Choose whose share to pay">{guestBill.shares.map(share => {
        const diner = guestBill.diners.find(person => person.id === share.dinerId)
        const paid = guestBill.outstanding(share.dinerId) === 0
        const pending = guestBill.cashPending(share.dinerId)
        return <button type="button" key={share.dinerId} className={`payer-share${selectedDinerId === share.dinerId ? ' is-selected' : ''}${paid ? ' is-paid' : ''}`} aria-pressed={selectedDinerId === share.dinerId} disabled={paid || pending} onClick={() => setSelectedDinerId(share.dinerId)}><span>{diner?.name ?? 'Person'}</span><strong>{formatMoney(share.total, view.currency)}</strong><small>{paid ? 'Paid' : pending ? 'Cash waiting for waiter' : 'Select to pay this share'}</small></button>
      })}</section>
      <section className="payment-method-section" aria-labelledby="payment-method-title"><h3 id="payment-method-title">Choose how to pay</h3><div className="payment-method-list">{guestBill.paymentMethods.map(method => <button type="button" key={method} className={selectedPaymentMethod === method ? 'is-selected' : ''} aria-pressed={selectedPaymentMethod === method} disabled={!guestBill.canPay || !selectedDinerId || guestBill.cashPending(selectedDinerId) || guestBill.outstanding(selectedDinerId) === 0} onClick={() => setSelectedPaymentMethod(method)}><span className="payment-method-mark" aria-hidden="true" />{method}</button>)}</div></section>
      {billFeedback && <p className="form-status" role="status">{billFeedback}</p>}
      {customerVerified && customerEmail.trim() ? <p className="bill-copy-recipient">Bill copy will be sent to <strong>{customerEmail}</strong>.</p> : <label className="receipt-email-field">Email for your bill copy<input type="email" autoComplete="email" value={customerEmail} onChange={event => setCustomerEmail(event.target.value)} placeholder="you@example.com" /></label>}
      {billEmailFeedback && <div className={`bill-email-status is-${billEmailStatus}`} role="status"><span>{billEmailFeedback}</span>{billEmailStatus === 'error' && <button type="button" className="quiet-button" onClick={() => void sendBillCopy()}>Retry email</button>}</div>}
      <button type="button" className="primary-button" disabled={paymentBusy || !guestBill.canPay || !selectedDinerId || !selectedPaymentMethod || !/^\S+@\S+\.\S+$/.test(customerEmail.trim()) || guestBill.cashPending(selectedDinerId) || guestBill.outstanding(selectedDinerId) === 0} onClick={() => void submitPayment()}>{paymentBusy ? 'Sending bill copy…' : selectedPaymentMethod.toLocaleLowerCase() === 'cash' ? 'Request cash & email bill' : 'Pay & email bill'}</button>
      <p className="payment-demo-note">Payment is simulated in this demo. The itemized bill is emailed after you continue. Cash payments still need waiter confirmation.</p>
      {guestBill.paid && <p className="form-status" role="status">All shares are paid. Preparing your receipt…</p>}
    </section>}

    {activeStage === 'receipt' && guestBill && <section className="guest-receipt-screen" aria-labelledby="receipt-title">
      <button className="back-link" type="button" onClick={() => setStage('placed')}>← Order status</button>
      <div className="placed-mark" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="m12 25 8 8 17-18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
      <p className="eyebrow">{guestBill.bill.restaurantName}</p><h2 id="receipt-title">Payment complete</h2><p className="receipt-paid-label">Paid</p>
      <div className="guest-bill-lines">{guestBill.lines.map((line, index) => <div className="guest-bill-line" key={`${line.orderNumber}:${line.id}:${index}`}><span><strong>{line.name}</strong><small>{line.quantity} × {formatMoney(line.price, view.currency)}</small></span><strong>{formatMoney(line.lineTotal, view.currency)}</strong></div>)}</div>
      <div className="guest-bill-totals"><p><span>Bill total</span><strong>{formatMoney(guestBill.bill.total, view.currency)}</strong></p>{guestBill.bill.tipPercent > 0 && <p><span>Tip · {guestBill.bill.tipPercent}%</span><strong>{formatMoney(guestBill.tipTotal, view.currency)}</strong></p>}<p className="guest-bill-total"><span>Total paid</span><strong>{formatMoney(guestBill.amountDue, view.currency)}</strong></p></div>
      {billEmailFeedback && <div className={`bill-email-status is-${billEmailStatus}`} role="status"><span>{billEmailFeedback}</span>{billEmailStatus === 'error' && <button type="button" className="quiet-button" onClick={() => void sendBillCopy()}>Retry email</button>}</div>}
      <p className="payment-demo-note">This is a demo payment receipt. Your email address is used to send this copy and isn’t stored in the demo.</p>
      {guestBill.visit.rated === undefined ? <button type="button" className="receipt-rating-link" onClick={openRating}>Rate your restaurant experience</button> : <p className="form-status">Thanks for your rating.</p>}
    </section>}

    {activeStage === 'rating' && guestBill && <section className="guest-rating-screen" aria-labelledby="rating-title">
      <button type="button" className="close-button" aria-label="Close rating" onClick={() => setStage(ratingReturnStage)}>Close</button>
      <p className="eyebrow">Optional feedback</p><h2 id="rating-title">How was your experience?</h2><p>Rate the restaurant, food, or service. You can skip this and return to your order.</p>
      {guestBill.visit.rated === undefined ? <div className="rating-stars" role="group" aria-label="Rate from one to five stars">{[1, 2, 3, 4, 5].map(stars => <button type="button" key={stars} aria-label={`${stars} ${stars === 1 ? 'star' : 'stars'}`} onClick={() => submitRating(stars)}>★</button>)}</div> : <p className="rating-thanks">Thank you. Your rating has been recorded.</p>}
      {ratingFeedback && <p className="form-status" role="status">{ratingFeedback}</p>}
      <button type="button" className="quiet-button" onClick={() => setStage(ratingReturnStage)}>{guestBill.visit.rated === undefined ? 'Not now' : 'Back to order'}</button>
    </section>}

    {activeStage === 'menu' && <p className="form-status" role="status">{message}</p>}

    {guestVisitActive && <div className="guest-persistent-help"><button type="button" onClick={() => { setOverlay(undefined); setMessage(''); setStage('help') }}>Need something?</button></div>}

    {overlay && <div className={`guest-overlay-backdrop${overlay === 'wifi' ? ' wifi-overlay-backdrop' : ''}`} role="presentation" onMouseDown={event => { if (overlay !== 'games' && event.target === event.currentTarget) setOverlay(undefined) }}><section className={`guest-overlay-panel${overlay === 'wifi' ? ' wifi-overlay-panel' : ''}`} role="dialog" aria-modal="true" aria-labelledby={overlay === 'games' ? 'mini-games-title' : 'guest-overlay-title'}>{overlay !== 'games' && <button className="close-button" type="button" aria-label="Close" onClick={() => setOverlay(undefined)}>Close</button>}
      {overlay === 'wifi' && <>
        <div className="wifi-sheet-heading"><span className="wifi-sheet-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 9.5a14 14 0 0 1 18 0M6.5 13a8.5 8.5 0 0 1 11 0M10 16.5a3.2 3.2 0 0 1 4 0M12 20h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></span><div><p className="eyebrow">Complimentary Wi-Fi</p><h2 id="guest-overlay-title">Connect to Wi-Fi</h2></div></div>
        <p className="wifi-sheet-help">Use these details to connect while you wait.</p>
        <div className="wifi-credentials"><div><span>Network name</span><strong className="wifi-name">{guestExtras.wifi.name}</strong></div><div className="wifi-password"><span><small>Password</small><strong>{wifiPasswordVisible ? guestExtras.wifi.password : '••••••••••••'}</strong></span><button type="button" className="quiet-button" onClick={() => setWifiPasswordVisible(value => !value)}>{wifiPasswordVisible ? 'Hide' : 'Show'}</button></div></div>
        <button type="button" className="primary-button" onClick={copyWifiPassword}>Copy password</button>{message && <p className="form-status" role="status">{message}</p>}
      </>}
      {overlay === 'rewards' && <>{rewardsPreview ? <><p className="eyebrow">Rewards</p><h2 id="guest-overlay-title">Your meal earns points</h2><div className="rewards-progress"><strong>{rewardsPreview.projectedBalance}</strong><span>points after this bill is paid</span><div className="rewards-progress-track"><span style={{ width: `${rewardsPreview.progress}%` }} /></div><p>{rewardsPreview.earned} points from this bill · {rewardsPreview.threshold} points unlocks {rewardsPreview.rewardName}</p></div></> : <><p className="eyebrow">Rewards</p><h2 id="guest-overlay-title">Rewards are unavailable</h2><p>This restaurant has turned off rewards.</p></>}<button type="button" className="quiet-button" onClick={() => setOverlay(undefined)}>Back to order</button></>}
      {overlay === 'quiz' && <><p className="eyebrow">While you wait</p><h2 id="guest-overlay-title">Spice quiz</h2>{quizDone ? <><p className="quiz-score">Your score: {quizScore} of {quizContent.length}</p><p>Nice playing. Your score is just for this table session.</p><button type="button" className="primary-button" onClick={() => setOverlay(undefined)}>Done</button></> : quizContent[quizIndex] ? <><p className="quiz-progress">Question {quizIndex + 1} of {quizContent.length}</p><h3>{quizContent[quizIndex]!.question}</h3><div className="quiz-choices">{quizContent[quizIndex]!.choices.map((choice, index) => <button type="button" key={choice} onClick={() => answerQuiz(index)}>{choice}</button>)}</div></> : <p>No quiz questions are available right now.</p>}</>}
      {overlay === 'games' && <MiniGames onExit={() => setOverlay(undefined)} playerLabel={confirmation?.tableName ?? 'Restaurant guest'} />}
    </section></div>}

    {sheet && activeStage === 'menu' && <div className="sheet-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSheetId(undefined) }}>
      <section className="dish-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <button className="close-button" type="button" aria-label="Back to menu" onClick={() => setSheetId(undefined)}>← Back</button>
        <DishIllustration name={sheet.item.name} image={sheet.item.image} large /><p className="eyebrow">{sheet.categoryName}</p><div className="sheet-title-row"><h2 id="sheet-title">{sheet.item.name}</h2><strong className="sheet-price">{formatMoney(sheet.item.price, sheet.currency)}</strong></div><p className="sheet-description">{sheet.item.description}</p>
        <div className="dish-facts"><div className="dish-fact"><span>Allergens</span><strong>{sheet.item.allergens?.length ? sheet.item.allergens.join(', ') : 'None listed'}</strong></div><div className="dish-fact"><span>Spice</span><strong>{sheet.item.spice ? <>{'🌶'.repeat(sheet.item.spice === 'Hot' ? 3 : sheet.item.spice === 'Medium' ? 2 : 1)} {sheet.item.spice}</> : 'Not spicy'}</strong></div></div>
        {sheet.item.halfPrice && <fieldset className="size-options"><legend>Size</legend><label><input type="radio" name="serving-size" checked={sheetHalf} onChange={() => setSheetHalf(true)} />Half · {formatMoney(sheet.item.halfPrice, sheet.currency)}</label><label><input type="radio" name="serving-size" checked={!sheetHalf} onChange={() => setSheetHalf(false)} />Full · {formatMoney(sheet.item.price, sheet.currency)}</label></fieldset>}
        <button className="primary-button" type="button" onClick={() => { addItem(sheet.item.id, sheetHalf && Boolean(sheet.item.halfPrice)); setSheetId(undefined) }}>Add to order</button>
      </section>
    </div>}
  </main>
}
