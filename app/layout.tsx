import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import BottomNav from '@/components/BottomNav';
import UniversalSearchTrigger from '@/components/UniversalSearchTrigger';
import GlobalControls from '@/components/GlobalControls';
import { LanguageProvider } from '@/lib/i18n';
import WebMCP from '@/components/WebMCP';
import SessionDonateModal from '@/components/SessionDonateModal';
import LocalizedDocumentTitle from '@/components/LocalizedDocumentTitle';
import { safeJsonLd } from '@/lib/safeJsonLd';
import togglesData from '@/data/toggles.json';
import modelsData from '@/data/models.json';
import carsData from '@/data/cars.json';

const inter = Inter({
  subsets: ["latin"],
  display: 'swap',
  variable: '--font-inter',
});

const SITE_URL = 'https://sunnylink.wiki';
const SETTINGS_COUNT = togglesData.categories.reduce((acc, c) => acc + c.settings.length, 0);
const MODELS_COUNT = modelsData.totalModels ?? modelsData.categories.reduce((acc, c) => acc + c.models.length, 0);
const CARS_COUNT = (carsData as { vehicles?: unknown[] }).vehicles?.length ?? 0;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Sunnylink Wiki — Sunnypilot Settings & Compatibility",
    template: "%s | Sunnylink Wiki",
  },
  description: `Car-, device-, and branch-aware reference for Sunnypilot and openpilot: ${SETTINGS_COUNT} settings, ${MODELS_COUNT} driving models, ${CARS_COUNT} supported vehicles, and feature guides.`,
  keywords: ["sunnylink", "sunnylink wiki", "sunnylink ai", "sunnypilot", "sunnypilot wiki", "sunnypilot features", "sunnylink app", "sunnypilot settings", "sunnypilot sunnylink", "sunnylink sunnypilot latest version", "openpilot", "MADS", "NNLC", "self-driving", "comma.ai", "settings", "toggles", "models"],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: "Sunnylink Wiki — Sunnypilot Settings & Compatibility",
    description: `Car-, device-, and branch-aware reference for Sunnypilot: ${SETTINGS_COUNT} settings, ${MODELS_COUNT} driving models, and ${CARS_COUNT} supported vehicles.`,
    url: SITE_URL,
    siteName: "Sunnylink Wiki",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Sunnylink Wiki — Sunnypilot Settings & Compatibility",
    description: `Reference for ${SETTINGS_COUNT} Sunnypilot settings, ${MODELS_COUNT} driving models, and ${CARS_COUNT} supported vehicles.`,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

const siteJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: 'Sunnylink Wiki',
      description: 'The complete community reference for openpilot driving models, sunnypilot settings, and supported cars.',
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_URL}/?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'Sunnylink Wiki Community',
      url: SITE_URL,
      sameAs: [
        'https://github.com/vinnie291/sunnylink-wiki',
        'https://community.sunnypilot.ai',
        'https://github.com/sunnypilot/sunnypilot',
      ],
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(siteJsonLd) }}
        />
        {/* Theme bootstrap — applies saved/system theme before first paint to prevent flash */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var t = localStorage.getItem('theme');
                  if (!t) {
                    t = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
                  }
                  if (t === 'light') document.documentElement.classList.add('light');
                } catch (e) {}
              })();
            `,
          }}
        />
        {/* Google Analytics — deferred until user interaction to save ~60 KiB on initial load */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var loaded = false;
                function loadGA() {
                  if (loaded) return;
                  loaded = true;
                  var s = document.createElement('script');
                  s.src = 'https://www.googletagmanager.com/gtag/js?id=G-Y7B8JQEQH9';
                  s.async = true;
                  document.head.appendChild(s);
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){dataLayer.push(arguments);}
                  window.gtag = gtag;
                  gtag('js', new Date());
                  gtag('config', 'G-Y7B8JQEQH9');
                }
                ['scroll','click','keydown','touchstart'].forEach(function(e) {
                  window.addEventListener(e, loadGA, {once:true, passive:true});
                });
                // Fallback: load after 5s if no interaction
                setTimeout(loadGA, 5000);
              })();
            `,
          }}
        />
        {/* Microsoft Clarity — deferred until user interaction to avoid cache TTL audit & initial load overhead */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var loaded = false;
                function loadClarity() {
                  if (loaded) return;
                  loaded = true;
                  (function(c,l,a,r,i,t,y){
                    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                    t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                    y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
                  })(window, document, "clarity", "script", "w4z7g8jgmv");
                }
                ['scroll','click','keydown','touchstart'].forEach(function(e) {
                  window.addEventListener(e, loadClarity, {once:true, passive:true});
                });
                setTimeout(loadClarity, 5000);
              })();
            `,
          }}
        />
      </head>
      <body className="font-sans antialiased pb-20 md:pb-0 overflow-x-hidden" suppressHydrationWarning>
        <LanguageProvider>
          <LocalizedDocumentTitle />
          {children}
          <GlobalControls />
          <UniversalSearchTrigger />
          <BottomNav />
          <WebMCP />
          <SessionDonateModal />
        </LanguageProvider>
      </body>
    </html>
  );
}
