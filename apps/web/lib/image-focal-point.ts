/**
 * Face-safe focal point mapping (`object-position`) for studio photography.
 * Prevents faces and heads from being cropped when images are displayed across
 * landscape cards (16:10, 21:11, 4:3 mosaic tiles) or portrait testimonial cards.
 */

const IMAGE_FOCAL_POINTS: Record<string, string> = {
  // Customer Stories founder portrait thumbnails (896x1200, faces in upper quarter)
  '/images/customer-stories/mad-movement-thumb.jpg': '50% 18%',
  '/images/customer-stories/ananda-sanctuary-thumb.jpg': '50% 22%',
  '/images/customer-stories/mova-dance-thumb.jpg': '50% 20%',
  '/images/customer-stories/rpm-beat-thumb.jpg': '50% 24%',

  // Bespoke STUVIN editorial blog photography (1376x768)
  '/images/blog/opening-new-studio.jpg': '50% 16%',
  '/images/blog/studio-analytics-dashboard.jpg': '58% 20%',
  '/images/blog/vietqr-checkin-reception.jpg': '50% 24%',
  '/images/blog/pricing-membership-strategy.jpg': '64% 20%',
  '/images/blog/crm-marketing-automation.jpg': '60% 20%',
  '/images/blog/dance-academy-class.jpg': '50% 22%',
  '/images/blog/vod-online-filming.jpg': '50% 28%',
  '/images/blog/multi-branch-franchise.jpg': '50% 50%',
  '/images/blog/sound-healing-wellness.jpg': '50% 55%',

  // Studio curtain widescreen photography (2880x1496)
  '/images/yoga-curtain-bg.jpg': '50% 18%',
  '/images/pilates-curtain-bg.jpg': '58% 18%',
  '/images/reformer-curtain-bg.jpg': '58% 22%',
  '/images/multi-location-curtain-bg.jpg': '76% 18%',
  '/images/barre-curtain-bg.jpg': '56% 20%',
  '/images/bootcamp-curtain-bg.jpg': '72% 22%',
  '/images/boxing-curtain-bg.jpg': '52% 18%',
  '/images/dance-curtain-bg.jpg': '74% 20%',
  '/images/fitness-curtain-bg.jpg': '68% 18%',
  '/images/indoor-cycling-curtain-bg.jpg': '60% 20%',
  '/images/pt-curtain-bg.jpg': '72% 18%',

  // Curated studio photography in /images/blog/ (1600x1000)
  '/images/blog/pilates-group-studio.jpg': '56% 22%',
  '/images/blog/pilates-mat-session.jpg': '50% 22%',
  '/images/blog/fitness-training-studio.jpg': '52% 24%',
  '/images/blog/pos-payment-counter.jpg': '42% 18%',
  '/images/blog/customer-onboarding-desk.jpg': '56% 20%',
  '/images/blog/strength-coach-session.jpg': '50% 22%',
  '/images/blog/yoga-group-practice.jpg': '55% 38%',
  '/images/blog/yoga-morning-sunlight.jpg': '55% 42%',
  '/images/blog/wellness-lounge-community.jpg': '60% 32%',
  '/images/blog/studio-team-meeting.jpg': '50% 25%',
  '/images/blog/meditation-mindfulness-class.jpg': '50% 42%',
  '/images/blog/group-cycling-workout.jpg': '62% 38%',
  '/images/blog/boutique-gym-interior.jpg': '50% 45%',
  '/images/blog/yoga-stretching-mat.jpg': '50% 35%',
  '/images/blog/instructor-coaching-yoga.jpg': '50% 35%',
}

/**
 * Returns a calibrated CSS `object-position` value for a given image path/URL.
 * Defaults to `'50% 25%'` (upper-center bias) so portraits and standing subjects
 * never lose the top of their head or face.
 */
export function getImageObjectPosition(
  src?: string | null,
  fallback: string = '50% 25%'
): string {
  if (!src) return fallback
  const normalized = src.split('?')[0]?.trim() || ''
  return IMAGE_FOCAL_POINTS[normalized] || fallback
}
