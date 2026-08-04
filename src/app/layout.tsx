import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Crossword Adventure",
  description:
    "A browser port of the Java Swing game: walk the maze to clear the gates and uncover the words hidden underneath.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
