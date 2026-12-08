"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  ChevronRight,
  CreditCard,
  Star,
} from "lucide-react";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/actions/notifications";
import type { NotificationRecord } from "@/lib/types/database";
import {
  formatNotificationBody,
  formatNotificationTitle,
} from "@/lib/utils/notification-format";
import { sanitizeSafeInternalPath } from "@/lib/security/url";

/**
 * Interfața interactivă pentru pagina `/notificari` (`NotificationsPageClient.tsx`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Pagina server (`app/(dashboard)/notificari/page.tsx`) pre-încarcă lista
 *   de notificări din baza de date și o pasează aici prin `Props`.
 * - Acest Client Component păstrează lista în memorie (`useState`) pentru a oferi
 *   filtrare instantă (`Toate` vs `Necitite`) și actualizare optimistă la marcarea
 *   ca citită (schimbăm UI-ul imediat, apoi confirmăm asincron cu serverul).
 */

export interface NotificationsPageClientProps {
  initialNotifications: NotificationRecord[];
  initialUnreadCount: number;
  migrationMissing?: boolean;
  /** Păstrat opțional pentru compatibilitate cu apelurile existente; nu se afișează în UI. */
  emailMode?: "resend" | "sandbox";
}

type FilterTab = "all" | "unread";

function isNotificationRead(n: NotificationRecord): boolean {
  if ("read_at" in n) {
    return Boolean((n as { read_at?: string | null }).read_at);
  }
  if ("is_read" in n) {
    return Boolean((n as { is_read?: boolean }).is_read);
  }
  return false;
}

function markLocalNotificationRead(n: NotificationRecord): NotificationRecord {
  const nowIso = new Date().toISOString();
  return {
    ...n,
    ...("read_at" in n ? { read_at: nowIso } : {}),
    ...("is_read" in n ? { is_read: true } : {}),
  };
}

function getNotificationBody(n: NotificationRecord): string {
  if ("body" in n && typeof (n as { body?: unknown }).body === "string") {
    return (n as { body: string }).body;
  }
  if ("message" in n && typeof (n as { message?: unknown }).message === "string") {
    return (n as { message: string }).message;
  }
  return "";
}

interface TypeBadgeMeta {
  label: string;
  badgeClass: string;
  iconBgClass: string;
  kind: "booking" | "payment" | "dispute" | "review" | "system";
}

function getNotificationTypeMeta(type: string): TypeBadgeMeta {
  const t = type.toLowerCase();

  if (t.includes("payment") || t.includes("payout") || t.includes("escrow")) {
    return {
      label: "Plăți",
      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
      iconBgClass: "bg-emerald-50 text-emerald-600 border-emerald-200/80",
      kind: "payment",
    };
  }
  if (t.includes("dispute")) {
    return {
      label: "Dispută",
      badgeClass: "bg-rose-50 text-rose-700 border-rose-200/80",
      iconBgClass: "bg-rose-50 text-rose-600 border-rose-200/80",
      kind: "dispute",
    };
  }
  if (t.includes("review")) {
    return {
      label: "Recenzie",
      badgeClass: "bg-amber-50 text-amber-700 border-amber-200/80",
      iconBgClass: "bg-amber-50 text-amber-600 border-amber-200/80",
      kind: "review",
    };
  }
  if (t.includes("booking")) {
    return {
      label: "Rezervare",
      badgeClass: "bg-ochre-light text-ochre border-ochre/20",
      iconBgClass: "bg-ochre-light text-ochre border-ochre/20",
      kind: "booking",
    };
  }

  return {
    label: "Actualizare",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200/80",
    iconBgClass: "bg-slate-100 text-slate-600 border-slate-200/80",
    kind: "system",
  };
}

