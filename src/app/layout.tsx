import { Inter, Space_Grotesk, Rajdhani, Outfit } from 'next/font/google'
import './globals.css'
import { NextUiProvider } from "./NextUiProvider";
import { FirebaseAuthProvider } from './SessionProvider';
import { ReactNode, Suspense } from 'react';
import dynamic from 'next/dynamic';
import Script from "next/script";
import GoToTop from '@/components/GoToTop';

const Navbarcomponent = dynamic(() => import('@/components/navbar/Navbar'), { ssr: false });
const Search = dynamic(() => import('@/components/search/Search'), { ssr: false });
const Footer = dynamic(() => import('@/components/Footer'), { ssr: false });
const FloatingButton = dynamic(() => import('@/components/FloatingButton'), { ssr: false });
const AuthModalWrapper = dynamic(() => import('@/components/AuthModalWrapper'), { ssr: false });
const LenisScroll = dynamic(() => import('@/components/LenisScroll'), { ssr: false });

import { TransitionProvider } from '@/components/providers/TransitionContext';
import HeroPlayerTransitionOverlay from '@/components/providers/HeroPlayerTransitionOverlay';
import RouteSettleListener from '@/components/providers/RouteSettleListener';
import ClientInitializer from '@/components/providers/ClientInitializer';
import { PartialRenderProvider } from '@/lib/partialRender';
import { Toaster } from 'sonner';
import { APP_NAME as BRAND_NAME, getAppBaseUrl } from '@/lib/appIdentity';

const inter = Inter({ subsets: ['latin'] })
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
})
const rajdhani = Rajdhani({
  weight: ['500', '600', '700'],
  subsets: ['latin'],
  variable: '--font-rajdhani',
})
const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
})

const APP_NAME = BRAND_NAME;
const APP_DEFAULT_TITLE = "Aniflix - Watch Anime Online";
const APP_DESCRIPTION = "Discover a world of anime without interruptions on Aniflix. Watch your favorite series for free, with no ads to disrupt your viewing experience.";

export const viewport = {
  themeColor: '#ef4444',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export const metadata = {
  metadataBase: new URL(getAppBaseUrl()),
  applicationName: APP_NAME,
  title: APP_DEFAULT_TITLE,
  description: APP_DESCRIPTION,
  keywords: [
    'anime',
    'anilist-tracker',
    'trending anime',
    'watch anime subbed',
    'watch anime dubbed',
    'latest anime episodes',
    'anime streaming sub',
    'anime streaming dub',
    'subbed anime online',
    'dubbed anime online',
    'new anime releases',
    'watch anime sub and dub',
    'anime episodes subtitles',
    'english dubbed anime',
    'subbed and dubbed series',
    'anime series updates',
    'anime episodes english sub',
    'anime episodes english dub',
    'latest subbed anime',
    'latest dubbed anime',
    'subbed anime streaming',
    'dubbed anime streaming',
    'Aniflix latest anime',
  ],
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_DEFAULT_TITLE,
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: APP_DEFAULT_TITLE,
    description: APP_DESCRIPTION,
    images: [
      {
        url: "/branding/aniflix.svg",
        width: 1200,
        height: 630,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: APP_DEFAULT_TITLE,
    description: APP_DESCRIPTION,
    images: ["/branding/aniflix.svg"],
  },
  other: {
    "msapplication-TileColor": "#ef4444",
    "theme-color": "#ef4444",
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/android/launchericon-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    shortcut: ['/favicon.ico'],
    apple: [
      { url: '/ios/180.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className='dark text-foreground bg-background' suppressHydrationWarning={true}>
      <head>
        <meta name="google-site-verification" content="9Cj5Gd0-OuGDtGb4HpRqNfBXy3FuFCcFNWSvTPOlTzE" />
      </head>
      <body className={`${inter.className} ${spaceGrotesk.variable} ${rajdhani.variable} ${outfit.variable}`}>
        <Script
          id="orchids-browser-logs"
          src="https://slelguoygbfzlpylpxfs.supabase.co/storage/v1/object/public/scripts/orchids-browser-logs.js"
          strategy="afterInteractive"
          data-orchids-project-id="89afe45e-a68b-46db-93ad-4e5a7464fe39"
        />
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-W661D2QCV3"
          strategy="afterInteractive"
        />
        <Script
          id="figma-capture"
          src="https://mcp.figma.com/mcp/html-to-design/capture.js"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', 'G-W661D2QCV3');
            `}
        </Script>
        <LenisScroll />
        <ClientInitializer>
          <PartialRenderProvider>
            <TransitionProvider>
              <HeroPlayerTransitionOverlay />
              <Suspense fallback={null}>
                <RouteSettleListener />
              </Suspense>
              <FirebaseAuthProvider>
                <NextUiProvider>
                  <Suspense fallback={null}>
                    <Navbarcomponent />
                  </Suspense>
                  <main className="relative z-[1]" style={{ minHeight: 'calc(100vh - 70px)' }}>
                    {children}
                  </main>
                  <Suspense fallback={null}>
                    <AuthModalWrapper />
                    <Search />
                    <FloatingButton />
                    <Footer />
                  </Suspense>
                  <Toaster richColors={true} closeButton={true} theme="dark" className="app-toaster" />
                  <GoToTop />
                </NextUiProvider>
              </FirebaseAuthProvider>
            </TransitionProvider>
          </PartialRenderProvider>
        </ClientInitializer>
      </body>
    </html>
  )
}

