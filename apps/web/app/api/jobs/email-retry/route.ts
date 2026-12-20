import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { platformPrisma } from "@stuvin/db";
import { EmailJournalMaintenance, type EmailAuthority } from "@stuvin/notification";
import { createEmailDeliveryRuntime } from "@/lib/email-delivery-service";

export const dynamic = "force-dynamic";

function verifyCronSecret(req: NextRequest): { ok: boolean; status: number; error?: string } {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, status: 503, error: "CRON_SECRET is not configured" };
    }
    return { ok: true, status: 200 };
  }

  const authHeader = req.headers.get("authorization");
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const candidate = req.headers.get("x-cron-secret")?.trim() || bearer;
  if (!candidate) {
    return { ok: false, status: 401, error: "Unauthorized: missing cron secret" };
  }

  const expectedBuf = Buffer.from(cronSecret);
  const actualBuf = Buffer.from(candidate);
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, status: 401, error: "Unauthorized: invalid cron secret" };
  }
  return { ok: true, status: 200 };
}

function rowToAuthority(row: {
  scope: string;
  organizationId: string | null;
  userId: string | null;
}): EmailAuthority | null {
  if (row.scope === "TENANT" && row.organizationId) {
    return { kind: "TENANT", organizationId: row.organizationId };
  }
  if (row.scope === "ACCOUNT" && row.userId) {
    return { kind: "ACCOUNT", userId: row.userId };
  }
  return null;
}

async function handleEmailRetry(req: NextRequest): Promise<Response> {
  const authCheck = verifyCronSecret(req);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  const now = new Date();
  const maintenance = new EmailJournalMaintenance(platformPrisma);
  let recoveredStaleLeases = 0;
  let purgedExpiredPayloads = 0;
  let dispatchedPending = 0;
  let dispatchFailed = 0;

  try {
    // 1. Recover stuck PROCESSING leases & purge expired encrypted payloads (works even if keys/transport offline)
    const maintenanceCandidates = await platformPrisma.emailDispatch.findMany({
      where: {
        OR: [
          { state: "PROCESSING", leaseExpiresAt: { lte: now } },
          { payloadCiphertext: { not: null }, payloadExpiresAt: { lte: now }, state: { not: "PROCESSING" } },
        ],
      },
      select: { id: true, scope: true, organizationId: true, userId: true },
      take: 100,
    });

    for (const row of maintenanceCandidates) {
      const scope = rowToAuthority(row);
      if (!scope) continue;
      try {
        const res = await maintenance.run(scope, row.id);
        recoveredStaleLeases += res.recovered;
        purgedExpiredPayloads += res.purged;
      } catch {
        /* isolate single-row maintenance failures */
      }
    }

    // 2. Dispatch queued PENDING rows matching active provider when transport is configured
    let runtime: ReturnType<typeof createEmailDeliveryRuntime> | null = null;
    try {
      runtime = createEmailDeliveryRuntime();
    } catch {
      runtime = null;
    }

    if (runtime?.transport) {
      const activeProvider = runtime.provider ?? runtime.transport.provider;
      const pendingRows = await platformPrisma.emailDispatch.findMany({
        where: {
          state: "PENDING",
          provider: activeProvider,
          payloadCiphertext: { not: null },
          payloadExpiresAt: { gt: now },
        },
        select: { id: true, scope: true, organizationId: true, userId: true },
        orderBy: { createdAt: "asc" },
        take: 50,
      });

      for (const row of pendingRows) {
        const scope = rowToAuthority(row);
        if (!scope) continue;
        try {
          const receipt = await runtime.journal.dispatch(scope, row.id, runtime.transport);
          if (receipt.success) dispatchedPending++;
          else dispatchFailed++;
        } catch {
          dispatchFailed++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      executedAt: now.toISOString(),
      activeProvider: runtime?.provider ?? null,
      transportReady: Boolean(runtime?.transport),
      recoveredStaleLeases,
      purgedExpiredPayloads,
      dispatchedPending,
      dispatchFailed,
    });
  } catch (err) {
    console.error("[Cron email-retry] Failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Email retry sweep failed" },
      { status: 500 },
    );
  }
}

/**
 * GET / POST /api/jobs/email-retry
 * Recovers stuck EmailDispatch leases, purges expired encrypted payloads,
 * and dispatches queued PENDING transactional emails for both Cloud & Community.
 */
export async function GET(req: NextRequest): Promise<Response> {
  return handleEmailRetry(req);
}

export async function POST(req: NextRequest): Promise<Response> {
  return handleEmailRetry(req);
}
