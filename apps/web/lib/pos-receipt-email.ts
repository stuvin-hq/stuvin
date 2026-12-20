import { withTenantContext } from '@stuvin/db'
import { resolveDirectEmailTransport } from '@/lib/email-delivery-service'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`
}

export interface SendPosReceiptEmailResult {
  sent: boolean
  recipient?: string
  provider?: string
  reason?: string
}

export async function sendPosReceiptEmail(params: {
  organizationId: string
  orderId: string
  overrideEmail?: string
}): Promise<SendPosReceiptEmailResult> {
  const direct = resolveDirectEmailTransport()
  if (!direct) {
    return { sent: false, reason: 'EMAIL_PROVIDER_NOT_CONFIGURED' }
  }

  const data = await withTenantContext(params.organizationId, async (tx) => {
    const [order, org] = await Promise.all([
      tx.posOrder.findFirst({
        where: { id: params.orderId, organizationId: params.organizationId },
        include: {
          lines: true,
          payments: { orderBy: { receivedAt: 'asc' } },
          customer: { select: { fullName: true, email: true, phone: true } },
        },
      }),
      tx.organization.findUnique({
        where: { id: params.organizationId },
        select: { name: true },
      }),
    ])
    return { order, org }
  })

  if (!data.order) {
    return { sent: false, reason: 'ORDER_NOT_FOUND' }
  }

  const recipient = (params.overrideEmail ?? data.order.customer?.email ?? '').trim()
  if (!recipient || !recipient.includes('@')) {
    return { sent: false, reason: 'NO_RECIPIENT_EMAIL' }
  }

  const studioName = data.org?.name || 'STUVIN Studio'
  const customerName = data.order.customer?.fullName || 'Quý khách'
  const linesHtml = data.order.lines
    .map(
      (line) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #eef0f3;color:#111827;font-size:14px;">
          <div style="font-weight:600;">${escapeHtml(line.itemName)}</div>
          ${line.sku ? `<div style="font-size:12px;color:#6b7280;">SKU: ${escapeHtml(line.sku)}</div>` : ''}
        </td>
        <td style="padding:8px 8px;border-bottom:1px solid #eef0f3;text-align:center;color:#374151;font-size:14px;">${line.quantity}</td>
        <td style="padding:8px 0;border-bottom:1px solid #eef0f3;text-align:right;color:#111827;font-size:14px;font-weight:600;">${formatVnd(Number(line.totalAmount))}</td>
      </tr>`,
    )
    .join('')

  const paymentSummary =
    data.order.payments
      .filter((p) => p.status === 'COMPLETED' && Number(p.amount) > 0)
      .map((p) => `${p.provider}: ${formatVnd(Number(p.amount))}`)
      .join(' • ') || data.order.status

  const subTotal = Number(data.order.subtotalAmount)
  const discount = Number(data.order.discountAmount)
  const tax = Number(data.order.taxAmount)
  const total = Number(data.order.totalAmount)
  const paid = Number(data.order.paidAmount)

  const html = `
  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#f8fafc;color:#111827;">
    <div style="background:#ffffff;border-radius:12px;padding:28px;border:1px solid #e5e7eb;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111827;padding-bottom:16px;margin-bottom:20px;">
        <div>
          <div style="font-size:18px;font-weight:700;color:#111827;">${escapeHtml(studioName)}</div>
          <div style="font-size:12px;color:#6b7280;margin-top:2px;">Hóa đơn thanh toán POS • Powered by STUVIN</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:14px;font-weight:700;color:#111827;">#${escapeHtml(data.order.orderNumber)}</div>
          <div style="font-size:12px;color:#6b7280;">${new Date(data.order.completedAt ?? data.order.createdAt).toLocaleString('vi-VN')}</div>
        </div>
      </div>

      <p style="margin:0 0 16px;font-size:14px;color:#374151;">
        Xin chào <strong>${escapeHtml(customerName)}</strong>, cảm ơn bạn đã sử dụng dịch vụ tại <strong>${escapeHtml(studioName)}</strong>. Dưới đây là chi tiết hóa đơn giao dịch của bạn:
      </p>

      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
        <thead>
          <tr>
            <th style="text-align:left;font-size:12px;text-transform:uppercase;color:#6b7280;padding-bottom:8px;border-bottom:1px solid #d1d5db;">Sản phẩm / Gói tập</th>
            <th style="text-align:center;font-size:12px;text-transform:uppercase;color:#6b7280;padding-bottom:8px;border-bottom:1px solid #d1d5db;">SL</th>
            <th style="text-align:right;font-size:12px;text-transform:uppercase;color:#6b7280;padding-bottom:8px;border-bottom:1px solid #d1d5db;">Thành tiền</th>
          </tr>
        </thead>
        <tbody>${linesHtml}</tbody>
      </table>

      <div style="background:#f9fafb;border-radius:8px;padding:14px 16px;font-size:14px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px;color:#4b5563;">
          <span>Tạm tính</span><span>${formatVnd(subTotal)}</span>
        </div>
        ${discount > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;color:#059669;"><span>Giảm giá</span><span>-${formatVnd(discount)}</span></div>` : ''}
        ${tax > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:6px;color:#4b5563;"><span>Thuế VAT</span><span>${formatVnd(tax)}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid #e5e7eb;font-weight:700;font-size:16px;color:#111827;">
          <span>Tổng cộng</span><span>${formatVnd(total)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:13px;color:#4b5563;">
          <span>Đã thanh toán (${escapeHtml(paymentSummary)})</span><span>${formatVnd(paid)}</span>
        </div>
      </div>

      <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;text-align:center;">
        Hóa đơn điện tử phát hành bởi ${escapeHtml(studioName)} trên nền tảng STUVIN.
      </p>
    </div>
  </div>`

  const res = await direct.transport.send(
    {
      from: direct.sender,
      to: recipient,
      subject: `[${studioName}] Hóa đơn POS #${data.order.orderNumber} - STUVIN`,
      html,
    },
    `pos-receipt:${params.organizationId}:${data.order.id}:${recipient}:${Date.now()}`,
  )

  if (res.state !== 'SENT') {
    const errReason =
      'errorMessage' in res && typeof res.errorMessage === 'string'
        ? res.errorMessage
        : 'SEND_FAILED'
    return { sent: false, recipient, provider: direct.provider, reason: errReason }
  }

  return { sent: true, recipient, provider: direct.provider }
}
