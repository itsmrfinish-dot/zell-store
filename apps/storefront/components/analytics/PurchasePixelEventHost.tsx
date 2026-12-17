'use client'

import { useEffect } from 'react'
import { normalizeMetaPixelId } from '@zell/core'

const PIXEL_SDK_SRC = 'https://connect.facebook.net/en_US/fbevents.js'

type FbqStub = ((...args: unknown[]) => void) & {
  callMethod?: unknown
  queue?: unknown[]
  push?: unknown
  loaded?: boolean
  version?: string
}
type PixelWindow = Window & { fbq?: FbqStub; _fbq?: FbqStub }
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
  useEffect(() => {
    const pixelWindow = window as PixelWindow
    const pending: PurchaseMessage[] = []
    const sent = new Set<string>()
    let loading = false
    let initializedPixelId = ''

    const sendPending = (): void => {
      const fbq = pixelWindow.fbq
      if (!fbq || typeof fbq.callMethod !== 'function') return
      while (pending.length > 0) {
        const purchase = pending.shift()
        if (!purchase || sent.has(purchase.eventID)) continue
        try {
          if (initializedPixelId !== purchase.pixelId) {
            fbq('init', purchase.pixelId)
            initializedPixelId = purchase.pixelId
          }
          fbq('track', 'Purchase', { value: purchase.value, currency: purchase.currency }, { eventID: purchase.eventID })
          sent.add(purchase.eventID)
          window.parent.postMessage({ type: 'zell-purchase-event-sent', eventID: purchase.eventID }, window.location.origin)
        } catch {
          // Tracking failures stay isolated from the storefront page.
        }
      }
    }

    const installStub = (): void => {
      if (pixelWindow.fbq) return
      const stub = function (...args: unknown[]): void {
        if (typeof stub.callMethod === 'function') (stub.callMethod as (...values: unknown[]) => void).apply(stub, args)
        else stub.queue?.push(args)
      } as FbqStub
      stub.push = stub
      stub.loaded = true
      stub.version = '2.0'
      stub.queue = []
      pixelWindow.fbq = stub
      pixelWindow._fbq = stub
    }

    const onScriptLoad = (): void => {
      loading = false
      sendPending()
    }
    const onScriptError = (): void => {
      loading = false
      pending.length = 0
    }
    const onMessage = (event: MessageEvent<unknown>): void => {
      if (event.source !== window.parent) return
      if (event.origin !== window.location.origin) return
      const purchase = parsePurchaseMessage(event.data)
      if (!purchase || sent.has(purchase.eventID) || pending.some((item) => item.eventID === purchase.eventID)) return
      pending.push(purchase)
      installStub()
      if (pixelWindow.fbq && typeof pixelWindow.fbq.callMethod === 'function') {
        sendPending()
        return
      }
      if (loading) return
      loading = true
      const script = document.createElement('script')
      script.async = true
      script.src = PIXEL_SDK_SRC
      script.addEventListener('load', onScriptLoad, { once: true })
      script.addEventListener('error', onScriptError, { once: true })
      document.head.appendChild(script)
    }

    window.addEventListener('message', onMessage)
    window.parent.postMessage({ type: 'zell-purchase-event-ready' }, window.location.origin)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  return null
}
