import type { Metadata } from "next";
import { Suspense } from "react";
import { PackageEditor } from "@/components/organizer/editor";

export const metadata: Metadata = { title: "Package editor" };

export default function Page({ params }: PageProps<"/organizer/packages/[id]">) {
  return (
    <div className="page-read">
      <Suspense fallback={null}>
        {params.then(({ id }) => (
          <PackageEditor id={id} />
        ))}
      </Suspense>
    </div>
  );
}
