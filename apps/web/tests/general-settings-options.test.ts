import { describe, expect, it } from 'vitest'
import {
  countryCodeToFlag,
  getCountryDialInfo,
  getCountryOptions,
  getCurrencyOptions,
  getTimezoneOptions,
  normalizeCountryCode,
} from '@/lib/i18n-options'
import {
  STUDIO_INDUSTRY_OPTIONS,
  extractLegacySocialFields,
  formatSocialDisplayLabel,
  formatSocialLinkHref,
  normalizeCheckoutLanguage,
  normalizeIndustryValue,
  normalizeSocialLinksFromBusiness,
} from '@/lib/studio-profile-options'

describe('i18n global options for General Settings', () => {
  it('exposes complete ISO country list (>200 countries) with flags and dial codes', () => {
    const enCountries = getCountryOptions('en')
    const viCountries = getCountryOptions('vi')

    expect(enCountries.recommended.length).toBeGreaterThanOrEqual(10)
    expect(enCountries.all.length).toBeGreaterThan(200)
    expect(viCountries.all.length).toBe(enCountries.all.length)

    const vn = enCountries.recommended.find((c) => c.code === 'VN')
    expect(vn).toBeDefined()
    expect(vn?.dial).toBe('+84')
    expect(vn?.flag).toBe(countryCodeToFlag('VN'))

    const th = enCountries.all.find((c) => c.code === 'TH')
    expect(th).toBeDefined()
    expect(th?.dial).toBe('+66')
  })

  it('normalizes ISO codes and legacy country names cleanly', () => {
    expect(normalizeCountryCode('vn')).toBe('VN')
    expect(normalizeCountryCode('Viet Nam')).toBe('VN')
    expect(normalizeCountryCode('United States')).toBe('US')
    expect(normalizeCountryCode('UK')).toBe('GB')
    expect(normalizeCountryCode('Japan')).toBe('JP')
    expect(normalizeCountryCode('FR')).toBe('FR')

    const frDial = getCountryDialInfo('FR', 'en')
    expect(frDial.code).toBe('FR')
    expect(frDial.dial).toBe('+33')
    expect(frDial.flag).toBe('🇫🇷')
  })

  it('provides global currencies and IANA timezones', () => {
    const currencies = getCurrencyOptions('en')
    const timezones = getTimezoneOptions('en')
    expect(currencies.all.length).toBeGreaterThan(50)
    expect(timezones.all.length).toBeGreaterThan(100)
  })
})

describe('studio-profile-options canonical normalization', () => {
  it('normalizes canonical slugs and legacy Title Case industry values', () => {
    expect(normalizeIndustryValue('yoga')).toBe('yoga')
    expect(normalizeIndustryValue('Yoga')).toBe('yoga')
    expect(normalizeIndustryValue('Martial Arts')).toBe('martial_arts')
    expect(normalizeIndustryValue('Gym / Health club')).toBe('fitness_gym')
    expect(normalizeIndustryValue('Fitness')).toBe('fitness_gym')
    expect(normalizeIndustryValue('Personal training')).toBe('personal_training')
    expect(normalizeIndustryValue('Wellness / Spa')).toBe('wellness_spa')
    expect(normalizeIndustryValue('')).toBe('')
    expect(normalizeIndustryValue(undefined)).toBe('')

    const values = new Set(STUDIO_INDUSTRY_OPTIONS.map((o) => o.value))
    expect(values.has('yoga')).toBe(true)
    expect(values.has('fitness_gym')).toBe(true)
    expect(values.has('martial_arts')).toBe(true)
  })

  it('normalizes socialLinks and folds legacy instagram/facebook without duplicates', () => {
    const fromLegacy = normalizeSocialLinksFromBusiness({
      instagram: '@pilotstudio.vn',
      facebook: 'fb.com/pilotstudiovn',
    })
    expect(fromLegacy).toEqual([
      { platform: 'instagram', url: '@pilotstudio.vn' },
      { platform: 'facebook', url: 'fb.com/pilotstudiovn' },
    ])

    const fromModern = normalizeSocialLinksFromBusiness({
      socialLinks: [
        { platform: 'instagram', url: '@pilotstudio.vn' },
        { platform: 'tiktok', url: '@pilotstudio' },
        { platform: 'zalo', url: 'https://zalo.me/0901234567' },
      ],
      instagram: '@pilotstudio.vn',
      facebook: 'https://fb.com/pilotstudiovn',
    })
    expect(fromModern).toEqual([
      { platform: 'instagram', url: '@pilotstudio.vn' },
      { platform: 'tiktok', url: '@pilotstudio' },
      { platform: 'zalo', url: 'https://zalo.me/0901234567' },
    ])

    expect(extractLegacySocialFields(fromModern)).toEqual({
      instagram: '@pilotstudio.vn',
      facebook: '',
    })
  })

  it('formats safe social hrefs and rejects unsafe schemes', () => {
    expect(formatSocialLinkHref('instagram', '@pilotstudio.vn')).toBe('https://instagram.com/pilotstudio.vn')
    expect(formatSocialLinkHref('facebook', 'fb.com/pilotstudiovn')).toBe('https://fb.com/pilotstudiovn')
    expect(formatSocialLinkHref('tiktok', '@studio')).toBe('https://tiktok.com/@studio')
    expect(formatSocialLinkHref('whatsapp', '+84 901 234 567')).toBe('https://wa.me/84901234567')
    expect(formatSocialLinkHref('other', 'javascript:alert(1)')).toBeNull()
    expect(formatSocialLinkHref('other', 'data:text/html,<script>alert(1)</script>')).toBeNull()
    expect(formatSocialDisplayLabel('facebook', 'https://www.facebook.com/pilotstudio/')).toBe(
      'facebook.com/pilotstudio',
    )
  })

  it('normalizes checkout language values', () => {
    expect(normalizeCheckoutLanguage('vi')).toBe('vi-VN')
    expect(normalizeCheckoutLanguage('vi-VN')).toBe('vi-VN')
    expect(normalizeCheckoutLanguage('en')).toBe('en-US')
    expect(normalizeCheckoutLanguage('en-US')).toBe('en-US')
    expect(normalizeCheckoutLanguage(undefined)).toBe('vi-VN')
  })
})
