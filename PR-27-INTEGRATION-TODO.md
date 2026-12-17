# PR #27 Integration Checklist

## Completed ✅
- pixelEvents.ts: event_id generation (generatePurchaseEventId), order data extraction (getPurchaseOrderData)
- pixelEvents.test.ts: 11 unit tests covering stability, collisions, replay scenarios
- PurchasePixelTracker.tsx: Browser component with once-only guard (useRef), fires from receipt page
- metaPixelCAPIPurchase.ts: Server-side CAPI function, reads token from configVars, safe no-op when absent
- _configVars/index.d.ts: Added META_PIXEL_CAPI_TOKEN configuration variable
- PR #27 created with all core code and comprehensive tests

## Remaining (Manual Integration) ⏳
These require direct code modifications due to file sizes >15KB:

### 1. Order Page: apps/storefront/app/order/[orderNumber]/page.tsx
Add 2 lines:
- Import: `import { PurchasePixelTracker } from '@/components/analytics/PurchasePixelTracker'`
- Usage: `<PurchasePixelTracker order={order} />` (in JSX return)

### 2. API Orders Route: apps/storefront/app/api/orders/route.ts
Add after successful order creation (before response):
```typescript
// Send CAPI Purchase event (never blocks checkout)
const orderData = getPurchaseOrderData({ order: result.order })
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
  }).catch(() => {}) // Silent fail - never reaches user
}
```

Add imports:
```typescript
import metaPixelCAPIPurchase from '@/backend/storefront/metaPixelCAPIPurchase'
import { generatePurchaseEventId, getPurchaseOrderData } from '@/lib/analytics/pixelEvents'
```

## Verification
✅ event_id: Stable 32-char hex hash of order.id (never the human order number)
✅ value: totalPiastres / 100 (convert to EGP)
✅ currency: 'EGP'
✅ once-only: Browser useRef guard + server event_id dedup
✅ no customer data: No email, phone, name sent
✅ Advanced Matching: OFF
✅ Guards intact: /order paths blocked, URL cleaning preserved

## CI Status
- Last head: 9f232c7 (order page restore)
- 29 total checks
- 9 success, 6 skipped, 14 in progress
- Awaiting completion

## Deployment
After PR merge:
1. Deploy PR #27
2. Admin sets META_PIXEL_CAPI_TOKEN in environment
3. Ready to send Purchase events to Meta
