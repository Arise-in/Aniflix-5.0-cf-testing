/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from 'next/og';
import { APP_NAME, getAppBaseUrl, getAppDisplayHost } from '@/lib/appIdentity';

export const runtime = 'edge';

const CARD_SIZE = { width: 1200, height: 630 };
const BRAND_RED = '#ef4444';
const BRAND_ORANGE = '#f8b133';
const PANEL = 'rgba(12, 12, 16, 0.78)';

function cleanText(value, fallback = '') {
  const text = String(value || '').trim();
  return text || fallback;
}

function cleanNumber(value, fallback = 0) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function safeImage(value, fallback = null) {
  const candidate = cleanText(value);
  if (!candidate) return fallback;
  if (/^https?:\/\//i.test(candidate)) return candidate;
  if (candidate.startsWith('/')) return `${getAppBaseUrl()}${candidate}`;
  return fallback;
}

function Metric({ label, value, accent = 'rgba(255,255,255,0.92)' }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minWidth: 0,
        padding: '18px 20px',
        borderRadius: '22px',
        background: 'rgba(255,255,255,0.05)',
        border: '1px solid rgba(255,255,255,0.08)',
      }}
    >
      <span
        style={{
          fontSize: '15px',
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.42)',
          marginBottom: '8px',
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontSize: '34px',
          fontWeight: 800,
          color: accent,
          lineHeight: 1,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function BrandHeader({ appBaseUrl, appDisplayHost }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '16px',
        padding: '14px 18px',
        borderRadius: '999px',
        background: 'rgba(8, 8, 10, 0.72)',
        border: '1px solid rgba(255,255,255,0.1)',
        boxShadow: '0 14px 40px rgba(0,0,0,0.28)',
      }}
    >
      <div
        style={{
          display: 'flex',
          width: '46px',
          height: '46px',
          borderRadius: '14px',
          background: 'linear-gradient(135deg, rgba(239,68,68,0.2), rgba(248,177,51,0.25))',
          border: '1px solid rgba(255,255,255,0.12)',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <img
          src={`${appBaseUrl}/aniflix.svg`}
          alt="Aniflix icon"
          style={{ width: '30px', height: '30px', objectFit: 'contain' }}
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <img
          src={`${appBaseUrl}/branding/aniflix.svg`}
          alt="Aniflix"
          style={{ width: '178px', height: '34px', objectFit: 'contain' }}
        />
        <span
          style={{
            fontSize: '13px',
            letterSpacing: '0.24em',
            textTransform: 'uppercase',
            color: 'rgba(255,255,255,0.5)',
          }}
        >
          {appDisplayHost}
        </span>
      </div>
    </div>
  );
}

function Frame({ children }) {
  return (
    <div
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        background: '#060608',
        color: 'white',
        fontFamily: 'Arial, sans-serif',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: '-8%',
          background:
            'radial-gradient(circle at 14% 18%, rgba(239,68,68,0.34), transparent 36%), radial-gradient(circle at 84% 12%, rgba(248,177,51,0.2), transparent 24%), radial-gradient(circle at 76% 80%, rgba(239,68,68,0.18), transparent 28%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: '0',
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '78px 78px',
          opacity: 0.24,
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: '-120px',
          right: '-80px',
          width: '420px',
          height: '420px',
          borderRadius: '999px',
          border: '1px solid rgba(255,255,255,0.08)',
          opacity: 0.36,
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: '-180px',
          left: '-80px',
          width: '480px',
          height: '480px',
          borderRadius: '999px',
          border: '1px solid rgba(255,255,255,0.06)',
          opacity: 0.26,
        }}
      />
      {children}
    </div>
  );
}

