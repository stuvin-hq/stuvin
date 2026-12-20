'use client'

import React, { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import {
  CheckCircle,
  Clock,
  EnvelopeSimple,
  ArrowSquareOut,
  Printer,
  X,
  Sparkle,
  User,
} from '@phosphor-icons/react'
import { formatMoney } from '@/lib/money'
import type { PosCheckoutResult } from '@stuvin/pos'

interface ReceiptModalProps {
  isOpen: boolean
  receiptData: PosCheckoutResult | null
  customerName?: string | undefined
  paymentMethodLabel?: string | undefined
  onClose: () => void
  onNewOrder: () => void
}

interface PosVietQrResponse {
  invoiceId: string
  amount: number
  currency: string
  paymentCode: string
  paymentMethod: string | null
  dueAt: string | null
  invoiceStatus: string
  orderStatus: string
  qrUrl: string | null
  bankCode: string | null
  bankAccount: string | null
  accountName: string | null
  issuedGiftCards: Array<{ giftCardId: string; code: string; initialBalance: number }>
}

interface PosVnPayResponse {
  invoiceId: string
  orderId: string
  orderNumber: string
  amount: number
  currency: string
  paymentCode: string
  dueAt: string | null
  invoiceStatus: string
  orderStatus: string
  paymentUrl: string | null
  configured: boolean
  issuedGiftCards: Array<{ giftCardId: string; code: string; initialBalance: number }>
}

interface SnapshotItem {
  itemId?: string
  itemName: string
  sku?: string | null
  quantity: number
  unitPrice: number
  taxAmount?: number
  totalAmount: number
}

export function ReceiptModal({
  isOpen,
  receiptData,
  customerName,
  paymentMethodLabel,
  onClose,
  onNewOrder,
}: ReceiptModalProps) {
  const locale = useLocale()
  const isEn = locale === 'en'
  const [paymentState, setPaymentState] = useState<PosVietQrResponse | null>(null)
  const [vnpayState, setVnpayState] = useState<PosVnPayResponse | null>(null)
  const [paymentStateError, setPaymentStateError] = useState(false)
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm')
  const [emailInput, setEmailInput] = useState('')
  const [sendingEmail, setSendingEmail] = useState(false)
  const [emailNotice, setEmailNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const invoice = receiptData?.invoice as { id?: unknown; dueAt?: string | null; paymentCode?: string } | null | undefined
  const invoiceId = typeof invoice?.id === 'string' ? invoice.id : null
  const checkoutCompleted = receiptData?.status === 'COMPLETED'
  const order = receiptData?.order as {
    id?: string
    receiptSnapshot?: unknown
    lines?: Array<{
      id: string
      itemName: string
      sku?: string | null
      quantity: number
      unitPrice: number | string
      taxAmount?: number | string
      totalAmount: number | string
    }>
    subtotalAmount?: number | string
    discountAmount?: number | string
    taxAmount?: number | string
  } | null | undefined

  const receiptSnapshot =
    order?.receiptSnapshot && typeof order.receiptSnapshot === 'object' && !Array.isArray(order.receiptSnapshot)
      ? (order.receiptSnapshot as Record<string, unknown>)
      : {}

  const snapshotMethod =
    typeof receiptSnapshot.paymentMethod === 'string' ? receiptSnapshot.paymentMethod : paymentMethodLabel ?? null
  const isVnPay = snapshotMethod === 'VNPAY'

  useEffect(() => {
    if (!isOpen || checkoutCompleted || !invoiceId) return
    let active = true
    const refresh = async () => {
      try {
        if (isVnPay) {
          const response = await fetch(`/api/pos/vnpay?invoiceId=${encodeURIComponent(invoiceId)}`, { cache: 'no-store' })
          if (!response.ok) throw new Error('Could not load VNPay details')
          const details = (await response.json()) as PosVnPayResponse
          if (active) {
            setVnpayState(details)
            setPaymentStateError(false)
          }
        } else {
          const response = await fetch(`/api/pos/vietqr?invoiceId=${encodeURIComponent(invoiceId)}`, { cache: 'no-store' })
          if (!response.ok) throw new Error('Could not load POS payment details')
          const details = (await response.json()) as PosVietQrResponse
          if (active) {
            setPaymentState(details)
            setPaymentStateError(false)
          }
        }
      } catch {
        if (active) setPaymentStateError(true)
      }
    }
    setPaymentState(null)
    setVnpayState(null)
    setPaymentStateError(false)
    void refresh()
    const timer = window.setInterval(() => {
      void refresh()
    }, 6000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [checkoutCompleted, invoiceId, isOpen, isVnPay])

  useEffect(() => {
    if (isOpen) {
      setEmailNotice(null)
      setEmailInput('')
    }
  }, [isOpen, receiptData?.orderNumber])

  if (!isOpen || !receiptData) return null

  const activeOrderStatus = isVnPay ? vnpayState?.orderStatus : paymentState?.orderStatus
  const activeInvoiceStatus = isVnPay ? vnpayState?.invoiceStatus : paymentState?.invoiceStatus
  const isCompleted = checkoutCompleted || activeOrderStatus === 'COMPLETED'
  const isCancelled = activeInvoiceStatus === 'CANCELLED' || activeOrderStatus === 'VOIDED'
  const isPayLater =
    paymentState?.paymentMethod === 'PAY_LATER' ||
    receiptSnapshot.paymentMethod === 'PAY_LATER' ||
    paymentMethodLabel === 'PAY_LATER'
  const paymentReceived = activeInvoiceStatus === 'PAID'
  const dueAt = (isVnPay ? vnpayState?.dueAt : paymentState?.dueAt) || invoice?.dueAt
  const isPastDue = dueAt ? new Date(dueAt).getTime() <= Date.now() : false
  const recordedAmountPaid = paymentReceived
    ? (isVnPay ? vnpayState?.amount : paymentState?.amount) ?? receiptData.finalTotal
    : receiptData.amountPaid
  const issuedGiftCards =
    (isVnPay ? vnpayState?.issuedGiftCards : paymentState?.issuedGiftCards)?.length
      ? (isVnPay ? vnpayState!.issuedGiftCards : paymentState!.issuedGiftCards)
      : receiptData.issuedGiftCards ?? []

  // Frozen customer name from receiptSnapshot fallback so reprinting never loses customer name
  const snapshotCustomer =
    receiptSnapshot.customer && typeof receiptSnapshot.customer === 'object'
      ? (receiptSnapshot.customer as { fullName?: string | null })
      : null
  const displayCustomerName =
    snapshotCustomer?.fullName || customerName || (isEn ? 'Walk-in Guest' : 'Khách vãng lai')

  // Extract itemized lines & totals from snapshot or order.lines
  const snapshotItems: SnapshotItem[] = Array.isArray(receiptSnapshot.items)
    ? (receiptSnapshot.items as SnapshotItem[])
    : (order?.lines ?? []).map((l) => ({
        itemId: l.id,
        itemName: l.itemName,
        sku: l.sku ?? null,
        quantity: l.quantity,
        unitPrice: Number(l.unitPrice),
        taxAmount: Number(l.taxAmount ?? 0),
        totalAmount: Number(l.totalAmount),
      }))

  const snapshotTotals =
    receiptSnapshot.totals && typeof receiptSnapshot.totals === 'object'
      ? (receiptSnapshot.totals as {
          subTotal?: number
          discountAmount?: number
          taxAmount?: number
          finalTotal?: number
        })
      : {}
  const subTotal =
    typeof snapshotTotals.subTotal === 'number'
      ? snapshotTotals.subTotal
      : Number(order?.subtotalAmount ?? receiptData.finalTotal)
  const discountAmount =
    typeof snapshotTotals.discountAmount === 'number'
      ? snapshotTotals.discountAmount
      : Number(order?.discountAmount ?? 0)
  const taxAmount =
    typeof snapshotTotals.taxAmount === 'number'
      ? snapshotTotals.taxAmount
      : Number(order?.taxAmount ?? receiptData.taxAmount ?? 0)

  const terminalReference =
    typeof receiptSnapshot.terminalReference === 'string' ? receiptSnapshot.terminalReference : null
  const terminalName =
    typeof receiptSnapshot.terminalName === 'string' ? receiptSnapshot.terminalName : null
  const cardLast4 = typeof receiptSnapshot.cardLast4 === 'string' ? receiptSnapshot.cardLast4 : null

  const handlePrint = () => {
    window.print()
  }

  const handleSendReceiptEmail = async () => {
    const orderId = order?.id
    if (!orderId || sendingEmail) return
    setSendingEmail(true)
    setEmailNotice(null)
    try {
      const res = await fetch(`/api/pos/orders/${encodeURIComponent(orderId)}/receipt-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(emailInput.trim() ? { email: emailInput.trim() } : {}),
      })
      const json = (await res.json()) as { success?: boolean; error?: string; data?: { recipient?: string } }
      if (!res.ok || !json.success) {
        setEmailNotice({
          ok: false,
          text:
            json.error === 'NO_RECIPIENT_EMAIL'
              ? isEn
                ? 'Enter a customer email address to send receipt.'
                : 'Vui lòng nhập email khách hàng để gửi hóa đơn.'
              : json.error || (isEn ? 'Failed to send email receipt' : 'Không thể gửi email hóa đơn'),
        })
      } else {
        setEmailNotice({
          ok: true,
          text: isEn
            ? `Receipt sent to ${json.data?.recipient ?? 'customer'}`
            : `Đã gửi hóa đơn tới ${json.data?.recipient ?? 'khách hàng'}`,
        })
      }
    } catch {
      setEmailNotice({
        ok: false,
        text: isEn ? 'Network error sending receipt' : 'Lỗi mạng khi gửi hóa đơn',
      })
    } finally {
      setSendingEmail(false)
    }
  }

  const formatPaymentMethodLabel = (raw?: string | null) => {
    switch (raw) {
      case 'CASH':
        return isEn ? 'Cash' : 'Tiền mặt'
      case 'CARD':
      case 'CREDIT_CARD':
      case 'CARD_TERMINAL':
        return isEn ? 'Card Terminal (EDC/mPOS)' : 'Máy quẹt thẻ (EDC/mPOS)'
      case 'PAY_LATER':
        return isEn ? 'Pay later' : 'Trả sau'
      case 'OTHER':
      case 'VIETQR':
      case 'SEPAY':
        return 'VietQR (SePay)'
      case 'VNPAY':
        return 'VNPay'
      case 'SPLIT':
        return isEn ? 'Split payment' : 'Thanh toán hỗn hợp'
      case 'GIFT_CARD':
        return isEn ? 'Gift card' : 'Thẻ quà tặng'
      default:
        return raw || (isEn ? 'Cash' : 'Tiền mặt')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="stuvin-thermal-receipt w-full max-w-lg bg-card border border-border rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 text-card-foreground flex flex-col max-h-[90vh]"
        role="dialog"
      >
        {/* Header */}
        <div className={`p-6 text-center border-b border-border relative ${isCompleted ? 'bg-[var(--state-success-bg)]' : 'bg-[var(--state-warning-bg)]'}`}>
          <button
            type="button"
            onClick={onClose}
            className="stuvin-no-print absolute top-4 right-4 p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>

          <div className={`w-14 h-14 rounded-2xl text-white flex items-center justify-center mx-auto mb-3 shadow-lg ${isCompleted ? 'bg-emerald-500 shadow-emerald-500/20' : 'bg-amber-500 shadow-amber-500/20'}`}>
            {isCompleted ? <CheckCircle size={32} weight="fill" /> : <Clock size={32} weight="fill" />}
          </div>

          <h3 className="text-xl font-bold text-foreground">
            {isCancelled
              ? (isEn ? 'Order cancelled' : 'Đơn hàng đã hủy')
              : isCompleted
                ? (isEn ? 'Payment successful' : 'Thanh toán thành công')
                : paymentReceived
                  ? (isEn ? 'Payment received, completing order' : 'Đã nhận tiền, đang hoàn tất đơn')
                  : (isEn ? 'Awaiting payment' : 'Đang chờ thanh toán')}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isEn ? 'Order Number:' : 'Mã đơn hàng:'} <span className="font-semibold text-foreground">{receiptData.orderNumber}</span>
          </p>
        </div>

        {/* Receipt Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Customer & Payment Meta */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-muted/40 text-xs">
            <div>
              <span className="text-muted-foreground block mb-0.5">{isEn ? 'Customer' : 'Khách hàng'}</span>
              <span className="font-semibold text-foreground flex items-center gap-1">
                <User size={14} className="text-[var(--brand-text)]" />
                {displayCustomerName}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block mb-0.5">{isEn ? 'Payment Method' : 'Phương thức'}</span>
              <span className="font-semibold text-foreground">
                {formatPaymentMethodLabel(snapshotMethod)}
              </span>
              {terminalReference && (
                <span className="block text-[11px] text-muted-foreground font-mono mt-0.5">
                  Ref: {terminalReference}{cardLast4 ? ` • ****${cardLast4}` : ''}{terminalName ? ` (${terminalName})` : ''}
                </span>
              )}
            </div>
          </div>

          {/* Itemized Lines */}
          {snapshotItems.length > 0 && (
            <div className="rounded-2xl border border-border overflow-hidden">
              <div className="px-3.5 py-2 bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex justify-between">
                <span>{isEn ? 'Item' : 'Sản phẩm / Dịch vụ'}</span>
                <span>{isEn ? 'Amount' : 'Thành tiền'}</span>
              </div>
              <div className="divide-y divide-border/70">
                {snapshotItems.map((item, idx) => (
                  <div key={`${item.itemId ?? idx}-${idx}`} className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{item.itemName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.quantity} × {formatMoney(item.unitPrice, 'VND')}
                        {item.sku ? ` · SKU: ${item.sku}` : ''}
                      </p>
                    </div>
                    <span className="font-semibold text-foreground whitespace-nowrap">
                      {formatMoney(item.totalAmount, 'VND')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pay Later Pending Info */}
          {!isCompleted && !isCancelled && isPayLater && (
            <div className="p-4 rounded-2xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] space-y-2 text-sm text-[var(--state-warning-text)]">
              <p>
                {isPastDue
                  ? (isEn ? 'The payment deadline has passed. Check the order status before delivering goods.' : 'Đã qua hạn thanh toán. Hãy kiểm tra trạng thái đơn trước khi giao hàng.')
                  : (isEn ? 'Payment is pending. Goods are held until the invoice due date.' : 'Đơn chưa thanh toán. Hàng được giữ đến hạn của hóa đơn.')}
              </p>
              {dueAt && <p className="font-semibold">{isEn ? 'Due:' : 'Hạn thanh toán:'} {new Date(dueAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}</p>}
            </div>
          )}

          {/* VNPay Pending Info */}
          {!isCompleted && !isCancelled && isVnPay && (
            <div className="p-4 rounded-2xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] text-[var(--state-warning-text)] space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span>{isEn ? 'VNPay Reference' : 'Mã giao dịch VNPay'}</span>
                <strong className="font-mono select-all">{vnpayState?.paymentCode || invoice?.paymentCode || '—'}</strong>
              </div>
              {vnpayState?.paymentUrl && (
                <a
                  href={vnpayState.paymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="stuvin-no-print flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-colors"
                >
                  <span>{isEn ? 'Open VNPay Payment Gateway' : 'Mở cổng thanh toán VNPay'}</span>
                  <ArrowSquareOut size={16} />
                </a>
              )}
              {paymentStateError && (
                <p className="text-xs">{isEn ? 'Could not refresh VNPay payment status.' : 'Không thể cập nhật trạng thái VNPay.'}</p>
              )}
              {dueAt && (
                <p className="text-xs">
                  {isEn ? 'Payment link expires:' : 'Link thanh toán hết hạn:'} {new Date(dueAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                </p>
              )}
            </div>
          )}

          {/* VietQR Pending Info */}
          {!isCompleted && !isCancelled && !isPayLater && !isVnPay && (
            <div className="p-4 rounded-2xl border border-[var(--state-warning-border)] bg-[var(--state-warning-bg)] text-[var(--state-warning-text)] space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span>{isEn ? 'Transfer content' : 'Nội dung chuyển khoản'}</span>
                <strong className="font-mono select-all">{paymentState?.paymentCode || invoice?.paymentCode || '—'}</strong>
              </div>
              {paymentState?.invoiceStatus === 'PENDING' && paymentState.qrUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={paymentState.qrUrl} alt={isEn ? 'Bank transfer QR code for this invoice' : 'Mã QR chuyển khoản của hóa đơn này'} className="w-52 h-auto mx-auto rounded-lg bg-white p-1" />
              )}
              {paymentState?.invoiceStatus === 'PENDING' && !isPastDue && paymentState.bankAccount && (
                <div className="text-xs text-[var(--state-warning-text)]">
                  <p>{paymentState.bankCode} · <strong className="select-all">{paymentState.bankAccount}</strong></p>
                  {paymentState.accountName && <p>{paymentState.accountName}</p>}
                </div>
              )}
              {paymentState?.invoiceStatus === 'PENDING' && !paymentState.qrUrl && !isPastDue && (
                <p className="text-[var(--state-warning-text)]">
                  {isEn ? 'No bank account is configured for VietQR. Configure one before asking the customer to transfer.' : 'Chưa cấu hình tài khoản ngân hàng cho VietQR. Hãy cấu hình trước khi yêu cầu khách chuyển khoản.'}
                </p>
              )}
              {paymentStateError && (
                <p className="text-[var(--state-warning-text)]">
                  {isEn ? 'Could not refresh payment status. Check the invoice before delivering the order.' : 'Không cập nhật được trạng thái thanh toán. Hãy kiểm tra hóa đơn trước khi giao hàng.'}
                </p>
              )}
              {isPastDue && <p className="text-[var(--state-warning-text)]">{isEn ? 'The transfer deadline has passed. Check the order status before accepting payment.' : 'Đã qua hạn chuyển khoản. Hãy kiểm tra trạng thái đơn trước khi nhận tiền.'}</p>}
              {dueAt && <p className="text-xs text-[var(--state-warning-text)]">{isEn ? 'Bank transfer and stock hold expire:' : 'Hạn chuyển khoản và giữ hàng:'} {new Date(dueAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}</p>}
            </div>
          )}

          {isCancelled && (
            <p className="p-4 rounded-2xl border border-[var(--state-danger-border)] bg-[var(--state-danger-bg)] text-sm text-[var(--state-danger-text)]">
              {isEn ? 'This invoice can no longer be paid. Create a new order if needed.' : 'Hóa đơn này không còn hiệu lực thanh toán. Hãy tạo đơn mới nếu cần.'}
            </p>
          )}

          {/* Provisioned Entitlements & Issued Gift Cards */}
          {isCompleted && issuedGiftCards.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-purple-500/15 border border-purple-500/30 text-xs space-y-1.5">
              <p className="font-bold text-purple-700 dark:text-purple-300">{isEn ? 'Issued gift cards' : 'Thẻ quà tặng đã phát hành'}</p>
              {issuedGiftCards.map((card) => (
                <p key={card.giftCardId} className="font-mono select-all text-purple-700 dark:text-purple-300">
                  {card.code} · {formatMoney(card.initialBalance, 'VND')}
                </p>
              ))}
            </div>
          )}
          {receiptData.provisionedEntitlements && receiptData.provisionedEntitlements.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-purple-500/15 border border-purple-500/30 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-purple-700 dark:text-purple-300">
                <Sparkle size={15} weight="fill" />
                <span>{isEn ? `Activated ${receiptData.provisionedEntitlements.length} membership packages:` : `Đã kích hoạt ${receiptData.provisionedEntitlements.length} gói tập:`}</span>
              </div>
              <ul className="text-xs text-purple-700 dark:text-purple-300 pl-5 list-disc space-y-0.5">
                {receiptData.provisionedEntitlements.map((ent, i) => (
                  <li key={i}>
                    {isEn ? `Service Package (${ent.initialCredits ?? 'Unlimited'} sessions)` : `Gói dịch vụ (${ent.initialCredits ?? 'Không giới hạn'} buổi)`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Payment Summary Box */}
          <div className="p-4 rounded-2xl border border-border bg-background space-y-1.5 text-sm">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{isEn ? 'Subtotal' : 'Tạm tính'}</span>
              <span>{formatMoney(subTotal, 'VND')}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400">
                <span>{isEn ? 'Discount' : 'Giảm giá'}</span>
                <span>-{formatMoney(discountAmount, 'VND')}</span>
              </div>
            )}
            {taxAmount > 0 && (
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{isEn ? 'Tax (VAT)' : 'Thuế VAT'}</span>
                <span>{formatMoney(taxAmount, 'VND')}</span>
              </div>
            )}
            <div className="pt-2 border-t border-border flex justify-between font-bold text-foreground text-base">
              <span>{isCompleted ? (isEn ? 'Total paid' : 'Tổng đã thanh toán') : paymentReceived ? (isEn ? 'Order total' : 'Tổng giá trị đơn') : (isEn ? 'Amount due' : 'Số tiền cần thanh toán')}</span>
              <span className="text-purple-700 dark:text-purple-300">
                {formatMoney(receiptData.finalTotal, 'VND')}
              </span>
            </div>

            <div className="flex justify-between text-xs text-muted-foreground pt-1">
              <span>{isEn ? 'Amount Tendered' : 'Khách đã trả'}</span>
              <span className="font-medium text-foreground">{formatMoney(recordedAmountPaid, 'VND')}</span>
            </div>

            {receiptData.changeDue > 0 && (
              <div className="flex justify-between text-xs font-semibold text-[var(--state-warning-text)]">
                <span>{isEn ? 'Change Returned' : 'Tiền thừa trả khách'}</span>
                <span>{formatMoney(receiptData.changeDue, 'VND')}</span>
              </div>
            )}
          </div>

          {/* Email Receipt Box */}
          {order?.id && (
            <div className="stuvin-no-print p-3 rounded-2xl border border-border bg-muted/20 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder={isEn ? 'Optional override email (defaults to customer email)' : 'Email nhận hóa đơn (để trống = email khách)'}
                  className="flex-1 text-xs px-3 py-2 rounded-xl border border-input bg-background"
                />
                <button
                  type="button"
                  onClick={() => void handleSendReceiptEmail()}
                  disabled={sendingEmail}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-input bg-background hover:bg-muted text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <EnvelopeSimple size={15} />
                  <span>{sendingEmail ? (isEn ? 'Sending...' : 'Đang gửi...') : (isEn ? 'Email Receipt' : 'Gửi Email')}</span>
                </button>
              </div>
              {emailNotice && (
                <p className={`text-xs ${emailNotice.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                  {emailNotice.text}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <style>{`@media print { body * { visibility: hidden; } .stuvin-thermal-receipt, .stuvin-thermal-receipt * { visibility: visible; } .stuvin-thermal-receipt { position: fixed; left: 0; top: 0; width: ${paperWidth}; max-width: ${paperWidth}; padding: 4mm; box-shadow: none !important; border: none !important; font-size: ${paperWidth === '58mm' ? '10px' : '12px'}; } .stuvin-no-print { display: none !important; } }`}</style>
        <div className="stuvin-no-print p-4 px-6 border-t border-border bg-muted/20 flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center rounded-xl border border-input overflow-hidden text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPaperWidth('80mm')}
              className={`px-2.5 py-2 cursor-pointer ${paperWidth === '80mm' ? 'bg-violet-600 text-white' : 'bg-background text-muted-foreground'}`}
            >
              80mm
            </button>
            <button
              type="button"
              onClick={() => setPaperWidth('58mm')}
              className={`px-2.5 py-2 cursor-pointer ${paperWidth === '58mm' ? 'bg-violet-600 text-white' : 'bg-background text-muted-foreground'}`}
            >
              58mm
            </button>
          </div>
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border border-input hover:bg-muted text-foreground transition-colors cursor-pointer"
          >
            <Printer size={16} />
            <span>{isCompleted ? (isEn ? `Print (${paperWidth})` : `In bill (${paperWidth})`) : (isEn ? 'Print order' : 'In phiếu đơn hàng')}</span>
          </button>
          <button
            type="button"
            onClick={onNewOrder}
            className="px-4 py-2.5 text-sm font-semibold rounded-xl bg-violet-600 hover:bg-violet-700 text-white transition-colors cursor-pointer"
          >
            {isEn ? 'New order' : 'Đơn hàng mới'}
          </button>
        </div>
      </div>
    </div>
  )
}
