import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pantry scanner",
    short_name: "Pantry",
    description: "Scan groceries in and out of the pantry",
    start_url: "/",
    display: "standalone",
    background_color: "#eef3ef",
    theme_color: "#eef3ef",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
