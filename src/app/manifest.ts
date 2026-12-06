import type { MetadataRoute } from "next";
import { APP_IDENTITY } from "@/lib/constants/developer";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_IDENTITY.name} — Sistem Informasi Akuntansi UMKM`,
    short_name: APP_IDENTITY.name,
    description: APP_IDENTITY.tagline,
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0f2942",
    theme_color: "#0f2942",
    lang: "id-ID",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