function NotificationTypeIcon({ kind }: { kind: TypeBadgeMeta["kind"] }) {
  switch (kind) {
    case "booking":
      return (
        <Calendar
          className="w-3.5 h-3.5 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
    case "payment":
      return (
        <CreditCard
          className="w-3.5 h-3.5 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
    case "dispute":
      return (
        <AlertTriangle
          className="w-3.5 h-3.5 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
    case "review":
      return (
        <Star
          className="w-3.5 h-3.5 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
    default:
      return (
        <Bell
          className="w-3.5 h-3.5 shrink-0"
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
  }
}

function formatNotificationDate(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("ro-RO", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoDate));
  } catch {
    return "";
  }
}

export function NotificationsPageClient({
  initialNotifications,
  initialUnreadCount,
  migrationMissing = false,
}: NotificationsPageClientProps) {
  const [notifications, setNotifications] =
    useState<NotificationRecord[]>(initialNotifications);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);
  const [filter, setFilter] = useState<FilterTab>("all");
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const router = useRouter();

  const totalCount = notifications.length;
  const visibleNotifications =
    filter === "unread"
      ? notifications.filter((n) => !isNotificationRead(n))
      : notifications;

  async function handleMarkSingleRead(notification: NotificationRecord) {
    if (isNotificationRead(notification) || markingId === notification.id) {
      return;
    }

    setMarkingId(notification.id);
    setFeedback(null);

    // Actualizare optimistă în starea locală
    setNotifications((prev) =>
      prev.map((item) =>
        item.id === notification.id ? markLocalNotificationRead(item) : item
      )
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));

    try {
      const res = await markNotificationReadAction(notification.id);
      if (!res.success) {
        setFeedback(
          res.error || "Nu am putut marca notificarea ca citită. Încearcă din nou."
        );
      }
    } catch {
      setFeedback("Eroare de conexiune la actualizarea notificării.");
    } finally {
      setMarkingId(null);
    }
  }

  async function handleOpenResource(notification: NotificationRecord) {
    if (!isNotificationRead(notification)) {
      await handleMarkSingleRead(notification);
    }
    const safeUrl = sanitizeSafeInternalPath(notification.action_url);
    if (safeUrl) {
      router.push(safeUrl);
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0 || markingAll) return;

    setMarkingAll(true);
    setFeedback(null);

    setNotifications((prev) => prev.map(markLocalNotificationRead));
    setUnreadCount(0);

    try {
      const res = await markAllNotificationsReadAction();
      if (!res.success) {
        setFeedback(
          res.error || "Nu am putut marca toate notificările ca citite."
        );
      } else {
        setFeedback("Toate notificările au fost marcate ca citite.");
      }
    } catch {
      setFeedback("Eroare de conexiune la actualizarea notificărilor.");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* 1. Mesaj discret dacă serviciul de notificări nu este disponibil momentan */}
      {migrationMissing && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 flex items-start gap-3">
          <AlertTriangle
            className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <h2 className="font-display text-sm font-bold text-amber-950">
              Notificările sunt momentan indisponibile
            </h2>
            <p className="text-xs text-amber-900/90 leading-snug">
              Serviciul de notificări este în curs de inițializare. Reîncearcă
              peste câteva momente.
            </p>
          </div>
        </div>
      )}

      {/* 2. Bară compactă de filtre (segmented control suplu) + Citește tot pe același rând */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 border border-slate-200/70"
          role="tablist"
          aria-label="Filtru notificări"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === "all"}
            onClick={() => setFilter("all")}
            className={`inline-flex items-center justify-center px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              filter === "all"
                ? "bg-white text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Toate ({totalCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "unread"}
            onClick={() => setFilter("unread")}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              filter === "unread"
                ? "bg-white text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <span>Necitite ({unreadCount})</span>
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-ochre"
              />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleMarkAllRead()}
          disabled={unreadCount === 0 || markingAll}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-semibold text-ink disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
        >
          <CheckCheck
            className="w-3.5 h-3.5 text-ochre shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          {markingAll ? (
            <span>Se marchează...</span>
          ) : (
            <>
              <span className="sm:hidden">Citește tot</span>
              <span className="hidden sm:inline">Marchează tot ca citit</span>
            </>
          )}
        </button>
      </div>

      {/* Mesaj de confirmare sau eroare */}
      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-medium text-ink shadow-2xs"
        >
          {feedback}
        </div>
      )}

      {/* 3. Listă nativă compactă de notificări */}
      {visibleNotifications.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl px-5 py-10 text-center space-y-2 shadow-2xs">
          <div className="w-10 h-10 rounded-full bg-slate-100 text-ink-muted flex items-center justify-center mx-auto">
            {filter === "unread" ? (
              <CheckCheck
                className="w-4 h-4 text-ochre"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            ) : (
              <Bell className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
            )}
          </div>
          <h2 className="font-display text-sm sm:text-base font-bold text-ink">
            {filter === "unread"
              ? "Ești la zi cu notificările"
              : "Nu ai încă notificări"}
          </h2>
          <p className="text-xs text-ink-muted max-w-sm mx-auto leading-relaxed">
            {filter === "unread"
              ? "Ai parcurs toate notificările noi. Selectează „Toate” pentru a revedea istoricul."
              : "Când primești o cerere de rezervare, o plată protejată sau o recenzie, va apărea aici."}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-2xs">
          {visibleNotifications.map((notification) => {
            const read = isNotificationRead(notification);
            const title = formatNotificationTitle(notification.title);
            const body = formatNotificationBody(
              getNotificationBody(notification)
            );
            const meta = getNotificationTypeMeta(String(notification.type));
            const isClickable = Boolean(notification.action_url);

            return (
              <article
                key={notification.id}
                role={isClickable ? "button" : undefined}
                tabIndex={isClickable ? 0 : undefined}
                onClick={
                  isClickable
                    ? () => void handleOpenResource(notification)
                    : undefined
                }
                onKeyDown={
                  isClickable
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          void handleOpenResource(notification);
                        }
                      }
                    : undefined
                }
                className={`px-3.5 py-3 transition-colors ${
                  read ? "bg-white" : "bg-ochre-light/20"
                } ${
                  isClickable
                    ? "cursor-pointer hover:bg-slate-50/80 focus-visible:outline-none focus-visible:bg-slate-50/90"
                    : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Iconiță categorie suplă */}
                  <div
                    className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${meta.iconBgClass}`}
                  >
                    <NotificationTypeIcon kind={meta.kind} />
                  </div>

                  {/* Conținut pe 3 rânduri compacte */}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {/* Rândul 1: badge categorie + bulină necitit + dată */}
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold leading-tight ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>

                      {!read && (
                        <span
                          aria-label="Necitită"
                          className="w-1.5 h-1.5 rounded-full bg-ochre shrink-0"
                        />
                      )}

                      <time
                        dateTime={notification.created_at}
                        className="text-[11px] text-ink-light ml-auto shrink-0"
                      >
                        {formatNotificationDate(notification.created_at)}
                      </time>
                    </div>

                    {/* Rândul 2: titlul notificării */}
                    <h3 className="text-[13px] sm:text-sm font-semibold leading-snug text-ink">
                      {title}
                    </h3>

                    {/* Rândul 3: corpul notificării */}
                    {body && (
                      <p className="text-xs text-ink-muted leading-snug line-clamp-2">
                        {body}
                      </p>
                    )}

                    {/* Acțiune discretă doar pentru notificările necitite */}
                    {!read && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMarkSingleRead(notification);
                          }}
                          disabled={markingId === notification.id}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-ochre hover:text-ochre-hover disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <Check
                            className="w-3 h-3 shrink-0"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          <span>
                            {markingId === notification.id
                              ? "Se marchează..."
                              : "Marchează citită"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Chevron discret în dreapta dacă rândul duce către o resursă */}
                  {isClickable && (
                    <ChevronRight
                      className="w-4 h-4 text-slate-400 shrink-0 self-center"
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
