/**
 * META-PIXEL Â§Ù¤-Ù£ â ÙØµØ¯Ø± HTTP ØµÙØ§Ø¹Ù ÙØ§Ø®ØªØ¨Ø§Ø± Ø§ÙÙØªØµÙØ­ (storefront-pixel-e2e).
 * Ø¨ÙÙÙÙØ¯ Ø±Ø¯ÙØ¯ PostgREST ÙÙØ¬Ø¯Ø§ÙÙ Ø§ÙÙÙ Ø¨ÙÙØ±Ø§ÙØ§ lib/data/queries.tsØ ÙØ¯ÙØ§Ù RPC Ø§ÙÙÙ Ø§ÙØµÙØ­Ø§Øª Ø¨ØªÙØ§Ø¯ÙÙØ§.
 * Ø¯Ø§ØªØ§ Ø«Ø§Ø¨ØªØ© ÙÙ Ø§ÙØ°Ø§ÙØ±Ø©Ø ÙÙ ØºÙØ± Ø£Ù ÙÙØªØ§Ø­ Ø£Ù Ø¯Ø§ØªØ§ Ø£Ù Ø±Ø§Ø¨Ø· Production.
 *
 * â¢ settings.hero.metaPixelId Ø¨ÙØªØºÙÙØ± ÙÙ Ø§ÙØ§Ø®ØªØ¨Ø§Ø± (setPixelId)Ø ÙØ§ÙØªØºÙÙØ± Ø¨ÙÙØµÙ ÙÙÙØªØ¬Ø± Ø¨Ø¹Ø¯ /api/revalidate.
 *   Ù productSizeEntry = 'm' (Ø·Ø±ÙÙØ© Ø§ÙÙØªØ±) Ø¹ÙØ´Ø§Ù Â«Ø¶ÙÙ ÙÙØ³ÙØ©Â» ÙÙ ØµÙØ­Ø© Ø§ÙÙÙÙÙ ÙØ¶ÙÙ Ø¨Ø§ÙØ·ÙÙ Ø§ÙØ£Ø¯ÙÙ ÙÙ ØºÙØ± Ø®Ø§ÙØ§Øª Ø³Ù.
 * â¢ zell_checkout_track_order Ø¨ÙØ±Ø¬ÙØ¹ Ø·ÙØ¨ Ø¨ÙÙÙ Ø´Ø®ØµÙØ© Ø§Ø®ØªØ¨Ø§Ø±ÙØ© ÙÙÙØ²Ø© (P08)Ø ÙØ¨Ø§ÙÙ Ø¯ÙØ§Ù RPC Ø¨ØªØ±Ø¬Ø¹ 404
 *   (Ø§ÙÙØªØ¬Ø± Ø¨ÙØ¹Ø§ÙÙÙØ§ ÙÙ Â«Ø§ÙØ¥Ø¹Ø¯Ø§Ø¯ ÙØ´ ÙØªØ§Ø­Â»).
 */
import http from 'node:http'
import { syntheticProduct } from '../isr-integration/source.mjs'

export const METER_ID = 1
export const PIECE_ID = 2
export const COLLECTION_SLUG = 'test-collection'
export const GOVERNORATE = 'Ø§ÙÙØ§ÙØ±Ø©'
/** ÙÙÙÙ Â«Ø§ÙÙØ­ØªÙÙÂ» ÙÙ Ø§ÙÙÙØªØ± (footer_linksØ next/link Ø¹Ø§Ø¯Ù) ÙÙØ³Ø§Ø± ÙØ­Ø¬ÙØ¨ â P11 (Ø¯) Ù(Ù). */
export const CONTENT_TRACK_LABEL = 'ØªØªØ¨ÙØ¹ ÙÙ Ø§ÙÙØ­ØªÙÙ'
export const TRACK_ORDER_NUMBER = 'FLM-MRFVB3'
export const TRACK_CUSTOMER = {
  name: 'PRIVATE_TRACK_NAME',
  phone: '01198765432',
  address: 'PRIVATE_TRACK_ADDR Ø´Ø§Ø±Ø¹ Ù§',
  governorate: GOVERNORATE,
  area: 'PRIVATE_TRACK_AREA',
}

function products() {
  const meter = { ...syntheticProduct(METER_ID, 37100), name_ar: 'ÙÙÙÙ Ø§Ø®ØªØ¨Ø§Ø±' }
  const piece = {
    ...syntheticProduct(PIECE_ID, 21700),
    name_ar: 'Ø£Ø¯Ø§Ø© Ø§Ø®ØªØ¨Ø§Ø±',
    sale_unit: 'piece',
    max_quantity: 10,
  }
  return [meter, piece]
}

