import { NextResponse, after, type NextRequest } from 'next/server'
import { isValidEgyptianPhone, parsePreferredDeliveryField, parseShippingMethodField } from '@zell/core'
import { readCheckoutDeliverySettings } from '../../../lib/data/deliverySettings'
import { restRpc } from '../../../lib/data/rpc'
import type { OrderErrorCode, OrderItemInput, OrderRequest } from '../../../lib/orders/contracts'
import { codeFromSqlError, orderFailure, statusFor } from '../../../lib/orders/errors'
import { CHECKOUT_SESSION_COOKIE, checkoutSessionHash } from '../../../lib/orders/checkoutSession'
import { parseCouponCodeField } from '../../../lib/orders/coupon'
import { notifyNewOrder } from '../../../lib/orders/notify'
import { placeOrder } from '../../../lib/orders/placeOrder'
import {
  RECEIPT_MAX_AGE_SECONDS,
  newReceiptSecret,
  receiptCookieName,
  receiptCookiePath,
  receiptTokenHash,
} from '../../../lib/orders/receiptToken'
import { isSameOrigin, readJsonBody } from '../../../lib/orders/requestGuards'
import { isCreateOrderResult, orderSuccessBody } from '../../../lib/orders/result'
import metaPixelCAPIPurchase from '../../../backend/storefront/metaPixelCAPIPurchase'
import { generatePurchaseEventId, getPurchaseOrderData } from '../../../lib/analytics/pixelEvents'

/**
 * POST /api/orders â ÙÙØ·Ø© Ø¥ÙØ´Ø§Ø¡ Ø§ÙØ·ÙØ¨ Ø§ÙÙØ­ÙØ¯Ø© (ORDER-FLOW-PLAN.md Â§3 Â· Â§5.2 Â· Â§6.3).
 *
 * ð Ø«ÙØ§Ø¨Øª:
 *   â¢ ORDERS_ENABLED ÙÙÙÙÙØ© Ø§ÙØªØ±Ø§Ø¶ÙØ§Ù â Ø§ÙØ¯ÙØ¬ ÙØ§ÙÙØ´Ø± ÙØ§ Ø¨ÙÙØªØ­ÙØ´ Ø§ÙØ§Ø³ØªÙØ¨Ø§Ù.
 *   â¢ Ø§ÙØ³Ø¹Ø± Ø§ÙÙØ¹ØªÙØ¯ Ø¨ÙØªØ­Ø³Ø¨ ÙÙ Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ². **Ø£Ù Ø±ÙÙ Ø¬Ø§Ù ÙÙ Ø§ÙÙØªØµÙØ­ Ø¨ÙØªØ¬Ø§ÙÙ** â
 *     Ø§ÙØ¹ÙØ¯ ÙØ§ Ø¨ÙÙØ¨ÙØ´ Ø£Ø³Ø¹Ø§Ø± Ø£ØµÙØ§ÙØ Ø¨Ø³ productId Ù lengthCm.
 *   â¢ Ø³Ø± Ø§ÙØ¥ÙØµØ§Ù Ø¨ÙØªØ±Ø¬Ø¹ ÙÙ Set-Cookie ÙÙ **ÙÙØ³ Ø§ÙØ±Ø¯**Ø ÙØ¹ÙØ±Ù ÙØ§ ÙØ¯Ø®Ù JSON.
 *   â¢ Ø§ÙØ±Ø³Ø§ÙØ© ÙÙØ¹ÙÙÙ **Ø¯Ø§ÙÙØ§Ù** ÙÙ Ø¬Ø¯ÙÙ Â§1.3 â ÙÙÙØ´ Ø±Ø³Ø§ÙØ© ÙØ­Ø±ÙÙ Ø®Ø§Ù Ø£Ø¨Ø¯Ø§Ù.
 *
 *   â¢ Ø§ÙØ¥Ø´Ø¹Ø§Ø± (Â§7) Ø¨ÙØªÙÙÙØ° Ø¬ÙÙ after() **Ø¨Ø¹Ø¯** ÙØ§ Ø§ÙØ±Ø¯ ÙØ±ÙØ­ ÙÙØ¹ÙÙÙØ ÙÙØ³ØªØ­ÙÙ
 *     ÙØ£Ø®ÙØ± Ø§ÙØ±Ø¯ Ø£Ù ÙÙØ´ÙÙ Ø§ÙØ·ÙØ¨. Ù**ÙÙÙÙØ¹** Ø¹ÙÙ Ø§ÙÙreplay (Ø¨Ù¦).
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 16 * 1024
const MAX_ITEMS = 20
const MAX_NOTES = 500
/** 0018 â ÙÙØ³ Ø­Ø¯ zell_create_order (c_max_area) ÙØ­Ø¯ Ø§ÙÙÙØ­Ø©. */
const MAX_AREA = 40
const MIN_KEY_LENGTH = 16
const MAX_KEY_LENGTH = 128

