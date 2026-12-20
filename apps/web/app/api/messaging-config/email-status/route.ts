/**
 * apps/web/app/api/messaging-config/email-status/route.ts
 *
 * Reports transactional email configuration readiness across Resend, Brevo, and SMTP
 * for both STUVIN Cloud and self-hosted STUVIN Community without leaking secrets.
 */

import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth, isCommunityEdition, requirePermission } from "@stuvin/auth";
import { requireTenant } from "@/lib/tenant";
import { handleApiError } from "@/lib/api-response";
import { resolveEmailProviderReadiness } from "@/lib/email-delivery-service";

export async function GET(): Promise<Response> {
  try {
    const { organizationId } = await requireTenant();
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await requirePermission(
      session.user.id,
      organizationId,
      "org.settings.read",
    );

    const readiness = resolveEmailProviderReadiness(process.env);
    return NextResponse.json(
      {
        edition: isCommunityEdition() ? "community" : "cloud",
        configuredProvider: readiness.configuredProvider,
        activeProvider: readiness.activeProvider,
        payloadEncryptionReady: readiness.payloadEncryptionReady,
        webhookSecretConfigured: readiness.webhookSecretConfigured,
        resend: readiness.resend,
        brevo: readiness.brevo,
        smtp: readiness.smtp,
        deliveryVerified: false,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
