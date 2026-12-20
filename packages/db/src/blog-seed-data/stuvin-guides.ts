import type { BlogArticleSeed } from './types.js'

export const STUVIN_GUIDES_ARTICLES: BlogArticleSeed[] = [
  {
    slug: 'huong-dan-thiet-lap-bang-luong-hlv-tren-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/studio-analytics-dashboard.jpg',
    featuredImageAltVi: 'Chủ studio rà soát bảng lương HLV và báo cáo chốt công trên STUVIN',
    isFeatured: true,
    daysAgo: 2,
    tags: ['bang-luong-hlv', 'operations', 'tai-chinh-studio'],
    vi: {
      title: 'Hướng Dẫn Thiết Lập Bảng Lương HLV & Chốt Công Chuẩn Xác Trên STUVIN',
      excerpt:
        'Từng bước thiết lập công thức lương cố định theo ca, thưởng bậc thang theo sĩ số học viên, tự động tính công dạy thay và khóa kỳ lương minh bạch trên STUVIN.',
      seoTitle: 'Hướng Dẫn Thiết Lập Bảng Lương HLV Trên STUVIN | STUVIN',
      seoDescription:
        'Hướng dẫn chi tiết cấu hình mức lương HLV, thưởng sĩ số, dạy thay và khóa chốt kỳ lương tự động trên nền tảng STUVIN.',
      sections: [
        {
          heading: '1. Thiết lập mức thù lao (Pay Rates) cho từng huấn luyện viên',
          paragraphs: [
            'Truy cập mục Đội ngũ & Bảng lương (Payroll) trong STUVIN Studio Dashboard. Bạn có thể tạo bộ quy tắc lương linh hoạt theo từng HLV và từng loại lớp (Lớp nhóm Yoga, Pilates Reformer, PT 1:1 hoặc Workshop).',
          ],
          bullets: [
            'Lương cố định theo ca (Flat per session): Phù hợp cho ca tiêu chuẩn hoặc lớp mới mở.',
            'Lương cơ bản + thưởng đầu người (Per attendee / Tiered): Ví dụ 400.000đ cho 6 học viên đầu và +40.000đ cho mỗi học viên tăng thêm.',
            'Tỷ lệ phần trăm (%) theo giá trị buổi tập cho các ca huấn luyện cá nhân PT 1:1.',
          ],
        },
        {
          heading: '2. Xử lý ca dạy thay (Substitute) trực tiếp trên lịch lớp',
          paragraphs: [
            'Khi một HLV bận đột xuất, Quản lý chỉ cần mở chi tiết buổi học trên Lịch STUVIN và chọn HLV dạy thay. Ngay lập tức buổi dạy được chuyển sang bảng công của HLV thực dạy mà không cần ghi chú rời rạc ngoài bảng tính.',
          ],
        },
        {
          heading: '3. Kiểm tra điểm danh, khóa kỳ lương và xuất phiếu lương',
          paragraphs: [
            'Vào cuối kỳ thanh toán (hàng tháng hoặc 2 tuần/lần), STUVIN tự động tổng hợp toàn bộ ca dạy đã điểm danh, tách rõ ca chính thức, ca dạy thay và khoản thưởng. Sau khi rà soát, bấm Khóa kỳ lương (Lock Period) để cố định số liệu và gửi phiếu lương chi tiết đến từng HLV.',
          ],
          quote:
            'Với STUVIN Payroll, công việc chốt lương vốn mất 2 ngày rà soát Excel nay hoàn thành chính xác trong chưa đầy 10 phút.',
        },
      ],
    },
    en: {
      title: 'How to Configure Instructor Payroll & Lock Pay Periods Accurately on STUVIN',
      excerpt:
        'Step-by-step guide to setting flat class rates, tiered attendance bonuses, automatic substitute credit, and transparent pay period locks on STUVIN.',
      seoTitle: 'Instructor Payroll Setup Guide on STUVIN | STUVIN',
      seoDescription:
        'Learn how to configure flat rates, headcount tiers, substitute pay, and locked payroll periods for your instructors inside STUVIN.',
      sections: [
        {
          heading: '1. Configure Custom Pay Rates Per Instructor and Class Type',
          paragraphs: [
            'Open Team & Payroll in your STUVIN Studio Dashboard to assign flexible pay rules tailored to each instructor and discipline (Group Yoga, Reformer Pilates, 1-on-1 PT, or Workshops).',
          ],
          bullets: [
            'Flat per-session rate: Ideal for predictable group classes or new timetable launches.',
            'Base + tiered attendance bonus: Reward high-demand teachers automatically once headcount passes your threshold.',
            'Revenue share percentage: Designed for private 1-on-1 training and specialty clinics.',
          ],
        },
        {
          heading: '2. Assign Substitute Teachers Directly on the Timetable',
          paragraphs: [
            'Whenever an instructor swaps a class, update the covering teacher directly on the STUVIN schedule. The session automatically routes to the substitute’s pay ledger using their applicable rate—zero manual tracking required.',
          ],
        },
        {
          heading: '3. Verify Attendance, Lock the Pay Period & Share Itemized Stubs',
          paragraphs: [
            'At period close, STUVIN compiles every verified session, headcount, and bonus tier into one clean summary. Click Lock Period to prevent retroactive edits and distribute transparent class-by-class pay breakdowns.',
          ],
          quote:
            'STUVIN Payroll turns two stressful days of spreadsheet math into a verified 10-minute review.',
        },
      ],
    },
  },
  {
    slug: 'huong-dan-khoi-tao-studio-va-lich-lop-dau-tien-tren-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/opening-new-studio.jpg',
    featuredImageAltVi: 'Chủ studio cầm máy tính bảng khởi tạo không gian và lịch lớp trên STUVIN',
    daysAgo: 4,
    tags: ['xep-lich-dat-cho', 'operations', 'booking'],
    vi: {
      title: 'Hướng Dẫn Khởi Tạo Không Gian Studio & Mở Lịch Lớp Đầu Tiên Trong 15 Phút Trên STUVIN',
      excerpt:
        'Checklist 4 bước nhanh gọn để thiết lập thông tin thương hiệu, phòng tập, danh mục lớp học và công bố thời khóa biểu trực tuyến đầu tiên của bạn trên STUVIN.',
      seoTitle: 'Khởi Tạo Studio & Lịch Lớp Đầu Tiên Trong 15 Phút | STUVIN',
      seoDescription:
        'Hướng dẫn từng bước thiết lập cơ sở, phòng tập, danh mục bộ môn và mở lịch đặt chỗ đầu tiên cho studio mới trên STUVIN.',
      sections: [
        {
          heading: '1. Cập nhật nhận diện thương hiệu và địa điểm cơ sở',
          paragraphs: [
            'Ngay sau khi tạo không gian làm việc trên STUVIN, hãy vào Cài đặt Studio (Settings) để tải lên logo, màu sắc thương hiệu, địa chỉ chi nhánh, múi giờ và số hotline hỗ trợ. Thông tin này sẽ tự động đồng bộ lên Cổng Học Viên và email xác nhận đặt lịch.',
          ],
        },
        {
          heading: '2. Thiết lập phòng tập và sức chứa (Rooms & Spots)',
          paragraphs: [
            'Khai báo từng phòng tập cụ thể như "Phòng Reformer 1 (8 máy)" hoặc "Phòng Yoga Ánh Sáng (20 thảm)". Nếu muốn học viên tự chọn máy hoặc vị trí thảm, bật tùy chọn Sơ đồ chỗ ngồi (Spot Layout).',
          ],
        },
        {
          heading: '3. Tạo danh mục lớp học và phát hành lịch định kỳ hàng tuần',
          paragraphs: [
            'Tạo các bộ môn cốt lõi kèm mô tả trình độ, thời lượng và quy định hủy lịch. Sau đó sử dụng trình tạo Lịch Định Kỳ (Recurring Schedule) để nhân bản lịch cả tháng chỉ bằng vài cú nhấp chuột.',
          ],
          bullets: [
            'Gán HLV phụ trách chính và phòng học tương ứng cho từng khung giờ.',
            'Cấu hình mở đặt trước bao nhiêu ngày (ví dụ 7 hoặc 14 ngày) và mốc cắt hủy (12 giờ).',
            'Bật công khai lịch lên Cổng Học Viên để bắt đầu nhận đặt chỗ ngay lập tức.',
          ],
        },
      ],
    },
    en: {
      title: 'Quickstart Guide: Launch Your Studio & First Live Timetable in 15 Minutes on STUVIN',
      excerpt:
        'A crisp 4-step launch checklist covering studio branding, rooms, class templates, and publishing your first online booking timetable on STUVIN.',
      seoTitle: 'Launch Your Studio & First Timetable in 15 Minutes | STUVIN',
      seoDescription:
        'Follow our step-by-step quickstart guide to configure studio branding, rooms, recurring schedules, and online booking on STUVIN.',
      sections: [
        {
          heading: '1. Configure Brand Identity and Studio Location Details',
          paragraphs: [
            'Head to Studio Settings right after signing in to upload your logo, accent color, branch address, timezone, and support contact. STUVIN automatically applies your brand across the Customer Portal and booking emails.',
          ],
        },
        {
          heading: '2. Add Studio Rooms and Optional Spot Layouts',
          paragraphs: [
            'Define each physical room—such as "Reformer Suite (8 machines)" or "Sunlit Yoga Loft (20 mats)." Enable Spot Selection if you want members to choose specific equipment positions when booking.',
          ],
        },
        {
          heading: '3. Publish Class Types and Weekly Recurring Schedules',
          paragraphs: [
            'Create reusable class templates with descriptions, duration, and cancellation rules, then publish a full month of recurring classes in seconds.',
          ],
          bullets: [
            'Assign default instructors and rooms to every weekly slot.',
            'Set advance booking windows (e.g., 7–14 days) and late-cancel cutoffs (e.g., 12 hours).',
            'Toggle live visibility to accept bookings immediately through your Customer Portal.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-kich-hoat-thanh-toan-vietqr-doi-soat-tu-dong-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/vietqr-checkin-reception.jpg',
    featuredImageAltVi: 'Học viên quét mã VietQR tại quầy thanh toán tự động trên STUVIN',
    daysAgo: 7,
    tags: ['vietqr', 'pos-thanh-toan', 'tai-chinh-studio'],
    vi: {
      title: 'Hướng Dẫn Kích Hoạt Thanh Toán VietQR & Tự Động Gạch Nợ Hóa Đơn Trên STUVIN',
      excerpt:
        'Thiết lập tài khoản ngân hàng nhận tiền, bật mã VietQR động cho cả POS tại quầy lẫn Cổng Học Viên online để tiền về trực tiếp và tự động kích hoạt gói tập trong 3 giây.',
      seoTitle: 'Hướng Dẫn Kích Hoạt Thanh Toán VietQR Tự Động Trên STUVIN | STUVIN',
      seoDescription:
        'Cách kết nối tài khoản ngân hàng và kích hoạt VietQR tự động đối soát gạch nợ cho mọi hóa đơn POS và online trên STUVIN.',
      sections: [
        {
          heading: '1. Kết nối thông tin tài khoản nhận thanh toán của studio',
          paragraphs: [
            'Trong mục Tài chính > Cài đặt Thanh toán (Payment Settings) trên STUVIN, nhập tên ngân hàng, số tài khoản, tên chủ tài khoản doanh nghiệp/hộ kinh doanh và bật phương thức VietQR tự động đối soát.',
          ],
        },
        {
          heading: '2. Cơ chế hoạt động của mã VietQR động trên STUVIN',
          paragraphs: [
            'Mỗi đơn hàng bán thẻ tập, vé sự kiện hoặc sản phẩm bán lẻ sẽ sinh ra một mã QR duy nhất chứa chính xác số tiền và mã tham chiếu hóa đơn. Học viên chỉ cần quét bằng bất kỳ ứng dụng ngân hàng Việt Nam nào.',
          ],
          bullets: [
            'Không thể nhập sai số tiền hay thiếu nội dung chuyển khoản.',
            'Hóa đơn tự động chuyển trạng thái Đã thanh toán ngay khi ngân hàng báo có.',
            'Thẻ tập và số buổi (credits) được cộng ngay vào ví học viên để đặt lớp tức thì.',
          ],
        },
        {
          heading: '3. Kiểm tra giao dịch và xuất biên lai điện tử',
          paragraphs: [
            'Toàn bộ lịch sử thanh toán VietQR được lưu trong Sổ hóa đơn (Invoices) kèm mã giao dịch ngân hàng, hỗ trợ lọc theo ngày, chi nhánh và xuất bảng kê đối chiếu kế toán nhanh chóng.',
          ],
          quote:
            'Thanh toán VietQR tự động giúp loại bỏ hoàn toàn cảnh lễ tân phải cầm điện thoại kiểm tra từng tin nhắn biến động số dư.',
        },
      ],
    },
    en: {
      title: 'How to Enable Dynamic VietQR Payments & Instant Invoice Reconciliation on STUVIN',
      excerpt:
        'Connect your studio bank account and activate dynamic VietQR checkout across POS and the Customer Portal for instant 3-second pass activation.',
      seoTitle: 'Enable Dynamic VietQR Auto-Reconciliation on STUVIN | STUVIN',
      seoDescription:
        'Step-by-step instructions to configure dynamic VietQR payments with instant automated reconciliation and pass activation on STUVIN.',
      sections: [
        {
          heading: '1. Link Your Studio Settlement Bank Account',
          paragraphs: [
            'Navigate to Finance > Payment Settings inside STUVIN, enter your business bank name, account number, and beneficiary details, and toggle Automated VietQR Reconciliation on.',
          ],
        },
        {
          heading: '2. How Dynamic Order-Specific VietQR Works',
          paragraphs: [
            'Every front-desk POS cart and online Customer Portal checkout generates a unique QR code pre-filled with the exact invoice amount and order reference—compatible with every major banking app in Vietnam.',
          ],
          bullets: [
            'Eliminates mistyped transfer amounts and missing memo codes.',
            'Marks invoices paid automatically within seconds of bank settlement.',
            'Unlocks class credits and memberships immediately so students can book right away.',
          ],
        },
        {
          heading: '3. Audit Settlements & Digital Receipts Effortlessly',
          paragraphs: [
            'Every settled VietQR transaction is stored inside STUVIN Invoices with its matching bank reference, ready for one-click daily reconciliation and accounting exports.',
          ],
          quote:
            'Automated VietQR ends screenshot verification forever—putting settled funds straight into your account in seconds.',
        },
      ],
    },
  },
  {
    slug: 'huong-dan-cau-hinh-hang-cho-thong-minh-va-chon-vi-tri-tren-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/reformer-curtain-bg.jpg',
    featuredImageAltVi: 'Các máy Pilates Reformer được đánh số vị trí rõ ràng trong phòng tập',
    daysAgo: 10,
    tags: ['waitlist', 'reformer', 'xep-lich-dat-cho'],
    vi: {
      title: 'Cấu Hình Danh Sách Chờ Tự Động (Smart Waitlist) & Sơ Đồ Chọn Máy Trên STUVIN',
      excerpt:
        'Hướng dẫn từng bước thiết lập bản đồ vị trí máy Reformer / xe đạp, quy tắc tự động đôn người xếp hàng và thời gian khóa hàng chờ trước giờ tập trên STUVIN.',
      seoTitle: 'Cấu Hình Smart Waitlist & Sơ Đồ Chọn Máy Trên STUVIN | STUVIN',
      seoDescription:
        'Cách bật sơ đồ chọn chỗ trực quan và tự động đôn danh sách chờ khi có học viên hủy lịch trên nền tảng STUVIN.',
      sections: [
        {
          heading: '1. Tạo sơ đồ vị trí trực quan (Spot Layout) cho từng phòng tập',
          paragraphs: [
            'Tại mục Địa điểm & Phòng tập (Locations > Rooms), chọn phòng Pilates Reformer, Indoor Cycling hoặc Yoga rồi mở trình kéo thả Sơ đồ vị trí. Bạn có thể đánh số từng máy từ #1 đến #12, đặt vị trí gương và khu vực HLV.',
          ],
        },
        {
          heading: '2. Thiết lập quy tắc Hàng Chờ Tự Động (Smart Waitlist)',
          paragraphs: [
            'Trong phần cài đặt đặt lịch của từng loại lớp, bật danh sách chờ và điều chỉnh 3 thông số quan trọng sau:',
          ],
          bullets: [
            'Giới hạn số người tối đa trong hàng chờ (ví dụ 5–8 người) để giữ kỳ vọng thực tế.',
            'Mốc tự động đôn chỗ (Auto-Promote Window): Tự động đẩy học viên vào lớp nếu có chỗ trống trước giờ tập ít nhất 2–4 giờ.',
            'Kênh thông báo ưu tiên: Gửi thông báo tức thì qua Email / thông báo ứng dụng để học viên kịp chuẩn bị đến lớp.',
          ],
        },
        {
          heading: '3. Theo dõi hiệu quả lấp đầy từ hàng chờ',
          paragraphs: [
            'Trên màn hình chi tiết từng buổi tập, lễ tân thấy rõ danh sách người đang chờ theo đúng thứ tự đăng ký và có thể bấm đôn chỗ thủ công khi có khách đến trực tiếp vào phút chót.',
          ],
        },
      ],
    },
    en: {
      title: 'Configuring Smart Waitlists & Interactive Spot Selection on STUVIN',
      excerpt:
        'Learn how to map Reformer machines or spin bikes visually, set automatic waitlist promotion windows, and keep every class running at peak capacity.',
      seoTitle: 'Smart Waitlist & Spot Selection Setup Guide | STUVIN',
      seoDescription:
        'Step-by-step tutorial for building room spot maps and configuring automated waitlist backfills inside STUVIN.',
      sections: [
        {
          heading: '1. Design Visual Spot Maps for Every Room',
          paragraphs: [
            'Go to Locations > Rooms, open your Reformer, Cycling, or Yoga room, and launch the drag-and-drop Spot Editor. Label machines #1 through #12, mark instructor placement, and mirror your physical floor layout.',
          ],
        },
        {
          heading: '2. Tune Your Smart Waitlist Rules',
          paragraphs: [
            'Inside Class Scheduling Settings, activate Smart Waitlist and set three key guardrails:',
          ],
          bullets: [
            'Maximum waitlist cap (e.g., 5–8 spots) to maintain realistic expectations.',
            'Auto-Promote Cutoff: Automatically confirm waitlisted members whenever a vacancy opens at least 2–4 hours before class.',
            'Instant Promotion Alerts: Notify promoted students immediately with their assigned spot number.',
          ],
        },
        {
          heading: '3. Manage Last-Minute Standby Spots From the Class Roster',
          paragraphs: [
            'Front-desk staff view the timestamped waitlist right beside the active roster and can promote walk-in standby students in a single tap.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-tao-goi-tap-the-buoi-va-membership-gia-han-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/pricing-membership-strategy.jpg',
    featuredImageAltVi: 'Chủ studio thiết lập danh mục gói hội viên và thẻ buổi trên STUVIN',
    daysAgo: 13,
    tags: ['pricing', 'pos-thanh-toan', 'retention'],
    vi: {
      title: 'Hướng Dẫn Tạo Gói Hội Viên, Thẻ Buổi (Credit Pack) & Quy Tắc Bảo Lưu Trên STUVIN',
      excerpt:
        'Nắm vững cách cấu hình danh mục Offerings trên STUVIN: từ vé ngày Drop-in, gói 10–20 buổi, thẻ tập Unlimited đến phạm vi áp dụng theo bộ môn và chi nhánh.',
      seoTitle: 'Hướng Dẫn Tạo Gói Tập & Membership Trên STUVIN | STUVIN',
      seoDescription:
        'Cách tạo thẻ buổi (Credit Pack), gói hội viên Unlimited, gói tập thử và quy định hạn dùng/bảo lưu trên STUVIN Offerings.',
      sections: [
        {
          heading: '1. Phân biệt 4 loại hình sản phẩm dịch vụ trong STUVIN Offerings',
          paragraphs: [
            'Vào mục Gói tập & Dịch vụ (Offerings) để khởi tạo bảng giá studio. STUVIN hỗ trợ đầy đủ mọi mô hình gói tập phổ biến:',
          ],
          bullets: [
            'Vé lẻ (Drop-in): 1 buổi duy nhất, thời hạn ngắn 7–14 ngày.',
            'Thẻ buổi (Credit Pack): Ví dụ 10 buổi dùng trong 90 ngày, hoặc 20 buổi dùng trong 180 ngày.',
            'Gói hội viên (Unlimited / Membership): Tập không giới hạn hoặc giới hạn theo tuần/tháng, hỗ trợ tự động gia hạn.',
            'Gói trải nghiệm (Intro Offer): Gắn điều kiện chỉ bán 1 lần cho học viên mới.',
          ],
        },
        {
          heading: '2. Kiểm soát điều kiện kích hoạt và phạm vi lớp áp dụng',
          paragraphs: [
            'Bạn có thể chọn ngày tính hạn sử dụng kể từ "Ngày mua" hoặc "Ngày học viên đi buổi đầu tiên (First Visit Activation)"—tính năng cực kỳ thân thiện giúp học viên mua thẻ sớm mà không lo bị trôi ngày.',
            'Đồng thời, dễ dàng giới hạn gói tập chỉ áp dụng cho lớp Yoga thảm, riêng lớp Reformer hay dùng chung toàn hệ thống.',
          ],
        },
        {
          heading: '3. Thiết lập quy tắc bảo lưu và hiển thị công khai',
          paragraphs: [
            'Chọn gói nào được phép hiển thị trên Cổng Học Viên để khách tự mua online và gói nào chỉ mở bán nội bộ tại quầy POS (như gói ưu đãi doanh nghiệp hoặc gói PT tùy chỉnh).',
          ],
        },
      ],
    },
    en: {
      title: 'How to Build Memberships, Credit Packs & Hold Rules in STUVIN Offerings',
      excerpt:
        'Master the STUVIN Offerings catalog: configure Drop-Ins, 10-to-20 Class Credit Packs, Unlimited Memberships, class eligibility rules, and first-visit activation.',
      seoTitle: 'Creating Memberships & Credit Packs on STUVIN | STUVIN',
      seoDescription:
        'Complete guide to setting up Drop-Ins, Credit Packs, Unlimited Memberships, and activation/freeze policies inside STUVIN Offerings.',
      sections: [
        {
          heading: '1. Four Flexible Offering Models Inside STUVIN',
          paragraphs: [
            'Open Offerings in your Studio Dashboard to structure a clean pricing catalog supporting every boutique model:',
          ],
          bullets: [
            'Single Drop-In: 1 class credit valid for 7–14 days.',
            'Credit Packs: Multi-class punch passes (e.g., 10 classes / 90 days or 20 classes / 180 days).',
            'Memberships (Unlimited or Cadence-Capped): Recurring monthly or quarterly access.',
            'Intro Offers: Restricted automatically to one purchase per new student.',
          ],
        },
        {
          heading: '2. Set First-Visit Activation & Class Eligibility Rules',
          paragraphs: [
            'Choose whether pass expiration starts on the purchase date or activates automatically upon the member’s first checked-in visit—removing hesitation when clients buy ahead.',
            'Map each offering cleanly to eligible modalities (Mat Yoga only, Reformer Pilates, or All-Access).',
          ],
        },
        {
          heading: '3. Control Public Portal vs. POS-Only Visibility',
          paragraphs: [
            'Publish flagship packages on your public Customer Portal while keeping corporate discounts or bespoke PT packages available exclusively to front-desk POS staff.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-su-dung-pos-ban-le-va-quan-ly-ton-kho-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/pos-payment-counter.jpg',
    featuredImageAltVi: 'Thao tác thanh toán bán lẻ nhanh trên màn hình POS STUVIN',
    daysAgo: 16,
    tags: ['pos-thanh-toan', 'vietqr', 'operations'],
    vi: {
      title: 'Sử Dụng Màn Hình POS Bán Lẻ, Mã Giảm Giá & Quản Lý Tồn Kho Trên STUVIN',
      excerpt:
        'Hướng dẫn thao tác nhanh trên STUVIN POS để bán gói tập, bán lẻ phụ kiện, áp dụng mã giảm giá, chia phương thức thanh toán và kiểm soát tồn kho chính xác.',
      seoTitle: 'Hướng Dẫn Sử Dụng POS Bán Lẻ & Tồn Kho Trên STUVIN | STUVIN',
      seoDescription:
        'Hướng dẫn toàn diện cho nhân viên lễ tân thao tác bán hàng POS, áp dụng voucher, tách thanh toán và theo dõi tồn kho trên STUVIN.',
      sections: [
        {
          heading: '1. Thêm danh mục sản phẩm bán lẻ và định mức tồn kho tối thiểu',
          paragraphs: [
            'Vào mục POS > Sản phẩm bán lẻ (Retail Catalog) để khai báo tên sản phẩm, phân loại (Tất bám, Thảm, Nước uống, Trang phục), giá bán, giá vốn và tồn kho ban đầu cho từng chi nhánh. Đặt ngưỡng cảnh báo tồn kho thấp (ví dụ dưới 10 đôi tất) để nhập hàng kịp thời.',
          ],
        },
        {
          heading: '2. Quy trình thanh toán 3 chạm tại quầy POS',
          paragraphs: [
            'Giao diện POS của STUVIN gộp chung cả Gói tập lẫn Sản phẩm bán lẻ trong cùng một giỏ hàng:',
          ],
          bullets: [
            'Bước 1: Chọn khách hàng hiện có hoặc tạo nhanh khách vãng lai.',
            'Bước 2: Chạm chọn gói tập và/hoặc sản phẩm bán lẻ, nhập mã giảm giá hoặc trừ điểm Loyalty nếu có.',
            'Bước 3: Chọn thanh toán VietQR động, Tiền mặt, Thẻ hoặc Chia nhiều phương thức (Split Payment) và hoàn tất đơn.',
          ],
        },
        {
          heading: '3. Quản lý đổi trả, hoàn tiền và đối soát cuối ca',
          paragraphs: [
            'Mọi đơn hàng đều xuất biên lai điện tử ngay lập tức và cập nhật tức thì vào báo cáo chốt ca thu ngân, đảm bảo số liệu khớp 100% giữa quầy lễ tân và bộ phận kế toán.',
          ],
        },
      ],
    },
    en: {
      title: 'How to Use STUVIN Front-Desk POS, Promo Codes & Retail Inventory',
      excerpt:
        'Train your front desk in minutes: ring up passes and retail items in one cart, apply promo codes, handle split payments, and track live stock on STUVIN.',
      seoTitle: 'STUVIN Front-Desk POS & Inventory User Guide | STUVIN',
      seoDescription:
        'Complete front-desk walkthrough for STUVIN POS: retail catalog setup, 3-tap checkout, split payments, VietQR, and live inventory control.',
      sections: [
        {
          heading: '1. Set Up Your Retail Catalog & Low-Stock Thresholds',
          paragraphs: [
            'Navigate to POS > Retail Catalog to add grip socks, mats, beverages, and studio apparel with SKU codes, retail prices, unit costs, and branch stock levels. Configure low-stock alerts so bestsellers never run dry.',
          ],
        },
        {
          heading: '2. Complete Any Checkout in Three Fast Taps',
          paragraphs: [
            'STUVIN POS combines memberships, drop-ins, and physical retail items inside a single unified cart:',
          ],
          bullets: [
            'Step 1: Select an existing member profile or quick-create a walk-in guest.',
            'Step 2: Tap passes and retail items, then apply a promo code or Loyalty credit.',
            'Step 3: Settle via Dynamic VietQR, Cash, Card, or Split Payment and trigger instant receipt delivery.',
          ],
        },
        {
          heading: '3. Track Refunds & Shift Close Reports Automatically',
          paragraphs: [
            'Every order updates stock quantities and flows cleanly into your end-of-shift settlement ledger with zero manual spreadsheet reconciliation.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-trien-khai-kiosk-qr-check-in-tai-quay-le-tan-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/customer-onboarding-desk.jpg',
    featuredImageAltVi: 'Máy tính bảng đặt tại quầy lễ tân chạy chế độ check-in STUVIN',
    daysAgo: 19,
    tags: ['check-in-qr', 'operations', 'xep-lich-dat-cho'],
    vi: {
      title: 'Triển Khai Điểm Danh 1-Chạm & Kiosk Check-in QR Tại Quầy Lễ Tân Với STUVIN',
      excerpt:
        'Biến bất kỳ chiếc iPad hoặc máy tính bảng nào thành trạm tự check-in chuyên nghiệp giúp giảm tải hoàn toàn cho lễ tân vào giờ cao điểm.',
      seoTitle: 'Triển Khai Kiosk Check-in QR Tại Quầy Với STUVIN | STUVIN',
      seoDescription:
        'Hướng dẫn cấu hình chế độ điểm danh 1-chạm và Kiosk QR check-in tự động kiểm tra thẻ tập và waiver trên STUVIN.',
      sections: [
        {
          heading: '1. Hai chế độ điểm danh linh hoạt trên STUVIN',
          paragraphs: [
            'Tùy theo quy mô phòng tập, bạn có thể kết hợp đồng thời hai phương thức điểm danh mượt mà:',
          ],
          bullets: [
            'Điểm danh 1-chạm trên danh sách lớp (Front Desk / Instructor Roster): Lễ tân hoặc HLV chỉ cần chạm vào tên học viên để xác nhận có mặt.',
            'Chế độ Kiosk tự check-in bằng mã QR: Đặt máy tính bảng ngay cửa vào để học viên tự quét mã QR thành viên trong 2 giây.',
          ],
        },
        {
          heading: '2. Kiểm tra điều kiện hợp lệ tự động trước khi vào lớp',
          paragraphs: [
            'Khi quét mã, STUVIN lập tức kiểm tra 3 điều kiện: (1) Học viên có đặt chỗ trong ca học sắp diễn ra không, (2) Gói tập còn đủ buổi và còn hạn không, (3) Đã ký bản Waiver điện tử hay chưa. Mọi cảnh báo đều hiển thị trực quan để lễ tân hỗ trợ ngay.',
          ],
        },
        {
          heading: '3. Xử lý khách vãng lai (Walk-in) ngay tại màn hình điểm danh',
          paragraphs: [
            'Nếu học viên đến tập đột xuất chưa đặt trước và lớp vẫn còn chỗ, lễ tân có thể thêm trực tiếp vào danh sách lớp và trừ buổi hoặc thu tiền POS chỉ trong một luồng thao tác liền mạch.',
          ],
        },
      ],
    },
    en: {
      title: 'Deploying 1-Tap Attendance & Front-Desk QR Check-In Kiosks on STUVIN',
      excerpt:
        'Turn any lobby tablet into a sleek self-check-in kiosk that validates passes, checks signed waivers, and speeds members straight into class.',
      seoTitle: 'Deploy QR Check-In Kiosks & 1-Tap Attendance on STUVIN | STUVIN',
      seoDescription:
        'Learn how to configure STUVIN 1-tap rosters and tablet QR check-in kiosks to validate passes and eliminate front-desk queues.',
      sections: [
        {
          heading: '1. Two Flexible Check-In Modes Built Into STUVIN',
          paragraphs: [
            'Combine assisted and self-service check-in depending on your studio layout and lobby traffic:',
          ],
          bullets: [
            '1-Tap Roster Attendance: Front-desk staff or instructors tap each name to verify arrival instantly.',
            'Self-Service QR Kiosk: Place an iPad or Android tablet at the entrance so members scan their Portal QR code in two seconds.',
          ],
        },
        {
          heading: '2. Automatic Pre-Class Validation Safeguards',
          paragraphs: [
            'Every scan verifies three rules in real time: active reservation for the upcoming class, valid pass balance, and completed digital waiver—flagging exceptions immediately for reception assistance.',
          ],
        },
        {
          heading: '3. Smooth Walk-In Additions Right From the Roster',
          paragraphs: [
            'When a spontaneous walk-in arrives for a class with open spots, add them directly from the attendance view and deduct a credit or settle via POS in one seamless step.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-thiet-lap-waiver-dien-tu-va-form-khao-sat-suc-khoe-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/pilates-curtain-bg.jpg',
    featuredImageAltVi: 'Huấn luyện viên nắm rõ thể trạng học viên trước khi hướng dẫn tập Pilates',
    daysAgo: 22,
    tags: ['operations', 'crm-leads', 'yoga-pilates'],
    vi: {
      title: 'Thiết Lập Biểu Mẫu Miễn Trừ Trách Nhiệm (Waiver) & Phiếu Sức Khỏe Điện Tử Trên STUVIN',
      excerpt:
        'Chấm dứt cảnh lưu trữ hàng nghìn tờ giấy ký tay dễ thất lạc. Hướng dẫn tạo bản Waiver điện tử có giá trị lưu vết và phiếu khảo sát thể trạng tự động gửi trước buổi tập đầu.',
      seoTitle: 'Thiết Lập Waiver Điện Tử & Phiếu Sức Khỏe Trên STUVIN | STUVIN',
      seoDescription:
        'Hướng dẫn tạo bản miễn trừ trách nhiệm điện tử (Digital Waiver) và biểu mẫu khảo sát sức khỏe (Intake Form) gắn hồ sơ khách hàng trên STUVIN.',
      sections: [
        {
          heading: '1. Soạn thảo mẫu Waiver chuẩn cho studio Yoga, Pilates & Fitness',
          paragraphs: [
            'Trong mục Khách hàng > Biểu mẫu & Waiver (Forms & Waivers) trên STUVIN, bạn có thể nhập nội dung cam kết sức khỏe, nội quy phòng tập, quy định an toàn thiết bị và bật chế độ chữ ký điện tử trực tiếp trên màn hình cảm ứng hoặc điện thoại.',
          ],
        },
        {
          heading: '2. Tạo Phiếu Khảo Sát Thể Trạng (Intake Form) tùy chỉnh',
          paragraphs: [
            'Thêm các câu hỏi quan trọng giúp HLV hiểu sâu về học viên trước khi vào lớp:',
          ],
          bullets: [
            'Mục tiêu tập luyện chính (giảm đau vai gáy, tăng sức bền, phục hồi sau sinh, giảm cân).',
            'Tiền sử chấn thương cột sống, khớp gối, cổ tay hoặc tình trạng mang thai.',
            'Thông tin người liên hệ khẩn cấp (Emergency Contact).',
          ],
        },
        {
          heading: '3. Tự động yêu cầu ký trước buổi tập đầu tiên và lưu trữ tập trung',
          paragraphs: [
            'Khi kích hoạt chế độ bắt buộc, STUVIN tự động gửi đường dẫn ký Waiver ngay sau khi khách đặt buổi đầu tiên. Bản PDF có chữ ký, ngày giờ và địa chỉ IP được lưu vĩnh viễn trong hồ sơ khách hàng và hiển thị nhãn xanh "Đã ký Waiver" ngay trên danh sách lớp.',
          ],
        },
      ],
    },
    en: {
      title: 'Setting Up Digital Waivers & Health Intake Forms on STUVIN',
      excerpt:
        'Ditch filing cabinets full of paper clipboards. Create timestamped digital liability waivers and custom health intake forms synced directly to member profiles.',
      seoTitle: 'Digital Waivers & Health Intake Forms Setup on STUVIN | STUVIN',
      seoDescription:
        'Configure mandatory e-signed waivers and customizable health intake questionnaires that automatically attach to student profiles on STUVIN.',
      sections: [
        {
          heading: '1. Publish Your Studio Liability Waiver Electronically',
          paragraphs: [
            'Inside Customers > Forms & Waivers on STUVIN, paste your studio’s safety guidelines, health declarations, and liability release, then enable mobile finger-drawn e-signatures.',
          ],
        },
        {
          heading: '2. Build Custom Health & Goal Intake Questionnaires',
          paragraphs: [
            'Capture vital coaching context before a newcomer’s first session:',
          ],
          bullets: [
            'Primary wellness goals (posture improvement, core strength, postpartum recovery, stress relief).',
            'Prior spinal, knee, shoulder, or wrist injuries and prenatal considerations.',
            'Verified emergency contact details.',
          ],
        },
        {
          heading: '3. Enforce Pre-Class Completion With Roster Visibility',
          paragraphs: [
            'STUVIN automatically prompts first-time bookers to sign online before arriving, archives the timestamped record permanently on their profile, and displays a clear green verified status on class rosters.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-tuy-chinh-cong-hoc-vien-customer-portal-va-ten-mien-rieng',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/multi-location-curtain-bg.jpg',
    featuredImageAltVi: 'Quản lý studio kiểm tra trải nghiệm Cổng Học Viên thương hiệu riêng trên tablet',
    daysAgo: 25,
    tags: ['booking', 'marketing', 'studio-growth'],
    vi: {
      title: 'Tùy Chỉnh Cổng Học Viên (Customer Portal) & Gắn Tên Miền Riêng Thương Hiệu Trên STUVIN',
      excerpt:
        'Mang đến trải nghiệm đặt lịch, xem số buổi tập và mua gói mang đậm dấu ấn riêng của studio bạn trên tên miền chính chủ với vài phút cài đặt trên STUVIN.',
      seoTitle: 'Tùy Chỉnh Customer Portal & Tên Miền Riêng Trên STUVIN | STUVIN',
      seoDescription:
        'Hướng dẫn cấu hình giao diện Cổng Học Viên, nhúng lịch tập vào website và trỏ tên miền riêng (Custom Domain) trên STUVIN.',
      sections: [
        {
          heading: '1. Cá nhân hóa giao diện Cổng Học Viên theo bộ nhận diện studio',
          paragraphs: [
            'Tại mục Cổng Khách Hàng (Customer Portal) trên STUVIN, tải lên logo sắc nét, ảnh bìa không gian phòng tập và chọn bảng màu chủ đạo để toàn bộ trải nghiệm đặt lịch hòa quyện liền mạch với thẩm mỹ thương hiệu của bạn.',
          ],
        },
        {
          heading: '2. Học viên có thể tự làm gì trên STUVIN Customer Portal?',
          paragraphs: [
            'Trao quyền tự phục vụ 24/7 giúp giảm hơn 70% tin nhắn hỏi lịch lặp đi lặp lại tại quầy lễ tân:',
          ],
          bullets: [
            'Xem thời khóa biểu trực tiếp, lọc theo chi nhánh, bộ môn và huấn luyện viên.',
            'Đặt chỗ, chọn vị trí máy/thảm, tham gia danh sách chờ hoặc hủy lịch trong khung giờ cho phép.',
            'Theo dõi số buổi tập còn lại, ngày hết hạn thẻ, lịch sử hóa đơn và mã QR check-in cá nhân.',
            'Mua mới hoặc gia hạn gói tập trực tiếp bằng VietQR.',
          ],
        },
        {
          heading: '3. Gắn tên miền riêng (Custom Domain) & nhúng vào website hiện có',
          paragraphs: [
            'Bạn có thể sử dụng subdomain có sẵn từ STUVIN hoặc trỏ tên miền riêng như book.tenstudio.vn bằng một bản ghi CNAME đơn giản, tự động cấp chứng chỉ bảo mật HTTPS SSL miễn phí.',
          ],
        },
      ],
    },
    en: {
      title: 'Customizing Your Branded Customer Portal & Custom Domain on STUVIN',
      excerpt:
        'Deliver a cohesive, branded self-service booking experience on your own studio domain in minutes—cutting routine front-desk inquiries by over 70%.',
      seoTitle: 'Customizing STUVIN Customer Portal & Custom Domain | STUVIN',
      seoDescription:
        'Walkthrough for branding your STUVIN Customer Portal, enabling 24/7 member self-service, and connecting a custom HTTPS booking domain.',
      sections: [
        {
          heading: '1. Match Your Portal to Your Studio Visual Identity',
          paragraphs: [
            'In Studio Settings > Customer Portal, upload your high-res logo, lobby hero imagery, and signature brand color so members enjoy a seamless branded journey from website to class check-in.',
          ],
        },
        {
          heading: '2. Everything Members Can Self-Serve 24/7',
          paragraphs: [
            'Empowering members to manage routine actions eliminates repetitive lobby and DM questions:',
          ],
          bullets: [
            'Browse live timetables filtered by branch, modality, and instructor.',
            'Reserve spots, pick Reformer positions, join Smart Waitlists, or early-cancel within policy.',
            'Inspect remaining class credits, expiry dates, invoice receipts, and personal QR check-in passes.',
            'Purchase or renew packages anytime with automated VietQR checkout.',
          ],
        },
        {
          heading: '3. Connect a Custom Domain With Automatic HTTPS',
          paragraphs: [
            'Use your included STUVIN subdomain or point a custom domain like book.yourstudio.com via a single CNAME record—complete with automated SSL provisioning.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-xay-dung-kich-ban-marketing-automation-tren-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/crm-marketing-automation.jpg',
    featuredImageAltVi: 'Thiết lập luồng Marketing Automation tự động trên nền tảng STUVIN',
    daysAgo: 28,
    tags: ['automation', 'marketing', 'giu-chan-hoc-vien'],
    vi: {
      title: 'Tạo Kịch Bản Marketing Automation Nhắc Lịch & Chăm Sóc Gia Hạn Trên STUVIN',
      excerpt:
        'Thiết lập một lần, vận hành tự động quanh năm. Hướng dẫn chi tiết cách tạo 5 luồng chăm sóc tự động cốt lõi trong phân hệ Marketing STUVIN.',
      seoTitle: 'Hướng Dẫn Tạo Kịch Bản Marketing Automation Trên STUVIN | STUVIN',
      seoDescription:
        'Cách thiết lập 5 luồng tự động hóa quan trọng nhất trên STUVIN: Chào mừng khách mới, Chuyển đổi tập thử, Nhắc gia hạn, Chúc mừng sinh nhật và Win-Back.',
      sections: [
        {
          heading: '1. Cấu trúc một quy tắc Automation trên STUVIN (Trigger – Condition – Action)',
          paragraphs: [
            'Mỗi kịch bản tự động trong mục Marketing > Automation của STUVIN gồm 3 thành phần trực quan: Sự kiện kích hoạt (Trigger), Điều kiện lọc (Condition) và Hành động gửi tin (Email / Thông báo đẩy).',
          ],
        },
        {
          heading: '2. Năm kịch bản mẫu nên bật ngay trong tuần đầu sử dụng',
          paragraphs: [
            'STUVIN cung cấp sẵn các mẫu nội dung song ngữ để chủ studio kích hoạt nhanh chỉ với vài bước chỉnh sửa:',
          ],
          bullets: [
            'Chào mừng hội viên mới: Gửi ngay khi tạo tài khoản kèm hướng dẫn chuẩn bị trước buổi tập.',
            'Chăm sóc sau buổi tập thử đầu tiên: Tự động gửi sau 2 giờ kết thúc lớp kèm ưu đãi nâng cấp gói.',
            'Nhắc sắp hết buổi / sắp hết hạn: Kích hoạt khi còn 2 buổi hoặc trước ngày hết hạn 7 ngày.',
            'Chúc mừng sinh nhật & mốc 50 buổi tập: Tự động đính kèm mã quà tặng riêng.',
            'Kéo lại học viên ngủ đông: Gửi lời hỏi thăm ấm áp khi học viên vắng mặt 14 ngày liên tiếp.',
          ],
        },
        {
          heading: '3. Đo lường hiệu quả mở tin và tỷ lệ chuyển đổi trực tiếp',
          paragraphs: [
            'Mỗi luồng Automation đều thống kê rõ số lượt gửi, tỷ lệ mở và số đơn mua gói phát sinh để bạn tối ưu tiêu đề và ưu đãi theo dữ liệu thật.',
          ],
        },
      ],
    },
    en: {
      title: 'Building Automated Reminder & Renewal Workflows in STUVIN Marketing',
      excerpt:
        'Set them once and let STUVIN nurture every member year-round. Follow this step-by-step setup for five essential studio automation journeys.',
      seoTitle: 'Marketing Automation Setup Guide on STUVIN | STUVIN',
      seoDescription:
        'Build five high-impact studio automations on STUVIN: New Member Welcome, Post-Trial Follow-Up, Renewal Nudges, Milestones, and Win-Back.',
      sections: [
        {
          heading: '1. Understanding Trigger–Condition–Action Workflows',
          paragraphs: [
            'Inside Marketing > Automation on STUVIN, every lifecycle flow pairs an event Trigger with smart audience Conditions and personalized Email or Push Actions.',
          ],
        },
        {
          heading: '2. Five Must-Have Journeys to Activate in Week One',
          paragraphs: [
            'Start with STUVIN’s proven templates tailored for boutique wellness studios:',
          ],
          bullets: [
            'New Member Welcome: Fires on signup with arrival instructions and waiver reminder.',
            'Post-Trial Conversion: Fires 2 hours after a newcomer’s first class with an intro upgrade offer.',
            'Low-Credit & Expiry Nudge: Fires at 2 credits remaining or 7 days before expiration.',
            'Birthday & 50-Class Milestone: Celebrates progress with an automatic personal reward code.',
            '14-Day Win-Back: Re-engages active pass holders who miss two consecutive weeks.',
          ],
        },
        {
          heading: '3. Track Delivery, Opens & Revenue Attribution',
          paragraphs: [
            'Review open rates and direct pass conversions per workflow on STUVIN so you continuously sharpen subject lines and timing.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-quan-ly-crm-leads-va-hop-thu-da-kenh-inbox-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/fitness-training-studio.jpg',
    featuredImageAltVi: 'Đội ngũ tư vấn và huấn luyện viên quản lý khách hàng tiềm năng tại studio',
    daysAgo: 31,
    tags: ['crm-leads', 'marketing', 'operations'],
    vi: {
      title: 'Quản Lý Phễu CRM Leads & Hộp Thư Tập Trung (Unified Inbox) Trên STUVIN',
      excerpt:
        'Tập trung toàn bộ khách hàng tiềm năng, lịch sử trao đổi và ghi chú tư vấn về một nơi duy nhất để đội ngũ bán hàng không bao giờ bỏ sót cơ hội chốt gói.',
      seoTitle: 'Hướng Dẫn CRM Leads & Unified Inbox Trên STUVIN | STUVIN',
      seoDescription:
        'Cách sử dụng bảng phễu CRM Leads, phân công nhân viên tư vấn và hộp thư tập trung Unified Inbox trên nền tảng STUVIN.',
      sections: [
        {
          heading: '1. Gom khách hàng tiềm năng tự động vào STUVIN CRM',
          paragraphs: [
            'Mọi khách hàng để lại thông tin trên biểu mẫu tư vấn website, đăng ký nhận ưu đãi thử hoặc được lễ tân nhập nhanh tại quầy đều tự động tạo thẻ Lead trong mục CRM > Leads trên STUVIN.',
          ],
        },
        {
          heading: '2. Phân công phụ trách, đặt nhắc lịch gọi lại và kéo thả trạng thái',
          paragraphs: [
            'Quản lý dễ dàng gán từng Lead cho nhân viên tư vấn phụ trách, gắn thẻ nguồn khách (Facebook Ads, Google Maps, Bạn bè giới thiệu) và đặt nhắc hẹn chăm sóc lại sau buổi tập thử.',
          ],
          bullets: [
            'Theo dõi tỷ lệ chuyển đổi theo từng nguồn marketing để phân bổ ngân sách chính xác.',
            'Xem trọn vẹn dòng thời gian tương tác (Customer Timeline) trên một màn hình duy nhất.',
            'Chuyển đổi Lead thành hồ sơ Hội Viên chính thức chỉ bằng 1 chạm khi khách mua gói.',
          ],
        },
        {
          heading: '3. Phối hợp ca sáng – ca chiều liền mạch qua STUVIN Inbox',
          paragraphs: [
            'Với Unified Inbox, toàn bộ tin nhắn hỗ trợ và ghi chú nội bộ giữa các nhân viên đều được lưu gắn liền với hồ sơ khách, giúp phản hồi nhanh, nhất quán và chuyên nghiệp.',
          ],
        },
      ],
    },
    en: {
      title: 'Managing Your CRM Lead Pipeline & Unified Inbox on STUVIN',
      excerpt:
        'Keep every prospect inquiry, trial follow-up task, and staff conversation organized in one place so zero qualified studio leads slip away.',
      seoTitle: 'STUVIN CRM Lead Pipeline & Unified Inbox Guide | STUVIN',
      seoDescription:
        'Learn how to capture leads, assign follow-up owners, track conversion sources, and collaborate inside STUVIN Unified Inbox.',
      sections: [
        {
          heading: '1. Capture Every Prospect Automatically Into STUVIN CRM',
          paragraphs: [
            'Web inquiry forms, trial landing pages, and walk-in desk inquiries automatically populate CRM > Leads with source attribution intact.',
          ],
        },
        {
          heading: '2. Assign Owners, Set Follow-Up Tasks & Move Pipeline Stages',
          paragraphs: [
            'Assign each inquiry to a staff member, tag acquisition channels (Google Maps, Instagram, Referral), and schedule follow-up reminders right after trial attendance.',
          ],
          bullets: [
            'Compare conversion rates across marketing channels to optimize ad spend.',
            'Inspect complete conversation and attendance timelines on one unified profile.',
            'Convert warm leads into full Member profiles automatically upon package checkout.',
          ],
        },
        {
          heading: '3. Hand Off Conversations Seamlessly With Unified Inbox',
          paragraphs: [
            'Shared Inbox threads and internal staff notes guarantee that every front-desk shift responds promptly with full context.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-thiet-lap-chuong-trinh-loyalty-va-ma-gioi-thieu-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/yoga-curtain-bg.jpg',
    featuredImageAltVi: 'Hội viên Yoga thân thiết tham gia chương trình Loyalty và giới thiệu bạn bè',
    daysAgo: 34,
    tags: ['loyalty', 'giu-chan-hoc-vien', 'marketing'],
    vi: {
      title: 'Thiết Lập Điểm Thưởng Loyalty & Liên Kết Giới Thiệu Hội Viên Trên STUVIN',
      excerpt:
        'Hướng dẫn cấu hình quy tắc cộng điểm theo buổi tập, tạo danh mục phần thưởng hấp dẫn và bật chương trình Referral tự động trên STUVIN.',
      seoTitle: 'Hướng Dẫn Loyalty & Referral Trên STUVIN | STUVIN',
      seoDescription:
        'Các bước cài đặt quy tắc tích điểm thưởng, hạng thành viên và chia sẻ liên kết giới thiệu bạn bè trên STUVIN Loyalty.',
      sections: [
        {
          heading: '1. Cấu hình quy tắc tích điểm thưởng (Earn Rules)',
          paragraphs: [
            'Truy cập mục Loyalty trong STUVIN Dashboard để thiết lập số điểm thưởng tương ứng cho từng hoạt động: điểm danh lớp học (+10 điểm), gia hạn gói tập (+50 điểm), mua sản phẩm POS (+1 điểm mỗi 10.000đ) và giới thiệu bạn mới (+100 điểm).',
          ],
        },
        {
          heading: '2. Thiết lập danh mục đổi quà (Redeem Rewards)',
          paragraphs: [
            'Tạo các phần thưởng thiết thực mà học viên thực sự mong đợi để thúc đẩy động lực đi tập đều đặn:',
          ],
          bullets: [
            '200 điểm: Đổi 1 phần nước uống/trà thảo mộc hoặc 1 đôi tất bám Pilates.',
            '500 điểm: Đổi 1 vé mời bạn tập chung (Guest Pass) hoặc voucher giảm 150.000đ.',
            '1.000 điểm: Đổi 1 buổi PT 1:1 trải nghiệm hoặc tặng thêm 2 buổi vào gói hiện tại.',
          ],
        },
        {
          heading: '3. Kích hoạt mã giới thiệu cá nhân trên Cổng Học Viên',
          paragraphs: [
            'Khi bật chương trình Referral, mỗi hội viên sẽ thấy ngay liên kết giới thiệu của riêng mình trên STUVIN Portal để gửi cho bạn bè qua Zalo hoặc Messenger, kèm bảng theo dõi số bạn đã tham gia và phần thưởng đã nhận.',
          ],
        },
      ],
    },
    en: {
      title: 'Setting Up Loyalty Points, Reward Tiers & Member Referrals on STUVIN',
      excerpt:
        'Configure automated point earning rules, irresistible studio rewards, and trackable member referral links directly inside STUVIN Loyalty.',
      seoTitle: 'STUVIN Loyalty & Referral Setup Guide | STUVIN',
      seoDescription:
        'Step-by-step instructions to launch automated points, reward redemptions, and member referral links inside STUVIN.',
      sections: [
        {
          heading: '1. Define Automated Point Earning Rules',
          paragraphs: [
            'Open Loyalty in your STUVIN Dashboard to reward consistent engagement automatically: class check-ins (+10 pts), early renewals (+50 pts), POS retail purchases, and verified referrals (+100 pts).',
          ],
        },
        {
          heading: '2. Curate High-Appeal Redemption Rewards',
          paragraphs: [
            'Offer tangible studio perks that reinforce healthy workout streaks:',
          ],
          bullets: [
            '200 pts: Complimentary hydration drink or boutique grip socks.',
            '500 pts: Free Guest Pass for a friend or retail discount voucher.',
            '1,000 pts: Bonus class credits or a complimentary 1-on-1 private intro session.',
          ],
        },
        {
          heading: '3. Activate Personal Referral Links in the Customer Portal',
          paragraphs: [
            'Once enabled, every member sees a unique shareable referral link and live reward tracker directly inside their STUVIN Portal.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-xay-dung-cong-dong-va-thu-vien-video-vod-tren-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/vod-online-filming.jpg',
    featuredImageAltVi: 'Huấn luyện viên ghi hình bài tập để đăng tải lên thư viện VOD STUVIN',
    daysAgo: 37,
    tags: ['cong-dong-vod', 'retention', 'studio-growth'],
    vi: {
      title: 'Xây Dựng Cộng Đồng Nội Bộ & Phân Quyền Thư Viện Video VOD Theo Hạng Thẻ Trên STUVIN',
      excerpt:
        'Khám phá cách tổ chức không gian STUVIN Community riêng tư cho học viên và đăng tải bộ sưu tập video tập luyện theo yêu cầu (VOD) gắn quyền truy cập theo gói tập.',
      seoTitle: 'Hướng Dẫn STUVIN Community & Thư Viện Video VOD | STUVIN',
      seoDescription:
        'Cách tạo nhóm cộng đồng học viên, lên lịch bài đăng và phân quyền thư viện video VOD theo hạng gói hội viên trên STUVIN.',
      sections: [
        {
          heading: '1. Thiết lập không gian Cộng Đồng (Community) gắn kết học viên',
          paragraphs: [
            'Thay vì để thông báo bị trôi mất trong các nhóm chat đông người, STUVIN Community mang đến không gian bài đăng gọn gàng, sạch sẽ ngay trong Cổng Học Viên. Bạn có thể chia theo chủ đề: Thông báo lịch lớp, Thử thách 30 ngày, Chia sẻ dinh dưỡng và Góc hỏi đáp kỹ thuật cùng HLV.',
          ],
        },
        {
          heading: '2. Tạo Bộ Sưu Tập Video Tập Luyện (Media & VOD Collections)',
          paragraphs: [
            'Vào mục Media > Collections để sắp xếp video thành các chuỗi bài tập mạch lạc như "Pilates 15 phút tại nhà", "Giãn cơ cho dân văn phòng" hoặc "Thiền thở buổi tối".',
          ],
          bullets: [
            'Gắn quyền truy cập theo hạng thẻ: Miễn phí cho hội viên Unlimited hoặc mở khóa bằng gói Digital VOD.',
            'Tự động thu hồi quyền truy cập khi gói tập hết hạn để bảo vệ bản quyền nội dung của studio.',
            'Theo dõi lượt xem để biết chủ đề video nào học viên yêu thích nhất.',
          ],
        },
      ],
    },
    en: {
      title: 'Launching Your Member Community & Tier-Gated VOD Library on STUVIN',
      excerpt:
        'Build a focused private member space with STUVIN Community and deliver tier-gated Video On-Demand (VOD) collections tied automatically to active memberships.',
      seoTitle: 'STUVIN Community & Tier-Gated VOD Setup Guide | STUVIN',
      seoDescription:
        'Learn how to organize private Community channels and publish membership-gated Video On-Demand collections inside STUVIN.',
      sections: [
        {
          heading: '1. Organize Clean, Distraction-Free Community Channels',
          paragraphs: [
            'Replace noisy messaging apps with STUVIN Community right inside your Customer Portal. Create dedicated spaces for Studio Announcements, 30-Day Challenges, Nutrition Tips, and Form Q&A with instructors.',
          ],
        },
        {
          heading: '2. Publish Curated Video Collections With Automatic Tier Gating',
          paragraphs: [
            'Inside Media > Collections, group workouts into structured playlists such as "15-Minute Desk Mobility," "Travel Pilates Core," and "Evening Breathwork."',
          ],
          bullets: [
            'Bind collections directly to active Unlimited or Digital VOD membership tiers.',
            'Automatically revoke playback access if a membership lapses—protecting your proprietary content.',
            'Track playback engagement to guide future filming topics.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-doc-hieu-bao-cao-doanh-thu-va-retention-tren-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/studio-analytics-dashboard.jpg',
    featuredImageAltVi: 'Chủ studio phân tích biểu đồ doanh thu và tỷ lệ giữ chân trên STUVIN Analytics',
    daysAgo: 40,
    tags: ['analytics', 'tai-chinh-studio', 'retention'],
    vi: {
      title: 'Đọc Hiểu Dashboard Báo Cáo Doanh Thu, Tỷ Lệ Lấp Đầy & Giữ Chân Trên STUVIN',
      excerpt:
        'Hướng dẫn khai thác triệt để phân hệ STUVIN Analytics: từ báo cáo doanh thu thực thu, hiệu suất từng lớp/HLV đến biểu đồ giữ chân theo nhóm hội viên (Retention Cohort).',
      seoTitle: 'Hướng Dẫn Đọc Hiểu Báo Cáo STUVIN Analytics | STUVIN',
      seoDescription:
        'Cách theo dõi báo cáo doanh thu, tỷ lệ lấp đầy lớp, hiệu suất HLV và biểu đồ giữ chân hội viên trên STUVIN Analytics.',
      sections: [
        {
          heading: '1. Tổng quan Dashboard thời gian thực (Live KPIs)',
          paragraphs: [
            'Ngay khi đăng nhập STUVIN Analytics, chủ studio nắm trọn 4 nhóm chỉ số trong nháy mắt: Doanh thu trong tháng so với tháng trước, Số hội viên hoạt động (Active Members), Tỷ lệ lấp đầy lớp trung bình và Số lượng gói sắp hết hạn trong 14 ngày tới.',
          ],
        },
        {
          heading: '2. Phân tích hiệu suất theo bộ môn, khung giờ và huấn luyện viên',
          paragraphs: [
            'Sử dụng bộ lọc theo chi nhánh và khoảng thời gian để trả lời nhanh những câu hỏi điều hành quan trọng nhất:',
          ],
          bullets: [
            'Bộ môn nào đang mang lại doanh thu và tỷ lệ lấp đầy cao nhất?',
            'Khung giờ nào thường xuyên kín chỗ và cần nhân bản thêm ca mới?',
            'HLV nào có tỷ lệ học viên quay lại (Repeat Attendance) cao nhất?',
          ],
        },
        {
          heading: '3. Đọc biểu đồ Giữ Chân (Retention & Engagement Report)',
          paragraphs: [
            'Báo cáo tương tác phân nhóm hội viên theo tần suất tập trong 30 ngày gần nhất và xuất danh sách những hội viên giảm nhịp tập để đội ngũ chăm sóc liên hệ kịp thời.',
          ],
        },
      ],
    },
    en: {
      title: 'Mastering Revenue, Utilization & Retention Dashboards in STUVIN Analytics',
      excerpt:
        'Turn live studio numbers into confident weekly decisions—from cash-vs-recognized revenue and class fill rates to member retention cohorts.',
      seoTitle: 'Guide to STUVIN Analytics, Revenue & Retention Reports | STUVIN',
      seoDescription:
        'Learn how to read live KPI dashboards, class fill rate reports, instructor performance, and retention cohorts inside STUVIN Analytics.',
      sections: [
        {
          heading: '1. Reading Your Executive Live KPI Snapshot',
          paragraphs: [
            'Open STUVIN Analytics to monitor four high-signal numbers at a glance: Month-to-Date Revenue vs. Prior Period, Active Members, Average Class Utilization, and Memberships Expiring Within 14 Days.',
          ],
        },
        {
          heading: '2. Drill Into Modality, Time-Slot & Instructor Performance',
          paragraphs: [
            'Filter by branch and custom date range to answer critical operational questions instantly:',
          ],
          bullets: [
            'Which class formats generate the highest fill rates and net margin?',
            'Which peak windows consistently overflow waitlists and warrant additional sessions?',
            'Which instructors drive the strongest repeat student attendance?',
          ],
        },
        {
          heading: '3. Act Early With Engagement & Retention Reports',
          paragraphs: [
            'STUVIN highlights slipping attendance cohorts so managers can export or message at-risk members directly before renewal dates pass.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-quan-ly-da-chi-nhanh-va-the-lien-chi-nhanh-network-pass-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/multi-branch-franchise.jpg',
    featuredImageAltVi: 'Hệ thống phòng tập đa chi nhánh kết nối đồng bộ trên STUVIN',
    daysAgo: 43,
    tags: ['da-chi-nhanh', 'operations', 'analytics'],
    vi: {
      title: 'Quản Lý Đa Chi Nhánh & Cấu Hình Thẻ Tập Liên Cơ Sở (Network Pass) Trên STUVIN',
      excerpt:
        'Hướng dẫn mở thêm cơ sở mới trong cùng tổ chức, cấu hình gói tập dùng chung toàn chuỗi (Network Pass) và theo dõi báo cáo hợp nhất trên STUVIN.',
      seoTitle: 'Hướng Dẫn Đa Chi Nhánh & Network Pass Trên STUVIN | STUVIN',
      seoDescription:
        'Cách thêm chi nhánh mới, cấu hình thẻ tập liên cơ sở (Network Pass) và xem báo cáo hợp nhất đa cơ sở trên STUVIN.',
      sections: [
        {
          heading: '1. Thêm cơ sở mới chỉ trong 5 phút trong cùng Workspace',
          paragraphs: [
            'Vào mục Địa điểm (Locations) > Thêm cơ sở mới để khai báo địa chỉ, giờ mở cửa, danh sách phòng tập và tài khoản nhận thanh toán riêng (hoặc dùng chung tài khoản công ty mẹ) cho chi nhánh mới.',
          ],
        },
        {
          heading: '2. Cấu hình Thẻ Liên Chi Nhánh (Network Pass / All-Access)',
          paragraphs: [
            'Khi tạo gói tập trên STUVIN, bạn linh hoạt chọn phạm vi sử dụng:',
          ],
          bullets: [
            'Gói Đơn Cơ Sở (Single-Location): Giá dễ tiếp cận, chỉ đặt lớp tại chi nhánh đăng ký.',
            'Gói Liên Chi Nhánh (All-Access / Network Pass): Hội viên tự do đặt lớp tại mọi cơ sở trong chuỗi với mức giá nâng cấp cao hơn 15–20%.',
            'Hệ thống tự động ghi nhận doanh thu và lượt điểm danh về đúng chi nhánh thực tế phục vụ học viên.',
          ],
        },
        {
          heading: '3. Xem báo cáo hợp nhất (Franchise Rollup) cho Ban Giám Đốc',
          paragraphs: [
            'Bộ lọc đa chi nhánh trên STUVIN Analytics cho phép so sánh song song doanh thu, tỷ lệ lấp đầy và tốc độ tăng trưởng hội viên giữa từng cơ sở theo thời gian thực.',
          ],
        },
      ],
    },
    en: {
      title: 'Managing Multiple Branches & Cross-Location Network Passes on STUVIN',
      excerpt:
        'Add new studio locations inside one workspace, launch All-Access Network Passes, and monitor consolidated branch rollups effortlessly on STUVIN.',
      seoTitle: 'Multi-Location & Network Pass Guide on STUVIN | STUVIN',
      seoDescription:
        'Step-by-step setup for adding branches, configuring cross-location Network Passes, and reviewing franchise rollup reports on STUVIN.',
      sections: [
        {
          heading: '1. Provision a New Studio Branch in Five Minutes',
          paragraphs: [
            'Visit Locations > Add Branch inside your STUVIN workspace to configure address, operating hours, rooms, and either shared corporate or branch-specific settlement settings.',
          ],
        },
        {
          heading: '2. Configure Single-Branch vs. All-Access Network Passes',
          paragraphs: [
            'Define branch eligibility cleanly per offering on STUVIN:',
          ],
          bullets: [
            'Single-Location Pass: Accessible pricing valid at the member’s home studio.',
            'All-Access Network Pass: Premium tier (+15–20%) letting members book seamlessly across every location.',
            'Accurate cross-branch attendance attribution for transparent branch P&L reporting.',
          ],
        },
        {
          heading: '3. Compare Branches Side by Side With Rollup Analytics',
          paragraphs: [
            'Executive rollup dashboards compare revenue, class fill rates, and retention across every location in real time.',
          ],
        },
      ],
    },
  },
  {
    slug: 'huong-dan-phan-quyen-doi-ngu-va-quan-ly-ho-so-gia-dinh-tren-stuvin',
    categorySlug: 'huong-dan-stuvin',
    featuredImage: '/images/blog/dance-academy-class.jpg',
    featuredImageAltVi: 'Huấn luyện viên và đội ngũ điều phối lớp học tại học viện hiện đại',
    daysAgo: 46,
    tags: ['operations', 'crm-leads', 'dance'],
    vi: {
      title: 'Thiết Lập Phân Quyền Nhân Sự (RBAC) & Tài Khoản Phụ Huynh – Học Viên Nhí Trên STUVIN',
      excerpt:
        'Hướng dẫn mời thành viên đội ngũ đúng vai trò (Admin, Operator, Front Desk, Instructor) và cách liên kết hồ sơ gia đình cho các lớp thiếu nhi trên STUVIN.',
      seoTitle: 'Hướng Dẫn Phân Quyền RBAC & Hồ Sơ Gia Đình Trên STUVIN | STUVIN',
      seoDescription:
        'Cách phân quyền đội ngũ vận hành theo vai trò chuẩn RBAC và tạo liên kết tài khoản Phụ huynh – Học viên nhí trên STUVIN.',
      sections: [
        {
          heading: '1. Mời nhân sự và gán vai trò phân quyền (RBAC) chính xác',
          paragraphs: [
            'Vào mục Đội ngũ (Team) > Mời thành viên, nhập email nhân sự và chọn đúng vai trò cùng phạm vi chi nhánh được phép truy cập:',
          ],
          bullets: [
            'Owner / Admin: Toàn quyền quản trị tổ chức, tài chính và bảo mật.',
            'Operator / Manager: Điều phối lịch lớp, gói tập, tồn kho và chốt công HLV.',
            'Front Desk: Điểm danh, bán hàng POS và chăm sóc khách tại quầy.',
            'Instructor: Xem lịch dạy cá nhân, điểm danh lớp được gán và xem phiếu lương.',
          ],
        },
        {
          heading: '2. Liên kết Tài Khoản Phụ Huynh Bảo Lãnh & Học Viên Nhí',
          paragraphs: [
            'Trong hồ sơ của Phụ huynh trên STUVIN, chọn tab Quan hệ Gia đình (Relationships) > Thêm thành viên phụ thuộc để tạo hoặc liên kết hồ sơ của từng bé. Phụ huynh sẽ dùng 1 tài khoản duy nhất để đặt lịch, ký Waiver đại diện và thanh toán học phí cho tất cả các con.',
          ],
        },
        {
          heading: '3. Thu hồi quyền truy cập tức thì khi nhân sự nghỉ việc',
          paragraphs: [
            'Chỉ cần một thao tác vô hiệu hóa tài khoản trong mục Team, nhân sự nghỉ việc sẽ lập tức ngắt phiên đăng nhập mà toàn bộ lịch sử hóa đơn và nhật ký chăm sóc khách hàng vẫn được bảo toàn nguyên vẹn.',
          ],
        },
      ],
    },
    en: {
      title: 'Setting Up Team Permissions (RBAC) & Parent-Child Family Accounts on STUVIN',
      excerpt:
        'Invite staff with branch-scoped roles (Owner, Manager, Front Desk, Instructor) and link Parent-Guardian family profiles cleanly on STUVIN.',
      seoTitle: 'Team RBAC & Parent-Child Accounts Setup Guide | STUVIN',
      seoDescription:
        'Configure secure role-based staff permissions and linked Parent-Guardian family profiles for youth classes inside STUVIN.',
      sections: [
        {
          heading: '1. Invite Staff With Role-Based & Branch-Scoped Permissions',
          paragraphs: [
            'Open Team > Invite Member, enter their email, and assign the exact operational role and branch scope needed:',
          ],
          bullets: [
            'Owner / Admin: Full governance over organization settings, finance, and security.',
            'Operations Manager: Manages timetables, offerings, inventory, and payroll approval.',
            'Front Desk: Check-ins, POS sales, and daily lobby hospitality without bulk export rights.',
            'Instructor: Views assigned rosters, takes attendance, and accesses personal pay stubs.',
          ],
        },
        {
          heading: '2. Link Parent-Guardian & Dependent Youth Profiles',
          paragraphs: [
            'Inside a parent’s profile, open Family Relationships > Add Dependent to link one or more children. Parents can book classes, sign minor waivers, and settle tuition for every child from one Customer Portal login.',
          ],
        },
        {
          heading: '3. Revoke Access Instantly During Staff Offboarding',
          paragraphs: [
            'Deactivating a departing team member immediately revokes active sessions while preserving complete audit trails for past invoices, check-ins, and customer notes.',
          ],
        },
      ],
    },
  },
]