function fail(code: OrderErrorCode): NextResponse {
  return NextResponse.json(orderFailure(code), { status: statusFor(code) })
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/**
 * ÙØ­Øµ Ø´ÙÙ Ø±Ø®ÙØµ ÙØ¨Ù Ø£Ù ÙØ¯Ø§Ø¡ Ø¯Ø§ØªØ§Ø¨ÙØ². **Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² ÙÙ Ø§ÙÙØ±Ø¬Ø¹** â Ø§ÙÙØ­Øµ ÙÙØ§
 * Ø¨ÙÙÙÙØ± Ø±Ø­ÙØ© Ø´Ø¨ÙØ© ÙÙØ¯ÙÙ ÙÙØ¯ Ø®Ø·Ø£ Ø£Ø¯ÙØ ÙØ´ Ø¨ÙØ³ØªØ¨Ø¯Ù ØªØ­ÙÙ zell_create_order.
 */
function parseRequest(payload: unknown): { ok: true; value: OrderRequest } | { ok: false; code: OrderErrorCode } {
  if (!isPlainObject(payload)) return { ok: false, code: 'BAD_JSON' }

  const name = typeof payload['customerName'] === 'string' ? payload['customerName'] : ''
  const phone = typeof payload['customerPhone'] === 'string' ? payload['customerPhone'] : ''
  const governorate = typeof payload['governorate'] === 'string' ? payload['governorate'] : ''
  const address = typeof payload['address'] === 'string' ? payload['address'] : ''
  const rawNotes = payload['notes']
  const notes = typeof rawNotes === 'string' ? rawNotes : null

  if (name.trim().length < 3) return { ok: false, code: 'INVALID_NAME' }
  if (!isValidEgyptianPhone(phone)) return { ok: false, code: 'INVALID_PHONE' }
  if (address.trim().length < 8) return { ok: false, code: 'INVALID_ADDRESS' }
  if (notes !== null && notes.trim().length > MAX_NOTES) return { ok: false, code: 'NOTES_TOO_LONG' }
  if (governorate.trim() === '') return { ok: false, code: 'GOVERNORATE_NOT_SERVED' }

  const rawItems = payload['items']
  if (!Array.isArray(rawItems)) return { ok: false, code: 'CART_INVALID' }
  if (rawItems.length === 0) return { ok: false, code: 'CART_EMPTY' }
  if (rawItems.length > MAX_ITEMS) return { ok: false, code: 'CART_TOO_LARGE' }

  const items: OrderItemInput[] = []
  for (const entry of rawItems) {
    if (!isPlainObject(entry)) return { ok: false, code: 'CART_INVALID' }
    const productId = entry['productId']
    if (!isPositiveInteger(productId)) return { ok: false, code: 'CART_INVALID' }
    // 0016 â ØµÙÙ ÙØ·Ø¹Ø©: Ø¹Ø¯Ø¯ Ø¨Ø³Ø ÙÙ ØºÙØ± Ø·ÙÙ ÙÙØ§ Ø¹Ø±Ø¶ (Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² Ø¨ØªØªØ£ÙØ¯ Ø¥Ù Ø§ÙÙÙØªØ¬ ÙØ·Ø¹Ø©)
    const quantity = entry['quantity']
    if (quantity !== undefined && quantity !== null) {
      if (!isPositiveInteger(quantity) || quantity > 999) return { ok: false, code: 'CART_INVALID' }
      if (entry['lengthCm'] !== undefined || entry['widthCm'] !== undefined) return { ok: false, code: 'CART_INVALID' }
      items.push({ productId, quantity })
      continue
    }
    const lengthCm = entry['lengthCm']
    if (!isPositiveInteger(lengthCm)) return { ok: false, code: 'CART_INVALID' }
    // 0015 â Ø§ÙØ¹Ø±Ø¶ Ø§Ø®ØªÙØ§Ø±ÙØ ÙÙ ÙÙØ¬ÙØ¯ ÙØ§Ø²Ù Ø±ÙÙ ØµØ­ÙØ­ ÙÙØ¬Ø¨ (Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² Ø¨ØªØªØ£ÙØ¯ Ø¥ÙÙ ÙØªØ§Ø­)
    const widthCm = entry['widthCm']
    if (widthCm === undefined || widthCm === null) {
      items.push({ productId, lengthCm })
    } else {
      if (!isPositiveInteger(widthCm)) return { ok: false, code: 'CART_INVALID' }
      items.push({ productId, lengthCm, widthCm })
    }
  }

  // 0018 â Ø§ÙÙÙØ·ÙØ© ÙØ¹Ø§ÙÙ ØµØ±ÙØ­ (NFC + trimØ ÙØ§Ø¶Ù = ÙÙÙØ´). Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² Ø¨ØªØªØ£ÙØ¯ Ø¥ÙÙØ§ ÙÙ ÙÙØ§Ø·Ù Ø§ÙÙØ­Ø§ÙØ¸Ø©.
  const rawArea = payload['area']
  let area: string | undefined
  if (rawArea !== undefined && rawArea !== null) {
    if (typeof rawArea !== 'string') return { ok: false, code: 'AREA_INVALID' }
    const trimmed = rawArea.normalize('NFC').trim()
    if (trimmed.length > MAX_AREA) return { ok: false, code: 'AREA_INVALID' }
    if (trimmed !== '') area = trimmed
  }

  // 0018 â Ø§ÙÙÙÙ true Ø£Ù ÙØ´ ÙÙØ¬ÙØ¯. Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² ÙÙ Ø§ÙÙÙ Ø¨ØªÙØ±Ø± ÙÙ ÙØªØ§Ø­ ÙÙØ§ ÙØ£.
  const rawInstallation = payload['installation']
  if (rawInstallation !== undefined && rawInstallation !== null && typeof rawInstallation !== 'boolean') {
    return { ok: false, code: 'CART_INVALID' }
  }
  const installation = rawInstallation === true
  if (installation && area === undefined) return { ok: false, code: 'INSTALLATION_NOT_AVAILABLE' }

  // 0019 â ÙÙØ¯ Ø§ÙØ®ØµÙ Ø¨Ø³ (ÙÙÙØ´ Ø£Ù ÙØ¨ÙØº Ø¨ÙØªÙØ±Ù). ÙØ§Ø¶Ù = ÙÙÙØ´ ÙÙØ¨ÙÙ. ØºÙØ± ØµØ§ÙØ­ = COUPON_INVALID ÙØ¨Ù Ø£Ù ÙØ¯Ø§Ø¡ Ø¯Ø§ØªØ§Ø¨ÙØ².
  const coupon = parseCouponCodeField(payload['couponCode'])
  if (!coupon.ok) return { ok: false, code: 'COUPON_INVALID' }

  // 0021-D â Ø§ÙÙÙØ¹Ø¯ Ø§ÙÙÙØ¶ÙÙ (Ø§Ø®ØªÙØ§Ø±Ù). ØºØ§ÙØ¨ = Ø§ÙÙØ¯Ø§Ø¡ Ø§ÙÙØ¯ÙÙ Ø¨Ø§ÙØ­Ø±Ù. Ø´ÙÙ ØºÙØ· = PREFERRED_DELIVERY_INVALID ÙØ¨Ù Ø£Ù ÙØ¯Ø§Ø¡.
  const preferred = parsePreferredDeliveryField(payload['preferredDelivery'])
  if (!preferred.ok) return { ok: false, code: 'PREFERRED_DELIVERY_INVALID' }

  // EXPRESS-SHIPPING â Ø·Ø±ÙÙØ© Ø§ÙØ´Ø­Ù (Ø§Ø®ØªÙØ§Ø±ÙØ©): ØºØ§ÙØ¨ = Ø¹Ø§Ø¯Ù (Ø§ÙÙ body Ø§ÙÙØ¯ÙÙ Ø¨Ø§ÙØ­Ø±Ù) Â· 'express' = Ø³Ø±ÙØ¹ Â· ØºÙØ± ÙØ¯Ù = Ø±ÙØ¶ ÙØ¨Ù
  // Ø£Ù ÙØ¯Ø§Ø¡. Ø§ÙØ±Ø§ÙØª ÙØ§Ø¨ÙÙØ±Ø§Ø´ Ø¥Ø¹Ø¯Ø§Ø¯ Ø§ÙØ´Ø­Ù Ø®Ø§ÙØµ: Ø§ÙØ¥ØªØ§Ø­Ø© ÙØ§ÙØ³Ø¹Ø± ÙØ±Ø§Ø± zell_create_order (45431 = Ø±ÙØ¶ ÙØ§Ø¶Ø­Ø ÙÙÙØ´ ØªØ­ÙÙÙ ÙØ¹Ø§Ø¯Ù).
  const shippingMethod = parseShippingMethodField(payload['shippingMethod'])
  if (!shippingMethod.ok) return { ok: false, code: 'SHIPPING_METHOD_INVALID' }

  const value: OrderRequest = { customerName: name, customerPhone: phone, governorate, address, notes, items }
  if (area !== undefined) value.area = area
  if (installation) value.installation = true
  if (coupon.code !== null) value.couponCode = coupon.code
  if (preferred.value !== null) value.preferredDelivery = preferred.value
  if (shippingMethod.method === 'express') value.shippingMethod = 'express'
  return { ok: true, value }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // (Ù¡) Ø§ÙØ¨ÙÙØ§Ø¨Ø© â ÙØ¨Ù Ø£Ù ÙØ±Ø§Ø¡Ø©
  if ((process.env['ORDERS_ENABLED'] ?? '').trim() !== 'true') return fail('ORDERS_DISABLED')

  // (Ù¢) Ø´ÙÙ Ø§ÙØ·ÙØ¨ â ÙØ§Ø·Ø¹ ÙØ±Ø®ÙØµ
  if (!isSameOrigin(request.headers, request.nextUrl.host)) return fail('BAD_ORIGIN')

  // JSON Ø¨Ø³ ÙØ¨Ø­Ø¯ MAX_BODY_BYTES: Content-Length Ø§ÙÙØ¨ÙØ± + Ø§ÙÙØ­Øµ Ø§ÙØ­ÙÙÙÙ Ø¨Ø¹Ø¯ Ø§ÙÙØ±Ø§Ø¡Ø© (lib/orders/requestGuards)
  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) return fail(body.code)
  const payload = body.value

  // (Ù£) Ø§ÙÙÙØªØ§Ø­ â ÙØ´ Ø³Ø±Ø Ø¨Ø³ Ø¥ÙØ²Ø§ÙÙ
  const idempotencyKey = (request.headers.get('idempotency-key') ?? '').trim()
  if (idempotencyKey.length < MIN_KEY_LENGTH || idempotencyKey.length > MAX_KEY_LENGTH) {
    return fail('IDEMPOTENCY_REQUIRED')
  }

  // (Ù¤) ÙÙÙÙ Ø§ÙØ¬ÙØ³Ø© â Ø¥Ø«Ø¨Ø§Øª Â«Ø§ÙÙØªØµÙØ­ Ø¯ÙÂ» (Ø¨Ù¡Ù ). ÙØ·ÙÙØ¨Ø© ÙÙ **ÙÙ** submit.
  const sessionSecret = (request.cookies.get(CHECKOUT_SESSION_COOKIE)?.value ?? '').trim()
  if (sessionSecret === '') return fail('CHECKOUT_SESSION_MISSING')

  // (Ù¥) Ø§ÙØ´ÙÙ
  const parsed = parseRequest(payload)
  if (!parsed.ok) return fail(parsed.code)

  // (Ù¦) Ø§ÙÙØ§Ø´Ø§Øª â ÙÙÙØ§ Ø³ÙØ±ÙØ±-Ø³Ø§ÙØ¯Ø ÙØ§ÙØ¹ÙÙÙ Ø¹ÙØ±Ù ÙØ§ Ø¨Ø¹Øª ÙÙØ§ ÙØ§Ø­Ø¯ ÙÙÙÙ.
  //     request_hash Ø¨ÙØªØ­Ø³Ø¨ Ø¬ÙÙ placeOrder ÙÙ Ø·ÙØ¨ Ø§ÙØ¹ÙÙÙ Ø²Ù ÙØ§ ÙØµÙØ ÙØ¨Ù ÙØ±Ø§ÙØ© Ø¥Ø¹Ø¯Ø§Ø¯ Ø§ÙÙÙØ¹Ø¯ (0021-D2 Ø±Ù¦).
  const receiptSecret = newReceiptSecret()

  let sessionHashHex: string
  let receiptHashHex: string
  try {
    sessionHashHex = await checkoutSessionHash(sessionSecret)
    receiptHashHex = await receiptTokenHash(receiptSecret)
  } catch {
    return fail('INTERNAL')
  }

  // (Ù§) Ø¥Ø¹Ø¯Ø§Ø¯ Ø§ÙÙÙØ¹Ø¯ (ÙÙ Ø§ÙØ·ÙØ¨ ÙÙÙ ÙÙØ¹Ø¯ Ø¨Ø³) â Ø§ÙÙØ¹Ø§ÙÙØ© Ø§ÙØ°Ø±ÙÙØ© â lib/orders/placeOrder (0021-D2 Â§Ù¢-Ù£).
  //
  // â ï¸ restRpc Ø¨ØªØ±ÙÙ ÙÙ Ø§ÙÙcredentials ÙØ§ÙØµØ©. placeOrder Ø¨ØªÙØ³Ù Ø§ÙØ±ÙÙ ÙØ¨ØªØ±Ø¬ÙØ¹ INTERNAL: ÙÙ ØºÙØ±ÙØ§ Ø¥Ø¹Ø¯Ø§Ø¯ ÙØ§ÙØµ
  //    Ø¨ÙØ·ÙØ¹ ØµÙØ­Ø© Ø®Ø·Ø£ Ø¹Ø§ÙØ© ÙÙ Next Ø¨Ø¯Ù Ø¹ÙØ¯ INTERNAL Ø§ÙØ«Ø§Ø¨ØªØ ÙØ¯Ù Ø¨ÙØ®Ø±Ù ÙØ§Ø¹Ø¯Ø© Â«Ø§ÙØ±Ø³Ø§ÙØ© Ø¯Ø§ÙÙØ§Ù ÙÙ Ø¬Ø¯ÙÙ Â§1.3Â».
  //    ÙÙØ±Ø§ÙØ© Ø§ÙØ¥Ø¹Ø¯Ø§Ø¯ Ø¨ØªØ±Ø¬ÙØ¹ null Ø¹ÙØ¯ Ø£Ù ÙØ´Ù (lib/data/deliverySettings): Ø¨ÙÙØ¹Ø¯ = DELIVERY_SETTINGS_UNAVAILABLE
  //    ÙÙ ØºÙØ± ÙØ¯Ø§Ø¡ zell_create_orderØ ÙÙÙ ØºÙØ± ÙÙØ¹Ø¯ ÙÙÙØ´ ÙØ±Ø§ÙØ© Ø£ØµÙÙØ§.
  const outcome = await placeOrder(
    parsed.value,
    { idempotencyKey, sessionHashHex, receiptHashHex },
    {
      readDeliverySettings: readCheckoutDeliverySettings,
      createOrder: (args) => restRpc<unknown>('zell_create_order', args),
    },
  )
  if (outcome.kind === 'failure') {
    // Ø§ÙÙÙØ¯ ÙØ§ÙØ³Ø¨Ø¨ Ø¨Ø³ â ÙÙÙØ´ ÙÙØªØ§Ø­ ÙÙØ§ Ø±Ø§Ø¨Ø· ÙÙØ§ Ø¨ÙØ§ÙØ§Øª Ø¹ÙÙÙ ÙÙ Ø§ÙÙÙØ¬
    console.error('[orders] ' + outcome.code + ' :: ' + outcome.reason)
    return fail(outcome.code)
  }
  const result = outcome.result

  if (!result.ok) {
    const code = codeFromSqlError(result.sqlMessage)
    // Ø§ÙÙÙØ¬ Ø³ÙØ±ÙØ±-Ø³Ø§ÙØ¯ Ø¨Ø³. ÙÙÙØ´ ÙÙØªØ§Ø­ ÙÙØ§ Ø³Ø± ÙÙØ§ Ø¨ÙØ§ÙØ§Øª Ø¹ÙÙÙ ÙÙØ§.
    console.error('[orders] ' + code + (code === 'INTERNAL' ? ' :: ' + result.sqlMessage : ''))
    return fail(code)
  }

  if (!isCreateOrderResult(result.data)) {
    console.error('[orders] INTERNAL :: unexpected zell_create_order shape')
    return fail('INTERNAL')
  }

  const order = result.data

  // (Ù¨) Ø¹ÙØ± Ø§ÙÙÙÙÙ ÙÙ Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² â ÙØ´ Ø«Ø§Ø¨Øª (Â§6.4Ø¨ Â· 0006c).
  //
  // receipt_expires_at Ø¨ÙØªÙØªØ¨ ÙØ±Ø© ÙØ§Ø­Ø¯Ø© Ø¹ÙØ¯ Ø§ÙØ¥ÙØ´Ø§Ø¡ Ù**ÙØ§ Ø¨ÙØªÙØ¯ÙØ´**Ø ÙØ§ÙÙÙÙÙ
  // ÙÙÙÙØ¹ ØªØ¯ÙØ¹Ù ØµÙØ§Ø­ÙØ© Ø£Ø·ÙÙ ÙÙÙ. Ø§ÙØ­Ø¯ Ø§ÙØ£ÙØµÙ Ø¨Ø±Ø¶Ù ÙÙØ±ÙØ¶ Ø¹Ø´Ø§Ù ÙÙÙØ© ØºØ±ÙØ¨Ø© ÙÙ
  // Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² ÙØ§ ØªØ·ÙØ¹Ø´ ÙÙÙÙ Ø£Ø¨Ø¯ÙØ©.
  const expiresAtMs = Date.parse(order.receipt_expires_at)
  if (!Number.isFinite(expiresAtMs)) {
    console.error('[orders] INTERNAL :: unparsable receipt_expires_at')
    return fail('INTERNAL')
  }
  const remainingSeconds = Math.floor((expiresAtMs - Date.now()) / 1000)
  const receiptMaxAge = Math.min(RECEIPT_MAX_AGE_SECONDS, Math.max(0, remainingSeconds))

  // Ø§ÙØ±Ø¯ ÙÙ ÙÙØ·Ø© Ø§ÙØ¯Ø§ØªØ§Ø¨ÙØ² ÙÙØ§ ÙÙ â Ø¬Ø¯ÙØ¯ Ø£Ù replayØ ÙÙ ØºÙØ± Ø£Ù Ø¥Ø¹Ø§Ø¯Ø© Ø­Ø³Ø§Ø¨ (lib/orders/result)

  // META-PIXEL — Send Purchase to Meta CAPI for server-side tracking
  // Never blocks checkout, never fails the user request
  if (!order.replayed) {
    const orderData = getPurchaseOrderData({ order })
    if (orderData) {
      const eventId = generatePurchaseEventId(orderData.orderId)
      metaPixelCAPIPurchase({
        params: {
          orderId: orderData.orderId,
          eventId: eventId,
          value: orderData.totalPiastres / 100,
          currency: 'EGP'
        },
        user: req.user,
        configVars: req.configVars
      }).catch(() => {}) // Silent fail — CAPI errors never reach user
    }
  }
  const response = NextResponse.json(orderSuccessBody(order), { status: order.replayed ? 200 : 201 })

  if (receiptMaxAge > 0) {
    // Ø§ÙØ³Ø± Ø§ÙØ®Ø§Ù Ø¨ÙØ³Ø§ÙØ± ÙÙØ§ ÙØ¨Ø³ â HttpOnly ÙÙÙÙÙØ¯ Ø¨ÙØ³Ø§Ø± Ø§ÙØ·ÙØ¨ (Ø¨Ù¨ + Ø¨Ù©).
    response.cookies.set({
      name: receiptCookieName(order.order_number),
      value: receiptSecret,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: receiptCookiePath(order.order_number),
      maxAge: receiptMaxAge,
    })
  } else {
    // Ø§ÙÙØ§ÙØ°Ø© Ø®ÙØµØª Ø£ØµÙØ§Ù â ÙØ¹ÙÙ replay ÙØ·ÙØ¨ Ø£ÙØ¯Ù ÙÙ Ù§ Ø£ÙØ§Ù. **ÙÙÙÙØ¹** ÙØ¶Ø¨Ø·
    // ÙÙÙÙ Ø¨ØªØ¯ÙØ¹Ù ØµÙØ§Ø­ÙØ© ÙØ´ ÙÙØ¬ÙØ¯Ø©Ø zell_get_order_receipt ÙØªØ±ÙØ¶ÙØ§ Ø¨Ø±Ø¶Ù.
    //
    // â ï¸ Ø¨ÙØ±Ø¬ÙØ¹ Ø§ÙØ¹ÙØ¯ Ø§ÙÙØ§Ø¬Ø­ ÙÙ ØºÙØ± ÙÙÙÙØ **ÙØ´** INTERNAL: Ø§ÙØ·ÙØ¨ ÙÙØ³Ù Ø³ÙÙÙ
    //    ÙÙØ³Ø¬ÙÙØ Ù INTERNAL Ø¹ÙØ¯Ù retryable = true ÙÙØ§Ù ÙÙØ¹ÙÙ Ø­ÙÙØ© Ø¥Ø¹Ø§Ø¯Ø© ÙØ­Ø§ÙÙØ©
    //    ÙØ§ ÙÙØ§Ø¦ÙØ© Ø¹ÙÙ Ø­Ø§ÙØ© Ø«Ø§Ø¨ØªØ© ÙØ§ Ø¨ØªØªØºÙÙØ±Ø´. ØµÙØ­Ø© Ø§ÙØ¥ÙØµØ§Ù Ø¨ØªÙÙÙ Â«ØºÙØ± ÙØªØ§Ø­Â»
    //    ÙÙÙ Ø§ÙØ­ÙÙÙØ© Ø¨Ø§ÙØ¸Ø¨Ø·.
    console.error('[orders] receipt window already closed on replay :: ' + order.order_number)
  }

  // (Ù©) Ø§ÙØ¥Ø´Ø¹Ø§Ø± â Ø¨Ø¹Ø¯ Ø§ÙØ±Ø¯Ø Ù**Ø¨Ø³** ÙÙØ§ ÙÙÙÙ Ø·ÙØ¨ Ø¬Ø¯ÙØ¯ ÙØ¹ÙØ§Ù (Â§7.2 Â· Ø¨Ù¦).
  //
  // Ø§ÙØ´Ø±Ø· Ø¯Ù Ø¨ÙØ¶ÙÙ ÙØ¯Ø§Ø¡ ÙØ§Ø­Ø¯ ÙÙÙ Ø·ÙØ¨ (Ø§ÙØ¥Ø¯Ø®Ø§Ù Ø¨ÙÙØ¬Ø­ ÙØ±Ø© ÙØ§Ø­Ø¯Ø©). ÙÙÙØ¹
  // Ø§ÙØ¥Ø±Ø³Ø§Ù Ø§ÙÙÙØ±Ø± ÙÙ Ø­ØµÙ ÙØ¯Ø§Ø¡ ØªØ§ÙÙ ÙØ³Ø¤ÙÙÙØªÙ **Ø§ÙØ­Ø¬Ø² Ø§ÙØ°Ø±ÙÙ** Ø¬ÙÙ
  // notifyNewOrder â ÙØ´ Ø´Ø±Ø· `notified_at is null` ÙÙ ØªØ­Ø¯ÙØ« Ø§ÙÙØ¬Ø§Ø­Ø ÙØ£Ù Ø¯Ù
  // Ø¨ÙÙÙØ¹ **Ø§ÙØªØ³Ø¬ÙÙ** Ø§ÙÙÙØ±Ø± Ø¨Ø³.
  //
  // after() Ø¨ÙØ£Ø¬ÙÙ Ø§ÙØªÙÙÙØ° ÙØ¨Ø¹Ø¯ ÙØ§ Ø§ÙØ§Ø³ØªØ¬Ø§Ø¨Ø© ØªØªØ¨Ø¹Øª: Ø²ÙÙ Ø§ÙØ±Ø¯ ÙØ´ ÙØ¹ÙÙÙ Ø¹ÙÙ
  // ØªÙÙØ¬Ø±Ø§ÙØ ÙÙÙÙØ© Ø§ÙØ±Ø§ÙØª ÙØ´ ÙÙØ¯ÙØ¯Ø©Ø ÙØ£Ù ÙØ´Ù ÙØ³ØªØ­ÙÙ ÙØ£Ø«ÙØ± Ø¹ÙÙ Ø§ÙØ±Ø¯ ÙÙØ§ Ø¹ÙÙ
  // ÙÙÙÙ Ø§ÙØ¥ÙØµØ§Ù (Â§7.1).
  if (!order.replayed) {
    after(async () => {
      await notifyNewOrder(order.order_number)
    })
  }

  return response
}
