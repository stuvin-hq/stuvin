/**
 * vnpt.adapter.ts — VNPT Electronic Invoice (Hóa đơn điện tử VNPT — NĐ 123 / TT 78)
 *
 * Production SOAP/REST client for VNPT-Invoice Web Service API:
 * 1. Formats Decree 123 / Circular 78 XML invoice payload
 * 2. Invokes live VNPT PublishService (`ImportAndPublishInv`) over HTTPS when configured
 * 3. Never fabricates fake/draft issued invoice numbers when credentials are missing
 */

import dns from 'node:dns/promises'
import net from 'node:net'
import type {
  CreateEInvoiceInput,
  IssuedEInvoiceResult,
} from './einvoice.types.ts'

export interface VnptConfig {
  apiUrl: string // e.g. https://demo-admin.vnpt-invoice.com.vn/PublishService.asmx
  account: string // Service account (acpass/username)
  accountPassword: string
  username?: string // Publish API username (defaults to account)
  password?: string // Publish API password (defaults to accountPassword)
  pattern: string // e.g. "1/001"
  serial: string // e.g. "C26TVA"
}

export type EInvoiceCapabilityStatus = 'NOT_CONFIGURED' | 'PRODUCTION'

export class EInvoiceUnavailableError extends Error {
  readonly code = 'EINVOICE_NOT_CONFIGURED'

  constructor(
    message = 'Chưa cấu hình tài khoản Hóa đơn điện tử VNPT (API URL, Tài khoản, Mật khẩu, Mẫu số, Ký hiệu). Vui lòng thiết lập tại Cài đặt → Thanh toán.',
  ) {
    super(message)
    this.name = 'EInvoiceUnavailableError'
  }
}

export class EInvoiceProviderError extends Error {
  readonly code = 'EINVOICE_PROVIDER_ERROR'

  constructor(message: string) {
    super(message)
    this.name = 'EInvoiceProviderError'
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Safely escapes CDATA payloads by splitting any embedded `]]>` sequence.
 */
function escapeCdata(value: string): string {
  return value.replace(/\]\]>/g, ']]]]><![CDATA[>')
}

function isBlockedInternalIp(rawIp: string): boolean {
  let clean = rawIp.trim().toLowerCase()
  if (clean.startsWith('[') && clean.endsWith(']')) clean = clean.slice(1, -1)
  if (clean.startsWith('::ffff:')) clean = clean.slice(7)
  if (net.isIPv4(clean)) {
    const [a = 0, b = 0] = clean.split('.').map(Number)
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    )
  }
  if (net.isIPv6(clean)) {
    return (
      clean === '::' ||
      clean === '::1' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb') ||
      clean.startsWith('ff')
    )
  }
  return true
}

async function assertSafeVnptEndpoint(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl)
  if (parsed.protocol !== 'https:') {
    throw new EInvoiceProviderError('VNPT API URL bắt buộc sử dụng HTTPS.')
  }
  if (parsed.username || parsed.password) {
    throw new EInvoiceProviderError('VNPT API URL không được chứa thông tin đăng nhập trực tiếp.')
  }
  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '')
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'host.docker.internal'
  ) {
    throw new EInvoiceProviderError('VNPT API URL không hợp lệ (host nội bộ bị chặn).')
  }
  if (net.isIP(host)) {
    if (isBlockedInternalIp(host)) {
      throw new EInvoiceProviderError('VNPT API URL không hợp lệ (địa chỉ IP nội bộ bị chặn).')
    }
    return parsed
  }
  const records = await dns.lookup(host, { all: true, verbatim: true })
  if (records.length === 0 || records.some((r) => isBlockedInternalIp(r.address))) {
    throw new EInvoiceProviderError('VNPT API URL phân giải tới địa chỉ nội bộ không hợp lệ.')
  }
  return parsed
}

export class VnptEinvoiceAdapter {
  constructor(private readonly config: VnptConfig) {}

  getCapabilityStatus(): EInvoiceCapabilityStatus {
    const hasUrl = Boolean(this.config.apiUrl?.trim().startsWith('https://'))
    const hasCreds = Boolean(this.config.account?.trim() && this.config.accountPassword?.trim())
    const hasSeries = Boolean(this.config.pattern?.trim() && this.config.serial?.trim())
    return hasUrl && hasCreds && hasSeries ? 'PRODUCTION' : 'NOT_CONFIGURED'
  }