const COLLECTIONS = [
  {
    id: 1,
    slug: COLLECTION_SLUG,
    title_ar: 'ÙØ³Ù Ø§Ø®ØªØ¨Ø§Ø±',
    subtitle_ar: null,
    show_on_home: true,
    show_in_nav: true,
    sort_order: 1,
    cover_bucket: null,
    cover_object_path: null,
    cover_width_px: null,
    cover_height_px: null,
    catalog_layout: null,
  },
]

const PRODUCT_COLLECTIONS = [{ collection_id: 1, product_id: METER_ID, sort_order: 1 }]
const PRODUCT_ADDONS = [{ product_id: METER_ID, addon_id: PIECE_ID, sort_order: 1 }]

function trackResponse() {
  return {
    order_number: TRACK_ORDER_NUMBER,
    status: 'confirmed',
    created_at: '2026-10-13T10:00:00+00:00',
    total_piastres: 26700,
    items: [
      { product_name_ar: 'Ø£Ø¯Ø§Ø© Ø§Ø®ØªØ¨Ø§Ø±', length_cm: null, width_cm: null, quantity: 1, sale_unit: 'piece', line_total_piastres: 21700 },
    ],
    delivery: { kind: 'preferred', date: '2026-11-01', period: 'morning' },
    customer: { ...TRACK_CUSTOMER },
    history: [
      { status: 'new', at: '2026-10-13T10:00:00+00:00' },
      { status: 'confirmed', at: '2026-10-13T12:00:00+00:00' },
    ],
    money: {
      items_piastres: 21700,
      discount_piastres: 0,
      shipping_piastres: 5000,
      installation_piastres: 0,
      travel_piastres: 0,
      total_piastres: 26700,
      confirmation_fee_piastres: 0,
      paid_piastres: 0,
      refunded_piastres: 0,
      net_paid_piastres: 0,
      remaining_piastres: 26700,
    },
    shipping: { method: 'standard', days_min: 2, days_max: 5 },
    confirmed_delivery: null,
    shipment: null,
    updates: [],
  }
}

export function createPixelSource({ port, readKey, serviceKey }) {
  let pixelId = ''
  let total = 0
  const perPath = {}

  function settingsRows() {
    return [
      { key: 'store_name', value: 'myzill' },
      { key: 'hero', value: { metaPixelId: pixelId, productSizeEntry: 'm' } },
      { key: 'shipping_rates', value: { [GOVERNORATE]: 5000 } },
      { key: 'installation_tools_page', value: { enabled: true, title: 'Ø£Ø¯ÙØ§Øª Ø§ÙØªØ±ÙÙØ¨' } },
      { key: 'footer_links', value: [{ label: CONTENT_TRACK_LABEL, href: '/track' }] },
    ]
  }

  const server = http.createServer((req, res) => {
    total += 1
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    perPath[url.pathname] = (perPath[url.pathname] || 0) + 1
    const send = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
    }

    const rpc = /^\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(url.pathname)
    if (rpc) {
      if (req.method !== 'POST') return send(405, { message: 'method' })
      if (req.headers['apikey'] !== serviceKey) return send(401, { message: 'bad key' })
      let raw = ''
      req.on('data', (chunk) => {
        raw += chunk
      })
      req.on('end', () => {
        let args = {}
        try {
          args = JSON.parse(raw || '{}')
        } catch {
          args = {}
        }
        if (rpc[1] === 'zell_checkout_track_order') {
          return send(200, args.p_order_number === TRACK_ORDER_NUMBER ? trackResponse() : null)
        }
        return send(404, { message: 'synthetic: function not available' })
      })
      return undefined
    }

    const match = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)
    if (req.method !== 'GET' || !match) return send(404, { message: 'not found' })
    if (req.headers['apikey'] !== readKey) return send(401, { message: 'bad key' })
    switch (match[1]) {
      case 'products': {
        let rows = products()
        if (url.searchParams.get('is_active') === 'eq.true') rows = rows.filter((row) => row.is_active === true)
        return send(
          200,
          rows.map(({ is_active: _active, ...row }) => row),
        )
      }
      case 'settings':
        return send(200, settingsRows())
      case 'collections':
        return send(200, COLLECTIONS)
      case 'product_collections':
        return send(200, PRODUCT_COLLECTIONS)
      case 'product_addons':
        return send(200, PRODUCT_ADDONS)
      case 'product_images':
      case 'site_images':
      case 'product_widths':
        return send(200, [])
      default:
        return send(404, { message: 'not found' })
    }
  })

  return {
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, '127.0.0.1', () => resolve())
      }),
    close: () =>
      new Promise((resolve) => {
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
        server.close(() => resolve())
      }),
    setPixelId(value) {
      pixelId = value
    },
    pixelId: () => pixelId,
    total: () => total,
    count: (pathname) => perPath[pathname] || 0,
  }
}


// v20: measurement-first gate enforcement updated