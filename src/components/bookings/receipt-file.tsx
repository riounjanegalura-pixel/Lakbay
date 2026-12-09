/** A stored receipt or document, full size: a picture, or a PDF with a download link. */
export const isPicture = (data: string) => data.startsWith("data:image");

export function ReceiptFile({ data, name, alt }: { data: string; name: string; alt: string }) {
  if (isPicture(data))
    // eslint-disable-next-line @next/next/no-img-element -- a stored data URL, not a remote asset
    return <img src={data} alt={alt} className="mx-auto max-h-[70dvh] w-auto max-w-full rounded-md border border-line" />;
  return (
    <div className="space-y-2">
      <iframe src={data} title={alt} className="h-[60dvh] w-full rounded-md border border-line" />
      <a href={data} download={name} className="inline-flex min-h-11 items-center font-semibold text-harbor underline underline-offset-2">
        Download {name}
      </a>
    </div>
  );
}
