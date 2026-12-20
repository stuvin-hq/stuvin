/**
 * GET /api/v1/openapi.json — Canonical OpenAPI 3.1 Specification for STUVIN API v1
 */
export async function GET(): Promise<Response> {
  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'STUVIN Public Studio API',
      version: '1.0.0',
      description:
        'Production REST API for STUVIN Studios. Authenticate using `Authorization: Bearer stv_live_...` generated in Settings → Developer.',
    },
    servers: [{ url: '/api/v1', description: 'Current Studio Tenant Origin' }],
    components: {
      securitySchemes: {
        StudioApiKey: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'stv_live_*',
        },
      },
    },
    security: [{ StudioApiKey: [] }],
    paths: {
      '/studio': {
        get: {
          summary: 'Get Studio profile & locations',
          tags: ['Studio'],
          responses: { '200': { description: 'Studio metadata and active locations' } },
        },
      },
      '/classes': {
        get: {
          summary: 'List active classes & upcoming sessions',
          tags: ['Scheduling'],
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 50, maximum: 100 } },
          ],
          responses: { '200': { description: 'Paginated classes and upcoming sessions' } },
        },
      },
      '/customers': {
        get: {
          summary: 'List studio customers (scope: customers:read)',
          tags: ['Members & CRM'],
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 50, maximum: 100 } },
            { name: 'search', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'List of CustomerProfile records' } },
        },
        post: {
          summary: 'Create a studio customer (scope: customers:write)',
          tags: ['Members & CRM'],
          responses: { '201': { description: 'Created CustomerProfile' } },
        },
      },
      '/bookings': {
        get: {
          summary: 'List class enrollments & bookings (scope: bookings:read)',
          tags: ['Scheduling'],
          responses: { '200': { description: 'List of Enrollment records' } },
        },
      },
      '/invoices': {
        get: {
          summary: 'List studio invoices & payment statuses (scope: invoices:read)',
          tags: ['Payments & Billing'],
          responses: { '200': { description: 'List of Invoice records' } },
        },
      },
    },
  }

  return Response.json(spec, {
    headers: { 'Cache-Control': 'public, max-age=300' },
  })
}
