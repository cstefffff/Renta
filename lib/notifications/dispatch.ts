import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { isResendConfigured, sendTransactionalEmail } from "@/lib/email/resend";
import { sanitizeSafeInternalPath } from "@/lib/security/url";
import type { NotificationType } from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Hardening M20) — Serviciu Intern Server-Only pentru Dispatch Notificări
 * (`lib/notifications/dispatch.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - IMPORTANT DE SECURITATE: Acest fișier NU are directiva `"use server"`!
 *   În Next.js App Router, orice funcție exportată dintr-un fișier `"use server"`
 *   devine un endpoint HTTP public apelabil de pe internet.
 * - Mutând `dispatchNotification` într-un modul intern pur server-side (ce
 *   importă `@/lib/supabase/server` -> `next/headers`), garantăm că:
 *   1. Nu poate fi apelat direct din browser (elimină riscul Open Email Relay).
 *   2. Nu poate fi inclus accidental într-un bundle `"use client"`.
 *   3. Orice `actionUrl` este sanitizat strict cu `sanitizeSafeInternalPath`
 *      înainte de salvare în DB sau includere în email.
 */

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function dispatchNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl?: string | null;
  bookingId?: string | null;
  recipientEmail?: string | null;
}): Promise<void> {
  try {
    if (!params.userId || !UUID_REGEX.test(params.userId)) {
      return;
    }

    const { isConfigured } = getSupabaseEnv();
    if (!isConfigured) {
      return;
    }

    const supabase = await createClient();
    if (!supabase) {
      return;
    }

    // Validare strictă anti Open-Redirect / `javascript:` URI
    const safeActionUrl = sanitizeSafeInternalPath(params.actionUrl);

    let emailSent = false;
    const recipientEmail = params.recipientEmail?.trim();

    if (recipientEmail && isResendConfigured()) {
      const emailResult = await sendTransactionalEmail({
        to: recipientEmail,
        subject: `RentA Store — ${params.title}`,
        heading: params.title,
        body: params.body,
        ctaLabel: safeActionUrl ? "Vezi detalii în RentA" : undefined,
        ctaUrl: safeActionUrl ?? undefined,
      });
      emailSent = emailResult.sent;
    }

    await supabase.rpc("create_system_notification", {
      p_user_id: params.userId,
      p_type: params.type,
      p_title: params.title.slice(0, 200),
      p_body: params.body.slice(0, 1500),
      p_action_url: safeActionUrl,
      p_booking_id:
        params.bookingId && UUID_REGEX.test(params.bookingId)
          ? params.bookingId
          : null,
      p_email_sent: emailSent,
    });
  } catch {
    // Eșec silențios intenționat: notificările nu blochează fluxurile de business
  }
}
