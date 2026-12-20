/** Durable transactional email delivery for STUVIN. */
import { createHash, createHmac } from "node:crypto";
import { invoiceReminderDispatchPolicy } from "@stuvin/finance";
import { withTenantContext, type EmailDispatch } from "@stuvin/db";
import {
  EmailJournal,
  EmailJournalError,
  ResendJournalTransport,
  BrevoJournalTransport,
  SmtpJournalTransport,
  emailPayloadKeys,
  renderStuvinEmail,
  renderPlatformEmail,
  type EmailAuthority,
  type EmailJournalProvider,
  type JournalEmailTransport,
  type EmailPayloadKeys,
  type StuvinEmailTemplateKey,
  type StuvinEmailVariables,
  type StuvinEmailLocale,
  type StuvinPlatformEmailKey,
  type StuvinPlatformEmailVariables,
  type StuvinPlatformEmailLocale,
  type RenderedEmail,
  type RenderedPlatformEmail,
} from "@stuvin/notification";

export interface EmailCommandContext {
  authority: EmailAuthority;
  commandKey: string;
  expiresAt?: Date;
}
export interface SendEmailPayload extends EmailCommandContext {
  purpose: string;
  recipientEmail: string;
  subject: string;
  bodyHtml?: string;
  bodyText?: string;
}
export interface SendStuvinEmailOptions<
  T extends StuvinEmailTemplateKey,
> extends EmailCommandContext {
  templateKey: T;
  to: string;
  locale?: StuvinEmailLocale;
  variables: StuvinEmailVariables[T];
}
export interface SendStuvinPlatformEmailOptions<
  T extends StuvinPlatformEmailKey,
> extends EmailCommandContext {
  templateKey: T;
  to: string;
  locale?: StuvinPlatformEmailLocale;
  variables: StuvinPlatformEmailVariables[T];
}
export interface EmailDeliveryRuntime {
  journal: EmailJournal;
  keys: EmailPayloadKeys;
  sender: string;
  provider?: EmailJournalProvider;
  transport: JournalEmailTransport | null;
}

export interface EmailProviderReadiness {
  configuredProvider: string;
  activeProvider: EmailJournalProvider | null;
  from: string | null;
  payloadEncryptionReady: boolean;
  webhookSecretConfigured: boolean;
  resend: { configured: boolean; from: string | null };
  brevo: { configured: boolean; from: string | null; available: boolean };
  smtp: { configured: boolean; host: string | null; port: number | null; from: string | null };
}

function isRealKey(val?: string | null): boolean {
  const s = val?.trim();
  if (!s) return false;
  const lower = s.toLowerCase();
  return !lower.includes("placeholder") && !lower.includes("changeme") && !lower.includes("your_");
}

export function resolveSmtpConfigFromEnv(env: NodeJS.ProcessEnv = process.env) {
  const host = (env.SMTP_HOST?.trim() || env.BREVO_SMTP_HOST?.trim() || "") || null;
  const rawPort = env.SMTP_PORT?.trim() || env.BREVO_SMTP_PORT?.trim();
  const parsedPort = rawPort ? Number(rawPort) : 587;
  const port = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 587;
  const user = (env.SMTP_USER?.trim() || env.BREVO_SMTP_USER?.trim() || "") || undefined;
  const pass = (env.SMTP_PASS?.trim() || env.BREVO_SMTP_PASS?.trim() || "") || undefined;
  const secure = env.SMTP_SECURE === "true" || port === 465;
  const configured = Boolean(host && (user ? Boolean(pass) : true));
  return { configured, host, port, secure, user, pass };
}

function resolveRuntimeEmailEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  if (
    env.EMAIL_PAYLOAD_ENCRYPTION_KEY_ID &&
    env.EMAIL_PAYLOAD_ENCRYPTION_KEY
  ) {
    return env;
  }
  if (
    env.VITEST !== "true" &&
    (env.NODE_ENV !== "production" || env.ALLOW_LOCAL_DATABASE === "true")
  ) {
    const seed = env.BETTER_AUTH_SECRET?.trim() || env.AUTH_SECRET?.trim();
    if (seed && seed.length >= 16) {
      return {
        ...env,
        EMAIL_PAYLOAD_ENCRYPTION_KEY_ID:
          env.EMAIL_PAYLOAD_ENCRYPTION_KEY_ID || "local-dev-v1",
        EMAIL_PAYLOAD_ENCRYPTION_KEY:
          env.EMAIL_PAYLOAD_ENCRYPTION_KEY ||
          createHmac("sha256", seed)
            .update("stuvin:email-payload-key:v1")
            .digest("hex"),
      };
    }
  }
  return env;
}

