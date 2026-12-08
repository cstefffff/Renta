import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { getStripeClient } from "@/lib/stripe/config";
import { logServerEvent } from "@/lib/observability/logger";

/**
 * ============================================================================
 * RentA (Faza 11 & Hardening M20) — Stripe Webhook Handler
 * (`app/api/webhooks/stripe/route.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Verificăm semnătura HMAC-SHA256 din `stripe-signature` pe corpul RAW (`request.text()`).
 * - Fail-closed complet: dacă lipsește configurația Stripe sau `service_role`,
 *   NU confirmăm cu `200 OK` (pentru a nu pierde plăți reale) — returnăm `500` ca
 *   Stripe să reîncerce livrarea cu exponential backoff.
 * - Orice eroare de actualizare PostgreSQL declanșează rollback pe `stripe_webhook_events`
 *   și răspuns `500`, garantând idempotență fără pierderi silențioase.
 */

export async function POST(request: NextRequest) {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";

  if (!stripe || !webhookSecret) {
    logServerEvent("warn", "stripe.webhook.unconfigured", {});
    return NextResponse.json(
      { error: "Webhook indisponibil." },
      { status: 400 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Semnătură lipsă." },
      { status: 400 }
    );
  }

  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    logServerEvent("warn", "stripe.webhook.invalid_signature", {
      reason: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { error: "Semnătură invalidă." },
      { status: 400 }
    );
  }

  // Client admin Supabase (`service_role` obligatoriu pentru a scrie tranzacțiile financiare)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

  if (!supabaseUrl || !serviceRoleKey) {
    // NU returnăm 200 OK fără persistență DB: altfel Stripe oprește retry-urile și plata se pierde!
    logServerEvent("error", "stripe.webhook.missing_service_role", {
      eventId: event.id,
      eventType: event.type,
    });
    return NextResponse.json(
      { error: "Configurație server incompletă pentru persistența plăților." },
      { status: 500 }
    );
  }

  const admin = createSupabaseAdminClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // 1. Verificare strictă de idempotență pe `event.id`
  const { error: idempotencyError } = await admin
    .from("stripe_webhook_events")
    .insert({
      event_id: event.id,
      event_type: event.type,
      payload: event as unknown as Record<string, unknown>,
    });

  if (idempotencyError) {
    if (idempotencyError.code === "23505") {
      return NextResponse.json({
        received: true,
        duplicate: true,
        eventId: event.id,
      });
    }
    logServerEvent("error", "stripe.webhook.idempotency_insert_failed", {
      eventId: event.id,
      code: idempotencyError.code ?? "unknown",
    });
    return NextResponse.json(
      { error: "Eroare la înregistrarea evenimentului." },
      { status: 500 }
    );
  }

  // 2. Procesare evenimente financiare relevante cu verificarea explicită a erorilor DB
  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;

        // Procesăm doar sesiunile efectiv achitate și în RON
        if (session.payment_status !== "paid") {
          break;
        }
        if (session.currency && session.currency.toLowerCase() !== "ron") {
          logServerEvent("warn", "stripe.webhook.currency_mismatch", {
            eventId: event.id,
            currency: session.currency,
          });
          break;
        }

        const bookingId = session.metadata?.booking_id;
        const paymentIntentId =
          typeof session.payment_intent === "string"
            ? session.payment_intent
            : session.payment_intent?.id ?? null;

        // Căutăm plata existentă pentru validare sumă, session_id și stare curentă
        const lookupQuery = admin
          .from("payments")
          .select(
            "id, booking_id, stripe_checkout_session_id, total_charged_ron, deposit_amount_ron, payment_status"
          );

        const { data: existingPayment, error: lookupError } = bookingId
          ? await lookupQuery.eq("booking_id", bookingId).maybeSingle()
          : await lookupQuery
              .eq("stripe_checkout_session_id", session.id)
              .maybeSingle();

        if (lookupError) {
          throw new Error(`Payment lookup failed: ${lookupError.message}`);
        }
        if (!existingPayment) {
          logServerEvent("warn", "stripe.webhook.payment_not_found", {
            eventId: event.id,
            sessionId: session.id,
          });
          break;
        }

        // Validare corelare session_id (dacă era deja setat pe plată)
        if (
          existingPayment.stripe_checkout_session_id &&
          existingPayment.stripe_checkout_session_id !== session.id
        ) {
          logServerEvent("warn", "stripe.webhook.session_mismatch", {
            eventId: event.id,
            paymentId: existingPayment.id,
          });
          break;
        }

        // Validare sumă achitată față de totalul așteptat în DB (toleranță 1 ban)
        const expectedBani = Math.round(
          Number(existingPayment.total_charged_ron ?? 0) * 100
        );
        if (
          typeof session.amount_total === "number" &&
          Math.abs(session.amount_total - expectedBani) > 1
        ) {
          logServerEvent("error", "stripe.webhook.amount_mismatch", {
            eventId: event.id,
            paymentId: existingPayment.id,
            expectedBani,
            receivedBani: session.amount_total,
          });
          break;
        }

        const dbDepositAmount = Number(existingPayment.deposit_amount_ron ?? 0);
        const updatePayload = {
          payment_status: "paid",
          deposit_status: dbDepositAmount > 0 ? "held" : "none",
          stripe_checkout_session_id: session.id,
          stripe_payment_intent_id: paymentIntentId,
          paid_at: new Date().toISOString(),
        };

        // Nu suprascriem niciodată stări finale/disputate sosite out-of-order
        const { error: updateError } = await admin
          .from("payments")
          .update(updatePayload)
          .eq("id", existingPayment.id)
          .in("payment_status", ["unpaid", "authorized"]);

        if (updateError) {
          throw new Error(`Payment update failed: ${updateError.message}`);
        }
        break;
      }

      case "account.updated": {
        const account = event.data.object as Stripe.Account;
        const chargesEnabled = Boolean(account.charges_enabled);
        const payoutsEnabled = Boolean(account.payouts_enabled);
        const detailsSubmitted = Boolean(account.details_submitted);
        const disabledReason = account.requirements?.disabled_reason ?? null;

        const onboardingStatus =
          chargesEnabled && payoutsEnabled
            ? "active"
            : disabledReason
            ? "restricted"
            : detailsSubmitted
            ? "pending"
            : "not_started";

        const { error: accountUpdateError } = await admin
          .from("payout_accounts")
          .update({
            charges_enabled: chargesEnabled,
            payouts_enabled: payoutsEnabled,
            details_submitted: detailsSubmitted,
            onboarding_status: onboardingStatus,
          })
          .eq("stripe_account_id", account.id);

        if (accountUpdateError) {
          throw new Error(
            `Payout account update failed: ${accountUpdateError.message}`
          );
        }
        break;
      }

      case "payment_intent.succeeded": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const { error: piErr } = await admin
          .from("payments")
          .update({
            payment_status: "paid",
            paid_at: new Date().toISOString(),
          })
          .eq("stripe_payment_intent_id", pi.id)
          .in("payment_status", ["unpaid", "authorized"]);

        if (piErr) {
          throw new Error(`PaymentIntent succeeded update failed: ${piErr.message}`);
        }
        break;
      }

      case "payment_intent.canceled": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const { error: cancelErr } = await admin
          .from("payments")
          .update({
            payment_status: "refunded",
            deposit_status: "released",
          })
          .eq("stripe_payment_intent_id", pi.id)
          .in("payment_status", ["unpaid", "authorized", "paid"]);

        if (cancelErr) {
          throw new Error(`PaymentIntent canceled update failed: ${cancelErr.message}`);
        }
        break;
      }

      case "payment_intent.payment_failed": {
        const pi = event.data.object as Stripe.PaymentIntent;
        logServerEvent("warn", "stripe.webhook.payment_failed", {
          eventId: event.id,
          paymentIntentId: pi.id,
        });
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const paymentIntentId =
          typeof charge.payment_intent === "string"
            ? charge.payment_intent
            : charge.payment_intent?.id ?? null;

        if (paymentIntentId && charge.refunded) {
          const { error: refundErr } = await admin
            .from("payments")
            .update({
              payment_status: "refunded",
              deposit_status: "released",
            })
            .eq("stripe_payment_intent_id", paymentIntentId)
            .in("payment_status", ["authorized", "paid", "disputed"]);

          if (refundErr) {
            throw new Error(`Charge refunded update failed: ${refundErr.message}`);
          }
        }
        break;
      }

      case "charge.dispute.created": {
        const dispute = event.data.object as Stripe.Dispute;
        const paymentIntentId =
          typeof dispute.payment_intent === "string"
            ? dispute.payment_intent
            : dispute.payment_intent?.id ?? null;

        if (paymentIntentId) {
          const { error: disputeErr } = await admin
            .from("payments")
            .update({
              payment_status: "disputed",
            })
            .eq("stripe_payment_intent_id", paymentIntentId)
            .in("payment_status", ["authorized", "paid"]);

          if (disputeErr) {
            throw new Error(`Charge dispute update failed: ${disputeErr.message}`);
          }
        }
        break;
      }

      default:
        break;
    }
  } catch (err) {
    // Rollback idempotență: ștergem event.id ca Stripe să poată reîncerca curat procesarea
    await admin
      .from("stripe_webhook_events")
      .delete()
      .eq("event_id", event.id);

    logServerEvent("error", "stripe.webhook.processing_failed", {
      eventId: event.id,
      eventType: event.type,
      reason: err instanceof Error ? err.message : "unknown",
    });
    return NextResponse.json(
      { error: "Eroare internă la procesarea evenimentului." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    received: true,
    eventId: event.id,
    eventType: event.type,
  });
}
