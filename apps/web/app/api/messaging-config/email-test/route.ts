/**
 * POST /api/messaging-config/email-test
 *
 * Sends a live transactional test email using the active STUVIN email runtime
 * (Resend, Brevo REST API, or SMTP) so Cloud & Community admins can verify end-to-end delivery.
 */
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, isCommunityEdition, requirePermission } from "@stuvin/auth";
import { requireTenant } from "@/lib/tenant";
import { handleApiError } from "@/lib/api-response";
import {
  createEmailDeliveryRuntime,
  emailCommandKey,
  sendEmailWithDeliveryLog,
} from "@/lib/email-delivery-service";

export const dynamic = "force-dynamic";

const testEmailSchema = z.object({
  to: z.string().trim().email().max(254),
});

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const tenant = await requireTenant();
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await requirePermission(
      session.user.id,
      tenant.organizationId,
      "org.settings.write",
    );

    const parsed = testEmailSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Địa chỉ email nhận test không hợp lệ." },
        { status: 400 },
      );
    }

    const runtime = createEmailDeliveryRuntime();
    if (!runtime.transport) {
      return NextResponse.json(
        {
          success: false,
          code: "EMAIL_PROVIDER_NOT_CONFIGURED",
          provider: runtime.provider,
          error: `Nhà cung cấp email (${runtime.provider}) chưa đủ thông tin xác thực trong biến môi trường.`,
        },
        { status: 503 },
      );
    }

    const edition = isCommunityEdition() ? "STUVIN Community" : "STUVIN Cloud";
    const result = await sendEmailWithDeliveryLog(
      {
        authority: { kind: "TENANT", organizationId: tenant.organizationId },
        commandKey: emailCommandKey("email-config-test", tenant.organizationId, randomUUID()),
        purpose: "email_config_test",
        recipientEmail: parsed.data.to.toLowerCase(),
        subject: `[STUVIN] Email kiểm tra cấu hình thành công (${runtime.provider})`,
        bodyHtml: `<div style="font-family: Inter, system-ui, sans-serif; max-width: 560px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #0F172A; margin: 0 0 12px;">Kiểm tra gửi email STUVIN thành công</h2>
          <p style="color: #334155; font-size: 14px; line-height: 1.6;">
            Hệ thống <strong>${edition}</strong> tại studio <strong>${tenant.name.replace(/[<>&"']/g, "")}</strong> đã gửi thành công email thử nghiệm qua cổng <strong>${runtime.provider}</strong>.
          </p>
          <p style="color: #64748B; font-size: 12px; margin-top: 16px;">Thời gian gửi: ${new Date().toISOString()}</p>
        </div>`,
        bodyText: `Kiem tra gui email STUVIN thanh cong.\nHe thong: ${edition}\nStudio: ${tenant.name}\nCong gui: ${runtime.provider}\nThoi gian: ${new Date().toISOString()}`,
      },
      runtime,
    );

    return NextResponse.json(
      {
        success: result.success,
        provider: runtime.provider,
        status: result.status,
        logId: result.logId,
        providerMessageId: result.providerMessageId,
        errorCode: result.errorCode,
        message: result.message,
      },
      { status: result.success ? 200 : 502 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