function renderReferralCard({ appBaseUrl, appDisplayHost, displayName, username, avatar, verified, role, referrals, points }) {
  return (
    <Frame>
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          padding: '38px',
          gap: '24px',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '41%',
            borderRadius: '34px',
            padding: '28px',
            background: PANEL,
            border: '1px solid rgba(255,255,255,0.08)',
            boxShadow: '0 24px 90px rgba(0,0,0,0.3)',
          }}
        >
          <BrandHeader appBaseUrl={appBaseUrl} appDisplayHost={appDisplayHost} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div
              style={{
                display: 'flex',
                width: '182px',
                height: '182px',
                borderRadius: '44px',
                overflow: 'hidden',
                border: `3px solid ${BRAND_RED}`,
                boxShadow: '0 0 0 10px rgba(239,68,68,0.12), 0 28px 48px rgba(0,0,0,0.32)',
              }}
            >
              <img
                src={avatar}
                alt={displayName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <span style={{ fontSize: '52px', fontWeight: 800, lineHeight: 1 }}>{displayName}</span>
                {verified ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '34px',
                      height: '34px',
                      borderRadius: '999px',
                      background: 'rgba(248,177,51,0.18)',
                      border: '1px solid rgba(248,177,51,0.4)',
                      color: BRAND_ORANGE,
                      fontSize: '18px',
                      fontWeight: 800,
                    }}
                  >
                    ✓
                  </div>
                ) : null}
              </div>
              <span style={{ fontSize: '22px', color: 'rgba(255,255,255,0.56)' }}>@{username}</span>
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  alignSelf: 'flex-start',
                  padding: '10px 16px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  fontSize: '14px',
                  letterSpacing: '0.18em',
                  textTransform: 'uppercase',
                  color: 'rgba(255,255,255,0.74)',
                }}
              >
                {role}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '12px' }}>
            <Metric label="Referrals" value={referrals} accent={BRAND_ORANGE} />
            <Metric label="Points" value={points} accent="#ffffff" />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: 1,
            borderRadius: '34px',
            padding: '34px',
            background: 'linear-gradient(135deg, rgba(239,68,68,0.16), rgba(12,12,16,0.82) 54%, rgba(248,177,51,0.12))',
            border: '1px solid rgba(255,255,255,0.08)',
            boxShadow: '0 24px 90px rgba(0,0,0,0.3)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <span
              style={{
                fontSize: '15px',
                letterSpacing: '0.34em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.55)',
              }}
            >
              Personal Invite
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <h1
                style={{
                  fontSize: '68px',
                  fontWeight: 900,
                  lineHeight: 0.96,
                  margin: 0,
                  maxWidth: '620px',
                }}
              >
                Join {displayName} on Aniflix
              </h1>
              <p
                style={{
                  fontSize: '26px',
                  lineHeight: 1.35,
                  color: 'rgba(255,255,255,0.72)',
                  maxWidth: '620px',
                  margin: 0,
                }}
              >
                Track your list, jump into watch parties, and share anime drops without leaving the crew.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '16px' }}>
            <Metric label="Zero clutter" value="No ads" accent="#ffffff" />
            <Metric label="Built for" value="Anime" accent={BRAND_RED} />
            <Metric label="Share mode" value="Instant" accent={BRAND_ORANGE} />
          </div>
        </div>
      </div>
    </Frame>
  );
}

