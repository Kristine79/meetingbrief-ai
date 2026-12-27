import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "MeetingBrief — AI-протокол встреч",
  description:
    "Вставьте расшифровку встречи и получите краткое резюме и задачи с опорой на исходный текст.",
  applicationName: "MeetingBrief",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ru">
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
