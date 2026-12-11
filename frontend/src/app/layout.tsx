import React from "react";
import type { Metadata } from "next";
import { Gelasio, Lato, Spline_Sans_Mono } from "next/font/google";
import { Header } from "@/components/dashboard/Header";
import { AuthProvider } from "@/components/auth/AuthProvider";
import "./globals.css";

const gelasio = Gelasio({
  variable: "--font-gelasio",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const lato = Lato({
  variable: "--font-lato",
  subsets: ["latin"],
  weight: ["400", "700", "900"],
});

const splineMono = Spline_Sans_Mono({
  variable: "--font-spline-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Tracewise — Calm Incident Discovery & Recovery Guidance",
  description:
    "Understand what happened, separate confirmed facts from unknowns, and take measured steps forward.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="bg-[#FAF8F5] text-[#23221F]">
      <body
        className={`${gelasio.variable} ${lato.variable} ${splineMono.variable} min-h-screen bg-[#FAF8F5] text-[#23221F] antialiased selection:bg-[#E6F3F0] selection:text-[#004741] flex flex-col`}
      >
        <AuthProvider>
          <Header />
          <div className="flex-1 w-full bg-[#FAF8F5]">{children}</div>
        </AuthProvider>
      </body>
    </html>
  );
}
