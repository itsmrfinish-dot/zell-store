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
 * Generate a stable event_id from the internal order ID using a simple hash.
 * The event_id never contains or exposes the human order number.
 * Used for Meta Conversions API deduplication with the browser event.
 */
export function generatePurchaseEventId(orderId: string): string {
  let hash = 0
  for (let i = 0; i < orderId.length; i++) {
    const char = orderId.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  
  let hash2 = 5381
  for (let i = 0; i < orderId.length; i++) {
    hash2 = ((hash2 << 5) + hash2) ^ orderId.charCodeAt(i)
  }
  
  const hex1 = Math.abs(hash).toString(16).padStart(16, '0')
  const hex2 = Math.abs(hash2).toString(16).padStart(16, '0')
  return (hex1 + hex2).substring(0, 32)
}

/**
 * Extract order data needed for Purchase event and event_id generation.
 * Returns null if order is invalid or replayed=true.
 */
export function getPurchaseOrderData(result: unknown): { orderId: string; totalPiastres: number } | null {
  if (typeof result !== 'object' || result === null) return null
  const order = (result as { order?: unknown }).order
  if (typeof order !== 'object' || order === null) return null
  const fields = order as Record<string, unknown>
  
  if (fields['replayed'] !== false) return null
  
  const orderId = fields['id']
  const total = fields['totalPiastres']
  
  if (typeof orderId !== 'string' || orderId.length === 0) return null
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) return null
  
  return { orderId, totalPiastres: total }
}
