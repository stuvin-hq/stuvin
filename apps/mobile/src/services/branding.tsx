/**
 * Dynamic White-Label Studio Branding Service & React Context
 *
 * Fetches studio branding from GET /api/portal/branding for the active tenant
 * so the Branded Member App automatically adapts its accent color, studio name,
 * logo, and white-label visibility without requiring mock data.
 */

import React, { createContext, useContext, useEffect, useState } from 'react'
import { env } from '../config/env'
import { authService } from './auth'
import { nativeTenantOrigin } from './tenant-origin'

export interface StudioBranding {
  name: string
  logo: string | null
  primaryColor: string
  canRemoveBranding: boolean
  hideBranding: boolean
  welcomeMessage: string
  lockedTenantSlug: string | null
}

export const DEFAULT_STUDIO_BRANDING: StudioBranding = {
  name: 'STUVIN',
  logo: null,
  primaryColor: '#6366F1',
  canRemoveBranding: false,
  hideBranding: false,
  welcomeMessage: '',
  lockedTenantSlug: null,
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const brandingCache = new Map<string, StudioBranding>()

export function normalizeHexColor(value: unknown, fallback = DEFAULT_STUDIO_BRANDING.primaryColor): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallback
}

export async function fetchStudioBranding(
  tenantSlug?: string | null,
  signal?: AbortSignal,
): Promise<StudioBranding> {
  const cacheKey = tenantSlug || '__default__'
  const cached = brandingCache.get(cacheKey)
  if (cached) return cached

  try {
    const origin = nativeTenantOrigin(env.API_BASE_URL, tenantSlug ?? undefined)
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (tenantSlug) {
      headers['x-tenant-slug'] = tenantSlug
    }

    const res = await fetch(`${origin}/api/portal/branding`, {
      method: 'GET',
      headers,
      ...(signal ? { signal } : {}),
    })

    if (!res.ok) {
      return DEFAULT_STUDIO_BRANDING
    }

    const payload = (await res.json()) as Record<string, unknown>
    const resolved: StudioBranding = {
      name: typeof payload.name === 'string' && payload.name.trim().length > 0 ? payload.name.trim() : 'STUVIN',
      logo: typeof payload.logo === 'string' && payload.logo.trim().length > 0 ? payload.logo.trim() : null,
      primaryColor: normalizeHexColor(payload.primaryColor),
      canRemoveBranding: Boolean(payload.canRemoveBranding),
      hideBranding: Boolean(payload.hideBranding),
      welcomeMessage: typeof payload.welcomeMessage === 'string' ? payload.welcomeMessage : '',
      lockedTenantSlug: tenantSlug ?? null,
    }
    brandingCache.set(cacheKey, resolved)
    return resolved
  } catch {
    return DEFAULT_STUDIO_BRANDING
  }
}

export function clearStudioBrandingCache(): void {
  brandingCache.clear()
}

const BrandingContext = createContext<StudioBranding>(DEFAULT_STUDIO_BRANDING)

export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const [branding, setBranding] = useState<StudioBranding>(DEFAULT_STUDIO_BRANDING)

  useEffect(() => {
    let active = true
    let controller = new AbortController()

    const loadForActiveTenant = () => {
      controller.abort()
      controller = new AbortController()
      const activeId = authService.getActiveTenantId()
      const membership = activeId
        ? authService.getMemberships().find((m) => m.id === activeId)
        : undefined
      const slug = membership?.slug ?? null

      void fetchStudioBranding(slug, controller.signal).then((resolved) => {
        if (active) setBranding(resolved)
      })
    }

    loadForActiveTenant()
    const unsubscribe = authService.subscribe(() => {
      loadForActiveTenant()
    })

    return () => {
      active = false
      controller.abort()
      unsubscribe()
    }
  }, [])

  return <BrandingContext.Provider value={branding}>{children}</BrandingContext.Provider>
}

export function useStudioBranding(): StudioBranding {
  return useContext(BrandingContext)
}
