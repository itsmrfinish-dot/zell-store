import Link from 'next/link'
import { Mail, MessageCircle } from 'lucide-react'
import type { SocialLink, StoreContent } from '@zell/core'
import { PixelSafeLink } from '../analytics/PixelSafeLink'
import { SocialLinks } from './SocialLinks'
import { Container } from '../ui/Container'

/**
 * ØªÙØ§ØµÙ ÙØ³ÙØ§Ø³Ø§Øª ÙØ±ÙØ§Ø¨Ø· Ø§ÙØ³ÙØ´ÙØ§Ù (ÙÙ Â«ÙÙÙØ© Ø§ÙÙØªØ¬Ø±Â») â ÙÙÙØ´ Ø£ÙØ³Ø§Ù ØªØ³ÙÙÙÙØ©.
 *
 * Ø§ÙØ±ÙØ§Ø¨Ø· ÙÙ Â«Ø§ÙÙØ­ØªÙÙÂ» ÙÙ Ø§ÙÙÙØ­Ø©. Ø±Ø§Ø¨Ø· ÙÙ ØºÙØ± Ø¹ÙÙØ§Ù ØµÙØ­Ø© Ø¨ÙØ¸ÙØ± ÙØµ
 * Ø¹Ø§Ø¯Ù â Ø±Ø§Ø¨Ø· ÙÙÙØª Ø£Ø³ÙØ£ ÙÙ ÙØµ â ÙØ¨ÙØªØ­ÙÙÙ ÙØ±Ø§Ø¨Ø· Ø£ÙÙ ÙØ§ Ø§ÙØ£Ø¯ÙÙ ÙØ­Ø· ÙÙ
 * Ø¹ÙÙØ§Ù. Ø§ÙØ¯Ø§Ø®ÙÙ Ø¨ÙØ¨Ø¯Ø£ Ø¨Ù / ÙØ§ÙØ®Ø§Ø±Ø¬Ù https Ø¨Ø³.
 */
export function SiteFooter({
  storeName,
  links,
  whatsappNumber,
  whatsappMessage,
  social,
}: {
  storeName: string
  links: StoreContent['footerLinks']
  whatsappNumber: string
  whatsappMessage: string
  social: SocialLink[]
}) {
  const whatsappHref = whatsappNumber
    ? 'https://wa.me/' + whatsappNumber + '?text=' + encodeURIComponent(whatsappMessage || '')
    : null
  const year = new Date().getFullYear()

  return (
    <footer className="mt-10 border-t border-border bg-card md:mt-20">
      <Container className="grid gap-8 py-10 sm:grid-cols-2">
        <div className="space-y-3">
          <p className="text-sm font-semibold text-fg">{storeName}</p>
          {whatsappHref ? (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-accent"
            >
              <MessageCircle className="h-4 w-4" />
              ØªÙØ§ØµÙ Ø¹ÙÙ ÙØ§ØªØ³Ø§Ø¨
            </a>
          ) : null}
          <a
            href="mailto:info@myzill.com"
            className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-accent"
          >
            <Mail className="h-4 w-4" />
            البريد الإلكتروني: info@myzill.com
          </a>

          {social.length > 0 ? (
            <div className="pt-1">
              <p className="mb-2 text-xs font-semibold text-muted">ØªØ§Ø¨Ø¹ÙØ§</p>
              <SocialLinks links={social} />
            </div>
          ) : null}
        </div>

        <div className="space-y-3 sm:text-left">
          <p className="text-sm font-semibold text-fg">ÙØ¹ÙÙÙØ§Øª</p>
          <ul className="space-y-1.5 text-sm text-muted">
            {/* TRACK-ORDER â ÙÙÙÙ Ø«Ø§Ø¨Øª ÙØµÙØ­Ø© Â«ØªØªØ¨ÙØ¹ Ø·ÙØ¨ÙÂ» */}
            <li>
              <PixelSafeLink href="/track" className="transition-colors hover:text-accent">
                ØªØªØ¨ÙØ¹ Ø·ÙØ¨Ù
              </PixelSafeLink>
            </li>
            {links.map((link, index) => (
              <li key={String(index) + link.label}>
                {link.href === '' ? (
                  link.label
                ) : link.href.startsWith('/') ? (
                  <Link href={link.href} className="transition-colors hover:text-accent">
                    {link.label}
                  </Link>
                ) : (
                  <a href={link.href} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-accent">
                    {link.label}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Container>

      <div className="border-t border-border">
        {/* Ø²Ø±Ø§Ø± ÙØ§ØªØ³Ø§Ø¨ Ø§ÙØ¹Ø§Ø¦Ù ØªØ­Øª Ø¹ÙÙ Ø§ÙØ´ÙØ§Ù ÙØ³Ø·Ø± Â«Â©Â» Ø¹ÙÙ Ø§ÙÙÙÙÙØ ÙØ§ÙØ²Ø±Ø§Ø± ÙØ§Ø¨ÙØºØ·ÙÙØ´ Ø§ÙØ³Ø·Ø± Ø¨Ø§ÙÙØµÙ Ø§ÙØ£ÙÙÙ ÙØ´ Ø¨Ø§ÙØ­Ø´Ù.
            ÙØ±Ø§Ø± Ø§ÙÙØ§ÙÙ 2026-11-17: Ø§ÙØ­Ø´Ù Ø§ÙØ³ÙÙÙ Ø£ÙÙ Ø­Ø§Ø¬Ø© (ÙØ§Ù pb-8 Ùmd:pb-24). ÙÙØ§Ø³ ÙØ¹ÙÙ (ChromeØ Ø¢Ø®Ø± Ø§ÙØµÙØ­Ø©): Ø£ÙÙ ÙØ¬ÙØ©
            Ø£ÙÙÙØ© Ø¨ÙÙ Ø§ÙØ³Ø·Ø± ÙØ§ÙØ²Ø±Ø§Ø± 29px Ø¹ÙÙ Ø¹Ø±Ø¶ 320 Ø¨Ø§Ø³Ù Â«myzillÂ»Ø ÙØ§ÙÙØ¬ÙØ© Ø¨ØªÙÙ ÙÙ Ø§Ø³Ù Ø§ÙÙØªØ¬Ø± Ø·ÙÙÙ Ø£Ù ÙØµ Ø§ÙØ²Ø±Ø§Ø± Ø§ØªØºÙÙØ±.
            ÙÙ sm: pb-8 Ø¹ÙØ´Ø§Ù Ø¢Ø®Ø± ÙÙÙÙ ÙÙ Ø¹ÙÙØ¯ Â«ÙØ¹ÙÙÙØ§ØªÂ» (Ø¹ÙÙ Ø§ÙØ´ÙØ§Ù ÙÙ sm) ÙÙØ¶Ù Ø¨Ø¹ÙØ¯ Ø¹Ù Ø§ÙØ²Ø±Ø§Ø± Ø­ØªÙ ÙØ¹ safe-area Ø³ÙÙÙ 34px. */}
        <Container className="pb-4 pt-4 sm:pb-8">
          <p className="text-xs text-muted">
            Â© {year} {storeName}
          </p>
        </Container>
      </div>
    </footer>
  )
}
