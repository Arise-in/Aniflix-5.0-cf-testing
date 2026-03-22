export const runtime = 'edge';

import { Inter, Space_Grotesk } from 'next/font/google'
import './globals.css'
import { NextUiProvider } from "./NextUiProvider";
import Search from '@/components/search/Search'
import GoToTop from '@/components/GoToTop'
import Footer from '@/components/Footer'
import Script from "next/script";
import { Toaster } from 'sonner'
import FloatingButton from '@/components/FloatingButton';
import { FirebaseAuthProvider } from './SessionProvider';
import AuthModalWrapper from '@/components/AuthModalWrapper';
import { ReactNode } from 'react';
import Navbarcomponent from '@/components/navbar/Navbar';
import { TransitionProvider } from '@/components/providers/TransitionContext';
import HeroPlayerTransitionOverlay from '@/components/providers/HeroPlayerTransitionOverlay';
import RouteSettleListener from '@/components/providers/RouteSettleListener';
import ClientInitializer from '@/components/providers/ClientInitializer';
import { PartialRenderProvider } from '@/lib/partialRender';
import LenisScroll from '@/components/LenisScroll';

const inter = Inter({ subsets: ['latin'] })
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
})

const APP_NAME = "Arise";
const APP_DEFAULT_TITLE = "Arise - Watch Anime Online";
const APP_DESCRIPTION = "Discover a world of anime without interruptions on Arise! Watch your favorite series for free, with no ads to disrupt your viewing experience. Join now and immerse yourself in the captivating stories and vibrant characters that Arise has to offer!";

export const viewport = {
  themeColor: '#ef4444',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export const metadata = {
  metadataBase: new URL('https://arise.aniflix.in'),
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
    'Arise latest anime',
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
        url: "/api/og?title=Arise&description=Watch+Anime+Online+without+Interruptions",
        width: 1200,
        height: 630,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: APP_DEFAULT_TITLE,
    description: APP_DESCRIPTION,
    images: ["/api/og?title=Arise&description=Watch+Anime+Online+without+Interruptions"],
  },
  other: {
    "msapplication-TileColor": "#ef4444",
    "theme-color": "#ef4444",
  },
  icons: {
    icon: [
      { url: '/ios/32.png', sizes: '32x32', type: 'image/png' },
      { url: '/android/android-launchericon-192-192.png', sizes: '192x192', type: 'image/png' },
    ],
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
      <body className={`${inter.className} ${spaceGrotesk.variable}`}>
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
              <RouteSettleListener />
              <FirebaseAuthProvider>
                <NextUiProvider>
                  <Navbarcomponent />
                  <main className="relative z-[1]" style={{ minHeight: 'calc(100vh - 70px)' }}>
                    {children}
                  </main>
                  <AuthModalWrapper />
                  <Toaster richColors={true} closeButton={true} theme="dark" className="app-toaster" />
                  <Search />
                  <FloatingButton />
                  <GoToTop />
                  <Footer />
                </NextUiProvider>
              </FirebaseAuthProvider>
            </TransitionProvider>
          </PartialRenderProvider>
        </ClientInitializer>
      </body>
    </html>
  )
}

