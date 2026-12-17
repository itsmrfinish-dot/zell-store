/**
 * META-PIXEL §٢-٤ — بيانات الأحداث بالمفاتيح المسموحة بس. منطق خالص.
 *
 * 🔒 مفيش رقم طلب ولا أي بيانات عميل في الـ Pixel. Purchase من الصفحة شكر (browser + CAPI) وبس لو replayed = false.
 */
export type PixelEvent = 'PageView' | 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase'

export type PixelParams = Record<string, string | number | string[]>

/** سطر سلة للأحداث: المنتج وكميته (سطر القطعة) — سطر المتر من غير كمية. */
export type PixelLine = { productId: number; quantity?: number | undefined }

function contentIds(lines: readonly PixelLine[]): string[] {
  return Array.from(new Set(lines.map((line) => String(line.productId))))
}

/** num_items = مجموع الكميات: سطر القطعة بكميته، وسطر المتر (أو كمية مش صحيحة موجبة) = 1. */
export function numItems(lines: readonly PixelLine[]): number {
  return lines.reduce(
    (sum, line) => sum + (typeof line.quantity === 'number' && Number.isInteger(line.quantity) && line.quantity > 0 ? line.quantity : 1),
    0,
  )
}

export function viewContentParams(productId: number, name: string): PixelParams {
  return { content_ids: [String(productId)], content_type: 'product', content_name: name }
}

export function addToCartParams(productId: number): PixelParams {
  return { content_ids: [String(productId)], content_type: 'product' }
}

export function initiateCheckoutParams(lines: readonly PixelLine[]): PixelParams {
  return { content_ids: contentIds(lines), content_type: 'product', num_items: numItems(lines) }
}

/** رد نجاح الطلب ⇐ Purchase، أو null لو replayed مش false بالظبط أو الإجمالي مش رقم صحيح سليم. */
export function purchaseParams(result: unknown, lines: readonly PixelLine[]): PixelParams | null {
  if (typeof result !== 'object' || result === null) return null
  const order = (result as { order?: unknown }).order
  if (typeof order !== 'object' || order === null) return null
  const fields = order as Record<string, unknown>
  if (fields['replayed'] !== false) return null
  const total = fields['totalPiastres']
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) return null
  return {
    value: total / 100,
    currency: 'EGP',
    content_ids: contentIds(lines),
    content_type: 'product',
    num_items: numItems(lines),
  }
}

/**
 * Generate the same one-way SHA-256 event ID on browser and server.
 * Only the hash is returned; the human order number is never part of event data.
 */
export async function generatePurchaseEventId(orderNumber: string): Promise<string> {
  const normalizedOrderNumber = orderNumber.trim()
  if (normalizedOrderNumber === '') return ''
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode('zell-store-purchase:' + normalizedOrderNumber),
  )
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export type PurchaseOrderData = { orderNumber: string; totalPiastres: number; items: unknown[] }

/** Receipt and create-order projections have snake_case fields; create replays are rejected. */
export function getPurchaseOrderData(result: unknown): PurchaseOrderData | null {
  if (typeof result !== 'object' || result === null || Array.isArray(result)) return null
  const outer = result as Record<string, unknown>
  const nested = outer['order'] ?? outer['receipt']
  const value = typeof nested === 'object' && nested !== null && !Array.isArray(nested) ? nested : result
  const fields = value as Record<string, unknown>
  if ('replayed' in fields && fields['replayed'] !== false) return null
  const orderNumber = fields['order_number'] ?? fields['orderNumber']
  const total = fields['total_piastres'] ?? fields['totalPiastres']
  if (typeof orderNumber !== 'string' || orderNumber.trim() === '' || orderNumber.length > 128) return null
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) return null
  return { orderNumber, totalPiastres: total, items: Array.isArray(fields['items']) ? fields['items'] : [] }
}

export type PurchaseEventPayload = { eventID: string; value: number; currency: 'EGP' }

/** The outgoing browser payload deliberately contains no order number or customer fields. */
export function purchaseEventPayload(order: PurchaseOrderData, eventID: string): PurchaseEventPayload | null {
  if (!/^[a-f0-9]{64}$/i.test(eventID)) return null
  return { eventID, value: order.totalPiastres / 100, currency: 'EGP' }
}

export interface PurchaseEventStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Atomically claims a hashed event key for refresh/replay protection; fails closed on storage errors. */
export function claimPurchaseEvent(storage: PurchaseEventStorage, eventID: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(eventID)) return false
  try {
    const key = 'zell-meta-purchase:' + eventID
    if (storage.getItem(key) !== null) return false
    storage.setItem(key, 'sent')
    return true
  } catch {
    return false
  }
}
