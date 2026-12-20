"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  ArrowLeft,
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  ClockCounterClockwise,
  EnvelopeSimple,
  Eye,
  FunnelSimple,
  GlobeHemisphereWest,
  Info,
  PaperPlaneTilt,
  ShieldCheck,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { authClient } from "@/lib/auth-client";
import {
  emailJournalFilters,
  type EmailJournalDetail,
  type EmailJournalFilter,
  type EmailJournalList,
} from "@/lib/email-journal-types";
import styles from "./email-journal.module.css";
import { EmailProviderReview } from "./email-provider-review";

const labels: Record<string, [string, string]> = {
  ALL: ["Tất cả", "All"],
  ATTENTION: ["Cần đối soát", "Needs review"],
  PENDING: ["Chờ gửi", "Queued"],
  PROCESSING: ["Đang gửi", "Sending"],
  SENT: ["Đã tiếp nhận", "Accepted"],
  DELIVERED: ["Đã giao", "Delivered"],
  REJECTED: ["Bị từ chối", "Rejected"],
  UNKNOWN: ["Chưa xác định", "Unconfirmed"],
  EXPIRED: ["Hết hạn", "Expired"],
  CANCELLED: ["Đã hủy", "Cancelled"],
  BOUNCED: ["Bị trả lại", "Bounced"],
  FAILED: ["Giao thất bại", "Delivery failed"],
  COMPLAINED: ["Có khiếu nại", "Complaint"],
  APPLIED: ["Đã cập nhật", "Applied"],
  IGNORED: ["Đã xét, giữ trạng thái", "Reviewed, state retained"],
  RECEIVED: ["Chờ đối chiếu", "Awaiting correlation"],
  CONFLICT: ["Thông tin mâu thuẫn", "Conflicting evidence"],
};

function label(value: string, en: boolean) {
  return labels[value]?.[en ? 1 : 0] ?? value;
}

function statusTone(value: string): "success" | "info" | "warning" | "danger" | "neutral" {
  switch (value) {
    case "DELIVERED":
    case "APPLIED":
      return "success";
    case "SENT":
    case "PROCESSING":
      return "info";
    case "PENDING":
    case "UNKNOWN":
    case "RECEIVED":
    case "ATTENTION":
      return "warning";
    case "BOUNCED":
    case "FAILED":
    case "REJECTED":
    case "COMPLAINED":
    case "CONFLICT":
      return "danger";
    default:
      return "neutral";
  }
}

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal });
  const body = await response.json();
  if (!response.ok)
    throw new Error(
      typeof body.error === "string"
        ? body.error
        : "Không thể tải nhật ký email.",
    );
  return body as T;
}

function merge<T extends { id: string }>(previous: T[], incoming: T[]) {
  const ids = new Set(previous.map((row) => row.id));
  return [...previous, ...incoming.filter((row) => !ids.has(row.id))];
}

export function EmailJournalClient() {
  const en = useLocale() === "en";
  const { data: session, isPending } = authClient.useSession();
  if (!session?.user.id)
    return (
      <div className={styles.page}>
        <p role="status" className={styles.statusCard}>
          {isPending
            ? en
              ? "Checking your session…"
              : "Đang xác minh phiên đăng nhập…"
            : en
              ? "Sign in to view email history."
              : "Vui lòng đăng nhập để xem nhật ký email."}
        </p>
      </div>
    );
  // Reset private data and outstanding requests when the authenticated account changes.
  return <JournalView key={session.user.id} en={en} />;
}

