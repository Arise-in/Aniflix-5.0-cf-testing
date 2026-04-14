export const runtime = 'edge';

export const metadata = {
  title: "Join Aniflix - Watch Anime without Interruptions",
  description: "Sign in to Aniflix to track your anime journey, join a community of fans, and watch your favorite series without any ads.",
  openGraph: {
    title: "Join the Aniflix Community",
    description: "Track your anime, watch for free, and connect with friends on Aniflix.",
    images: [
      {
        url: "/api/og?title=Join+Aniflix&description=The+best+place+to+watch+and+track+your+anime+journey.&type=trending",
        width: 1200,
        height: 630,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Start Your Anime Journey on Aniflix",
    description: "The best place to watch and track your anime journey.",
    images: ["/api/og?title=Join+Aniflix&description=The+best+place+to+watch+and+track+your+anime+journey.&type=trending"],
  },
};

export default function LoginLayout({ children }) {
  return <>{children}</>;
}
