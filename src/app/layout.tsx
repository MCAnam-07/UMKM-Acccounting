import type { Metadata } from "next";
import { AppProviders } from "@/components/providers";
import { APP_IDENTITY, DEVELOPER_IDENTITY } from "@/lib/constants/developer";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: `${APP_IDENTITY.name} — Sistem Informasi Akuntansi UMKM`,
    template: `%s | ${APP_IDENTITY.name}`,
  },
  description: `${APP_IDENTITY.tagline}. ${DEVELOPER_IDENTITY.attributionText}.`,
  authors: [{ name: DEVELOPER_IDENTITY.name, url: DEVELOPER_IDENTITY.githubUrl }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
