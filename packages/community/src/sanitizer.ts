import { createHash } from 'crypto'
import sanitizeHtml from 'sanitize-html'
import { XSSValidationError, type CommunityBodyFormat } from './types'

// Reject active injection attempts up-front (including slash-separated & HTML-entity obfuscations)
const DISALLOWED_TAGS_REGEX = /<\s*(script|iframe|object|embed|applet|meta|link|style|form|input|button|svg|math|base|template)\b/i
const DANGEROUS_ATTRIBUTES_REGEX = /[\s/]+on[a-zA-Z0-9_-]+\s*=/i
const DANGEROUS_URI_REGEX = /(?:href|src|action|xlink:href|formaction)\s*=\s*['"]?\s*(?:javascript|vbscript|data)\s*:/i

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16)
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ''
    })
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const cp = Number.parseInt(dec, 10)
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ''
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '')
    .replace(/&newline;/gi, '')
}

function stripControlChars(input: string): string {
  let out = ''
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      out += input[i]
    }
  }
  return out
}

function containsActiveXssPayload(value: string): boolean {
  const decoded = stripControlChars(decodeBasicEntities(value))
  return (
    DISALLOWED_TAGS_REGEX.test(value) ||
    DISALLOWED_TAGS_REGEX.test(decoded) ||
    DANGEROUS_ATTRIBUTES_REGEX.test(value) ||
    DANGEROUS_ATTRIBUTES_REGEX.test(decoded) ||
    DANGEROUS_URI_REGEX.test(value) ||
    DANGEROUS_URI_REGEX.test(decoded)
  )
}

const COMMUNITY_HTML_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr',
    'a', 'img', 'span', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    code: ['class'],
    pre: ['class'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    img: ['http', 'https'],
  },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        rel: 'noopener noreferrer',
      },
    }),
  },
}

/**
 * Escapes plain text for safe HTML presentation.
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

/**
 * Authoritative HTML sanitizer for Community post bodies (safe to reuse on render).
 */
export function sanitizeCommunityHtml(html: string): string {
  return sanitizeHtml(html, COMMUNITY_HTML_SANITIZE_OPTIONS).trim()
}

/**
 * Sanitizes input body according to specified format.
 * Throws XSSValidationError if active injection vectors are present.
 */
export function sanitizeContent(
  title: string,
  body: string,
  format: CommunityBodyFormat = 'TEXT',
): { sanitizedTitle: string; sanitizedBody: string; checksum: string } {
  if (containsActiveXssPayload(title)) {
    throw new XSSValidationError('Title contains disallowed script tags or dangerous attributes')
  }
  const sanitizedTitle = title.trim()

  if (containsActiveXssPayload(body)) {
    throw new XSSValidationError('Body contains disallowed tags, event handlers, or dangerous URIs')
  }

  const sanitizedBody = format === 'TEXT' ? body.trim() : sanitizeCommunityHtml(body)

  // Calculate SHA-256 checksum over title + format + sanitized body
  const checksum = createHash('sha256')
    .update(`${sanitizedTitle}:${format}:${sanitizedBody}`, 'utf8')
    .digest('hex')

  return {
    sanitizedTitle,
    sanitizedBody,
    checksum,
  }
}
