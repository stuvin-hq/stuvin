import { randomInt, randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@stuvin/db'
import { renderStuvinEmail } from '@stuvin/notification'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const schema = z.object({
  email: z.string().trim().email().max(254),
  locale: z.enum(['vi', 'en']).optional().default('vi'),
})

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json().catch(() => ({}))
    const parsed = schema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Email không hợp lệ.' },
        { status: 400 },
      )
    }

    const email = parsed.data.email.toLowerCase()
    const locale = parsed.data.locale
    const isVi = locale === 'vi'

    // Rate limit: Check if a code was created less than 20 seconds ago
    const identifier = `signup-otp:${email}`
    const existing = await prisma.verification.findFirst({
      where: {
        identifier,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    })

    if (existing && Date.now() - existing.createdAt.getTime() < 20_000) {
      const waitSeconds = Math.ceil((20_000 - (Date.now() - existing.createdAt.getTime())) / 1000)
      return NextResponse.json(
        {
          success: false,
          error: isVi
            ? `Vui lòng đợi ${waitSeconds} giây trước khi yêu cầu mã mới.`
            : `Please wait ${waitSeconds} seconds before requesting a new code.`,
          retryAfter: waitSeconds,
        },
        { status: 429 },
      )
    }

    // Resolve active multi-provider email transport (Resend / Brevo / SMTP) before mutating DB
    const direct = resolveDirectEmailTransport(process.env)
    if (!direct && process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        {
          success: false,
          code: 'EMAIL_DELIVERY_UNAVAILABLE',
          error: isVi
            ? 'Dịch vụ gửi email xác thực chưa được cấu hình trên máy chủ.'
            : 'Verification email delivery service is not configured on this server.',
        },
        { status: 503 },
      )
    }

    // Generate cryptographically random 5-digit verification code
    const code = randomInt(10000, 100000).toString()
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000) // 10 minutes

    // Delete existing OTPs for this email and create new
    await prisma.verification.deleteMany({ where: { identifier } })
    await prisma.verification.create({
      data: {
        identifier,
        value: code,
        expiresAt,
      },
    })

    const rendered = renderStuvinEmail({
      templateKey: 'verify_email_otp',
      locale,
      variables: { code },
    })

    if (direct) {
      const outcome = await direct.transport.send(
        {
          from: direct.sender,
          to: email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        },
        `email/signup-otp-${randomUUID()}`,
        { protocolVersion: 1, deliveryKey: null },
      )

      if (outcome.state !== 'SENT') {
        console.error('[send-verification-code] Provider delivery failed:', {
          provider: direct.provider,
          state: outcome.state,
          errorCode: outcome.errorCode,
        })
        if (process.env.NODE_ENV === 'production') {
          await prisma.verification.deleteMany({ where: { identifier } }).catch(() => {})
          return NextResponse.json(
            {
              success: false,
              code: 'EMAIL_DELIVERY_FAILED',
              error: isVi
                ? 'Không thể gửi email mã xác thực lúc này. Vui lòng thử lại sau.'
                : 'Unable to deliver verification email right now. Please try again shortly.',
            },
            { status: 503 },
          )
        }
      }
    }

    if (process.env.NODE_ENV !== 'production') {
      console.log(`[STUVIN SignUp OTP - DEV ONLY] Email: ${email} | Code: ${code}`)
    }

    return NextResponse.json({
      success: true,
      provider: direct?.provider ?? 'DEV_CONSOLE',
      message: isVi
        ? 'Mã xác thực đã được gửi tới email của bạn.'
        : 'Verification code sent to your email.',
    })
  } catch (error) {
    console.error('[send-verification-code] Internal error:', error)
    return NextResponse.json(
      { success: false, error: 'Không thể gửi mã xác thực. Vui lòng thử lại.' },
      { status: 500 },
    )
  }
}
