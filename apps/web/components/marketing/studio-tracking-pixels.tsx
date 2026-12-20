'use client'

/**
 * apps/web/components/marketing/studio-tracking-pixels.tsx
 *
 * Injects studio-configured Meta Pixel (fbq) and TikTok Pixel (ttq) safely
 * on public studio booking/landing/form pages when IDs are configured.
 * Strictly sanitizes pixel IDs to alphanumeric strings to prevent XSS.
 */

import Script from 'next/script'

const SAFE_META_PIXEL_RE = /^\d{5,25}$/
const SAFE_TIKTOK_PIXEL_RE = /^[A-Za-z0-9_-]{6,40}$/

export function StudioTrackingPixels({
  metaPixelId,
  tiktokPixelId,
}: {
  metaPixelId?: string | null
  tiktokPixelId?: string | null
}) {
  const safeMeta = metaPixelId && SAFE_META_PIXEL_RE.test(metaPixelId.trim()) ? metaPixelId.trim() : null
  const safeTikTok = tiktokPixelId && SAFE_TIKTOK_PIXEL_RE.test(tiktokPixelId.trim()) ? tiktokPixelId.trim() : null

  return (
    <>
      {safeMeta && (
        <Script
          id={`stuvin-meta-pixel-${safeMeta}`}
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${safeMeta}');fbq('track','PageView');`,
          }}
        />
      )}
      {safeTikTok && (
        <Script
          id={`stuvin-tiktok-pixel-${safeTikTok}`}
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=document.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${safeTikTok}');ttq.page();}(window,document,'ttq');`,
          }}
        />
      )}
    </>
  )
}
