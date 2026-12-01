"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BookingCard } from "@/components/bookings/BookingCard";
import { bookingTimeSortKey } from "@/components/bookings/format";
import { cn } from "@/components/ui/cn";
import type { BookingListItem, BookingNote, NextEventBrief } from "@/lib/types";
import { AgendaKindSwitch } from "./AgendaKindSwitch";
import { AgendaMealSwitch } from "./AgendaMealSwitch";
import {
  agendaHref,
  capitalize,
  dayCountLabel,
  filterBookings,
  filterByMeal,
  formatIt,
  groupByDate,
  isRangeInside,
  monthGridRange,
  toDate,
  type AgendaKindFilter,
  type AgendaMealFilter,
  type IsoRange,
} from "./agenda-utils";
import { DaySummary } from "./DaySummary";
import { EventSheetButton } from "./EventSheetButton";
import { MobileCalendar } from "./MobileCalendar";
import { EmptyDay, nextEventFrom } from "./NextEventHint";

export interface KitchenAgendaProps {
  /** Giorno selezionato all'apertura (YYYY-MM-DD). */
  initialDate: string;
  /** Filtro per tipo all'apertura (query `tipo`). */
  initialKind: AgendaKindFilter;
  /** Filtro pasto all'apertura (query `pasto`). */
  initialMeal: AgendaMealFilter;
  today: string;
  /** Griglia mensile caricata dal server: navigare dentro questo intervallo non richiede rete. */
  loadedRange: IsoRange;
  /** Prenotazioni della griglia mensile (senza annullate). */
  bookings: BookingListItem[];
  /** Note cucina delle prenotazioni caricate. */
  notes: BookingNote[];
  canAddNote: boolean;
  currentUserId: string;
  /** Primo evento dopo la griglia caricata (riquadro del giorno vuoto). */
  nextEventAfterRange: NextEventBrief | null;
}

const NO_NOTES: BookingNote[] = [];

function groupNotes(notes: BookingNote[]): Map<string, BookingNote[]> {
  const map = new Map<string, BookingNote[]>();
  for (const note of notes) {
    const bucket = map.get(note.booking_id);
    if (bucket) bucket.push(note);
    else map.set(note.booking_id, [note]);
  }
  return map;
}

/**
 * Agenda della cucina: calendario in alto (con i giorni), filtro per tipo, schede uguali a quelle di sala e admin
 * (variante cucina di BookingCard). Sola lettura, tranne le note cucina.
 */
export function KitchenAgenda({
  initialDate,
  initialKind,
  initialMeal,
  today,
  loadedRange,
  bookings,
  notes,
  canAddNote,
  currentUserId,
  nextEventAfterRange,
}: KitchenAgendaProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selected, setSelected] = useState(initialDate);
  const [kind, setKind] = useState<AgendaKindFilter>(initialKind);
  const [meal, setMeal] = useState<AgendaMealFilter>(initialMeal);
  // Il calendario conta solo gli eventi: riceve tutti i banchetti.
  const allByDate = useMemo(() => groupByDate(bookings), [bookings]);
  const notesByBooking = useMemo(() => groupNotes(notes), [notes]);
  const nextEvent = useMemo(() => nextEventFrom(bookings, selected, nextEventAfterRange), [bookings, selected, nextEventAfterRange]);

  const navigate = useCallback(
    (target: string, nextKind: AgendaKindFilter = kind) => {
      const href = agendaHref({ date: target, view: "day", kind: nextKind, meal });
      if (isRangeInside(monthGridRange(target), loadedRange)) {
        setSelected(target);
        setKind(nextKind);
        window.history.replaceState(window.history.state, "", href);
        return;
      }
      startTransition(() => {
        router.push(href, { scroll: false });
      });
    },
    [kind, meal, loadedRange, router],
  );

  // Il filtro pasto non cambia i dati caricati: solo stato e URL (come nell'agenda di sala e admin).
  const onMealChange = (next: AgendaMealFilter) => {
    setMeal(next);
    window.history.replaceState(window.history.state, "", agendaHref({ date: selected, view: "day", kind, meal: next }));
  };

  // Pranzo, poi cena; appuntamenti per ora; senza pasto né orario in fondo alla giornata (come nell'agenda).
  const dayItems = [...(allByDate.get(selected) ?? [])].sort((a, b) => {
    const ka = bookingTimeSortKey(a);
    const kb = bookingTimeSortKey(b);
    return ka === kb ? 0 : ka < kb ? -1 : 1;
  });
  const kindItems = filterBookings(dayItems, kind);
  const items = filterByMeal(kindItems, meal);
  const events = items.filter((b) => b.kind === "evento");
  const others = items.filter((b) => b.kind !== "evento");
  const headline = capitalize(formatIt(toDate(selected), "EEEE d MMMM"));

  const subline = dayCountLabel(items);

  const kitchenCard = (booking: BookingListItem) => (
    <li key={booking.id} className="min-w-0">
      <BookingCard
        booking={booking}
        variant="full"
        kitchen={{
          notes: notesByBooking.get(booking.id) ?? NO_NOTES,
          canAddNote,
          currentUserId,
        }}
      />
    </li>
  );

  return (
    <div
      aria-busy={isPending}
      className={cn("min-w-0 transition-opacity duration-200", isPending && "pointer-events-none opacity-60")}
    >
      <div className="flex min-w-0 flex-col gap-8 deskxl:grid deskxl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] deskxl:items-start deskxl:gap-10">
        <aside className="flex min-w-0 flex-col gap-5 deskxl:sticky deskxl:top-6">
          <MobileCalendar selected={selected} today={today} byDate={allByDate} onNavigate={(iso) => navigate(iso)} />
          <AgendaKindSwitch value={kind} onChange={(next) => navigate(selected, next)} />
        </aside>

        <div className="flex min-w-0 flex-col gap-6">
          <header className="flex min-w-0 flex-col gap-4 border-b border-sand pb-5">
            <div className="flex min-w-0 flex-col gap-1.5">
              {selected === today && (
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-petrol">Oggi</p>
              )}
              <h1 className="break-words text-3xl leading-tight sm:text-4xl">{headline}</h1>
              <p className="text-[15px] text-slate-dark">{subline}</p>
            </div>
          </header>

          {/* Riepilogo della giornata, con i menù in dimensione grande per la cucina. */}
          <DaySummary bookings={items} menuSize="lg" />

          {/* Filtro pasto "Tutti · Pranzo · Cena", come nell'agenda di sala e admin. */}
          <AgendaMealSwitch value={meal} onChange={onMealChange} />

          {items.length === 0 ? (
            <EmptyDay
              kind={kind}
              meal={meal}
              hasBookings={kindItems.length > 0}
              nextEvent={nextEvent}
              selected={selected}
              onOpen={(iso) => navigate(iso)}
            />
          ) : (
            <>
              {events.length > 0 && (
                <section aria-label="Eventi del giorno" className="flex min-w-0 flex-col gap-4">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-bronze">
                      Eventi · {events.length}
                    </h2>
                    {/* Foglio eventi per la cucina. Questa vista è solo del ruolo cucina (agenda/page.tsx); la route accetta anche admin. */}
                    <EventSheetButton date={selected} />
                  </div>
                  <ul className="flex min-w-0 flex-col gap-5">{events.map(kitchenCard)}</ul>
                </section>
              )}

              {others.length > 0 && (
                <section aria-label="Prenotazioni" className="flex min-w-0 flex-col gap-4">
                  <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-bronze">
                    Prenotazioni · {others.length}
                  </h2>
                  <ul className="flex min-w-0 flex-col gap-5">{others.map(kitchenCard)}</ul>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