function renderProfileCard({
  appBaseUrl,
  appDisplayHost,
  title,
  description,
  username,
  avatar,
  banner,
  role,
  verified,
  points,
  followers,
  following,
  referrals,
  studio,
  crew,
}) {
  return (
    <Frame>
      {banner ? (
        <div
          style={{
            position: 'absolute',
            top: '0',
            right: '0',
            width: '62%',
            height: '100%',
            display: 'flex',
            opacity: 0.38,
          }}
        >
          <img
            src={banner}
            alt={title}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
      ) : null}
      <div
        style={{
          position: 'absolute',
          inset: '0',
          background: 'linear-gradient(90deg, rgba(6,6,8,0.98) 0%, rgba(6,6,8,0.9) 48%, rgba(6,6,8,0.82) 100%)',
        }}
      />
      <div
        style={{
          position: 'relative',
          display: 'flex',
          width: '100%',
          height: '100%',
          padding: '38px',
          gap: '24px',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '34%',
            borderRadius: '34px',
            padding: '28px',
            background: PANEL,
            border: '1px solid rgba(255,255,255,0.08)',
            boxShadow: '0 24px 90px rgba(0,0,0,0.3)',
          }}
        >
          <BrandHeader appBaseUrl={appBaseUrl} appDisplayHost={appDisplayHost} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
            <div
              style={{
                display: 'flex',
                width: '206px',
                height: '206px',
                borderRadius: '48px',
                overflow: 'hidden',
                border: '3px solid rgba(255,255,255,0.12)',
                boxShadow: '0 0 0 10px rgba(239,68,68,0.1), 0 28px 48px rgba(0,0,0,0.32)',
              }}
            >
              <img
                src={avatar}
                alt={title}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '44px',
                    fontWeight: 800,
                    lineHeight: 1,
                    maxWidth: '330px',
                  }}
                >
                  {title}
                </span>
                {verified ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '34px',
                      height: '34px',
                      borderRadius: '999px',
                      background: 'rgba(248,177,51,0.18)',
                      border: '1px solid rgba(248,177,51,0.4)',
                      color: BRAND_ORANGE,
                      fontSize: '18px',
                      fontWeight: 800,
                    }}
                  >
                    ✓
                  </div>
                ) : null}
              </div>
              <span style={{ fontSize: '22px', color: 'rgba(255,255,255,0.56)' }}>@{username}</span>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: '10px 16px',
                    borderRadius: '999px',
                    background: 'rgba(239,68,68,0.14)',
                    border: '1px solid rgba(239,68,68,0.28)',
                    fontSize: '14px',
                    letterSpacing: '0.18em',
                    textTransform: 'uppercase',
                    color: '#ffd3d0',
                  }}
                >
                  {role}
                </span>
                {studio ? (
                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      padding: '10px 16px',
                      borderRadius: '999px',
                      background: 'rgba(248,177,51,0.12)',
                      border: '1px solid rgba(248,177,51,0.24)',
                      fontSize: '14px',
                      color: '#ffe6b1',
                    }}
                  >
                    {studio}
                  </span>
                ) : null}
                {!studio && crew ? (
                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      padding: '10px 16px',
                      borderRadius: '999px',
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      fontSize: '14px',
                      color: 'rgba(255,255,255,0.76)',
                    }}
                  >
                    Crew {crew}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <Metric label="Points" value={points} accent={BRAND_ORANGE} />
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: 1,
            borderRadius: '34px',
            padding: '34px',
            background: 'linear-gradient(180deg, rgba(12,12,16,0.7), rgba(12,12,16,0.88))',
            border: '1px solid rgba(255,255,255,0.08)',
            boxShadow: '0 24px 90px rgba(0,0,0,0.3)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <span
              style={{
                fontSize: '15px',
                letterSpacing: '0.34em',
                textTransform: 'uppercase',
                color: 'rgba(255,255,255,0.55)',
              }}
            >
              Profile Showcase
            </span>
            <h1
              style={{
                fontSize: '64px',
                fontWeight: 900,
                lineHeight: 0.96,
                margin: 0,
                maxWidth: '640px',
              }}
            >
              {title}
            </h1>
            <p
              style={{
                fontSize: '24px',
                lineHeight: 1.4,
                color: 'rgba(255,255,255,0.74)',
                margin: 0,
                maxWidth: '660px',
                minHeight: '100px',
              }}
            >
              {description}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '14px' }}>
            <Metric label="Fans" value={followers} accent="#ffffff" />
            <Metric label="Following" value={following} accent={BRAND_RED} />
            <Metric label="Referrals" value={referrals} accent={BRAND_ORANGE} />
          </div>
        </div>
      </div>
    </Frame>
  );
}

