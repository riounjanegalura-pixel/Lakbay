import type { Metadata } from "next";
import { Suspense } from "react";
import { PassengerList } from "@/components/organizer/manifest";

export const metadata: Metadata = { title: "Passenger list" };

export default function Page({ params }: PageProps<"/organizer/departures/[id]/manifest">) {
  return (
    <Suspense fallback={null}>
      {params.then(({ id }) => (
        <PassengerList id={id} />
      ))}
    </Suspense>
  );
}
