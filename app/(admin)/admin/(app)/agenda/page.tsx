import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { getRooms } from "@/lib/data/catalog";
import { getBookingsInRange, getNextEventAfter } from "@/lib/data/bookings";
import { getBookingNotesFor } from "@/lib/data/notes";
import { canAddBookingNote, canAssignRoom, isAdmin, isKitchenRole } from "@/lib/permissions";
import { AgendaBoard } from "@/components/agenda/AgendaBoard";
import { KitchenAgenda } from "@/components/agenda/KitchenAgenda";
import {
  monthGridRange,
  parseDateParam,
  parseKindFilter,
  parseMealFilter,
  parseView,
  todayISO,
} from "@/components/agenda/agenda-utils";

export const metadata: Metadata = {
  title: "Agenda · Casale del Notaio",
};

type SearchParams = Promise<{ date?: string; view?: string; tipo?: string; pasto?: string }>;

export default async function AgendaPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const profile = await requireProfile();
  const today = todayISO();
  const kind = parseKindFilter(params.tipo);
  const meal = parseMealFilter(params.pasto);

  // Cucina: calendario con schede dei banchetti (uguali a sala e admin), note cucina in tendina.
  if (isKitchenRole(profile)) {
    const day = parseDateParam(params.date);
    const kitchenRange = monthGridRange(day);
    const [kitchenBookings, kitchenNextEvent] = await Promise.all([
      getBookingsInRange(kitchenRange.from, kitchenRange.to),
      getNextEventAfter(kitchenRange.to),
    ]);
    const kitchenNotes = await getBookingNotesFor(kitchenBookings.map((b) => b.id));
    return (
      <KitchenAgenda
        key={`${day}|${kind}|${meal}`}
        initialDate={day}
        initialKind={kind}
        initialMeal={meal}
        today={today}
        loadedRange={kitchenRange}
        bookings={kitchenBookings}
        notes={Object.values(kitchenNotes).flat()}
        canAddNote={canAddBookingNote(profile)}
        currentUserId={profile.id}
        nextEventAfterRange={kitchenNextEvent}
      />
    );
  }

  const admin = isAdmin(profile);
  const view = parseView(params.view);
  const selected = parseDateParam(params.date);
  // Si carica l'intera griglia mensile (con i giorni dei mesi adiacenti): il resto della navigazione è client-side.
  const loadedRange = monthGridRange(selected);
  const [bookings, rooms, nextEventAfterRange] = await Promise.all([
    getBookingsInRange(loadedRange.from, loadedRange.to),
    getRooms({ includeInactive: true }),
    // Prossimo evento oltre la griglia caricata: serve al riquadro del giorno vuoto (tutti i ruoli).
    getNextEventAfter(loadedRange.to),
  ]);

  return (
    <AgendaBoard
      key={`${selected}|${view}|${kind}|${meal}`}
      bookings={bookings}
      initialDate={selected}
      initialView={view}
      initialKind={kind}
      initialMeal={meal}
      loadedRange={loadedRange}
      today={today}
      isAdmin={admin}
      rooms={rooms}
      canAssignRooms={canAssignRoom(profile, "normale")}
      roomsView={profile.role === "sala"}
      nextEventAfterRange={nextEventAfterRange}
    />
  );
}
