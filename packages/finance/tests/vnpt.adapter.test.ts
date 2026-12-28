import dns from 'node:dns/promises'
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  VnptEinvoiceAdapter,
  EInvoiceUnavailableError,
} from '../src/einvoice/vnpt.adapter.ts'
import type { CreateEInvoiceInput } from '../src/einvoice/einvoice.types.ts'

const sampleInput: CreateEInvoiceInput = {
  invoiceId: 'inv-001',
  organizationId: 'org-001',
  paymentMethod: 'CK',
  currency: 'VND',
  seller: {
    taxCode: '0101234567',
    legalName: 'STUVIN Yoga Studio',
    address: '123 Le Loi, HCMC',
  },
  buyer: {
    fullName: 'Nguyen Van A',
    email: 'a@example.com',
    address: 'HCMC',
  },
  items: [
    {
      lineNumber: 1,
      itemCode: 'MEM-10',
      itemName: '10 Class Pack',
      unit: 'Goi',
      quantity: 1,
      unitPrice: 2_000_000,
      totalBeforeVat: 2_000_000,
      vatRate: '8%',
      vatAmount: 160_000,
      totalAmount: 2_160_000,
    },
  ],
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('VnptEinvoiceAdapter (Production Fail-Closed)', () => {
  it('fails closed with EInvoiceUnavailableError when credentials are missing (zero sandbox simulation)', async () => {
    const adapter = new VnptEinvoiceAdapter({
      apiUrl: '',
      account: '',
      accountPassword: '',
      pattern: '1/001',
      serial: 'C26TVA',
    })

    expect(adapter.getCapabilityStatus()).toBe('NOT_CONFIGURED')
    await expect(adapter.issueInvoice(sampleInput)).rejects.toBeInstanceOf(
      EInvoiceUnavailableError,
    )
  })

  it('calls VNPT PublishService SOAP endpoint when configured and parses OK response', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '203.113.131.1', family: 4 }] as never)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        `<soap:Envelope><soap:Body><ImportAndPublishInvResponse><ImportAndPublishInvResult>OK:1/001;C26TVA-STUVIN-inv-001_0000123</ImportAndPublishInvResult></ImportAndPublishInvResponse></soap:Body></soap:Envelope>`,
    })
    vi.stubGlobal('fetch', fetchMock)

    const adapter = new VnptEinvoiceAdapter({
      apiUrl: 'https://demo-admin.vnpt-invoice.com.vn/PublishService.asmx',
      account: 'vnpt_acct',
      accountPassword: 'secret',
      pattern: '1/001',
      serial: 'C26TVA',
    })

    expect(adapter.getCapabilityStatus()).toBe('PRODUCTION')
    const issued = await adapter.issueInvoice(sampleInput)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(issued.invoiceNumber).toBe('0000123')
    expect(issued.pattern).toBe('1/001')
    expect(issued.serial).toBe('C26TVA')
  })
})
