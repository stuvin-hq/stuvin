'use client'

import React, { useState, useEffect } from 'react'
import { useLocale } from 'next-intl'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Star,
  SpinnerGap,
  ArrowSquareOut,
  Eye,
  EyeSlash,
  ChatText,
} from '@phosphor-icons/react'
import { PageHeader } from '@/components/ui/shared'

interface ModeratedReviewItem {
  id: string
  rating: number
  comment: string | null
  isPublished: boolean
  studioReply: string | null
  repliedAt: string | null
  customerName: string
  className: string
  createdAt: string
}

export function ReviewsClient() {
  const locale = useLocale()
  const isEn = locale === 'en'
  const queryClient = useQueryClient()

  const [googlePlaceUrl, setGooglePlaceUrl] = useState('')
  const [minClassesForReview, setMinClassesForReview] = useState(3)
  const [autoRequestEnabled, setAutoRequestEnabled] = useState(true)
  const [showOnPublicPage, setShowOnPublicPage] = useState(true)
  const [channel, setChannel] = useState<'EMAIL' | 'IN_APP' | 'BOTH'>('BOTH')
  const [reviewSaved, setReviewSaved] = useState(false)
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})

  const { data: reviewsRes } = useQuery<{
    data: {
      googlePlaceUrl: string
      minClassesForReview: number
      autoRequestEnabled?: boolean
      showOnPublicPage?: boolean
      channel?: 'EMAIL' | 'IN_APP' | 'BOTH'
    }
  }>({
    queryKey: ['marketing-reviews-collector'],
    queryFn: async () => {
      const res = await fetch('/api/marketing/reviews-collector')
      if (!res.ok) return null
      return res.json()
    },
  })

  const { data: moderationRes, isLoading: loadingReviews } = useQuery<{
    data: {
      summary: { total: number; published: number; averageRating: number }
      items: ModeratedReviewItem[]
    }
  }>({
    queryKey: ['marketing-reviews-list'],
    queryFn: async () => {
      const res = await fetch('/api/marketing/reviews')
      if (!res.ok) return null
      return res.json()
    },
  })

  useEffect(() => {
    if (reviewsRes?.data) {
      if (reviewsRes.data.googlePlaceUrl) setGooglePlaceUrl(reviewsRes.data.googlePlaceUrl)
      if (reviewsRes.data.minClassesForReview) setMinClassesForReview(reviewsRes.data.minClassesForReview)
      if (typeof reviewsRes.data.autoRequestEnabled === 'boolean') setAutoRequestEnabled(reviewsRes.data.autoRequestEnabled)
      if (typeof reviewsRes.data.showOnPublicPage === 'boolean') setShowOnPublicPage(reviewsRes.data.showOnPublicPage)
      if (reviewsRes.data.channel) setChannel(reviewsRes.data.channel)
    }
  }, [reviewsRes])

  const saveReviewsMutation = useMutation({
    mutationFn: async (payload: {
      googlePlaceUrl: string
      minClassesForReview: number
      autoRequestEnabled: boolean
      showOnPublicPage: boolean
      channel: 'EMAIL' | 'IN_APP' | 'BOTH'
    }) => {
      const res = await fetch('/api/marketing/reviews-collector', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to save review collector')
      return json
    },
    onSuccess: () => {
      setReviewSaved(true)
      setTimeout(() => setReviewSaved(false), 3000)
    },
    onError: (err: Error) => alert(err.message),
  })

  const moderateMutation = useMutation({
    mutationFn: async (payload: { reviewId: string; isPublished?: boolean; studioReply?: string | null }) => {
      const res = await fetch('/api/marketing/reviews', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to update review')
      return json
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['marketing-reviews-list'] })
    },
    onError: (err: Error) => alert(err.message),
  })

  return (
    <div className="space-y-6 font-inter max-w-full">
      <PageHeader
        title={isEn ? 'Reviews Collector' : 'Thu thập Đánh giá (Reviews Collector)'}
        subtitle={
          isEn
            ? 'Automatically trigger review requests to happy students after they reach attendance milestones'
            : 'Tự động gửi lời mời đánh giá 5 sao Google Maps đến học viên hài lòng sau khi hoàn thành các buổi tập'
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Settings Card */}
        <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-xs space-y-5">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] font-manrope flex items-center gap-2">
              <Star size={18} weight="fill" className="text-amber-500" />
              <span>{isEn ? 'Automated Google Reviews Collector' : 'Cấu hình Thu thập Đánh giá Google Maps'}</span>
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {isEn
                ? 'Send automated Zalo/SMS thank you notes with a direct link to your Google Business review page.'
                : 'Tự động gửi tin nhắn Zalo/SMS cảm ơn kèm đường link trực tiếp đến trang đánh giá Google Maps của studio.'}
            </p>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <label className="font-semibold block mb-1">
                {isEn ? 'Studio Google Review URL *' : 'Đường dẫn Google Review của Studio *'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={googlePlaceUrl}
                  onChange={(e) => setGooglePlaceUrl(e.target.value)}
                  placeholder="https://g.page/r/your-business/review"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                />
                {googlePlaceUrl && (
                  <a
                    href={googlePlaceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 border border-[var(--border-strong)] rounded-xl hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] transition"
                  >
                    <ArrowSquareOut size={16} />
                  </a>
                )}
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1 text-[var(--text-secondary)]">
                {isEn
                  ? 'Trigger review prompt after student completes at least:'
                  : 'Kích hoạt gửi tin sau khi học viên tham gia ít nhất:'}
              </label>
              <div className="flex items-center gap-2.5">
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={minClassesForReview}
                  onChange={(e) => setMinClassesForReview(Number(e.target.value))}
                  className="w-24 px-3 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
                <span className="text-[var(--text-secondary)] font-medium">
                  {isEn ? 'completed classes at studio' : 'buổi học hoàn thành tại studio'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-[var(--border-default)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoRequestEnabled}
                  onChange={(e) => setAutoRequestEnabled(e.target.checked)}
                />
                <span className="font-medium text-[var(--text-primary)]">
                  {isEn ? 'Auto-invite at milestone' : 'Tự động mời đánh giá đúng mốc'}
                </span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-[var(--border-default)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOnPublicPage}
                  onChange={(e) => setShowOnPublicPage(e.target.checked)}
                />
                <span className="font-medium text-[var(--text-primary)]">
                  {isEn ? 'Show published reviews on public page' : 'Hiển thị đánh giá đã duyệt trên trang public'}
                </span>
              </label>
            </div>

            <div>
              <label className="font-semibold block mb-1 text-[var(--text-secondary)]">
                {isEn ? 'Delivery Channel' : 'Kênh gửi lời mời đánh giá'}
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as 'EMAIL' | 'IN_APP' | 'BOTH')}
                className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              >
                <option value="BOTH">{isEn ? 'Email + In-App Notification' : 'Email + Thông báo trong ứng dụng'}</option>
                <option value="EMAIL">{isEn ? 'Email only' : 'Chỉ gửi Email'}</option>
                <option value="IN_APP">{isEn ? 'In-App Notification only' : 'Chỉ thông báo trong ứng dụng'}</option>
              </select>
            </div>

            <div className="pt-2">
              <button
                type="button"
                disabled={saveReviewsMutation.isPending}
                onClick={() =>
                  saveReviewsMutation.mutate({
                    googlePlaceUrl,
                    minClassesForReview,
                    autoRequestEnabled,
                    showOnPublicPage,
                    channel,
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {saveReviewsMutation.isPending && <SpinnerGap size={15} className="animate-spin" />}
                <span>
                  {saveReviewsMutation.isPending
                    ? (isEn ? 'Saving...' : 'Đang lưu...')
                    : reviewSaved
                    ? (isEn ? '✓ Review Collection Active' : '✓ Đã kích hoạt thu thập đánh giá')
                    : (isEn ? 'Save & Activate Review Rule' : 'Lưu & Bật quy tắc đánh giá')}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Message Preview Card */}
        <div className="p-6 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-default)] space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
              {isEn ? 'Automated Message Preview' : 'Xem trước nội dung tin gửi học viên'}
            </h4>
            <span className="text-[11px] text-[var(--state-warning-text)] bg-[var(--state-warning-bg)] px-2 py-0.5 rounded-md border border-[var(--state-warning-border)] font-semibold">
              Zalo ZNS / SMS
            </span>
          </div>

          <div className="p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-sm space-y-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--text-muted)] pb-2 border-b border-[var(--border-subtle)]">
              <div className="w-6 h-6 rounded-full bg-[var(--brand-surface)] text-[var(--brand-text)] font-bold flex items-center justify-center text-[10px]">
                ST
              </div>
              <span className="font-semibold text-[var(--text-primary)]">
                {isEn ? 'Studio Notification' : 'Thông báo Studio'}
              </span>
              <span className="ml-auto text-[11px] text-[var(--text-muted)]">
                {isEn ? 'Just now' : 'Vừa xong'}
              </span>
            </div>

            <p className="text-[var(--text-secondary)] leading-relaxed">
              {isEn ? (
                <>
                  Hi [Student Name]! 🎉 Congratulations on completing your{' '}
                  <strong>
                    {minClassesForReview}
                    {minClassesForReview % 100 >= 11 && minClassesForReview % 100 <= 13
                      ? 'th'
                      : minClassesForReview % 10 === 1
                        ? 'st'
                        : minClassesForReview % 10 === 2
                          ? 'nd'
                          : minClassesForReview % 10 === 3
                            ? 'rd'
                            : 'th'}{' '}
                    class
                  </strong>{' '}
                  with us! How has your experience been so far? If you enjoyed your sessions, we would love it if you could share a quick 5-star review on Google!
                </>
              ) : (
                <>
                  Chào [Tên học viên]! 🎉 Chúc mừng bạn đã hoàn thành <strong>buổi tập thứ {minClassesForReview}</strong> tại studio! Nếu bạn thấy hài lòng với lớp học và huấn luyện viên, hãy dành 1 phút để lại đánh giá 5 sao ủng hộ studio nhé!
                </>
              )}
            </p>

            <div className="p-2.5 rounded-lg bg-[var(--brand-surface)] border border-[var(--brand-primary)]/30 text-[var(--brand-text)] flex items-center justify-between">
              <span className="font-semibold text-[11.5px] truncate">
                {googlePlaceUrl || 'https://g.page/r/your-studio/review'}
              </span>
              <span className="text-[11px] underline font-bold shrink-0 ml-2">
                {isEn ? 'Review Now →' : 'Đánh giá ngay →'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Customer Reviews Moderation & Studio Replies */}
      <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)] font-manrope flex items-center gap-2">
              <ChatText size={18} className="text-[var(--brand-text)]" />
              <span>{isEn ? 'Student Reviews Moderation & Replies' : 'Kiểm duyệt & Phản hồi đánh giá học viên'}</span>
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {isEn
                ? 'Approve or hide student class reviews and publish official studio responses.'
                : 'Duyệt hiển thị hoặc ẩn đánh giá từ học viên và gửi phản hồi chính thức từ studio.'}
            </p>
          </div>
          {moderationRes?.data?.summary && (
            <div className="flex items-center gap-3 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold">
                ★ {moderationRes.data.summary.averageRating.toFixed(1)}
              </span>
              <span className="text-[var(--text-secondary)]">
                {moderationRes.data.summary.published}/{moderationRes.data.summary.total}{' '}
                {isEn ? 'published' : 'đang hiển thị'}
              </span>
            </div>
          )}
        </div>

        {loadingReviews ? (
          <div className="py-6 text-xs text-[var(--text-muted)]">
            {isEn ? 'Loading reviews...' : 'Đang tải danh sách đánh giá...'}
          </div>
        ) : !moderationRes?.data?.items?.length ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-default)] rounded-xl">
            {isEn
              ? 'No student class reviews submitted yet. Reviews submitted via the Member Portal or Mobile App will appear here.'
              : 'Chưa có đánh giá lớp học nào từ học viên. Các đánh giá gửi từ Cổng học viên hoặc ứng dụng sẽ hiển thị tại đây.'}
          </div>
        ) : (
          <div className="space-y-3">
            {moderationRes.data.items.map((item) => {
              const draft = replyDrafts[item.id] ?? item.studioReply ?? ''
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--text-primary)]">{item.customerName}</span>
                      <span className="text-[var(--text-muted)]">• {item.className}</span>
                      <span className="text-amber-500 font-bold">{'★'.repeat(item.rating)}{'☆'.repeat(Math.max(0, 5 - item.rating))}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {new Date(item.createdAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}
                      </span>
                      <button
                        type="button"
                        disabled={moderateMutation.isPending}
                        onClick={() =>
                          moderateMutation.mutate({
                            reviewId: item.id,
                            isPublished: !item.isPublished,
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer border ${
                          item.isPublished
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/30'
                        }`}
                      >
                        {item.isPublished ? <Eye size={13} /> : <EyeSlash size={13} />}
                        <span>{item.isPublished ? (isEn ? 'Published' : 'Đang hiển thị') : (isEn ? 'Hidden' : 'Đang ẩn')}</span>
                      </button>
                    </div>
                  </div>

                  {item.comment && (
                    <p className="text-[var(--text-secondary)] leading-relaxed">{item.comment}</p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder={isEn ? 'Write official studio reply...' : 'Nhập phản hồi chính thức của studio...'}
                      className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      disabled={moderateMutation.isPending}
                      onClick={() =>
                        moderateMutation.mutate({
                          reviewId: item.id,
                          studioReply: draft.trim() || null,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isEn ? 'Save Reply' : 'Lưu phản hồi'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
