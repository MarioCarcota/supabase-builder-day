import { Geist, Geist_Mono } from "next/font/google"
import type { Metadata } from "next"

import "@workspace/ui/globals.css"
import { ThemeProvider } from "@/components/theme-provider"
import { cn } from "@workspace/ui/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'})

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export const metadata: Metadata = {
  title: "AI Slop Courtroom | Put Your Code on Trial",
  description:
    "Submit a repository to AI Slop Courtroom for an AI-usage verdict, a clear sentence, and practical fixes for the code that needs attention.",
  openGraph: {
    title: "AI Slop Courtroom | Put Your Code on Trial",
    description:
      "Submit a repository for an AI-usage verdict, a clear sentence, and practical fixes.",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "AI Slop Courtroom | Put Your Code on Trial",
    description:
      "Submit a repository for an AI-usage verdict, a clear sentence, and practical fixes.",
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("antialiased", fontMono.variable, "font-sans", geist.variable)}
    >
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
