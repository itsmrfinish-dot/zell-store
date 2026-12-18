import { isValidOrderNumber } from '@zell/core'
import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { generatePurchaseEventId } from '../../../lib/analytics/pixelEvents'

export default async function PurchaseReceiptAliasPage({ params }: { params: Promise<{ eventID: string }> }) {
  const { eventID } = await params
  if (!/^[a-f0-9]{64}$/i.test(eventID)) notFound()
  const orderNumber = (await cookies()).get('zell_receipt_alias_' + eventID)?.value
  if (!orderNumber || !isValidOrderNumber(orderNumber)) notFound()
  let derivedEventID = ''
  try {
    derivedEventID = await generatePurchaseEventId(orderNumber)
  } catch {
    notFound()
  }
  if (derivedEventID !== eventID) notFound()
  redirect('/order/' + encodeURIComponent(orderNumber))
}
