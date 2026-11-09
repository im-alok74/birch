import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Birch Restaurant",
    short_name: "Birch",
    description: "Order from your table, take it away, or get it delivered. Amhara, Bihta, Patna.",
    start_url: "/",
    display: "standalone",
    background_color: "#fbf6ef",
    theme_color: "#14352c",
    lang: "en-IN",
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