  /**
   * Formats input to VNPT-standard XML payload for electronic invoice issuing.
   */
  formatVnptPayload(input: CreateEInvoiceInput, fkey: string): string {
    const { seller, buyer, items, paymentMethod, currency = 'VND' } = input

    const totalBeforeVat = items.reduce((acc, it) => acc + it.totalBeforeVat, 0)
    const totalVat = items.reduce((acc, it) => acc + it.vatAmount, 0)
    const totalPayment = items.reduce((acc, it) => acc + it.totalAmount, 0)

    const itemsXml = items
      .map(
        (it) => `
        <Product>
          <Code>${escapeXml(it.itemCode || `ITM-${it.lineNumber}`)}</Code>
          <ProdName><![CDATA[${escapeCdata(it.itemName)}]]></ProdName>
          <ProdUnit>${escapeXml(it.unit)}</ProdUnit>
          <ProdQuantity>${it.quantity}</ProdQuantity>
          <ProdPrice>${it.unitPrice}</ProdPrice>
          <Amount>${it.totalBeforeVat}</Amount>
          <VATRate>${escapeXml(it.vatRate.replace('%', ''))}</VATRate>
          <VATAmount>${it.vatAmount}</VATAmount>
          <Total>${it.totalAmount}</Total>
        </Product>`,
      )
      .join('')

    return `<?xml version="1.0" encoding="utf-8"?>
<Invoices>
  <Inv>
    <key>${escapeXml(fkey)}</key>
    <Invoice>
      <CusCode>${escapeXml(buyer.taxCode || `CUST-${buyer.email}`)}</CusCode>
      <CusName><![CDATA[${escapeCdata(buyer.legalName || buyer.fullName)}]]></CusName>
      <CusAddress><![CDATA[${escapeCdata(buyer.address || '')}]]></CusAddress>
      <CusPhone>${escapeXml(buyer.phone || '')}</CusPhone>
      <CusTaxCode>${escapeXml(buyer.taxCode || '')}</CusTaxCode>
      <CusEmail>${escapeXml(buyer.email)}</CusEmail>
      <PaymentMethod>${escapeXml(paymentMethod)}</PaymentMethod>
      <CurrencyUnit>${escapeXml(currency)}</CurrencyUnit>
      <ExchangeRate>1.0</ExchangeRate>
      <Total>${totalBeforeVat}</Total>
      <VATAmount>${totalVat}</VATAmount>
      <Amount>${totalPayment}</Amount>
      <AmountInWords><![CDATA[${escapeCdata(convertVndToWords(totalPayment))}]]></AmountInWords>
      <SellerTaxCode>${escapeXml(seller.taxCode)}</SellerTaxCode>
      <Products>${itemsXml}
      </Products>
    </Invoice>
  </Inv>
</Invoices>`
  }

  /**
   * Issues an official electronic invoice via VNPT SOAP `ImportAndPublishInv`.
   */
  async issueInvoice(input: CreateEInvoiceInput): Promise<IssuedEInvoiceResult> {
    if (this.getCapabilityStatus() !== 'PRODUCTION') {
      throw new EInvoiceUnavailableError()
    }

    const endpoint = this.config.apiUrl.trim().replace(/\/+$/, '')
    const soapUrl = endpoint.endsWith('.asmx') ? endpoint : `${endpoint}/PublishService.asmx`
    await assertSafeVnptEndpoint(soapUrl)

    const fkey = `STUVIN_${input.organizationId.slice(0, 8)}_${input.invoiceId}`
    const invoiceXml = this.formatVnptPayload(input, fkey)
    // XML-escape invoiceXml inside <xmlInvData> instead of illegal nested <![CDATA[...]]>
    const soapEnvelope = `<?xml version="1.0" encoding="utf-8"?>
<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">
  <soap12:Body>
    <ImportAndPublishInv xmlns="http://tempuri.org/">
      <Account>${escapeXml(this.config.account)}</Account>
      <ACpass>${escapeXml(this.config.accountPassword)}</ACpass>
      <xmlInvData>${escapeXml(invoiceXml)}</xmlInvData>
      <username>${escapeXml(this.config.username || this.config.account)}</username>
      <password>${escapeXml(this.config.password || this.config.accountPassword)}</password>
      <pattern>${escapeXml(this.config.pattern)}</pattern>
      <serial>${escapeXml(this.config.serial)}</serial>
      <convert>0</convert>
    </ImportAndPublishInv>
  </soap12:Body>
</soap12:Envelope>`

    const res = await fetch(soapUrl, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/soap+xml; charset=utf-8',
      },
      body: soapEnvelope,
      signal: AbortSignal.timeout(15_000),
    })

    const rawBody = await res.text()
    if (!res.ok) {
      throw new EInvoiceProviderError(`VNPT API trả về lỗi HTTP ${res.status}`)
    }

    const match = rawBody.match(/<ImportAndPublishInvResult>([\s\S]*?)<\/ImportAndPublishInvResult>/i)
    const resultToken = match?.[1]?.trim() ?? ''

    if (!resultToken || resultToken.startsWith('ERR:')) {
      throw new EInvoiceProviderError(
        `VNPT từ chối phát hành hóa đơn (${resultToken || 'EMPTY_RESPONSE'}).`,
      )
    }

    // VNPT success format: "OK:<pattern>;<serial>-<fkey>_<invoiceNo>"
    const invNoMatch = resultToken.match(/_(\d+)/)
    const invoiceNumber = invNoMatch?.[1] || resultToken.replace(/^OK:/i, '').slice(0, 32)
    const basePortal = new URL(soapUrl).origin

    return {
      fkey,
      invoiceNumber,
      pattern: this.config.pattern,
      serial: this.config.serial,
      issueDate: new Date(),
      status: 'ISSUED',
      pdfUrl: `${basePortal}/Portal/DownloadInvoice?fkey=${encodeURIComponent(fkey)}`,
      portalUrl: `${basePortal}/Portal/SearchByFkey?fkey=${encodeURIComponent(fkey)}`,
      signedXml: invoiceXml,
    }
  }
}

function convertVndToWords(amount: number): string {
  if (amount === 0) return 'Không đồng'
  return `${Math.round(amount).toLocaleString('vi-VN')} đồng chẵn`
}
