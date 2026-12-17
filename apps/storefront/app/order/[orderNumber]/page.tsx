import Link from 'next/link'
import { cookies } from 'next/headers'
import { CheckCircle2 } from 'lucide-react'
import {
  PREFERRED_DELIVERY_PENDING,
  SHIPPING_METHOD_LABELS,
  shippingDaysLine,
  installerDeliveryShown,
  INSTALLER_DELIVERY_LABEL,
  formatLength,
  formatPiastres,
  isValidOrderNumber,
  parsePreferredDeliverySnapshot,
  preferredDeliveryLine,
} from '@zell/core'
import { restRpc, type RpcResult } from '../../../lib/data/rpc'
import type { Receipt } from '../../../lib/orders/contracts'
import { DISCOUNT_SIGN, discountLine } from '../../../lib/orders/coupon'
import { receiptCookieName, receiptTokenHash } from '../../../lib/orders/receiptToken'
import { CHECKOUT_FEE_TEXT } from '../../../lib/orders/confirmationFee'
import { fetchOrderMoney, fetchOrderShipping } from '../../../lib/orders/receiptMoney'
import { Container } from '../../../components/ui/Container'
import { buttonClasses } from '../../../components/ui/Button'
import { Num } from '../../../components/store/Num'
import { OrderNumberKeep } from '../../../components/store/OrderNumberKeep'
import { PurchasePixelTracker } from '../../../components/analytics/PurchasePixelTracker'

/**
 * ØµÙØ­Ø© Ø§ÙØ¥ÙØµØ§Ù â ORDER-FLOW-PLAN.md Â§6.5.
 *
 * ð Ø§ÙÙØµÙÙ Ø¨ÙÙÙÙ HttpOnly ÙÙÙÙØ¯Ø© Ø¨ÙØ³Ø§Ø± Ø§ÙØ·ÙØ¨. **ÙÙÙØ´ Ø³Ø± ÙÙ Ø£Ù URL** â
 *    ÙØ§ query ÙÙØ§ path (Ø¨Ù¨). Ø§ÙÙÙÙÙ Ø¨ØªØªÙØ±Ø§ Ø³ÙØ±ÙØ±-Ø³Ø§ÙØ¯ Ø¨Ø³.
 *
 * â ï¸ Ø­Ø§ÙØ© Â«ØºÙØ± ÙØªØ§Ø­Â» **ÙØ§Ø­Ø¯Ø© ÙÙÙ Ø§ÙØ£Ø³Ø¨Ø§Ø¨** (Â§6.7): Ø´ÙÙ ØºÙØ· Â· ÙÙÙØ´ ÙÙÙÙ Â·
 *    Ø§ÙØ·ÙØ¨ ÙØ´ ÙÙØ¬ÙØ¯ Â· Ø§ÙØ±ÙØ² ØºÙØ· Â· Ø§ÙÙØ§ÙØ°Ø© Ø®ÙØµØª. Ø§ÙØªÙÙÙØ² Ø¨ÙÙÙÙ Ø¨ÙØ®ÙÙÙ Ø§ÙØµÙØ­Ø©
 *    oracle ÙØªØ¹Ø¯Ø§Ø¯ Ø£Ø±ÙØ§Ù Ø§ÙØ·ÙØ¨Ø§Øª.
 */

export const dynamic = 'force-dynamic'

// Ø§ÙØµÙØ­Ø© Ø¯Ù Ø¹ÙØ±ÙØ§ ÙØ§ ØªØªÙÙØ±Ø³: ÙØ­ØªÙØ§ÙØ§ Ø´Ø®ØµÙ ÙÙØ±Ø¨ÙØ· Ø¨ÙÙÙÙ ÙØªØµÙØ­ ÙØ§Ø­Ø¯.
export const metadata = {
  robots: { index: false, follow: false },
}

// ØªÙÙÙØª Ø«Ø§Ø¨Øª ÙÙØ§Ø³Ø¨ ÙÙØ²Ø¨ÙÙ â ÙØ´ ØªÙÙÙØª Ø§ÙØ³ÙØ±ÙØ± (UTC Ø¹ÙÙ Vercel).
const TIME_ZONE = 'Africa/Cairo'

function isFiniteInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

/**
 * Ø­Ø§Ø±Ø³ ÙØ§ÙÙ ÙØ´ÙÙ Ø¥Ø³ÙØ§Ø· Ø§ÙØ¥ÙØµØ§Ù.
 *
 * â ï¸ ÙØ§Ø²Ù ÙØ¹Ø¯ÙÙ **ÙØ¨Ù** Ø£Ù Ø¹Ø±Ø¶: Ø£Ù Ø´ÙÙ ØºÙØ± ÙØªÙÙØ¹ ÙÙ ÙØµÙ Ø§ÙÙrender Ø¨ÙØ±ÙÙ Ø¬ÙÙ
 *    Ø§ÙÙrender (ÙØ«ÙØ§Ù items.map Ø¹ÙÙ Ø­Ø§Ø¬Ø© ÙØ´ ÙØµÙÙÙØ©) ÙÙØ·ÙØ¹ ØµÙØ­Ø© Ø®Ø·Ø£ ÙÙ Next â
 *    ÙØ¯Ù Ø¨ÙÙØ³Ø± ÙØ§Ø¹Ø¯Ø© Â«Ø­Ø§ÙØ© ØºÙØ± ÙØªØ§Ø­ ÙØ§Ø­Ø¯Ø© ÙÙÙ Ø§ÙØ£Ø³Ø¨Ø§Ø¨Â» ÙÙÙØ´Ù Ø¥Ù ÙÙ Ø­Ø§Ø¬Ø©
 *    ÙØ®ØªÙÙØ© Ø­ØµÙØª. Ø§ÙØ´ÙÙ ÙØ¶ÙÙÙ ÙÙ Ø¯Ø§ÙØ© ÙÙØ´ÙØ±Ø©Ø ÙØ§ÙØ­Ø§Ø±Ø³ Ø¯Ù ÙÙØ§ÙØ­Ø±Ø§Ù Ø§ÙÙØ³ØªÙØ¨ÙÙ.
 */
function isReceipt(value: unknown): value is Receipt {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>

  if (typeof candidate['order_number'] !== 'string') return false
  if (typeof candidate['created_at'] !== 'string') return false
  if (typeof candidate['governorate'] !== 'string') return false
  if (typeof candidate['first_name'] !== 'string') return false
  if (typeof candidate['phone_last4'] !== 'string') return false
  if (!isFiniteInteger(candidate['subtotal_piastres'])) return false
  if (!isFiniteInteger(candidate['shipping_piastres'])) return false
  if (!isFiniteInteger(candidate['total_piastres'])) return false

  // 0018 â Ø£Ø±ÙØ§Ù Ø§ÙØªØ±ÙÙØ¨ ÙØ§Ø²Ù ØªÙÙÙ ØµØ­ÙØ­Ø© ÙÙ Ø§ÙØ·ÙØ¨ ÙÙÙ ÙÙÙ
  if (candidate['installation_requested'] === true) {
    if (!isFiniteInteger(candidate['installation_piastres'])) return false
    if (!isFiniteInteger(candidate['installation_travel_piastres'])) return false
  }

  // 0019 â Ø§ÙØ®ØµÙ ÙÙ ÙÙØ¬ÙØ¯ ÙØ§Ø²Ù Ø±ÙÙ ØµØ­ÙØ­ ÙØ´ Ø³Ø§ÙØ¨Ø ÙØ§ÙÙÙØ¯ ÙØµ Ø£Ù null
  const discount = candidate['discount_piastres']
  if (discount !== undefined && !(isFiniteInteger(discount) && discount >= 0)) return false
  const couponCode = candidate['coupon_code']
  if (couponCode !== undefined && couponCode !== null && typeof couponCode !== 'string') return false

  const items = candidate['items']
  if (!Array.isArray(items)) return false
  for (const entry of items) {
    if (typeof entry !== 'object' || entry === null) return false
    const item = entry as Record<string, unknown>
    if (typeof item['product_name_ar'] !== 'string') return false
    // 0016 â Ø³Ø·Ø± Ø§ÙÙØ·Ø¹Ø©: Ø¹Ø¯Ø¯ ÙÙ ØºÙØ± Ø·ÙÙ/Ø¹Ø±Ø¶
    if (item['sale_unit'] === 'piece') {
      if (!isFiniteInteger(item['quantity'])) return false
    } else {
      if (!isFiniteInteger(item['length_cm'])) return false
      if (!isFiniteInteger(item['width_cm'])) return false
    }
    if (!isFiniteInteger(item['line_total_piastres'])) return false
  }

  return true
}

