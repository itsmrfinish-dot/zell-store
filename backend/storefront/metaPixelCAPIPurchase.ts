/**
 * META-PIXEL § server-side Conversions API (CAPI) —  Purchase event.
 *
 * Sends the Purchase event to Meta via the Conversions API for server-side tracking.
 * Uses the same event_id as the browser Purchase event for deduplication.
 * 🔒 user_data is limited to client IP, user agent, and the _fbp/_fbc cookies.
 * 🔒 Never send phone, email, name, or the human order number to Meta.
 *
 * CAPI token: read from environment configuration (META_PIXEL_CAPI_TOKEN).
 * Safe no-op when token is absent or empty: returns { sent: false, reason: 'token_missing' }.
 */

type MetaPixelCAPIPurchaseParams = {
  orderId: string
  eventId: string
  value: number
  currency: string
  clientIpAddress?: string
  clientUserAgent?: string
  fbp?: string
  fbc?: string
}

type CAPIPurchaseResponse = { sent: false; reason: 'token_missing' | 'invalid_params' } | { sent: true; event_id: string }

export default async function (req: {
  params: MetaPixelCAPIPurchaseParams
  user: { id: string }
  configVars: { META_PIXEL_CAPI_TOKEN?: string; META_PIXEL_ID?: string }
}): Promise<CAPIPurchaseResponse> {
  const { orderId, eventId, value, currency, clientIpAddress, clientUserAgent, fbp, fbc } = req.params
  const capiToken = req.configVars.META_PIXEL_CAPI_TOKEN
  const pixelId = req.configVars.META_PIXEL_ID

  // Safe no-op when CAPI token is missing or empty
  if (!capiToken || typeof capiToken !== 'string' || capiToken.trim() === '') {
    return { sent: false, reason: 'token_missing' }
  }

  // Validate Pixel ID existence (not required to send, but useful for validation)
  if (!pixelId || typeof pixelId !== 'string' || pixelId.trim() === '') {
    return { sent: false, reason: 'invalid_params' }
  }

  // Validate event data
  if (!orderId || !eventId || typeof value !== 'number' || value < 0 || currency !== 'EGP') {
    return { sent: false, reason: 'invalid_params' }
  }

  const userData = {
    ...(typeof clientIpAddress === 'string' && clientIpAddress.trim() ? { client_ip_address: clientIpAddress.trim() } : {}),
    ...(typeof clientUserAgent === 'string' && clientUserAgent.trim() ? { client_user_agent: clientUserAgent.trim() } : {}),
    ...(typeof fbp === 'string' && fbp.trim() ? { fbp: fbp.trim() } : {}),
    ...(typeof fbc === 'string' && fbc.trim() ? { fbc: fbc.trim() } : {}),
  }

  // Build the CAPI request payload
  // Per Meta docs, CAPI Purchase event structure
  const capiPayload = {
    data: [
      {
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000), // Unix timestamp
        event_id: eventId, // Same event_id as browser event for deduplication
        action_source: 'website',
        event_source_url: 'https://myzill.com/',
        custom_data: { value, currency: 'EGP' },
        user_data: userData,
      },
    ],
    access_token: capiToken,
  }

  try {
    // Send to Meta Conversions API endpoint
    // Using the pixel ID in the URL as per Meta documentation
    const response = await fetch(`https://graph.facebook.com/v18.0/${pixelId}/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(capiPayload),
    })

    if (!response.ok) {
      // Log the error but don't throw — CAPI failures shouldn't block the user
      const errorText = await response.text()
      console.error('[META-PIXEL-CAPI]', `Failed to send Purchase event: ${response.status} ${errorText}`)
      return { sent: false, reason: 'invalid_params' }
    }

    return { sent: true, event_id: eventId }
  } catch (error) {
    // Network or other errors — log but don't throw
    console.error('[META-PIXEL-CAPI]', 'Exception sending Purchase event:', (error as Error).message)
    return { sent: false, reason: 'invalid_params' }
  }
}
