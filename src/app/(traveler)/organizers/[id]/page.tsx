import type { Metadata } from "next";
import { Suspense } from "react";
import { OrganizerPage } from "@/components/organizers/organizer-page";

export const metadata: Metadata = { title: "Organizer" };

export default function Page({ params }: PageProps<"/organizers/[id]">) {
  return (
    <Suspense fallback={null}>
      {params.then(({ id }) => (
        <OrganizerPage id={id} />
      ))}
    </Suspense>
  );
}
