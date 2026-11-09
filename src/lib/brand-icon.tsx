import { ImageResponse } from "next/og";

/** The Birch mark: a bold gold "B" and a birch leaf on deep green. One drawing for the browser tab, home-screen and app icons.
 *  The B is a stroked path, not text, because the card renderer only ships a regular-weight font. */
export function brandIcon(px: number, round = true) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#14352c", borderRadius: round ? px * 0.22 : 0 }}>
        <svg width={px * 0.78} height={px * 0.78} viewBox="0 0 24 24">
          <path d="M8 4.500V19.500M8 4.500H13.200A3.600 3.600 0 0 1 13.200 11.700H8M8 11.700H14A3.900 3.900 0 0 1 14 19.500H8" fill="none" stroke="#c9a25b" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <svg width={px * 0.28} height={px * 0.28} viewBox="0 0 24 24" style={{ position: "absolute", right: px * 0.08, top: px * 0.07 }}>
          <path d="M20 3C9 3 4 9 4 15c0 2 .6 3.6 1.5 5C7 12 12 8 20 3z" fill="#7fbf9a" />
        </svg>
      </div>
    ),
    { width: px, height: px },
  );
}
