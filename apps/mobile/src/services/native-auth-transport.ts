import { z } from 'zod'

const cookieName = /^(?:__Secure-)?better-auth\.(?:session_token|two_factor)$/
const sessionName = /^(?:__Secure-)?better-auth\.session_token$/
const flags = z.record(z.boolean())
export const nativeSessionSchema = z.object({
  session: z.object({ id: z.string().min(1) }),
  user: z.object({ id: z.string().min(1), email: z.string().email(), name: z.string() }),
  memberships: z.array(z.object({ id: z.string().min(1), name: z.string(), slug: z.string().regex(/^[a-z0-9-]+$/), role: z.literal('MEMBER'), featureFlags: flags })),
})
export type NativeSession = z.infer<typeof nativeSessionSchema>

function cookieMap(value: string) {
  const result = new Map<string, string>()
  for (const pair of value.split(';')) {
    const separator = pair.indexOf('='), name = pair.slice(0, separator).trim(), content = pair.slice(separator + 1).trim()
    if (separator > 0 && cookieName.test(name) && content && !/[\r\n;,]/.test(content)) result.set(name, content)
  }
  return result
}

export function nativeSessionCookie(value: string): string {
  return [...cookieMap(value)].filter(([name]) => sessionName.test(name)).map(([name, content]) => `${name}=${content}`).join('; ')
}

export function mergeNativeAuthCookies(previous: string, headers: Headers): string {
  const cookies = cookieMap(previous)
  const nativeHeaders = headers as Headers & { getSetCookie?: () => string[] }
  const values = nativeHeaders.getSetCookie?.() ?? (headers.get('set-cookie')?.split(/,(?=\s*[^;,=\s]+=)/) ?? [])
  for (const value of values) {
    const parts = value.split(';'), pair = parts[0] ?? '', separator = pair.indexOf('=')
    const name = pair.slice(0, separator).trim(), content = pair.slice(separator + 1).trim()
    if (separator < 1 || !cookieName.test(name)) continue
    const attributes = parts.slice(1).map(part => part.trim().toLowerCase())
    const expiry = attributes.find(part => part.startsWith('expires='))?.slice(8)
    if (!content || attributes.some(part => /^max-age=-?\d+$/.test(part) && Number(part.slice(8)) <= 0) || (expiry && new Date(expiry).getTime() <= Date.now())) cookies.delete(name)
    else if (!/[\r\n;,]/.test(content)) cookies.set(name, content)
  }
  return [...cookies].map(([name, content]) => `${name}=${content}`).join('; ')
}

function mapAuthErrorMessage(status: number, body: unknown): string {
  const payload = body && typeof body === 'object' ? (body as { code?: unknown; error?: unknown; message?: unknown }) : null
  const code = typeof payload?.code === 'string' ? payload.code : ''
  const rawError = typeof payload?.error === 'string' ? payload.error.trim() : ''
  const rawMessage = typeof payload?.message === 'string' ? payload.message.trim() : ''

  if (status === 429) return rawError || 'Quá nhiều yêu cầu. Vui lòng thử lại sau.'
  if (code === 'EMAIL_NOT_VERIFIED') return 'Email chưa được xác thực. Vui lòng hoàn tất xác thực email trước khi đăng nhập.'
  if (code === 'USER_ALREADY_EXISTS' || code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL') {
    return 'Email này đã được đăng ký. Vui lòng quay lại và đăng nhập.'
  }
  if (code === 'PASSWORD_TOO_SHORT') return 'Mật khẩu phải có ít nhất 8 ký tự.'
  if (code === 'INVALID_EMAIL_OR_PASSWORD' || status === 401) {
    return 'Thông tin đăng nhập hoặc mã xác thực không hợp lệ.'
  }
  if (rawError) return rawError
  if (rawMessage && !rawMessage.toLowerCase().startsWith('internal')) return rawMessage
  return 'Không thể xác thực phiên. Vui lòng thử lại.'
}

export class NativeAuthError extends Error {
  constructor(readonly status: number, readonly cookies: string, message?: string) {
    super(
      message ||
        (status === 429
          ? 'Quá nhiều yêu cầu. Vui lòng thử lại sau.'
          : status === 401
          ? 'Thông tin đăng nhập hoặc mã xác thực không hợp lệ.'
          : 'Không thể xác thực phiên. Vui lòng thử lại.'),
    )
  }
}

/** Native cookie transport; no browser cookie jar or generated token is used. */
export async function nativeAuthRequest(baseUrl: string, path: string, cookies = '', body?: unknown) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => {
    controller.abort()
  }, 12_000)

  try {
    const response = await fetch(new URL(path, baseUrl).toString(), {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        origin: 'stuvin://',
        ...(cookies ? { cookie: cookies } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const updated = mergeNativeAuthCookies(cookies, response.headers)
    if (!response.ok) {
      const errorBody = await response.json().catch(() => null)
      throw new NativeAuthError(response.status, updated, mapAuthErrorMessage(response.status, errorBody))
    }
    return { body: (await response.json()) as unknown, cookies: updated }
  } finally {
    clearTimeout(timeoutId)
  }
}
