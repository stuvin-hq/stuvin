import type { Metadata } from 'next'
import { ReviewsClient } from './reviews-client'

export const metadata: Metadata = {
  title: 'Reviews Collector | Marketing & Growth',
  description: 'Automated Google Business Reviews collection for studio students reaching attendance milestones.',
}

export default function MarketingReviewsPage() {
  return <ReviewsClient />
}