function Unavailable() {
  return (
    <Container className="py-16">
      <div className="mx-auto max-w-lg rounded-lg border border-border bg-card px-6 py-12 text-center">
      <PurchasePixelTracker order={receipt} />
        <h1 className="text-lg font-bold text-fg">Ø§ÙØ¥ÙØµØ§Ù ØºÙØ± ÙØªØ§Ø­</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Ø§ÙØ±Ø§Ø¨Ø· Ø¯Ù ÙØ´ Ø´ØºÙØ§Ù ÙÙ Ø§ÙÙØªØµÙØ­ Ø¯ÙØ Ø£Ù Ø§ÙÙØ§ÙØ°Ø© Ø®ÙØµØª. ÙÙ Ø¹ÙØ¯Ù Ø·ÙØ¨ ÙØ³Ø¬ÙÙ ÙÙÙÙÙØ§ Ø¹ÙÙ ÙØ§ØªØ³Ø§Ø¨
          ÙØ¥Ø­ÙØ§ ÙØ±Ø§Ø¬Ø¹Ù ÙØ¹Ø§Ù.
        </p>
        <Link href="/" className={buttonClasses('primary', 'md', 'mt-6 inline-flex')}>
          Ø±Ø¬ÙØ¹ ÙÙÙØªØ¬Ø±
        </Link>
      </div>
    </Container>
  )
}

