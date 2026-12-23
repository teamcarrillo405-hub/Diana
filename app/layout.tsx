import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Barlow_Semi_Condensed, Lexend, Saira_Condensed } from "next/font/google";
import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import "@fontsource/opendyslexic"; // weight 400 only; Pitfall 7 guard (no all.css)
import "katex/dist/katex.min.css";
import "./globals.css";
import "../tokens.css";
import "./screendesign.css";
import "./assignment-workspace.css";
import "./student-shell.css";
import "./campus-experience.css";
import "./campus-accessibility.css";
import "./canonical-public-landing.css";
import "./public-landing-v2.css";
import { AccentProvider } from "@/components/accent-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { resolvePublicSiteUrl } from "@/lib/public-site-url";

const publicSiteUrl = resolvePublicSiteUrl();
const publicSiteStructuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "Tutoring Academy",
      url: publicSiteUrl,
      logo: `${publicSiteUrl}/icons/academy.svg`,
    },
    {
      "@type": "WebSite",
      name: "Tutoring Academy",
      url: publicSiteUrl,
      description: "Homework workspace for students.",
    },
  ],
};

// GAP-01: Lexend is referenced in .dyslexia-font CSS but must be explicitly
// loaded by next/font/google to actually download. The CSS variable is
// always present on <html>; the .dyslexia-font class (applied in (app)/layout
// based on profile) toggles whether the body actually uses it.
const lexend = Lexend({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-lexend",
});

const sairaCondensed = Saira_Condensed({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-saira-condensed",
  weight: ["600", "700", "800"],
  style: "normal",
});

const barlowSemiCondensed = Barlow_Semi_Condensed({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-barlow",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(publicSiteUrl),
  title: {
    default: "Tutoring Academy | Homework Workspace for Students",
    template: "%s | Tutoring Academy",
  },
  description: "Bring assignments, notes, deadlines, and guided homework help into one workspace. Tutoring Academy shows the next move while your work stays yours.",
  applicationName: "Tutoring Academy",
  manifest: "/manifest.webmanifest",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Tutoring Academy",
    title: "Tutoring Academy | Homework Workspace for Students",
    description: "Bring assignments, notes, deadlines, and guided homework help into one workspace.",
    images: [{
      url: "/assets/landing-cinematic-v3/tutoring-academy-lobby.webp",
      width: 1440,
      height: 810,
      alt: "Tutoring Academy Lobby with illustrative student assignments",
    }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Tutoring Academy | Homework Workspace for Students",
    description: "Bring assignments, notes, deadlines, and guided homework help into one workspace.",
    images: ["/assets/landing-cinematic-v3/tutoring-academy-lobby.webp"],
  },
  appleWebApp: {
    capable: true,
    title: "Tutoring Academy",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#02030A" },
    { media: "(prefers-color-scheme: dark)", color: "#02030A" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      className={`${lexend.variable} ${sairaCondensed.variable} ${barlowSemiCondensed.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          suppressHydrationWarning
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('diana_theme');var c=document.documentElement.classList;if(t==='dark'){c.add('dark');}else if(t==='light'){c.add('light');}}catch(e){}})();`,
          }}
        />
        <script
          suppressHydrationWarning
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(publicSiteStructuredData) }}
        />
      </head>
      <body className="diana-app" suppressHydrationWarning>
        <a href="#main-content" className="skip-link">
          Skip to main
        </a>
        <ThemeProvider>
          <AccentProvider />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