function JournalView({ en }: { en: boolean }) {
  const [filter, setFilter] = useState<EmailJournalFilter>("ALL");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [refresh, setRefresh] = useState(0);
  const [list, setList] = useState<EmailJournalList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<EmailJournalDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const detailRequest = useRef<AbortController | null>(null);
  const detailTitle = useRef<HTMLHeadingElement | null>(null);
  const reviewTrigger = useRef<HTMLButtonElement | null>(null);
  const activeCursor = cursors.at(-1);

  const formatter = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(en ? "en-GB" : "vi-VN", {
        dateStyle: "short",
        timeStyle: "medium",
        timeZone: list?.timezone || "UTC",
      });
    } catch {
      return new Intl.DateTimeFormat(en ? "en-GB" : "vi-VN", {
        dateStyle: "short",
        timeStyle: "medium",
        timeZone: "UTC",
      });
    }
  }, [en, list?.timezone]);

  const date = (value: string | null) => {
    if (!value) return "—";
    try {
      return formatter.format(new Date(value));
    } catch {
      return new Date(value).toISOString();
    }
  };

  useEffect(() => {
    const request = new AbortController();
    const params = new URLSearchParams({ filter });
    if (activeCursor) params.set("cursor", activeCursor);
    setLoading(true);
    setError("");
    read<EmailJournalList>(`/api/inbox/email-journal?${params}`, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setList(result);
      })
      .catch((reason) => {
        if (!request.signal.aborted) {
          setList(null);
          setError(
            reason instanceof Error
              ? reason.message
              : "Không thể tải nhật ký email.",
          );
        }
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, [filter, activeCursor, refresh]);

  const loadDetail = useCallback(
    (
      id: string,
      part?: "attempts" | "receipts" | "verifications",
      after?: string | number | null,
    ) => {
      detailRequest.current?.abort();
      const request = new AbortController();
      detailRequest.current = request;
      const params = new URLSearchParams();
      if (after != null)
        params.set(
          part === "attempts"
            ? "attemptAfter"
            : part === "verifications"
              ? "verificationCursor"
              : "receiptCursor",
          String(after),
        );
      setDetailLoading(true);
      setDetailError("");
      if (!part)
        setDetail((previous) => (previous?.item.id === id ? previous : null));
      read<EmailJournalDetail>(
        `/api/inbox/email-journal/${encodeURIComponent(id)}${params.size ? `?${params}` : ""}`,
        request.signal,
      )
        .then((result) => {
          if (request.signal.aborted) return;
          setDetail((previous) => {
            if (!part || previous?.item.id !== id) return result;
            return {
              ...previous,
              item: result.item,
              ...(part === "attempts"
                ? {
                    attempts: merge(previous.attempts, result.attempts),
                    nextAttempt: result.nextAttempt,
                  }
                : part === "receipts"
                  ? {
                      receipts: merge(previous.receipts, result.receipts),
                      nextReceipt: result.nextReceipt,
                    }
                  : {
                      verifications: merge(
                        previous.verifications,
                        result.verifications,
                      ),
                      nextVerification: result.nextVerification,
                    }),
            };
          });
        })
        .catch((reason) => {
          if (!request.signal.aborted)
            setDetailError(
              reason instanceof Error
                ? reason.message
                : "Không thể tải chi tiết email.",
            );
        })
        .finally(() => {
          if (!request.signal.aborted) setDetailLoading(false);
        });
    },
    [],
  );

  useEffect(() => {
    if (selected) {
      loadDetail(selected);
    } else setDetail(null);
    return () => detailRequest.current?.abort();
  }, [selected, refresh, loadDetail]);

  useEffect(() => {
    if (selected) detailTitle.current?.focus();
  }, [selected]);

  return (
    <div className={styles.page}>
      <Link href="/inbox" className={styles.back}>
        <ArrowLeft size={14} weight="bold" aria-hidden="true" />
        <span>{en ? "Inbox" : "Hộp thư"}</span>
      </Link>

      <header className={styles.heading}>
        <div className={styles.headingMain}>
          <div className={styles.titleRow}>
            <h1>{en ? "Email delivery review" : "Đối soát email"}</h1>
            <span className={styles.eyebrowBadge}>
              <EnvelopeSimple size={13} weight="bold" aria-hidden="true" />
              STUVIN Mail
            </span>
          </div>
          <p>
            {en
              ? "Review send attempts and verified delivery events."
              : "Đối chiếu các lần gửi và sự kiện giao thư đã xác minh."}
          </p>
        </div>

        <button
          type="button"
          className={styles.btnSecondary}
          onClick={() => setRefresh((value) => value + 1)}
          disabled={loading || detailLoading}
        >
          <ArrowsClockwise
            size={15}
            weight="bold"
            aria-hidden="true"
            className={loading || detailLoading ? styles.spin : undefined}
          />
          {en ? "Refresh" : "Làm mới"}
        </button>
      </header>

      <div className={styles.notice}>
        <Info size={18} weight="fill" aria-hidden="true" className={styles.noticeIcon} />
        <span>
          {en
            ? "Accepted means the provider received the email. Delivered requires delivery evidence. Conflicting evidence remains flagged for review."
            : "Đã tiếp nhận là nhà cung cấp đã nhận thư. Đã giao cần có bằng chứng giao thư. Thông tin mâu thuẫn sẽ được giữ lại để đối soát."}
        </span>
      </div>

      <div className={styles.toolbar}>
        <label>
          <FunnelSimple size={15} weight="bold" aria-hidden="true" />
          <span>{en ? "Status" : "Trạng thái"}</span>
          <select
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value as EmailJournalFilter);
              setCursors([null]);
              setSelected(null);
            }}
          >
            {emailJournalFilters.map((value) => (
              <option key={value} value={value}>
                {label(value, en)}
              </option>
            ))}
          </select>
        </label>
        {list ? (
          <span className={styles.timezoneChip}>
            <GlobeHemisphereWest size={14} weight="bold" aria-hidden="true" />
            <span>
              {en ? "Studio time zone" : "Múi giờ studio"}: {list.timezone}
            </span>
          </span>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className={styles.error}>
          <WarningCircle size={18} weight="bold" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      {loading ? (
        <p role="status" className={styles.statusCard}>
          {en ? "Loading email history…" : "Đang tải nhật ký email…"}
        </p>
      ) : list?.items.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <EnvelopeSimple size={22} weight="duotone" />
          </span>
          <p style={{ margin: 0 }}>
            {en
              ? "No emails match this filter."
              : "Chưa có email phù hợp với bộ lọc."}
          </p>
        </div>
      ) : list ? (
        <>
          <div
            className={`${styles.scroll} ${styles.desktopHistory}`}
            role="region"
            aria-label={en ? "Email history" : "Nhật ký email"}
            tabIndex={0}
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{en ? "Created" : "Thời gian tạo"}</th>
                  <th>{en ? "Email" : "Email"}</th>
                  <th>{en ? "Status" : "Trạng thái"}</th>
                  <th>{en ? "Attempts" : "Số lần gửi"}</th>
                  <th>
                    <span className={styles.srOnly}>
                      {en ? "Actions" : "Thao tác"}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((row) => (
                  <tr key={row.id} aria-selected={selected === row.id}>
                    <td>{date(row.createdAt)}</td>
                    <td>
                      <strong id={`email-subject-${row.id}`}>
                        {row.subject ??
                          (en
                            ? "Preview unavailable"
                            : "Không còn bản xem trước")}
                      </strong>
                      <span className={styles.secondary}>
                        {row.recipientEmail ??
                          (en
                            ? "Recipient preview unavailable"
                            : "Không còn bản xem trước người nhận")}
                      </span>
                    </td>
                    <td>
                      <div className={styles.statusStack}>
                        <span
                          className={styles.badge}
                          data-tone={statusTone(row.status)}
                          data-attention={row.needsAttention}
                        >
                          {label(row.status, en)}
                        </span>
                        {row.needsAttention ? (
                          <span className={styles.attentionTag}>
                            <WarningCircle size={12} weight="bold" aria-hidden="true" />
                            <span>{label("ATTENTION", en)}</span>
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <span className={styles.attemptPill}>{row.attemptCount}</span>
                    </td>
                    <td>
                      {list.canInspect ? (
                        <button
                          type="button"
                          className={styles.btnReview}
                          onClick={(event) => {
                            reviewTrigger.current = event.currentTarget;
                            setSelected(row.id);
                          }}
                          aria-describedby={`email-subject-${row.id}`}
                          aria-pressed={selected === row.id}
                        >
                          <Eye size={14} weight="bold" aria-hidden="true" />
                          {en ? "Review" : "Đối chiếu"}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul
            className={styles.mobileHistory}
            aria-label={en ? "Email history" : "Nhật ký email"}
          >
            {list.items.map((row) => (
              <li key={row.id}>
                <span className={styles.secondary}>{date(row.createdAt)}</span>
                <strong>
                  {row.subject ??
                    (en ? "Preview unavailable" : "Không còn bản xem trước")}
                </strong>
                <span className={styles.secondary}>
                  {row.recipientEmail ??
                    (en
                      ? "Recipient preview unavailable"
                      : "Không còn bản xem trước người nhận")}
                </span>
                <div className={styles.mobileStatus}>
                  <span
                    className={styles.badge}
                    data-tone={statusTone(row.status)}
                    data-attention={row.needsAttention}
                  >
                    {label(row.status, en)}
                  </span>
                  {row.needsAttention ? (
                    <span className={styles.attentionTag}>
                      <WarningCircle size={12} weight="bold" aria-hidden="true" />
                      <span>{label("ATTENTION", en)}</span>
                    </span>
                  ) : null}
                </div>
                <div className={styles.mobileActions}>
                  <span>
                    {en ? "Attempts" : "Số lần gửi"}: {row.attemptCount}
                  </span>
                  {list.canInspect ? (
                    <button
                      type="button"
                      className={styles.btnReview}
                      aria-pressed={selected === row.id}
                      onClick={(event) => {
                        reviewTrigger.current = event.currentTarget;
                        setSelected(row.id);
                      }}
                    >
                      <Eye size={14} weight="bold" aria-hidden="true" />
                      {en ? "Review" : "Đối chiếu"}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          <nav
            className={styles.pagination}
            aria-label={en ? "Email pages" : "Phân trang email"}
          >
            <span className={styles.paginationLabel}>
              {en ? "Page" : "Trang"} {cursors.length}
            </span>
            <div className={styles.paginationControls}>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={loading || cursors.length < 2}
                onClick={() => {
                  setCursors((previous) => previous.slice(0, -1));
                  setSelected(null);
                }}
              >
                <CaretLeft size={14} weight="bold" aria-hidden="true" />
                {en ? "Previous" : "Trang trước"}
              </button>
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={loading || !list.nextCursor}
                onClick={() => {
                  if (list.nextCursor)
                    setCursors((previous) => [...previous, list.nextCursor]);
                  setSelected(null);
                }}
              >
                {en ? "Next" : "Trang sau"}
                <CaretRight size={14} weight="bold" aria-hidden="true" />
              </button>
            </div>
          </nav>
        </>
      ) : null}

      {selected ? (
        <section
          className={styles.detail}
          aria-labelledby="email-review-title"
          aria-busy={detailLoading}
        >
          <div className={styles.heading}>
            <div className={styles.titleRow}>
              <span className={styles.iconBox} aria-hidden="true">
                <ShieldCheck size={20} weight="bold" />
              </span>
              <h2 id="email-review-title" ref={detailTitle} tabIndex={-1}>
                {en ? "Delivery evidence" : "Bằng chứng gửi và giao thư"}
              </h2>
            </div>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => {
                setSelected(null);
                reviewTrigger.current?.focus();
              }}
            >
              <X size={14} weight="bold" aria-hidden="true" />
              {en ? "Close details" : "Đóng chi tiết"}
            </button>
          </div>

          {detailError ? (
            <p role="alert" className={styles.error}>
              <WarningCircle size={18} weight="bold" aria-hidden="true" />
              <span>{detailError}</span>
            </p>
          ) : null}

          {detailLoading && !detail ? (
            <p role="status" className={styles.mutedText}>
              {en ? "Loading evidence…" : "Đang tải bằng chứng…"}
            </p>
          ) : null}

          {detail ? (
            <>
              {detail.item.historyPurgedAt ? (
                <div className={styles.notice}>
                  <Info size={17} weight="fill" aria-hidden="true" className={styles.noticeIcon} />
                  <span>
                    {en
                      ? "Detailed history from this closed case reached its 180-day retention limit. Newer events, if any, appear below."
                      : "Lịch sử chi tiết của vụ đã kết thúc này đã đến hạn lưu 180 ngày. Các sự kiện mới hơn, nếu có, được hiển thị bên dưới."}
                  </span>
                </div>
              ) : null}

              {detail.item.needsAttention ? (
                <div className={`${styles.notice} ${styles.noticeWarning}`}>
                  <WarningCircle size={17} weight="fill" aria-hidden="true" className={styles.noticeIcon} />
                  <span>
                    {detail.item.errorCode === "EMAIL_HISTORY_PROOF_MISSING"
                      ? en
                        ? "Send-attempt evidence is incomplete. This case is being retained for an administrator to review."
                        : "Lịch sử xác nhận lần gửi chưa đầy đủ. Hồ sơ đang được giữ lại để quản trị viên đối soát."
                      : en
                        ? "This email needs review. Verify the provider message identifiers and events below before deciding what to do next."
                        : "Email này cần đối soát. Hãy kiểm tra mã thư của nhà cung cấp và các sự kiện bên dưới trước khi quyết định bước xử lý."}
                  </span>
                </div>
              ) : null}

              <dl className={styles.facts}>
                {(
                  [
                    [en ? "Status" : "Trạng thái", label(detail.item.status, en), false],
                    [en ? "Journal ID" : "Mã nhật ký", detail.item.id, true],
                    [en ? "Provider" : "Nhà cung cấp", detail.item.provider, false],
                    [
                      en ? "Provider message ID" : "Mã thư nhà cung cấp",
                      detail.item.providerMessageId ?? "—",
                      true,
                    ],
                    [en ? "Accepted at" : "Tiếp nhận lúc", date(detail.item.sentAt), false],
                    [en ? "Delivered at" : "Giao thư lúc", date(detail.item.deliveredAt), false],
                    [
                      en ? "Delivery verified at" : "Xác minh giao thư lúc",
                      date(detail.item.deliveryConfirmedAt),
                      false,
                    ],
                    [
                      en ? "Reason code" : "Mã nguyên nhân",
                      detail.item.errorCode ?? "—",
                      true,
                    ],
                  ] as const
                ).map(([term, value, isMono]) => (
                  <div key={term} className={styles.factCard}>
                    <dt>{term}</dt>
                    <dd className={isMono ? styles.monoValue : undefined}>{value}</dd>
                  </div>
                ))}
              </dl>

              <EmailProviderReview
                key={selected}
                id={selected}
                en={en}
                verifications={detail.verifications}
                date={date}
                onChanged={() => setRefresh((value) => value + 1)}
                onEarlier={() =>
                  loadDetail(selected, "verifications", detail.nextVerification)
                }
                hasEarlier={Boolean(detail.nextVerification)}
                loading={detailLoading}
              />

              <div className={styles.detailSection}>
                <h3>
                  <PaperPlaneTilt size={16} weight="bold" aria-hidden="true" />
                  <span>{en ? "Send attempts" : "Các lần gửi"}</span>
                </h3>
                {detail.attempts.length ? (
                  <ol className={styles.timeline}>
                    {detail.attempts.map((attempt) => (
                      <li key={attempt.id}>
                        <strong>
                          #{attempt.number} · {label(attempt.state, en)}
                        </strong>
                        <span>
                          {date(attempt.startedAt)} → {date(attempt.completedAt)}
                        </span>
                        <span className={styles.monoValue}>
                          {attempt.providerMessageId ?? "—"}
                        </span>
                        {attempt.errorCode ? (
                          <code>{attempt.errorCode}</code>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className={styles.mutedText}>
                    {en
                      ? "No send attempts recorded."
                      : "Chưa ghi nhận lần gửi nào."}
                  </p>
                )}
                {detail.nextAttempt ? (
                  <div>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={detailLoading}
                      onClick={() =>
                        loadDetail(selected, "attempts", detail.nextAttempt)
                      }
                    >
                      {en ? "Load earlier attempts" : "Xem các lần gửi trước"}
                    </button>
                  </div>
                ) : null}
              </div>

              <div className={styles.detailSection}>
                <h3>
                  <ClockCounterClockwise size={16} weight="bold" aria-hidden="true" />
                  <span>
                    {en
                      ? "Verified provider events"
                      : "Sự kiện nhà cung cấp đã xác minh"}
                  </span>
                </h3>
                {detail.receipts.length ? (
                  <ol className={styles.timeline}>
                    {detail.receipts.map((receipt) => (
                      <li key={receipt.id}>
                        <strong>
                          {receipt.eventType} · {label(receipt.status, en)}
                        </strong>
                        <span>
                          {en ? "Occurred" : "Xảy ra"}: {date(receipt.occurredAt)}{" "}
                          · {en ? "Received" : "Nhận lúc"}:{" "}
                          {date(receipt.receivedAt)}
                        </span>
                        <span className={styles.monoValue}>
                          {en ? "Provider message" : "Mã thư"}:{" "}
                          {receipt.providerMessageId}
                        </span>
                        <span className={styles.monoValue}>
                          {en ? "Event ID" : "Mã sự kiện"}: {receipt.eventId}
                        </span>
                        {receipt.errorCode ? (
                          <code>{receipt.errorCode}</code>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className={styles.mutedText}>
                    {en
                      ? "No verified provider events are linked to this email."
                      : "Chưa có sự kiện đã xác minh liên kết với email này."}
                  </p>
                )}
                {detail.nextReceipt ? (
                  <div>
                    <button
                      type="button"
                      className={styles.btnSecondary}
                      disabled={detailLoading}
                      onClick={() =>
                        loadDetail(selected, "receipts", detail.nextReceipt)
                      }
                    >
                      {en ? "Load earlier events" : "Xem sự kiện trước"}
                    </button>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