export default async function OrderReceiptPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>
}) {
  const { orderNumber } = await params
  if (!isValidOrderNumber(orderNumber)) return <Unavailable />

  const store = await cookies()
  const secret = (store.get(receiptCookieName(orderNumber))?.value ?? '').trim()
  if (secret === '') return <Unavailable />

  let hash: string
  try {
    hash = await receiptTokenHash(secret)
  } catch {
    return <Unavailable />
  }

  // â ï¸ restRpc Ø¨ØªØ±ÙÙ ÙÙ Ø§ÙÙcredentials ÙØ§ÙØµØ©. Ø£Ù Ø§Ø³ØªØ«ÙØ§Ø¡ ÙØ§Ø²Ù ÙÙØ²Ù Ø¹ÙÙ **ÙÙØ³**
  //    Ø­Ø§ÙØ© Â«ØºÙØ± ÙØªØ§Ø­Â» Ø§ÙØ¹Ø§ÙØ© â ÙØ´ ØµÙØ­Ø© Ø®Ø·Ø£ ÙÙ NextØ ÙÙÙ ØºÙØ± Ø£Ù ØªÙÙÙØ² ÙÙÙÙ
  //    ÙÙ Ø§ÙØ·ÙØ¨ ÙÙØ¬ÙØ¯ ÙÙØ§ ÙØ£.
  let result: RpcResult<Receipt | null>
  try {
    result = await restRpc<Receipt | null>('zell_get_order_receipt', {
      p_order_number: orderNumber,
      p_receipt_token_hash: hash,
    })
  } catch (error) {
    console.error('[receipt] rpc threw :: ' + (error instanceof Error ? error.name : 'unknown'))
    return <Unavailable />
  }

  if (!result.ok) {
    console.error('[receipt] lookup failed :: ' + result.sqlMessage)
    return <Unavailable />
  }
  if (!isReceipt(result.data)) {
    // null = ÙØ´ ÙÙØ¬ÙØ¯ / Ø±ÙØ² ØºÙØ· / Ø§ÙÙØ§ÙØ°Ø© Ø®ÙØµØª â ÙÙÙÙØ´ ØªÙÙÙØ² Ø¨ÙÙÙÙ Ø¹Ù ÙØµØ¯.
    if (result.data !== null) console.error('[receipt] unexpected projection shape')
    return <Unavailable />
  }

  const receipt = result.data
  // 0019 â Ø³Ø·Ø± Ø§ÙØ®ØµÙ ÙÙ Ø§ÙÙÙØ·Ø©Ø null ÙÙØ£ÙØ±Ø¯Ø± Ø§ÙÙØ¯ÙÙ Ø£Ù ÙÙ ØºÙØ± ÙÙØ¨ÙÙ (Ø§ÙØ¹Ø±Ø¶ Ø²Ù ÙØ§ ÙÙ Ø¨Ø§ÙØ¸Ø¨Ø·)
  const discount = discountLine(receipt.coupon_code, receipt.discount_piastres)
  // 0021-D â Ø§ÙÙÙØ¹Ø¯ Ø§ÙÙÙØ¶ÙÙ (ÙÙ ÙÙØ¬ÙØ¯ ÙØ´ÙÙÙ Ø³ÙÙÙØ ÙØ¥ÙØ§ ÙØ§Ø¨ÙØ¸ÙØ±Ø´)
  const preferred = parsePreferredDeliverySnapshot(receipt.preferred_delivery)
  // 0021-A P2 â Ø§ÙÙØ·ÙÙØ¨ ÙÙØ¯ÙÙØ§ ÙØ§ÙÙØ¯ÙÙØ¹ ÙØ§ÙØ¨Ø§ÙÙ ÙÙ Ø§ÙØ·ÙØ¨ ÙÙØ³Ù (Ø¨Ø¹Ø¯ ÙØ§ Ø§ÙØ¥ÙØµØ§Ù Ø§ØªØ­ÙÙ Ø¨Ø§ÙØªÙÙÙ). Ø£Ù ÙØ´Ù = ÙØ§ÙØ¸ÙØ±Ø´.
  const money = await fetchOrderMoney(receipt.order_number)
  // EXPRESS-SHIPPING â ÙÙØ¹ Ø§ÙØ´Ø­Ù ÙÙØ¯ØªÙ ÙÙ ÙÙØ·Ø© Ø§ÙØ·ÙØ¨ (Ø¨Ø¹Ø¯ Ø§ÙØªØ­ÙÙ Ø¨Ø§ÙØªÙÙÙ). Ø§ÙØ·ÙØ¨ Ø§ÙÙØ¯ÙÙ Ø£Ù Ø£Ù ÙØ´Ù = Ø³Ø·Ø± Ø§ÙØ´Ø­Ù Ø²Ù Ø§ÙÙÙØ§Ø±Ø¯Ù.
  const shippingSnapshot = await fetchOrderShipping(receipt.order_number)

  return (
    <Container className="py-10 sm:py-14">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex gap-3 rounded-lg border border-border bg-card p-5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <div className="space-y-1">
            <h1 className="text-base font-bold text-fg">ØªÙ ØªØ³Ø¬ÙÙ Ø·ÙØ¨Ù</h1>
            <p className="text-xs leading-relaxed text-muted">
              ÙÙÙÙÙÙÙ Ø¹ÙÙ Ø§ÙØ±ÙÙ Ø§ÙÙÙØªÙÙ Ø¨Ù<Num>{receipt.phone_last4}</Num> ÙØªØ£ÙÙØ¯ Ø§ÙØ·ÙØ¨ ÙØ§ÙØªÙØµÙÙ. Ø§ÙØ¯ÙØ¹ Ø¹ÙØ¯
              Ø§ÙØ§Ø³ØªÙØ§Ù.
            </p>
            {receipt.installation_requested === true ? (
              <p className="text-xs leading-relaxed text-muted">ÙÙÙØªÙÙ ÙØ¹Ø§Ù Ø¹ÙÙ ÙØ¹Ø§Ø¯ ÙÙÙ Ø§ÙØªØ±ÙÙØ¨.</p>
            ) : null}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border">
          <div className="bg-card p-4">
            <dt className="text-xs text-muted">Ø±ÙÙ Ø§ÙØ·ÙØ¨</dt>
            <dd className="mt-1 font-mono text-sm font-bold text-fg">{receipt.order_number}</dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-xs text-muted">Ø§ÙØ§Ø³Ù</dt>
            <dd className="mt-1 text-sm font-semibold text-fg">{receipt.first_name}</dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-xs text-muted">Ø§ÙÙØ­Ø§ÙØ¸Ø©</dt>
            <dd className="mt-1 text-sm font-semibold text-fg">{receipt.governorate}</dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-xs text-muted">ØªØ§Ø±ÙØ® Ø§ÙØ·ÙØ¨</dt>
            <dd className="mt-1 text-sm font-semibold text-fg">
              <Num>{new Date(receipt.created_at).toLocaleDateString('ar-EG', { timeZone: TIME_ZONE })}</Num>
            </dd>
          </div>
        </dl>

        <OrderNumberKeep orderNumber={receipt.order_number} />

        {preferred !== null ? (
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-xs text-muted">{PREFERRED_DELIVERY_PENDING}</p>
            <p className="mt-1 text-sm font-semibold text-fg">
              <Num>{preferredDeliveryLine(preferred)}</Num>
            </p>
            {preferred.note !== null ? <p className="mt-1 text-xs text-muted">{preferred.note}</p> : null}
          </div>
        ) : null}

        <ul className="divide-y divide-border rounded-lg border border-border bg-card px-4">
          {receipt.items.map((item, index) => (
            <li key={index} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-semibold text-fg">{item.product_name_ar}</p>
                <p className="text-xs text-muted">
                  <Num>
                    {item.sale_unit === 'piece'
                      ? 'Ø§ÙÙÙÙØ© ' + String(item.quantity ?? 1)
                      : formatLength(item.length_cm ?? 0)}
                  </Num>
                </p>
              </div>
              <span className="shrink-0 font-semibold text-fg">
                <Num>{formatPiastres(item.line_total_piastres)}</Num>
              </span>
            </li>
          ))}
        </ul>

        <div className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm">
          <div className="flex justify-between text-muted">
            <span>Ø§ÙØ¥Ø¬ÙØ§ÙÙ Ø§ÙÙØ±Ø¹Ù</span>
            <span><Num>{formatPiastres(receipt.subtotal_piastres)}</Num></span>
          </div>
          {/* INSTALLER-SHIPPING â ÙÙÙ ÙØ´Ø­Ù ÙØ­ÙÙØ¸ 0 = ÙÙ ØºÙØ± Ø³Ø·Ø± Ø´Ø­Ù (Ø§ÙÙØ±Ø§Ø± ÙÙ ÙÙØ·Ø© Ø§ÙØ·ÙØ¨). Ø§ÙØ·ÙØ¨ Ø§ÙÙØ¯ÙÙ Ø¨Ø´Ø­Ù > 0 Ø²Ù ÙØ§ ÙÙ. */}
          {installerDeliveryShown(receipt.installation_requested === true, receipt.shipping_piastres) ? null : (
            <div className="flex justify-between text-muted">
              <span>{shippingSnapshot !== null ? 'Ø§ÙØ´Ø­Ù â ' + SHIPPING_METHOD_LABELS[shippingSnapshot.method] : 'Ø§ÙØ´Ø­Ù'}</span>
              <span><Num>{formatPiastres(receipt.shipping_piastres)}</Num></span>
            </div>
          )}
          {shippingSnapshot !== null && shippingSnapshot.days !== null ? (
            <p className="text-xs text-muted">
              <Num>{shippingDaysLine(shippingSnapshot.days)}</Num>
            </p>
          ) : null}
          {receipt.installation_requested === true ? (
            <>
              <div className="flex justify-between gap-3 text-muted">
                <span>
                  Ø£Ø¬Ø± Ø§ÙØªØ±ÙÙØ¨
                  {typeof receipt.installation_length_cm === 'number' && typeof receipt.installation_rate_piastres === 'number' ? (
                    <span className="text-xs">
                      {' '}
                      (<Num>{formatLength(receipt.installation_length_cm) + ' Ã ' + formatPiastres(receipt.installation_rate_piastres)}</Num>{' '}
                      ÙÙÙØªØ±)
                    </span>
                  ) : null}
                </span>
                <span><Num>{formatPiastres(receipt.installation_piastres ?? 0)}</Num></span>
              </div>
              <div className="flex justify-between text-muted">
                <span>{installerDeliveryShown(true, receipt.shipping_piastres) ? INSTALLER_DELIVERY_LABEL : 'Ø§ÙØªÙØ§Ù Ø§ÙÙÙÙ'}</span>
                <span>
                  {(receipt.installation_travel_piastres ?? 0) === 0 && !installerDeliveryShown(true, receipt.shipping_piastres) ? (
                    'ÙØ¬Ø§ÙÙ'
                  ) : (
                    <Num>{formatPiastres(receipt.installation_travel_piastres ?? 0)}</Num>
                  )}
                </span>
              </div>
            </>
          ) : null}
          {discount !== null ? (
            <div className="flex justify-between gap-3 text-muted">
              <span>
                Ø®ØµÙ (<bdi>{discount.code}</bdi>)
              </span>
              <span><Num>{DISCOUNT_SIGN + formatPiastres(discount.piastres)}</Num></span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-border pt-2 text-base font-bold text-fg">
            <span>Ø§ÙØ¥Ø¬ÙØ§ÙÙ</span>
            <span><Num>{formatPiastres(receipt.total_piastres)}</Num></span>
          </div>
        </div>

        {money !== null && (money.fee > 0 || money.paid > 0) ? (
          <div className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm">
            <h2 className="text-sm font-bold text-fg">{CHECKOUT_FEE_TEXT.receiptTitle}</h2>
            <div className="flex justify-between gap-3 text-muted">
              <span>Ø§ÙØ¥Ø¬ÙØ§ÙÙ</span>
              <span><Num>{formatPiastres(money.total)}</Num></span>
            </div>
            {money.fee > 0 ? (
              <div className="flex justify-between gap-3 text-muted">
                <span>Ø§ÙÙÙØ¯Ù Ø§ÙÙØ·ÙÙØ¨</span>
                <span><Num>{formatPiastres(money.fee)}</Num></span>
              </div>
            ) : null}
            <div className="flex justify-between gap-3 text-muted">
              <span>Ø§ÙÙØ¯ÙÙØ¹ ÙØ¹ÙÙÙØ§</span>
              <span><Num>{formatPiastres(money.paid)}</Num></span>
            </div>
            <div className="flex justify-between gap-3 border-t border-border pt-2 font-bold text-fg">
              <span>Ø§ÙÙØªØ¨ÙÙ ØºÙØ± Ø§ÙÙØ¯ÙÙØ¹</span>
              <span><Num>{formatPiastres(money.total - money.paid)}</Num></span>
            </div>
            {money.fee > 0 ? (
              <div className="flex justify-between gap-3 font-bold text-fg">
                <span>Ø§ÙÙØªÙÙØ¹ Ø¹ÙØ¯ Ø§ÙØ§Ø³ØªÙØ§Ù Ø¨Ø¹Ø¯ Ø³Ø¯Ø§Ø¯ Ø§ÙÙÙØ¯Ù</span>
                <span><Num>{formatPiastres(money.total - money.fee)}</Num></span>
              </div>
            ) : null}
            {money.fee > 0 && money.paid < money.fee ? <p className="text-xs text-muted">{CHECKOUT_FEE_TEXT.receiptAwaiting}</p> : null}
          </div>
        ) : null}

        <p className="text-center text-xs text-muted">
          Ø§Ø­ÙØ¸ Ø§ÙØµÙØ­Ø© Ø¯Ù. Ø§ÙØ±Ø§Ø¨Ø· Ø´ØºÙØ§Ù ÙÙ Ø§ÙÙØªØµÙØ­ Ø¯Ù ÙÙØ¯Ø© Ø£Ø³Ø¨ÙØ¹.
        </p>
      </div>
    </Container>
  )
}
