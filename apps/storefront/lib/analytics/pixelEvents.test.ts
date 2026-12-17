import { generatePurchaseEventId, getPurchaseOrderData } from './pixelEvents'

describe('pixelEvents - Purchase Event', () => {
  /**
   * Event ID Generation Tests
   * Validates that event_ids are stable, collision-resistant, and don't expose order numbers
   */
  describe('generatePurchaseEventId', () => {
    it('generates a 32-character hex string', () => {
      const orderId = 'order-123'
      const eventId = generatePurchaseEventId(orderId)
      expect(eventId).toMatch(/^[0-9a-f]{32}$/i)
      expect(eventId.length).toBe(32)
    })

    it('produces stable output for the same input', () => {
      const orderId = 'stable-order-id-xyz'
      const id1 = generatePurchaseEventId(orderId)
      const id2 = generatePurchaseEventId(orderId)
      expect(id1).toBe(id2)
    })

    it('produces different outputs for different inputs', () => {
      const id1 = generatePurchaseEventId('order-aaa')
      const id2 = generatePurchaseEventId('order-bbb')
      expect(id1).not.toBe(id2)
    })

    it('never contains the human order number', () => {
      const humanOrderNumber = '12345'
      const orderIdWithNumber = 'internal-' + humanOrderNumber + '-xyz'
      const eventId = generatePurchaseEventId(orderIdWithNumber)
      expect(eventId).not.toContain(humanOrderNumber)
    })
  })

  /**
   * Order Data Extraction Tests
   * Validates getPurchaseOrderData guards against invalid orders
   */
  describe('getPurchaseOrderData', () => {
    it('returns order data for valid non-replayed order', () => {
      const result = {
        order: {
          id: 'ord-valid-123',
          totalPiastres: 50000,
          replayed: false,
        },
      }
      const data = getPurchaseOrderData(result)
      expect(data).not.toBeNull()
      expect(data?.orderId).toBe('ord-valid-123')
      expect(data?.totalPiastres).toBe(50000)
    })

    it('returns null for replayed orders', () => {
      const result = {
        order: {
          id: 'ord-replayed-456',
          totalPiastres: 30000,
          replayed: true,
        },
      }
      const data = getPurchaseOrderData(result)
      expect(data).toBeNull()
    })

    it('returns null when replayed field is missing', () => {
      const result = {
        order: {
          id: 'ord-no-flag-789',
          totalPiastres: 25000,
        },
      }
      const data = getPurchaseOrderData(result)
      expect(data).toBeNull()
    })

    it('returns null for negative totals', () => {
      const result = {
        order: {
          id: 'ord-negative-000',
          totalPiastres: -100,
          replayed: false,
        },
      }
      const data = getPurchaseOrderData(result)
      expect(data).toBeNull()
    })

    it('returns null for non-integer totals', () => {
      const result = {
        order: {
          id: 'ord-float-111',
          totalPiastres: 25000.5,
          replayed: false,
        },
      }
      const data = getPurchaseOrderData(result)
      expect(data).toBeNull()
    })

    it('returns null for empty orderId', () => {
      const result = {
        order: {
          id: '',
          totalPiastres: 10000,
          replayed: false,
        },
      }
      const data = getPurchaseOrderData(result)
      expect(data).toBeNull()
    })

    it('returns null for null input', () => {
      const data = getPurchaseOrderData(null)
      expect(data).toBeNull()
    })

    it('returns null for null order field', () => {
      const result = { order: null }
      const data = getPurchaseOrderData(result)
      expect(data).toBeNull()
    })
  })

  /**
   * Event ID Deduplication Tests
   * Validates browser and server events can be deduplicated by Meta
   */
  describe('Purchase event deduplication', () => {
    it('generates same event_id for browser and server events', () => {
      const orderId = 'ord-dedup-scenario-123'
      const browserEventId = generatePurchaseEventId(orderId)
      const serverEventId = generatePurchaseEventId(orderId)
      expect(browserEventId).toBe(serverEventId)
    })

    it('maintains event_id stability across time', () => {
      const orderId = 'stable-order-id'
      const eventIds = Array.from({ length: 5 }, () => generatePurchaseEventId(orderId))
      const allSame = eventIds.every((id) => id === eventIds[0])
      expect(allSame).toBe(true)
    })
  })
})
