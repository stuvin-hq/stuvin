/**
 * email.adapter.ts — Email Adapters (Console & Resend) with Production Guardrails
 *
 * Rules:
 * 1. Implement ChannelAdapter contract for EMAIL channel.
 * 2. Default: configured Resend; missing credentials fail in every environment.
 * 3. Production environment:
 *    - ConsoleEmailAdapter is strictly PROHIBITED.
 *    - EMAIL_PROVIDER=resend without RESEND_API_KEY causes immediate startup failure.
 *    - Never silently fall back based on key presence.
 */

import nodemailer from "nodemailer";
import type {
  ChannelAdapter,
  SendPayload,
  SendResult,
} from "../notification.types.ts";
import {
  ProductionProviderError,
  NotificationSendRejectedError,
} from "../notification.types.ts";

export class ConsoleEmailAdapter implements ChannelAdapter {
  readonly channel = "EMAIL" as const;
  readonly providerName = "CONSOLE" as const;

  constructor(isProduction = process.env.NODE_ENV === "production") {
    if (isProduction) {
      throw new ProductionProviderError(
        "ConsoleEmailAdapter is strictly prohibited in production environment",
      );
    }
  }

  async send(payload: SendPayload): Promise<SendResult> {
    console.log(
      `[ConsoleEmailAdapter] Sending Email to ${payload.destination}:`,
    );
    console.log(`  Subject: ${payload.subject ?? "(No Subject)"}`);
    console.log(`  Body:\n${payload.body}\n`);
    return {
      providerMessageId: `console_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    };
  }
}

export class ResendEmailAdapter implements ChannelAdapter {
  readonly channel = "EMAIL" as const;
  readonly providerName = "RESEND" as const;

  constructor(
    private readonly apiKey: string,
    _isProduction = process.env.NODE_ENV === "production",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!apiKey?.trim()) {
      throw new ProductionProviderError(
        "RESEND_API_KEY is missing but required for Resend provider",
      );
    }
  }

  async send(payload: SendPayload): Promise<SendResult> {
    const fromEmail = process.env.EMAIL_FROM || "STUVIN <noreply@stuvin.com>";
    const idempotencyKey = payload.idempotencyKey;
    if (!idempotencyKey || idempotencyKey.length > 256) {
      throw new NotificationSendRejectedError(
        "A delivery-specific idempotency key of 1–256 characters is required",
      );
    }
    const response = await this.fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [payload.destination],
        subject: payload.subject ?? "Thông báo từ STUVIN",
        html:
          (payload.data as { bodyFormat?: string } | null)?.bodyFormat ===
          "TEXT"
            ? payload.body
                .replace(
                  /[&<>"']/g,
                  (char) =>
                    ({
                      "&": "&amp;",
                      "<": "&lt;",
                      ">": "&gt;",
                      '"': "&quot;",
                      "'": "&#39;",
                    })[char]!,
                )
                .replace(/\n/g, "<br>")
            : payload.body,
      }),
    });
    if (!response.ok) {
      const message = `Resend rejected email request (HTTP ${response.status})`;
      if (
        response.status >= 400 &&
        response.status < 500 &&
        response.status !== 408
      ) {
        throw new NotificationSendRejectedError(message);
      }
      throw new Error(message);
    }
    const data = (await response.json()) as { id?: unknown };
    if (typeof data.id !== "string" || !data.id.trim()) {
      throw new Error(
        "Resend acceptance response is missing the provider message ID",
      );
    }
    return { providerMessageId: data.id };
  }
}

export class BrevoEmailAdapter implements ChannelAdapter {
  readonly channel = "EMAIL" as const;
  readonly providerName = "INTERNAL" as const;
  readonly transportName = "BREVO" as const;

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!apiKey?.trim()) {
      throw new ProductionProviderError(
        "BREVO_API_KEY is missing but required for Brevo provider",
      );
    }
  }

  async send(payload: SendPayload): Promise<SendResult> {
    const fromRaw = process.env.EMAIL_FROM_BREVO || process.env.EMAIL_FROM || "STUVIN <noreply@stuvin.com>";
    const match = fromRaw.trim().match(/^(?:(.*)<)?([^<>]+)>?$/);
    const senderEmail = match?.[2]?.trim() || "noreply@stuvin.com";
    const senderName = match?.[1]?.trim().replace(/^["']|["']$/g, "") || "STUVIN";
    const isText = (payload.data as { bodyFormat?: string } | null)?.bodyFormat === "TEXT";
    const response = await this.fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        "api-key": this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: payload.destination }],
        subject: payload.subject ?? "Thông báo từ STUVIN",
        ...(isText ? { textContent: payload.body } : { htmlContent: payload.body }),
      }),
    });
    if (!response.ok) {
      const message = `Brevo rejected email request (HTTP ${response.status})`;
      if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        throw new NotificationSendRejectedError(message);
      }
      throw new Error(message);
    }
    const data = (await response.json()) as { messageId?: unknown };
    if (typeof data.messageId !== "string" || !data.messageId.trim()) {
      throw new Error("Brevo acceptance response is missing messageId");
    }
    return { providerMessageId: data.messageId };
  }
}

export class SmtpEmailAdapter implements ChannelAdapter {
  readonly channel = "EMAIL" as const;
  readonly providerName = "INTERNAL" as const;
  readonly transportName = "SMTP" as const;
  private readonly transporter: ReturnType<typeof nodemailer.createTransport>;

  constructor(options?: { host?: string; port?: number; secure?: boolean; user?: string; pass?: string }) {
    const host = (options?.host ?? process.env.SMTP_HOST ?? process.env.BREVO_SMTP_HOST ?? "").trim();
    const port = options?.port ?? Number(process.env.SMTP_PORT ?? process.env.BREVO_SMTP_PORT ?? 587);
    const secure = options?.secure ?? (process.env.SMTP_SECURE === "true" || port === 465);
    const user = (options?.user ?? process.env.SMTP_USER ?? process.env.BREVO_SMTP_USER ?? "").trim();
    const pass = (options?.pass ?? process.env.SMTP_PASS ?? process.env.BREVO_SMTP_PASS ?? "").trim();
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ProductionProviderError("SMTP_HOST and valid SMTP_PORT are required for SMTP provider");
    }
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });
  }

  async send(payload: SendPayload): Promise<SendResult> {
    const fromEmail = process.env.EMAIL_FROM || "STUVIN <noreply@stuvin.com>";
    const isText = (payload.data as { bodyFormat?: string } | null)?.bodyFormat === "TEXT";
    const info = await this.transporter.sendMail({
      from: fromEmail,
      to: payload.destination,
      subject: payload.subject ?? "Thông báo từ STUVIN",
      ...(isText ? { text: payload.body } : { html: payload.body }),
    });
    if (info.rejected && info.rejected.length > 0 && (!info.accepted || info.accepted.length === 0)) {
      throw new NotificationSendRejectedError("SMTP server rejected recipient");
    }
    return { providerMessageId: info.messageId || `smtp_${Date.now()}` };
  }
}

export function createEmailAdapter(
  envProvider = process.env.EMAIL_PROVIDER ?? "resend",
  apiKey = process.env.RESEND_API_KEY,
  isProduction = process.env.NODE_ENV === "production",
): ChannelAdapter {
  const provider = envProvider.toLowerCase();

  if (isProduction && provider === "console") {
    throw new ProductionProviderError(
      "EMAIL_PROVIDER=console is not allowed in production",
    );
  }

  if (provider === "resend") {
    return new ResendEmailAdapter(apiKey ?? "", isProduction);
  }

  if (provider === "brevo") {
    return new BrevoEmailAdapter(process.env.BREVO_API_KEY ?? "");
  }

  if (provider === "smtp") {
    return new SmtpEmailAdapter();
  }

  if (provider === "console") return new ConsoleEmailAdapter(isProduction);
  throw new ProductionProviderError(`Unsupported EMAIL_PROVIDER: ${provider}`);
}