/**
 * Inspects email delivery readiness across Resend, Brevo REST API, and standard SMTP
 * (compatible with both STUVIN Cloud and self-hosted STUVIN Community).
 * Never returns secrets.
 */
export function resolveEmailProviderReadiness(
  env: NodeJS.ProcessEnv = process.env,
): EmailProviderReadiness {
  let payloadEncryptionReady = false;
  try {
    emailPayloadKeys(resolveRuntimeEmailEnv(env));
    payloadEncryptionReady = true;
  } catch {
    /* report readiness without leaking keys */
  }

  const from = env.EMAIL_FROM?.trim() || null;
  const fromBrevo = env.EMAIL_FROM_BREVO?.trim() || from;
  const configuredProvider = (env.EMAIL_PROVIDER ?? "resend").trim().toLowerCase();
  const resendConfigured = isRealKey(env.RESEND_API_KEY);
  const brevoConfigured = isRealKey(env.BREVO_API_KEY);
  const smtp = resolveSmtpConfigFromEnv(env);

  let activeProvider: EmailJournalProvider | null = null;
  if (configuredProvider === "resend") {
    activeProvider = resendConfigured ? "RESEND" : null;
  } else if (configuredProvider === "brevo") {
    activeProvider = brevoConfigured ? "BREVO" : null;
  } else if (configuredProvider === "smtp") {
    activeProvider = smtp.configured ? "SMTP" : null;
  } else if (configuredProvider === "auto") {
    activeProvider = resendConfigured
      ? "RESEND"
      : brevoConfigured
        ? "BREVO"
        : smtp.configured
          ? "SMTP"
          : null;
  }

  return {
    configuredProvider,
    activeProvider,
    from,
    payloadEncryptionReady,
    webhookSecretConfigured: isRealKey(env.EMAIL_RESEND_WEBHOOK_SECRET),
    resend: {
      configured: Boolean(payloadEncryptionReady && from && resendConfigured),
      from: resendConfigured ? from : null,
    },
    brevo: {
      configured: Boolean(payloadEncryptionReady && fromBrevo && brevoConfigured),
      from: brevoConfigured ? fromBrevo : null,
      available: true,
    },
    smtp: {
      configured: Boolean(payloadEncryptionReady && from && smtp.configured),
      host: smtp.configured ? smtp.host : null,
      port: smtp.configured ? smtp.port : null,
      from: smtp.configured ? from : null,
    },
  };
}

/**
 * Build a standalone transport without requiring EmailJournal encryption keys
 * (used for pre-auth flows such as Sign-up OTP verification).
 */
