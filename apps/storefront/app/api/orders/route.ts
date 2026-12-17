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
import metaPixelCAPIPurchase from '../../../../backend/storefront/metaPixelCAPIPurchase'
import { generatePurchaseEventId, getPurchaseOrderData } from '../../../lib/analytics/pixelEvents'

/**
 * POST /api/orders Ã¢ÂÂ ÃÂÃÂÃÂ·ÃÂ© ÃÂ¥ÃÂÃÂ´ÃÂ§ÃÂ¡ ÃÂ§ÃÂÃÂ·ÃÂÃÂ¨ ÃÂ§ÃÂÃÂÃÂ­ÃÂÃÂ¯ÃÂ© (ORDER-FLOW-PLAN.md ÃÂ§3 ÃÂ· ÃÂ§5.2 ÃÂ· ÃÂ§6.3).
 *
 * Ã°ÂÂÂ ÃÂ«ÃÂÃÂ§ÃÂ¨ÃÂª:
 *   Ã¢ÂÂ¢ ORDERS_ENABLED ÃÂÃÂÃÂÃÂÃÂÃÂ© ÃÂ§ÃÂÃÂªÃÂ±ÃÂ§ÃÂ¶ÃÂÃÂ§ÃÂ Ã¢ÂÂ ÃÂ§ÃÂÃÂ¯ÃÂÃÂ¬ ÃÂÃÂ§ÃÂÃÂÃÂ´ÃÂ± ÃÂÃÂ§ ÃÂ¨ÃÂÃÂÃÂªÃÂ­ÃÂÃÂ´ ÃÂ§ÃÂÃÂ§ÃÂ³ÃÂªÃÂÃÂ¨ÃÂ§ÃÂ.
 *   Ã¢ÂÂ¢ ÃÂ§ÃÂÃÂ³ÃÂ¹ÃÂ± ÃÂ§ÃÂÃÂÃÂ¹ÃÂªÃÂÃÂ¯ ÃÂ¨ÃÂÃÂªÃÂ­ÃÂ³ÃÂ¨ ÃÂÃÂ ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ². **ÃÂ£ÃÂ ÃÂ±ÃÂÃÂ ÃÂ¬ÃÂ§ÃÂ ÃÂÃÂ ÃÂ§ÃÂÃÂÃÂªÃÂµÃÂÃÂ­ ÃÂ¨ÃÂÃÂªÃÂ¬ÃÂ§ÃÂÃÂ** Ã¢ÂÂ
 *     ÃÂ§ÃÂÃÂ¹ÃÂÃÂ¯ ÃÂÃÂ§ ÃÂ¨ÃÂÃÂÃÂ¨ÃÂÃÂ´ ÃÂ£ÃÂ³ÃÂ¹ÃÂ§ÃÂ± ÃÂ£ÃÂµÃÂÃÂ§ÃÂÃÂ ÃÂ¨ÃÂ³ productId ÃÂ lengthCm.
 *   Ã¢ÂÂ¢ ÃÂ³ÃÂ± ÃÂ§ÃÂÃÂ¥ÃÂÃÂµÃÂ§ÃÂ ÃÂ¨ÃÂÃÂªÃÂ±ÃÂ¬ÃÂ¹ ÃÂÃÂ Set-Cookie ÃÂÃÂ **ÃÂÃÂÃÂ³ ÃÂ§ÃÂÃÂ±ÃÂ¯**ÃÂ ÃÂÃÂ¹ÃÂÃÂ±ÃÂ ÃÂÃÂ§ ÃÂÃÂ¯ÃÂ®ÃÂ JSON.
 *   Ã¢ÂÂ¢ ÃÂ§ÃÂÃÂ±ÃÂ³ÃÂ§ÃÂÃÂ© ÃÂÃÂÃÂ¹ÃÂÃÂÃÂ **ÃÂ¯ÃÂ§ÃÂÃÂÃÂ§ÃÂ** ÃÂÃÂ ÃÂ¬ÃÂ¯ÃÂÃÂ ÃÂ§1.3 Ã¢ÂÂ ÃÂÃÂÃÂÃÂ´ ÃÂ±ÃÂ³ÃÂ§ÃÂÃÂ© ÃÂÃÂ­ÃÂ±ÃÂÃÂ ÃÂ®ÃÂ§ÃÂ ÃÂ£ÃÂ¨ÃÂ¯ÃÂ§ÃÂ.
 *
 *   Ã¢ÂÂ¢ ÃÂ§ÃÂÃÂ¥ÃÂ´ÃÂ¹ÃÂ§ÃÂ± (ÃÂ§7) ÃÂ¨ÃÂÃÂªÃÂÃÂÃÂÃÂ° ÃÂ¬ÃÂÃÂ after() **ÃÂ¨ÃÂ¹ÃÂ¯** ÃÂÃÂ§ ÃÂ§ÃÂÃÂ±ÃÂ¯ ÃÂÃÂ±ÃÂÃÂ­ ÃÂÃÂÃÂ¹ÃÂÃÂÃÂÃÂ ÃÂÃÂÃÂ³ÃÂªÃÂ­ÃÂÃÂ
 *     ÃÂÃÂ£ÃÂ®ÃÂÃÂ± ÃÂ§ÃÂÃÂ±ÃÂ¯ ÃÂ£ÃÂ ÃÂÃÂÃÂ´ÃÂÃÂ ÃÂ§ÃÂÃÂ·ÃÂÃÂ¨. ÃÂ**ÃÂÃÂÃÂÃÂÃÂ¹** ÃÂ¹ÃÂÃÂ ÃÂ§ÃÂÃÂreplay (ÃÂ¨ÃÂ¦).
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 16 * 1024
const MAX_ITEMS = 20
const MAX_NOTES = 500
/** 0018 Ã¢ÂÂ ÃÂÃÂÃÂ³ ÃÂ­ÃÂ¯ zell_create_order (c_max_area) ÃÂÃÂ­ÃÂ¯ ÃÂ§ÃÂÃÂÃÂÃÂ­ÃÂ©. */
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
 * ÃÂÃÂ­ÃÂµ ÃÂ´ÃÂÃÂ ÃÂ±ÃÂ®ÃÂÃÂµ ÃÂÃÂ¨ÃÂ ÃÂ£ÃÂ ÃÂÃÂ¯ÃÂ§ÃÂ¡ ÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ². **ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² ÃÂÃÂ ÃÂ§ÃÂÃÂÃÂ±ÃÂ¬ÃÂ¹** Ã¢ÂÂ ÃÂ§ÃÂÃÂÃÂ­ÃÂµ ÃÂÃÂÃÂ§
 * ÃÂ¨ÃÂÃÂÃÂÃÂÃÂ± ÃÂ±ÃÂ­ÃÂÃÂ© ÃÂ´ÃÂ¨ÃÂÃÂ© ÃÂÃÂÃÂ¯ÃÂÃÂ ÃÂÃÂÃÂ¯ ÃÂ®ÃÂ·ÃÂ£ ÃÂ£ÃÂ¯ÃÂÃÂ ÃÂÃÂ´ ÃÂ¨ÃÂÃÂ³ÃÂªÃÂ¨ÃÂ¯ÃÂ ÃÂªÃÂ­ÃÂÃÂ zell_create_order.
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
    // 0016 Ã¢ÂÂ ÃÂµÃÂÃÂ ÃÂÃÂ·ÃÂ¹ÃÂ©: ÃÂ¹ÃÂ¯ÃÂ¯ ÃÂ¨ÃÂ³ÃÂ ÃÂÃÂ ÃÂºÃÂÃÂ± ÃÂ·ÃÂÃÂ ÃÂÃÂÃÂ§ ÃÂ¹ÃÂ±ÃÂ¶ (ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² ÃÂ¨ÃÂªÃÂªÃÂ£ÃÂÃÂ¯ ÃÂ¥ÃÂ ÃÂ§ÃÂÃÂÃÂÃÂªÃÂ¬ ÃÂÃÂ·ÃÂ¹ÃÂ©)
    const quantity = entry['quantity']
    if (quantity !== undefined && quantity !== null) {
      if (!isPositiveInteger(quantity) || quantity > 999) return { ok: false, code: 'CART_INVALID' }
      if (entry['lengthCm'] !== undefined || entry['widthCm'] !== undefined) return { ok: false, code: 'CART_INVALID' }
      items.push({ productId, quantity })
      continue
    }
    const lengthCm = entry['lengthCm']
    if (!isPositiveInteger(lengthCm)) return { ok: false, code: 'CART_INVALID' }
    // 0015 Ã¢ÂÂ ÃÂ§ÃÂÃÂ¹ÃÂ±ÃÂ¶ ÃÂ§ÃÂ®ÃÂªÃÂÃÂ§ÃÂ±ÃÂÃÂ ÃÂÃÂ ÃÂÃÂÃÂ¬ÃÂÃÂ¯ ÃÂÃÂ§ÃÂ²ÃÂ ÃÂ±ÃÂÃÂ ÃÂµÃÂ­ÃÂÃÂ­ ÃÂÃÂÃÂ¬ÃÂ¨ (ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² ÃÂ¨ÃÂªÃÂªÃÂ£ÃÂÃÂ¯ ÃÂ¥ÃÂÃÂ ÃÂÃÂªÃÂ§ÃÂ­)
    const widthCm = entry['widthCm']
    if (widthCm === undefined || widthCm === null) {
      items.push({ productId, lengthCm })
    } else {
      if (!isPositiveInteger(widthCm)) return { ok: false, code: 'CART_INVALID' }
      items.push({ productId, lengthCm, widthCm })
    }
  }

  // 0018 Ã¢ÂÂ ÃÂ§ÃÂÃÂÃÂÃÂ·ÃÂÃÂ© ÃÂÃÂ¹ÃÂ§ÃÂÃÂ ÃÂµÃÂ±ÃÂÃÂ­ (NFC + trimÃÂ ÃÂÃÂ§ÃÂ¶ÃÂ = ÃÂÃÂÃÂÃÂ´). ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² ÃÂ¨ÃÂªÃÂªÃÂ£ÃÂÃÂ¯ ÃÂ¥ÃÂÃÂÃÂ§ ÃÂÃÂ ÃÂÃÂÃÂ§ÃÂ·ÃÂ ÃÂ§ÃÂÃÂÃÂ­ÃÂ§ÃÂÃÂ¸ÃÂ©.
  const rawArea = payload['area']
  let area: string | undefined
  if (rawArea !== undefined && rawArea !== null) {
    if (typeof rawArea !== 'string') return { ok: false, code: 'AREA_INVALID' }
    const trimmed = rawArea.normalize('NFC').trim()
    if (trimmed.length > MAX_AREA) return { ok: false, code: 'AREA_INVALID' }
    if (trimmed !== '') area = trimmed
  }

  // 0018 Ã¢ÂÂ ÃÂ§ÃÂÃÂÃÂÃÂ true ÃÂ£ÃÂ ÃÂÃÂ´ ÃÂÃÂÃÂ¬ÃÂÃÂ¯. ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² ÃÂÃÂ ÃÂ§ÃÂÃÂÃÂ ÃÂ¨ÃÂªÃÂÃÂ±ÃÂ± ÃÂÃÂ ÃÂÃÂªÃÂ§ÃÂ­ ÃÂÃÂÃÂ§ ÃÂÃÂ£.
  const rawInstallation = payload['installation']
  if (rawInstallation !== undefined && rawInstallation !== null && typeof rawInstallation !== 'boolean') {
    return { ok: false, code: 'CART_INVALID' }
  }
  const installation = rawInstallation === true
  if (installation && area === undefined) return { ok: false, code: 'INSTALLATION_NOT_AVAILABLE' }

  // 0019 Ã¢ÂÂ ÃÂÃÂÃÂ¯ ÃÂ§ÃÂÃÂ®ÃÂµÃÂ ÃÂ¨ÃÂ³ (ÃÂÃÂÃÂÃÂ´ ÃÂ£ÃÂ ÃÂÃÂ¨ÃÂÃÂº ÃÂ¨ÃÂÃÂªÃÂÃÂ±ÃÂ). ÃÂÃÂ§ÃÂ¶ÃÂ = ÃÂÃÂÃÂÃÂ´ ÃÂÃÂÃÂ¨ÃÂÃÂ. ÃÂºÃÂÃÂ± ÃÂµÃÂ§ÃÂÃÂ­ = COUPON_INVALID ÃÂÃÂ¨ÃÂ ÃÂ£ÃÂ ÃÂÃÂ¯ÃÂ§ÃÂ¡ ÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ².
  const coupon = parseCouponCodeField(payload['couponCode'])
  if (!coupon.ok) return { ok: false, code: 'COUPON_INVALID' }

  // 0021-D Ã¢ÂÂ ÃÂ§ÃÂÃÂÃÂÃÂ¹ÃÂ¯ ÃÂ§ÃÂÃÂÃÂÃÂ¶ÃÂÃÂ (ÃÂ§ÃÂ®ÃÂªÃÂÃÂ§ÃÂ±ÃÂ). ÃÂºÃÂ§ÃÂÃÂ¨ = ÃÂ§ÃÂÃÂÃÂ¯ÃÂ§ÃÂ¡ ÃÂ§ÃÂÃÂÃÂ¯ÃÂÃÂ ÃÂ¨ÃÂ§ÃÂÃÂ­ÃÂ±ÃÂ. ÃÂ´ÃÂÃÂ ÃÂºÃÂÃÂ· = PREFERRED_DELIVERY_INVALID ÃÂÃÂ¨ÃÂ ÃÂ£ÃÂ ÃÂÃÂ¯ÃÂ§ÃÂ¡.
  const preferred = parsePreferredDeliveryField(payload['preferredDelivery'])
  if (!preferred.ok) return { ok: false, code: 'PREFERRED_DELIVERY_INVALID' }

  // EXPRESS-SHIPPING Ã¢ÂÂ ÃÂ·ÃÂ±ÃÂÃÂÃÂ© ÃÂ§ÃÂÃÂ´ÃÂ­ÃÂ (ÃÂ§ÃÂ®ÃÂªÃÂÃÂ§ÃÂ±ÃÂÃÂ©): ÃÂºÃÂ§ÃÂÃÂ¨ = ÃÂ¹ÃÂ§ÃÂ¯ÃÂ (ÃÂ§ÃÂÃÂ body ÃÂ§ÃÂÃÂÃÂ¯ÃÂÃÂ ÃÂ¨ÃÂ§ÃÂÃÂ­ÃÂ±ÃÂ) ÃÂ· 'express' = ÃÂ³ÃÂ±ÃÂÃÂ¹ ÃÂ· ÃÂºÃÂÃÂ± ÃÂÃÂ¯ÃÂ = ÃÂ±ÃÂÃÂ¶ ÃÂÃÂ¨ÃÂ
  // ÃÂ£ÃÂ ÃÂÃÂ¯ÃÂ§ÃÂ¡. ÃÂ§ÃÂÃÂ±ÃÂ§ÃÂÃÂª ÃÂÃÂ§ÃÂ¨ÃÂÃÂÃÂ±ÃÂ§ÃÂ´ ÃÂ¥ÃÂ¹ÃÂ¯ÃÂ§ÃÂ¯ ÃÂ§ÃÂÃÂ´ÃÂ­ÃÂ ÃÂ®ÃÂ§ÃÂÃÂµ: ÃÂ§ÃÂÃÂ¥ÃÂªÃÂ§ÃÂ­ÃÂ© ÃÂÃÂ§ÃÂÃÂ³ÃÂ¹ÃÂ± ÃÂÃÂ±ÃÂ§ÃÂ± zell_create_order (45431 = ÃÂ±ÃÂÃÂ¶ ÃÂÃÂ§ÃÂ¶ÃÂ­ÃÂ ÃÂÃÂÃÂÃÂ´ ÃÂªÃÂ­ÃÂÃÂÃÂ ÃÂÃÂ¹ÃÂ§ÃÂ¯ÃÂ).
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
  // (ÃÂ¡) ÃÂ§ÃÂÃÂ¨ÃÂÃÂÃÂ§ÃÂ¨ÃÂ© Ã¢ÂÂ ÃÂÃÂ¨ÃÂ ÃÂ£ÃÂ ÃÂÃÂ±ÃÂ§ÃÂ¡ÃÂ©
  if ((process.env['ORDERS_ENABLED'] ?? '').trim() !== 'true') return fail('ORDERS_DISABLED')

  // (ÃÂ¢) ÃÂ´ÃÂÃÂ ÃÂ§ÃÂÃÂ·ÃÂÃÂ¨ Ã¢ÂÂ ÃÂÃÂ§ÃÂ·ÃÂ¹ ÃÂÃÂ±ÃÂ®ÃÂÃÂµ
  if (!isSameOrigin(request.headers, request.nextUrl.host)) return fail('BAD_ORIGIN')

  // JSON ÃÂ¨ÃÂ³ ÃÂÃÂ¨ÃÂ­ÃÂ¯ MAX_BODY_BYTES: Content-Length ÃÂ§ÃÂÃÂÃÂ¨ÃÂÃÂ± + ÃÂ§ÃÂÃÂÃÂ­ÃÂµ ÃÂ§ÃÂÃÂ­ÃÂÃÂÃÂÃÂ ÃÂ¨ÃÂ¹ÃÂ¯ ÃÂ§ÃÂÃÂÃÂ±ÃÂ§ÃÂ¡ÃÂ© (lib/orders/requestGuards)
  const body = await readJsonBody(request, MAX_BODY_BYTES)
  if (!body.ok) return fail(body.code)
  const payload = body.value

  // (ÃÂ£) ÃÂ§ÃÂÃÂÃÂÃÂªÃÂ§ÃÂ­ Ã¢ÂÂ ÃÂÃÂ´ ÃÂ³ÃÂ±ÃÂ ÃÂ¨ÃÂ³ ÃÂ¥ÃÂÃÂ²ÃÂ§ÃÂÃÂ
  const idempotencyKey = (request.headers.get('idempotency-key') ?? '').trim()
  if (idempotencyKey.length < MIN_KEY_LENGTH || idempotencyKey.length > MAX_KEY_LENGTH) {
    return fail('IDEMPOTENCY_REQUIRED')
  }

  // (ÃÂ¤) ÃÂÃÂÃÂÃÂ ÃÂ§ÃÂÃÂ¬ÃÂÃÂ³ÃÂ© Ã¢ÂÂ ÃÂ¥ÃÂ«ÃÂ¨ÃÂ§ÃÂª ÃÂ«ÃÂ§ÃÂÃÂÃÂªÃÂµÃÂÃÂ­ ÃÂ¯ÃÂÃÂ» (ÃÂ¨ÃÂ¡ÃÂ ). ÃÂÃÂ·ÃÂÃÂÃÂ¨ÃÂ© ÃÂÃÂ **ÃÂÃÂ** submit.
  const sessionSecret = (request.cookies.get(CHECKOUT_SESSION_COOKIE)?.value ?? '').trim()
  if (sessionSecret === '') return fail('CHECKOUT_SESSION_MISSING')

  // (ÃÂ¥) ÃÂ§ÃÂÃÂ´ÃÂÃÂ
  const parsed = parseRequest(payload)
  if (!parsed.ok) return fail(parsed.code)

  // (ÃÂ¦) ÃÂ§ÃÂÃÂÃÂ§ÃÂ´ÃÂ§ÃÂª Ã¢ÂÂ ÃÂÃÂÃÂÃÂ§ ÃÂ³ÃÂÃÂ±ÃÂÃÂ±-ÃÂ³ÃÂ§ÃÂÃÂ¯ÃÂ ÃÂÃÂ§ÃÂÃÂ¹ÃÂÃÂÃÂ ÃÂ¹ÃÂÃÂ±ÃÂ ÃÂÃÂ§ ÃÂ¨ÃÂ¹ÃÂª ÃÂÃÂÃÂ§ ÃÂÃÂ§ÃÂ­ÃÂ¯ ÃÂÃÂÃÂÃÂ.
  //     request_hash ÃÂ¨ÃÂÃÂªÃÂ­ÃÂ³ÃÂ¨ ÃÂ¬ÃÂÃÂ placeOrder ÃÂÃÂ ÃÂ·ÃÂÃÂ¨ ÃÂ§ÃÂÃÂ¹ÃÂÃÂÃÂ ÃÂ²ÃÂ ÃÂÃÂ§ ÃÂÃÂµÃÂÃÂ ÃÂÃÂ¨ÃÂ ÃÂÃÂ±ÃÂ§ÃÂÃÂ© ÃÂ¥ÃÂ¹ÃÂ¯ÃÂ§ÃÂ¯ ÃÂ§ÃÂÃÂÃÂÃÂ¹ÃÂ¯ (0021-D2 ÃÂ±ÃÂ¦).
  const receiptSecret = newReceiptSecret()

  let sessionHashHex: string
  let receiptHashHex: string
  try {
    sessionHashHex = await checkoutSessionHash(sessionSecret)
    receiptHashHex = await receiptTokenHash(receiptSecret)
  } catch {
    return fail('INTERNAL')
  }

  // (ÃÂ§) ÃÂ¥ÃÂ¹ÃÂ¯ÃÂ§ÃÂ¯ ÃÂ§ÃÂÃÂÃÂÃÂ¹ÃÂ¯ (ÃÂÃÂ ÃÂ§ÃÂÃÂ·ÃÂÃÂ¨ ÃÂÃÂÃÂ ÃÂÃÂÃÂ¹ÃÂ¯ ÃÂ¨ÃÂ³) Ã¢ÂÂ ÃÂ§ÃÂÃÂÃÂ¹ÃÂ§ÃÂÃÂÃÂ© ÃÂ§ÃÂÃÂ°ÃÂ±ÃÂÃÂÃÂ© Ã¢ÂÂ lib/orders/placeOrder (0021-D2 ÃÂ§ÃÂ¢-ÃÂ£).
  //
  // Ã¢ÂÂ Ã¯Â¸Â restRpc ÃÂ¨ÃÂªÃÂ±ÃÂÃÂ ÃÂÃÂ ÃÂ§ÃÂÃÂcredentials ÃÂÃÂ§ÃÂÃÂµÃÂ©. placeOrder ÃÂ¨ÃÂªÃÂÃÂ³ÃÂ ÃÂ§ÃÂÃÂ±ÃÂÃÂ ÃÂÃÂ¨ÃÂªÃÂ±ÃÂ¬ÃÂÃÂ¹ INTERNAL: ÃÂÃÂ ÃÂºÃÂÃÂ±ÃÂÃÂ§ ÃÂ¥ÃÂ¹ÃÂ¯ÃÂ§ÃÂ¯ ÃÂÃÂ§ÃÂÃÂµ
  //    ÃÂ¨ÃÂÃÂ·ÃÂÃÂ¹ ÃÂµÃÂÃÂ­ÃÂ© ÃÂ®ÃÂ·ÃÂ£ ÃÂ¹ÃÂ§ÃÂÃÂ© ÃÂÃÂ Next ÃÂ¨ÃÂ¯ÃÂ ÃÂ¹ÃÂÃÂ¯ INTERNAL ÃÂ§ÃÂÃÂ«ÃÂ§ÃÂ¨ÃÂªÃÂ ÃÂÃÂ¯ÃÂ ÃÂ¨ÃÂÃÂ®ÃÂ±ÃÂ ÃÂÃÂ§ÃÂ¹ÃÂ¯ÃÂ© ÃÂ«ÃÂ§ÃÂÃÂ±ÃÂ³ÃÂ§ÃÂÃÂ© ÃÂ¯ÃÂ§ÃÂÃÂÃÂ§ÃÂ ÃÂÃÂ ÃÂ¬ÃÂ¯ÃÂÃÂ ÃÂ§1.3ÃÂ».
  //    ÃÂÃÂÃÂ±ÃÂ§ÃÂÃÂ© ÃÂ§ÃÂÃÂ¥ÃÂ¹ÃÂ¯ÃÂ§ÃÂ¯ ÃÂ¨ÃÂªÃÂ±ÃÂ¬ÃÂÃÂ¹ null ÃÂ¹ÃÂÃÂ¯ ÃÂ£ÃÂ ÃÂÃÂ´ÃÂ (lib/data/deliverySettings): ÃÂ¨ÃÂÃÂÃÂ¹ÃÂ¯ = DELIVERY_SETTINGS_UNAVAILABLE
  //    ÃÂÃÂ ÃÂºÃÂÃÂ± ÃÂÃÂ¯ÃÂ§ÃÂ¡ zell_create_orderÃÂ ÃÂÃÂÃÂ ÃÂºÃÂÃÂ± ÃÂÃÂÃÂ¹ÃÂ¯ ÃÂÃÂÃÂÃÂ´ ÃÂÃÂ±ÃÂ§ÃÂÃÂ© ÃÂ£ÃÂµÃÂÃÂÃÂ§.
  const outcome = await placeOrder(
    parsed.value,
    { idempotencyKey, sessionHashHex, receiptHashHex },
    {
      readDeliverySettings: readCheckoutDeliverySettings,
      createOrder: (args) => restRpc<unknown>('zell_create_order', args),
    },
  )
  if (outcome.kind === 'failure') {
    // ÃÂ§ÃÂÃÂÃÂÃÂ¯ ÃÂÃÂ§ÃÂÃÂ³ÃÂ¨ÃÂ¨ ÃÂ¨ÃÂ³ Ã¢ÂÂ ÃÂÃÂÃÂÃÂ´ ÃÂÃÂÃÂªÃÂ§ÃÂ­ ÃÂÃÂÃÂ§ ÃÂ±ÃÂ§ÃÂ¨ÃÂ· ÃÂÃÂÃÂ§ ÃÂ¨ÃÂÃÂ§ÃÂÃÂ§ÃÂª ÃÂ¹ÃÂÃÂÃÂ ÃÂÃÂ ÃÂ§ÃÂÃÂÃÂÃÂ¬
    console.error('[orders] ' + outcome.code + ' :: ' + outcome.reason)
    return fail(outcome.code)
  }
  const result = outcome.result

  if (!result.ok) {
    const code = codeFromSqlError(result.sqlMessage)
    // ÃÂ§ÃÂÃÂÃÂÃÂ¬ ÃÂ³ÃÂÃÂ±ÃÂÃÂ±-ÃÂ³ÃÂ§ÃÂÃÂ¯ ÃÂ¨ÃÂ³. ÃÂÃÂÃÂÃÂ´ ÃÂÃÂÃÂªÃÂ§ÃÂ­ ÃÂÃÂÃÂ§ ÃÂ³ÃÂ± ÃÂÃÂÃÂ§ ÃÂ¨ÃÂÃÂ§ÃÂÃÂ§ÃÂª ÃÂ¹ÃÂÃÂÃÂ ÃÂÃÂÃÂ§.
    console.error('[orders] ' + code + (code === 'INTERNAL' ? ' :: ' + result.sqlMessage : ''))
    return fail(code)
  }

  if (!isCreateOrderResult(result.data)) {
    console.error('[orders] INTERNAL :: unexpected zell_create_order shape')
    return fail('INTERNAL')
  }

  const order = result.data

  // (ÃÂ¨) ÃÂ¹ÃÂÃÂ± ÃÂ§ÃÂÃÂÃÂÃÂÃÂ ÃÂÃÂ ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² Ã¢ÂÂ ÃÂÃÂ´ ÃÂ«ÃÂ§ÃÂ¨ÃÂª (ÃÂ§6.4ÃÂ¨ ÃÂ· 0006c).
  //
  // receipt_expires_at ÃÂ¨ÃÂÃÂªÃÂÃÂªÃÂ¨ ÃÂÃÂ±ÃÂ© ÃÂÃÂ§ÃÂ­ÃÂ¯ÃÂ© ÃÂ¹ÃÂÃÂ¯ ÃÂ§ÃÂÃÂ¥ÃÂÃÂ´ÃÂ§ÃÂ¡ ÃÂ**ÃÂÃÂ§ ÃÂ¨ÃÂÃÂªÃÂÃÂ¯ÃÂÃÂ´**ÃÂ ÃÂÃÂ§ÃÂÃÂÃÂÃÂÃÂ
  // ÃÂÃÂÃÂÃÂÃÂ¹ ÃÂªÃÂ¯ÃÂÃÂ¹ÃÂ ÃÂµÃÂÃÂ§ÃÂ­ÃÂÃÂ© ÃÂ£ÃÂ·ÃÂÃÂ ÃÂÃÂÃÂ. ÃÂ§ÃÂÃÂ­ÃÂ¯ ÃÂ§ÃÂÃÂ£ÃÂÃÂµÃÂ ÃÂ¨ÃÂ±ÃÂ¶ÃÂ ÃÂÃÂÃÂ±ÃÂÃÂ¶ ÃÂ¹ÃÂ´ÃÂ§ÃÂ ÃÂÃÂÃÂÃÂ© ÃÂºÃÂ±ÃÂÃÂ¨ÃÂ© ÃÂÃÂ
  // ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² ÃÂÃÂ§ ÃÂªÃÂ·ÃÂÃÂ¹ÃÂ´ ÃÂÃÂÃÂÃÂ ÃÂ£ÃÂ¨ÃÂ¯ÃÂÃÂ©.
  const expiresAtMs = Date.parse(order.receipt_expires_at)
  if (!Number.isFinite(expiresAtMs)) {
    console.error('[orders] INTERNAL :: unparsable receipt_expires_at')
    return fail('INTERNAL')
  }
  const remainingSeconds = Math.floor((expiresAtMs - Date.now()) / 1000)
  const receiptMaxAge = Math.min(RECEIPT_MAX_AGE_SECONDS, Math.max(0, remainingSeconds))

  // ÃÂ§ÃÂÃÂ±ÃÂ¯ ÃÂÃÂ ÃÂÃÂÃÂ·ÃÂ© ÃÂ§ÃÂÃÂ¯ÃÂ§ÃÂªÃÂ§ÃÂ¨ÃÂÃÂ² ÃÂÃÂÃÂ§ ÃÂÃÂ Ã¢ÂÂ ÃÂ¬ÃÂ¯ÃÂÃÂ¯ ÃÂ£ÃÂ replayÃÂ ÃÂÃÂ ÃÂºÃÂÃÂ± ÃÂ£ÃÂ ÃÂ¥ÃÂ¹ÃÂ§ÃÂ¯ÃÂ© ÃÂ­ÃÂ³ÃÂ§ÃÂ¨ (lib/orders/result)

  // META-PIXEL â Send Purchase to Meta CAPI for server-side tracking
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
      }).catch(() => {}) // Silent fail â CAPI errors never reach user
    }
  }
  const response = NextResponse.json(orderSuccessBody(order), { status: order.replayed ? 200 : 201 })

  if (receiptMaxAge > 0) {
    // ÃÂ§ÃÂÃÂ³ÃÂ± ÃÂ§ÃÂÃÂ®ÃÂ§ÃÂ ÃÂ¨ÃÂÃÂ³ÃÂ§ÃÂÃÂ± ÃÂÃÂÃÂ§ ÃÂÃÂ¨ÃÂ³ Ã¢ÂÂ HttpOnly ÃÂÃÂÃÂÃÂÃÂÃÂ¯ ÃÂ¨ÃÂÃÂ³ÃÂ§ÃÂ± ÃÂ§ÃÂÃÂ·ÃÂÃÂ¨ (ÃÂ¨ÃÂ¨ + ÃÂ¨ÃÂ©).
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
    // ÃÂ§ÃÂÃÂÃÂ§ÃÂÃÂ°ÃÂ© ÃÂ®ÃÂÃÂµÃÂª ÃÂ£ÃÂµÃÂÃÂ§ÃÂ Ã¢ÂÂ ÃÂÃÂ¹ÃÂÃÂ replay ÃÂÃÂ·ÃÂÃÂ¨ ÃÂ£ÃÂÃÂ¯ÃÂ ÃÂÃÂ ÃÂ§ ÃÂ£ÃÂÃÂ§ÃÂ. **ÃÂÃÂÃÂÃÂÃÂ¹** ÃÂÃÂ¶ÃÂ¨ÃÂ·
    // ÃÂÃÂÃÂÃÂ ÃÂ¨ÃÂªÃÂ¯ÃÂÃÂ¹ÃÂ ÃÂµÃÂÃÂ§ÃÂ­ÃÂÃÂ© ÃÂÃÂ´ ÃÂÃÂÃÂ¬ÃÂÃÂ¯ÃÂ©ÃÂ zell_get_order_receipt ÃÂÃÂªÃÂ±ÃÂÃÂ¶ÃÂÃÂ§ ÃÂ¨ÃÂ±ÃÂ¶ÃÂ.
    //
    // Ã¢ÂÂ Ã¯Â¸Â ÃÂ¨ÃÂÃÂ±ÃÂ¬ÃÂÃÂ¹ ÃÂ§ÃÂÃÂ¹ÃÂÃÂ¯ ÃÂ§ÃÂÃÂÃÂ§ÃÂ¬ÃÂ­ ÃÂÃÂ ÃÂºÃÂÃÂ± ÃÂÃÂÃÂÃÂÃÂ **ÃÂÃÂ´** INTERNAL: ÃÂ§ÃÂÃÂ·ÃÂÃÂ¨ ÃÂÃÂÃÂ³ÃÂ ÃÂ³ÃÂÃÂÃÂ
    //    ÃÂÃÂÃÂ³ÃÂ¬ÃÂÃÂÃÂ ÃÂ INTERNAL ÃÂ¹ÃÂÃÂ¯ÃÂ retryable = true ÃÂÃÂÃÂ§ÃÂ ÃÂÃÂÃÂ¹ÃÂÃÂ ÃÂ­ÃÂÃÂÃÂ© ÃÂ¥ÃÂ¹ÃÂ§ÃÂ¯ÃÂ© ÃÂÃÂ­ÃÂ§ÃÂÃÂÃÂ©
    //    ÃÂÃÂ§ ÃÂÃÂÃÂ§ÃÂ¦ÃÂÃÂ© ÃÂ¹ÃÂÃÂ ÃÂ­ÃÂ§ÃÂÃÂ© ÃÂ«ÃÂ§ÃÂ¨ÃÂªÃÂ© ÃÂÃÂ§ ÃÂ¨ÃÂªÃÂªÃÂºÃÂÃÂÃÂ±ÃÂ´. ÃÂµÃÂÃÂ­ÃÂ© ÃÂ§ÃÂÃÂ¥ÃÂÃÂµÃÂ§ÃÂ ÃÂ¨ÃÂªÃÂÃÂÃÂ ÃÂ«ÃÂºÃÂÃÂ± ÃÂÃÂªÃÂ§ÃÂ­ÃÂ»
    //    ÃÂÃÂÃÂ ÃÂ§ÃÂÃÂ­ÃÂÃÂÃÂÃÂ© ÃÂ¨ÃÂ§ÃÂÃÂ¸ÃÂ¨ÃÂ·.
    console.error('[orders] receipt window already closed on replay :: ' + order.order_number)
  }

  // (ÃÂ©) ÃÂ§ÃÂÃÂ¥ÃÂ´ÃÂ¹ÃÂ§ÃÂ± Ã¢ÂÂ ÃÂ¨ÃÂ¹ÃÂ¯ ÃÂ§ÃÂÃÂ±ÃÂ¯ÃÂ ÃÂ**ÃÂ¨ÃÂ³** ÃÂÃÂÃÂ§ ÃÂÃÂÃÂÃÂ ÃÂ·ÃÂÃÂ¨ ÃÂ¬ÃÂ¯ÃÂÃÂ¯ ÃÂÃÂ¹ÃÂÃÂ§ÃÂ (ÃÂ§7.2 ÃÂ· ÃÂ¨ÃÂ¦).
  //
  // ÃÂ§ÃÂÃÂ´ÃÂ±ÃÂ· ÃÂ¯ÃÂ ÃÂ¨ÃÂÃÂ¶ÃÂÃÂ ÃÂÃÂ¯ÃÂ§ÃÂ¡ ÃÂÃÂ§ÃÂ­ÃÂ¯ ÃÂÃÂÃÂ ÃÂ·ÃÂÃÂ¨ (ÃÂ§ÃÂÃÂ¥ÃÂ¯ÃÂ®ÃÂ§ÃÂ ÃÂ¨ÃÂÃÂÃÂ¬ÃÂ­ ÃÂÃÂ±ÃÂ© ÃÂÃÂ§ÃÂ­ÃÂ¯ÃÂ©). ÃÂÃÂÃÂÃÂ¹
  // ÃÂ§ÃÂÃÂ¥ÃÂ±ÃÂ³ÃÂ§ÃÂ ÃÂ§ÃÂÃÂÃÂÃÂ±ÃÂ± ÃÂÃÂ ÃÂ­ÃÂµÃÂ ÃÂÃÂ¯ÃÂ§ÃÂ¡ ÃÂªÃÂ§ÃÂÃÂ ÃÂÃÂ³ÃÂ¤ÃÂÃÂÃÂÃÂªÃÂ **ÃÂ§ÃÂÃÂ­ÃÂ¬ÃÂ² ÃÂ§ÃÂÃÂ°ÃÂ±ÃÂÃÂ** ÃÂ¬ÃÂÃÂ
  // notifyNewOrder Ã¢ÂÂ ÃÂÃÂ´ ÃÂ´ÃÂ±ÃÂ· `notified_at is null` ÃÂÃÂ ÃÂªÃÂ­ÃÂ¯ÃÂÃÂ« ÃÂ§ÃÂÃÂÃÂ¬ÃÂ§ÃÂ­ÃÂ ÃÂÃÂ£ÃÂ ÃÂ¯ÃÂ
  // ÃÂ¨ÃÂÃÂÃÂÃÂ¹ **ÃÂ§ÃÂÃÂªÃÂ³ÃÂ¬ÃÂÃÂ** ÃÂ§ÃÂÃÂÃÂÃÂ±ÃÂ± ÃÂ¨ÃÂ³.
  //
  // after() ÃÂ¨ÃÂÃÂ£ÃÂ¬ÃÂÃÂ ÃÂ§ÃÂÃÂªÃÂÃÂÃÂÃÂ° ÃÂÃÂ¨ÃÂ¹ÃÂ¯ ÃÂÃÂ§ ÃÂ§ÃÂÃÂ§ÃÂ³ÃÂªÃÂ¬ÃÂ§ÃÂ¨ÃÂ© ÃÂªÃÂªÃÂ¨ÃÂ¹ÃÂª: ÃÂ²ÃÂÃÂ ÃÂ§ÃÂÃÂ±ÃÂ¯ ÃÂÃÂ´ ÃÂÃÂ¹ÃÂÃÂÃÂ ÃÂ¹ÃÂÃÂ
  // ÃÂªÃÂÃÂÃÂ¬ÃÂ±ÃÂ§ÃÂÃÂ ÃÂÃÂÃÂÃÂÃÂ© ÃÂ§ÃÂÃÂ±ÃÂ§ÃÂÃÂª ÃÂÃÂ´ ÃÂÃÂÃÂ¯ÃÂÃÂ¯ÃÂ©ÃÂ ÃÂÃÂ£ÃÂ ÃÂÃÂ´ÃÂ ÃÂÃÂ³ÃÂªÃÂ­ÃÂÃÂ ÃÂÃÂ£ÃÂ«ÃÂÃÂ± ÃÂ¹ÃÂÃÂ ÃÂ§ÃÂÃÂ±ÃÂ¯ ÃÂÃÂÃÂ§ ÃÂ¹ÃÂÃÂ
  // ÃÂÃÂÃÂÃÂ ÃÂ§ÃÂÃÂ¥ÃÂÃÂµÃÂ§ÃÂ (ÃÂ§7.1).
  if (!order.replayed) {
    after(async () => {
      await notifyNewOrder(order.order_number)
    })
  }

  return response
}