function renderDefaultCard({ appBaseUrl, appDisplayHost, title, description, image, username, type }) {
  return (
    <Frame>
      <div
        style={{
          position: 'relative',
          display: 'flex',
          width: '100%',
          height: '100%',
          padding: '38px',
          gap: '24px',
        }}
      >
        <div
          style={{
            display: 'flex',
            width: '320px',
            height: '554px',
            borderRadius: '32px',
            overflow: 'hidden',
            border: '1px solid rgba(255,255,255,0.1)',
            background: PANEL,
            boxShadow: '0 28px 80px rgba(0,0,0,0.34)',
          }}
        >
          <img
            src={image}
            alt={title}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: 1,
            borderRadius: '34px',
            padding: '32px',
            background: PANEL,
            border: '1px solid rgba(255,255,255,0.08)',
            boxShadow: '0 28px 80px rgba(0,0,0,0.34)',
          }}
        >
          <BrandHeader appBaseUrl={appBaseUrl} appDisplayHost={appDisplayHost} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                alignSelf: 'flex-start',
                padding: '10px 16px',
                borderRadius: '999px',
                background: 'rgba(239,68,68,0.14)',
                border: '1px solid rgba(239,68,68,0.28)',
                fontSize: '14px',
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: '#ffd3d0',
              }}
            >
              {type === 'profile' ? 'Profile' : 'Watch now'}
            </span>
            <h1
              style={{
                fontSize: '64px',
                fontWeight: 900,
                lineHeight: 0.96,
                margin: 0,
              }}
            >
              {title}
            </h1>
            {username ? (
              <span style={{ fontSize: '22px', color: 'rgba(255,255,255,0.56)' }}>@{username}</span>
            ) : null}
            <p
              style={{
                fontSize: '24px',
                lineHeight: 1.38,
                color: 'rgba(255,255,255,0.72)',
                margin: 0,
                maxWidth: '640px',
              }}
            >
              {description}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '14px' }}>
            <Metric label="Brand" value="Aniflix" accent={BRAND_ORANGE} />
            <Metric label="Mode" value="Share" accent="#ffffff" />
          </div>
        </div>
      </div>
    </Frame>
  );
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const appBaseUrl = getAppBaseUrl();
    const appDisplayHost = getAppDisplayHost();
    const type = cleanText(searchParams.get('type'), 'default');
    const title = cleanText(searchParams.get('title'), APP_NAME);
    const description = cleanText(searchParams.get('description'), 'Watch Anime Online without Interruptions');
    const username = cleanText(searchParams.get('username'), 'aniflix_user');
    const displayName = cleanText(searchParams.get('displayName'), username || 'A user');
    const avatar = safeImage(searchParams.get('avatar') || searchParams.get('image'), `${appBaseUrl}/default-avatar.svg`);
    const image = safeImage(searchParams.get('image'), `${appBaseUrl}/ios/180.png`);
    const banner = safeImage(searchParams.get('banner'), null);
    const role = cleanText(searchParams.get('role'), 'member');
    const studio = cleanText(searchParams.get('studio'));
    const crew = cleanText(searchParams.get('crew'));
    const verified = searchParams.get('verified') === '1' || searchParams.get('verified') === 'true';
    const points = cleanNumber(searchParams.get('points'), 0);
    const followers = cleanNumber(searchParams.get('followers'), 0);
    const following = cleanNumber(searchParams.get('following'), 0);
    const referrals = cleanNumber(searchParams.get('referrals'), 0);

    if (type === 'referral') {
      return new ImageResponse(
        renderReferralCard({
          appBaseUrl,
          appDisplayHost,
          displayName,
          username,
          avatar,
          verified,
          role,
          referrals,
          points,
        }),
        CARD_SIZE,
      );
    }

    if (type === 'profile') {
      return new ImageResponse(
        renderProfileCard({
          appBaseUrl,
          appDisplayHost,
          title,
          description,
          username,
          avatar,
          banner,
          role,
          verified,
          points,
          followers,
          following,
          referrals,
          studio,
          crew,
        }),
        CARD_SIZE,
      );
    }

    return new ImageResponse(
      renderDefaultCard({
        appBaseUrl,
        appDisplayHost,
        title,
        description,
        image,
        username: cleanText(searchParams.get('username')),
        type,
      }),
      CARD_SIZE,
    );
  } catch (e) {
    console.log(`${e.message}`);
    return new Response('Failed to generate the image', {
      status: 500,
    });
  }
}
