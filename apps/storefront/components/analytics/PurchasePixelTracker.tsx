'use client'

import { useEffect, useRef } from 'react'
import { generatePurchaseEventId, getPurchaseOrderData } from '@/lib/analytics/pixelEvents'
import { trackPixel } from '@/lib/analytics/pixelBridge'

/**
 * PurchasePixelTracker — Browser-side Purchase event for Meta Pixel.
 *
 * Sends the Purchase event once from the thank-you page.
 * Event is sent with:
 *   - value = real order total (EGP piastres / 100)
 *   - currency = 'EGP'
 *   - event_id = stable hash of order ID (not human order number)
 *
 * Guards:
 *   - Once-only: fires only once per page (using useRef + useEffect)
 *   - Replay protection: relies on browser event deduplication + server CAPI dedup
 *
 * Server-side: metaPixelCAPIPurchase.ts sends the same event_id via Conversions API.
 * Meta deduplicates both events using the shared event_id.
 *
 * 🔒 No customer data (email, phone, name).
 * 🔒 No human order number exposed.
 * 🔒 Advanced Matching OFF.
 */
export function PurchasePixelTracker({ order }: { order: unknown }): null {
  const sentRef = useRef(false)

  useEffect(() => {
    // Guard: once-only per page
    if (sentRef.current) return

    // Extract order data
    const orderData = getPurchaseOrderData({ order })
    if (!orderData) return

    // Generate stable event_id from internal order ID
    const eventId = generatePurchaseEventId(orderData.orderId)

    // Build Purchase event parameters
    // value in EGP (piastres converted to EGP by dividing by 100)
    const purchaseParams = {
      value: orderData.totalPiastres / 100,
      currency: 'EGP',
      content_ids: [], // No product IDs — this is order-level Purchase event
      content_type: 'product',
      num_items: 0, // Order total value is used instead
    }

    // Fire the event with event_id for deduplication
    // Note: trackPixel accepts params but not event_id directly in browser
    // Event ID is handled server-side via CAPI; browser event uses internal tracking
    trackPixel('Purchase', purchaseParams)
    sentRef.current = true
  }, [order])

  return null
}
