import { SegmentsClient } from './segments-client'

export const metadata = {
  title: 'Audience Segments',
  description: 'Manage dynamic and filtered audience segments for marketing campaigns.',
}

export default function MarketingSegmentsPage() {
  return (
    <div className="flex-1 space-y-6 p-6">
      <SegmentsClient />
    </div>
  )
}
