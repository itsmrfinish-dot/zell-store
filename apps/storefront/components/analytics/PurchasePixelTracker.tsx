'use client'

import { useEffect, useRef } from 'react'
import { claimPurchaseEvent, generatePurchaseEventId, getPurchaseOrderData, purchaseEventPayload } from '../../lib/analytics/pixelEvents'
import { trackReceiptPurchase } from '../../lib/analytics/pixelBridge'

/** Fires one customer-data-free Purchase from a verified order receipt. */
export function PurchasePixelTracker({ order, enabled = false }: { order: unknown; enabled?: boolean }): null {
  const sentRef = useRef(false)

  useEffect(() => {
    if (!enabled || sentRef.current) return
    const orderData = getPurchaseOrderData(order)
    if (!orderData) return
    sentRef.current = true
    let active = true

    void (async () => {
      try {
        const eventID = await generatePurchaseEventId(orderData.orderNumber)
        if (!active) return
        const payload = purchaseEventPayload(orderData, eventID)
        if (!payload) return
        let claimed = false
        try {
          claimed = claimPurchaseEvent(window.localStorage, eventID)
        } catch {
          return
        }
        if (!claimed) return
        trackReceiptPurchase({ value: payload.value, currency: payload.currency }, payload.eventID)
      } catch {
        // Purchase tracking never blocks the thank-you page.
      }
    })()

    return () => {
      active = false
    }
  }, [enabled, order])

  return null
}
