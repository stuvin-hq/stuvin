import React from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getLocale } from 'next-intl/server'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return {
    title: isVi ? 'Yêu Cầu Xóa Tài Khoản | STUVIN' : 'Account Deletion | STUVIN',
    description: isVi
      ? 'Hướng dẫn chính thức về cách yêu cầu xóa tài khoản và dữ liệu cá nhân trên ứng dụng và nền tảng STUVIN.'
      : 'Official instructions on how to request deletion of your STUVIN account and personal data across mobile and web.',
  }
}

export default async function DeleteAccountPage() {
  const locale = await getLocale()
  const isVi = locale !== 'en'

  return (
    <main className="min-h-screen bg-slate-50 py-14 px-4 text-slate-900">
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-sm font-bold tracking-wide text-indigo-600">STUVIN</span>
          <Link href="/privacy" className="text-sm font-medium text-indigo-600 hover:underline">
            {isVi ? 'Chính sách bảo mật' : 'Privacy Policy'}
          </Link>
        </div>

        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          {isVi ? 'Yêu cầu xóa tài khoản STUVIN' : 'Request STUVIN Account Deletion'}
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          {isVi
            ? 'Bạn có toàn quyền yêu cầu xóa tài khoản STUVIN và dữ liệu cá nhân liên quan bất cứ lúc nào — trực tiếp trong ứng dụng di động STUVIN, trên cổng web, hoặc qua email hỗ trợ.'
            : 'You can request deletion of your STUVIN account and associated personal data at any time — directly inside the STUVIN mobile app, on the web portal, or via support email.'}
        </p>

        <section className="mt-6 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-5">
          <h2 className="text-base font-bold text-slate-900">
            {isVi ? 'Cách 1: Xóa trực tiếp trong ứng dụng STUVIN' : 'Option 1: Request in the STUVIN Mobile App'}
          </h2>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            <li>{isVi ? 'Mở ứng dụng STUVIN và đăng nhập vào tài khoản của bạn.' : 'Open the STUVIN mobile app and sign in to your account.'}</li>
            <li>{isVi ? 'Chọn tab Tài khoản (Account) ở thanh điều hướng dưới cùng.' : 'Tap the Account tab in the bottom navigation bar.'}</li>
            <li>{isVi ? 'Trong mục Cài đặt (Settings), chọn "Yêu cầu xóa tài khoản".' : 'Under Settings, tap "Request account deletion".'}</li>
            <li>{isVi ? 'Nhập mật khẩu xác nhận để gửi yêu cầu và nhận mã theo dõi yêu cầu.' : 'Enter your password to submit the request and receive your tracking receipt ID.'}</li>
          </ol>
        </section>

        <section className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-5">
          <h2 className="text-base font-bold text-slate-900">
            {isVi ? 'Cách 2: Xóa qua cổng Web hoặc Email hỗ trợ' : 'Option 2: Request via Web Portal or Support Email'}
          </h2>
          <p className="text-sm leading-6 text-slate-700">
            {isVi
              ? 'Đăng nhập vào trang hồ sơ khách hàng trên web để gửi yêu cầu xóa tài khoản, hoặc gửi email từ địa chỉ đã đăng ký tới '
              : 'Sign in to your web customer profile to manage account deletion, or email us from your registered address at '}
            <a href="mailto:support@stuvin.com?subject=STUVIN%20Account%20Deletion%20Request" className="font-semibold text-indigo-600 hover:underline">
              support@stuvin.com
            </a>
            .
          </p>
          <div className="pt-1">
            <Link
              href="/customer/profile"
              className="inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {isVi ? 'Đi tới trang Hồ sơ tài khoản →' : 'Go to Account Profile →'}
            </Link>
          </div>
        </section>

        <section className="mt-6 space-y-2 text-sm leading-6 text-slate-700">
          <h2 className="text-base font-bold text-slate-900">
            {isVi ? 'Dữ liệu được xóa và thời hạn lưu giữ' : 'Data Deleted & Retention Period'}
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>{isVi ? 'Dữ liệu bị xóa vĩnh viễn:' : 'Permanently deleted:'}</strong>{' '}
              {isVi
                ? 'Thông tin hồ sơ đăng nhập, số điện thoại, phiên đăng nhập, mã thiết bị thông báo đẩy (push tokens), tin nhắn và sở thích cá nhân.'
                : 'Account credentials, phone number, active sessions, push notification device tokens, messages, and personal preferences.'}
            </li>
            <li>
              <strong>{isVi ? 'Dữ liệu lưu giữ theo nghĩa vụ pháp lý:' : 'Retained for legal/accounting compliance:'}</strong>{' '}
              {isVi
                ? 'Hóa đơn thanh toán và chứng từ kế toán (nếu có) có thể được lưu giữ tối thiểu theo quy định pháp luật hiện hành về kế toán & thuế và ẩn danh thông tin định danh cá nhân khi hoàn tất xử lý.'
                : 'Completed payment invoices and financial ledger records (if any) may be retained as required by applicable tax and accounting laws, with personal identifiers minimized upon completion.'}
            </li>
            <li>
              <strong>{isVi ? 'Thời gian xử lý:' : 'Processing timeframe:'}</strong>{' '}
              {isVi
                ? 'Yêu cầu được xác minh và hoàn tất trong vòng tối đa 30 ngày kể từ ngày tiếp nhận.'
                : 'Requests are verified and completed within up to 30 days of submission.'}
            </li>
          </ul>
        </section>
      </div>
    </main>
  )
}