export function resolveDirectEmailTransport(
  env: NodeJS.ProcessEnv = process.env,
): { transport: JournalEmailTransport; provider: EmailJournalProvider; sender: string } | null {
  const configuredProvider = (env.EMAIL_PROVIDER ?? "resend").trim().toLowerCase();
  const sender = env.EMAIL_FROM?.trim() || "STUVIN <noreply@stuvin.com>";
  const brevoSender = env.EMAIL_FROM_BREVO?.trim() || sender;
  const resendKey = isRealKey(env.RESEND_API_KEY) ? env.RESEND_API_KEY!.trim() : null;
  const brevoKey = isRealKey(env.BREVO_API_KEY) ? env.BREVO_API_KEY!.trim() : null;
  const smtp = resolveSmtpConfigFromEnv(env);

  const tryResend = () =>
    resendKey ? { transport: new ResendJournalTransport(resendKey), provider: "RESEND" as const, sender } : null;
  const tryBrevo = () =>
    brevoKey ? { transport: new BrevoJournalTransport(brevoKey), provider: "BREVO" as const, sender: brevoSender } : null;
  const trySmtp = () =>
    smtp.configured && smtp.host
      ? {
          transport: new SmtpJournalTransport({
            host: smtp.host,
            port: smtp.port,
            secure: smtp.secure,
            user: smtp.user,
            pass: smtp.pass,
          }),
          provider: "SMTP" as const,
          sender,
        }
      : null;

  if (configuredProvider === "resend") return tryResend();
  if (configuredProvider === "brevo") return tryBrevo();
  if (configuredProvider === "smtp") return trySmtp();
  if (configuredProvider === "auto") return tryResend() ?? tryBrevo() ?? trySmtp();
  return null;
}
export interface EmailDeliveryResult {
  success: boolean;
  queued: boolean;
  logId: string;
  status: EmailDispatch["state"];
  deliveryConfirmed: boolean;
  providerMessageId: string | null;
  errorCode: string | null;
  message: string;
}
export function emailCommandKey(purpose: string, ...facts: string[]): string {
  if (
    !/^[A-Za-z0-9._-]{1,80}$/.test(purpose) ||
    !facts.length ||
    facts.some((value) => !value)
  )
    throw new EmailJournalError("EMAIL_COMMAND_INVALID");
  return `${purpose}:${createHash("sha256").update(JSON.stringify(facts)).digest("hex")}`;
}
export function createEmailDeliveryRuntime(): EmailDeliveryRuntime {
  const keys = emailPayloadKeys(resolveRuntimeEmailEnv(process.env));
  const journal = new EmailJournal(keys, undefined, invoiceReminderDispatchPolicy);
  const sender = process.env.EMAIL_FROM?.trim();
  if (!sender) throw new EmailJournalError("EMAIL_SENDER_NOT_CONFIGURED");

  const configuredProvider = (process.env.EMAIL_PROVIDER ?? "resend").trim().toLowerCase();
  if (!["resend", "brevo", "smtp", "auto"].includes(configuredProvider)) {
    throw new EmailJournalError("EMAIL_PROVIDER_UNSUPPORTED");
  }

  const direct = resolveDirectEmailTransport(process.env);
  const provider: EmailJournalProvider =
    direct?.provider ??
    (configuredProvider === "brevo"
      ? "BREVO"
      : configuredProvider === "smtp"
        ? "SMTP"
        : "RESEND");

  return {
    journal,
    keys,
    sender: direct?.sender ?? sender,
    provider,
    transport: direct?.transport ?? null,
  };
}
export function emailDeliveryResult(receipt: {
  id: string;
  state: EmailDispatch["state"];
  success: boolean;
  providerMessageId: string | null;
  errorCode: string | null;
}): EmailDeliveryResult {
  const messages: Record<EmailDispatch["state"], string> = {
    PENDING: "Yêu cầu email đã được lưu và đang chờ gửi.",
    PROCESSING: "Yêu cầu gửi email đang được xử lý.",
    SENT: "Dịch vụ email đã chấp nhận yêu cầu. Chưa có xác nhận giao thư.",
    DELIVERED: "Dịch vụ email đã xác nhận giao thư.",
    REJECTED: "Dịch vụ email đã từ chối yêu cầu.",
    UNKNOWN: "Chưa xác định kết quả gửi. Cần đối soát trước khi gửi lại.",
    EXPIRED: "Nội dung email đã hết hạn gửi.",
    CANCELLED: "Yêu cầu email đã bị hủy.",
    BOUNCED: "Dịch vụ email báo không thể giao thư.",
    FAILED: "Dịch vụ email xác nhận giao thư thất bại.",
    COMPLAINED: "Người nhận đã báo cáo thư là spam.",
  };
  return {
    success: receipt.success,
    queued: true,
    logId: receipt.id,
    status: receipt.state,
    deliveryConfirmed: receipt.state === "DELIVERED",
    providerMessageId: receipt.providerMessageId,
    errorCode: receipt.errorCode,
    message: messages[receipt.state],
  };
}
export async function sendEmailWithDeliveryLog(
  payload: SendEmailPayload,
  runtime = createEmailDeliveryRuntime(),
): Promise<EmailDeliveryResult> {
  const queued = await runtime.journal.enqueue(payload.authority, {
    commandKey: payload.commandKey,
    purpose: payload.purpose,
    provider: runtime.provider ?? runtime.transport?.provider ?? "RESEND",
    expiresAt: payload.expiresAt ?? new Date(Date.now() + 86400_000),
    payload: {
      from: runtime.sender,
      to: payload.recipientEmail,
      subject: payload.subject,
      ...(payload.bodyHtml ? { html: payload.bodyHtml } : {}),
      ...(payload.bodyText ? { text: payload.bodyText } : {}),
    },
  });
  return emailDeliveryResult(
    runtime.transport
      ? await runtime.journal.dispatch(
          payload.authority,
          queued.id,
          runtime.transport,
        )
      : queued,
  );
}
export async function sendStuvinEmail<T extends StuvinEmailTemplateKey>(
  options: SendStuvinEmailOptions<T>,
  runtime?: EmailDeliveryRuntime,
): Promise<EmailDeliveryResult & { rendered: RenderedEmail }> {
  if (options.templateKey === "password_reset_request") {
    if (
      !options.expiresAt ||
      options.expiresAt.getTime() <= Date.now() ||
      options.expiresAt.getTime() > Date.now() + 3600_000 ||
      !("expirationHours" in options.variables) ||
      options.variables.expirationHours !== 1
    )
      throw new EmailJournalError("EMAIL_RESET_EXPIRY_REQUIRED");
  }
  let locale: StuvinEmailLocale = options.locale ?? "vi";
  if (!options.locale && options.authority.kind === "TENANT") {
    const organizationId = options.authority.organizationId;
    const org = await withTenantContext(organizationId, (tx) =>
      tx.organization.findUnique({
        where: { id: organizationId },
        select: { locale: true },
      }),
    );
    if (!org) throw new EmailJournalError("EMAIL_STUDIO_NOT_FOUND");
    locale = org.locale.toLowerCase().startsWith("en") ? "en" : "vi";
  }
  const rendered = renderStuvinEmail({
    templateKey: options.templateKey,
    locale,
    variables: options.variables,
  });
  const delivery = await sendEmailWithDeliveryLog(
    {
      authority: options.authority,
      commandKey: options.commandKey,
      ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}),
      purpose: options.templateKey,
      recipientEmail: options.to,
      subject: rendered.subject,
      bodyHtml: rendered.html,
      bodyText: rendered.text,
    },
    runtime,
  );
  return { ...delivery, rendered };
}
export async function sendStuvinPlatformEmail<T extends StuvinPlatformEmailKey>(
  options: SendStuvinPlatformEmailOptions<T>,
  runtime?: EmailDeliveryRuntime,
): Promise<EmailDeliveryResult & { rendered: RenderedPlatformEmail }> {
  const rendered = renderPlatformEmail({
    templateKey: options.templateKey,
    locale: options.locale ?? "vi",
    variables: options.variables,
  });
  const delivery = await sendEmailWithDeliveryLog(
    {
      authority: options.authority,
      commandKey: options.commandKey,
      ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}),
      purpose: options.templateKey,
      recipientEmail: options.to,
      subject: rendered.subject,
      bodyHtml: rendered.html,
      bodyText: rendered.text,
    },
    runtime,
  );
  return { ...delivery, rendered };
}
export async function resendFailedEmail(
  logId: string,
  authority: EmailAuthority,
  commandKey: string,
  runtime = createEmailDeliveryRuntime(),
): Promise<EmailDeliveryResult> {
  let receipt;
  try {
    receipt = await runtime.journal.get(authority, logId);
  } catch (error) {
    if (
      !(error instanceof EmailJournalError) ||
      error.code !== "EMAIL_DISPATCH_NOT_FOUND"
    )
      throw error;
    const legacy =
      authority.kind === "TENANT"
        ? await withTenantContext(authority.organizationId, (tx) =>
            tx.emailDeliveryLog.findFirst({
              where: { id: logId, organizationId: authority.organizationId },
              select: { id: true },
            }),
          )
        : null;
    if (legacy)
      throw new EmailJournalError(
        "LEGACY_EMAIL_PAYLOAD_RECONCILIATION_REQUIRED",
      );
    throw error;
  }
  // A stale resume may arrive after the worker or signed receipt has completed the command.
  if (
    ["SENT", "DELIVERED", "BOUNCED", "FAILED", "COMPLAINED"].includes(
      receipt.state,
    )
  )
    return emailDeliveryResult(receipt);
  if (
    !["PENDING", "REJECTED", "PROCESSING", "SENT", "UNKNOWN"].includes(
      receipt.state,
    )
  )
    throw new EmailJournalError("EMAIL_RETRY_NOT_ALLOWED");
  if (!runtime.transport) return emailDeliveryResult(receipt);
  if (receipt.state === "PENDING" || receipt.state === "PROCESSING")
    return emailDeliveryResult(
      await runtime.journal.dispatch(authority, logId, runtime.transport),
    );
  return emailDeliveryResult(
    await runtime.journal.retryRejected(
      authority,
      logId,
      runtime.transport,
      commandKey,
    ),
  );
}
