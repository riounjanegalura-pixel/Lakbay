import { ImageResponse } from "next/og";

export const alt = "Lakbay: group trips in the Philippines";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 96, background: "#f9f5ed", color: "#1f2d36" }}>
        <div style={{ fontSize: 144, fontWeight: 700, color: "#1d4a63" }}>Lakbay</div>
        <div style={{ marginTop: 24, fontSize: 48, lineHeight: 1.25 }}>Find, compare and book group trips in the Philippines.</div>
        <div style={{ marginTop: 40, fontSize: 32, color: "#4a5a64" }}>Pay through Lakbay and keep every receipt in one place.</div>
      </div>
    ),
    size,
  );
}
