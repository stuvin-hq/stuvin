/**
 * apps/web/lib/calendar-ics.ts — RFC 5545 iCalendar (.ics) Invite Generator
 *
 * Generates standard .ics calendar attachments for class sessions and 1:1 appointments.
 */

function formatIcsUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
}

function escapeIcsText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

export interface CalendarInviteInput {
  uid: string
  summary: string
  description?: string
  location?: string
  url?: string
  startsAt: Date
  endsAt: Date
  organizerName: string
  organizerEmail?: string
}

export function generateIcsInvite(input: CalendarInviteInput): string {
  const now = formatIcsUtc(new Date())
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//STUVIN//Studio Scheduling//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(input.uid)}@stuvin.com`,
    `DTSTAMP:${now}`,
    `DTSTART:${formatIcsUtc(input.startsAt)}`,
    `DTEND:${formatIcsUtc(input.endsAt)}`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
    ...(input.description ? [`DESCRIPTION:${escapeIcsText(input.description)}`] : []),
    ...(input.location ? [`LOCATION:${escapeIcsText(input.location)}`] : []),
    ...(input.url ? [`URL:${input.url}`] : []),
    `ORGANIZER;CN=${escapeIcsText(input.organizerName)}:MAILTO:${input.organizerEmail || 'noreply@stuvin.com'}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.join('\r\n')}\r\n`
}
