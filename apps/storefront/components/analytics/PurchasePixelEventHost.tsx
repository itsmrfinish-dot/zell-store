'use client'

import { useEffect, useState } from 'react'
import { normalizeMetaPixelId } from '@zell/core'
import { MetaPixel } from './MetaPixel'

type PurchaseMessage = { type: 'zell-storefront-purchase'; pixelId: string; eventID: string; value: number; currency: 'EGP' }

function parsePurchaseMessage(value: unknown): PurchaseMessage | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const fields = value as Record<string, unknown>
  const pixelId = typeof fields['pixelId'] === 'string' ? normalizeMetaPixelId(fields['pixelId']) : ''
  if (fields['type'] !== 'zell-storefront-purchase' || pixelId === '') return null
  if (typeof fields['eventID'] !== 'string' || !/^[a-f0-9]{64}$/i.test(fields['eventID'])) return null
  if (typeof fields['value'] !== 'number' || !Number.isFinite(fields['value']) || fields['value'] < 0 || fields['currency'] !== 'EGP') return null
  return { type: 'zell-storefront-purchase', pixelId, eventID: fields['eventID'], value: fields['value'], currency: 'EGP' }
}

export function PurchasePixelEventHost() {
  const [purchase, setPurchase] = useState<PurchaseMessage | null>(null)

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>): void => {
      if (event.source !== window.parent) return
      if (event.origin !== window.location.origin) return
      const message = parsePurchaseMessage(event.data)
      if (message) setPurchase(message)
    }
    window.addEventListener('message', onMessage)
    window.parent.postMessage({ type: 'zell-purchase-event-ready' }, window.location.origin)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  if (!purchase) return null
  return (
    <MetaPixel
      pixelId={purchase.pixelId}
      productIds={[]}
      collectionSlugs={[]}
      purchaseOnly={{ eventID: purchase.eventID, value: purchase.value, currency: purchase.currency }}
    />
  )
}
