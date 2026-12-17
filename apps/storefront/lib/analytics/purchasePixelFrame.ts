import { normalizeMetaPixelId } from '@zell/core'
import type { PixelParams } from './pixelEvents'
function isOrderReceiptPath(pathname: string): boolean {
  return /^\/order\/[^/]+\/?$/i.test(pathname)
}

export const PURCHASE_PIXEL_FRAME_PATH = '/pixel-purchase-event'

type PurchaseFrameMessage = {
  type: 'zell-storefront-purchase'
  pixelId: string
  eventID: string
  value: number
  currency: 'EGP'
}

let frame: HTMLIFrameElement | null = null
let frameReady = false
const pending = new Map<string, PurchaseFrameMessage>()
const sent = new Set<string>()

function flushPending(): void {
  if (!frameReady || !frame?.contentWindow || typeof window === 'undefined') return
  for (const [eventID, message] of pending) {
    if (!sent.has(eventID)) {
      sent.add(eventID)
      frame.contentWindow.postMessage(message, window.location.origin)
    }
  }
  pending.clear()
}

function ensureFrame(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || frame) return
  const host = document.createElement('iframe')
  host.title = 'Purchase event transport'
  host.tabIndex = -1
  host.setAttribute('aria-hidden', 'true')
  host.referrerPolicy = 'no-referrer'
  host.sandbox.add('allow-scripts', 'allow-same-origin')
  host.style.cssText = 'position:fixed;width:1px;height:1px;left:-10000px;top:-10000px;opacity:0;pointer-events:none;border:0'
  frame = host
  window.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (event.source !== host.contentWindow) return
    if (event.origin !== window.location.origin) return
    const data = event.data
    if (typeof data === 'object' && data !== null && !Array.isArray(data) && (data as Record<string, unknown>)['type'] === 'zell-purchase-event-ready') {
      frameReady = true
      flushPending()
    }
  })
  host.src = PURCHASE_PIXEL_FRAME_PATH
  document.body.appendChild(host)
}

/** Sends only eventID/value/currency through a no-referrer same-origin frame with a clean URL. */
export function sendPurchaseInSafeFrame(pixelId: string, params: PixelParams, eventID: string): void {
  try {
    if (typeof window === 'undefined' || !isOrderReceiptPath(window.location.pathname)) return
    if (!/^[a-f0-9]{64}$/i.test(eventID)) return
    const normalizedPixelId = normalizeMetaPixelId(pixelId)
    const value = params['value']
    if (normalizedPixelId === '' || typeof value !== 'number' || !Number.isFinite(value) || value < 0 || params['currency'] !== 'EGP') return
    if (Object.keys(params).some((key) => key !== 'value' && key !== 'currency')) return
    if (sent.has(eventID) || pending.has(eventID)) return
    pending.set(eventID, { type: 'zell-storefront-purchase', pixelId: normalizedPixelId, eventID, value, currency: 'EGP' })
    ensureFrame()
    flushPending()
  } catch {
    // Pixel tracking never interrupts the receipt page.
  }
}
