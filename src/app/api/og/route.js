import { ImageResponse } from 'next/og';
import { APP_NAME, getAppBaseUrl, getAppDisplayHost } from '@/lib/appIdentity';

export const runtime = 'edge';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    const title = searchParams.get('title') || APP_NAME;
    const description = searchParams.get('description') || 'Watch Anime Online without Interruptions';
    const image = searchParams.get('image');
const type = searchParams.get('type') || 'default';
const username = searchParams.get('username');
const avatar = searchParams.get('avatar');
const displayName = searchParams.get('displayName') || username || 'A user';
const appBaseUrl = getAppBaseUrl();
const appDisplayHost = getAppDisplayHost();

if (type === 'referral') {
return new ImageResponse(
(
<div
style={{
height: '100%',
width: '100%',
display: 'flex',
flexDirection: 'column',
alignItems: 'center',
justifyContent: 'center',
backgroundColor: '#050505',
backgroundImage: 'radial-gradient(circle at 0% 0%, #ef4444 0%, transparent 40%), radial-gradient(circle at 100% 100%, #f8b133 0%, transparent 40%)',
padding: '40px',
fontFamily: 'sans-serif',
}}
>
<div
style={{
display: 'flex',
flexDirection: 'column',
alignItems: 'center',
backgroundColor: 'rgba(255, 255, 255, 0.03)',
borderRadius: '48px',
border: '1px solid rgba(255, 255, 255, 0.1)',
padding: '60px',
width: '900px',
boxShadow: '0 30px 60px -12px rgba(0, 0, 0, 0.7)',
backdropFilter: 'blur(20px)',
}}
>
<div
style={{
display: 'flex',
position: 'relative',
marginBottom: '30px',
}}
>
<div
style={{
width: '180px',
height: '180px',
borderRadius: '90px',
border: '6px solid #ef4444',
overflow: 'hidden',
display: 'flex',
boxShadow: '0 0 40px rgba(239, 68, 68, 0.5)',
}}
>
<img
src={avatar || `${appBaseUrl}/ios/180.png`}
alt="User avatar"
style={{
width: '100%',
height: '100%',
objectFit: 'cover',
}}
/>
</div>
<div
style={{
position: 'absolute',
bottom: '5px',
right: '5px',
backgroundColor: '#f8b133',
width: '40px',
height: '40px',
borderRadius: '20px',
border: '4px solid #050505',
}}
/>
</div>

<div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
<h1
style={{
fontSize: '64px',
fontWeight: 'bold',
color: 'white',
marginBottom: '10px',
textAlign: 'center',
}}
>
{displayName}
</h1>
<p
style={{
fontSize: '28px',
color: 'rgba(255, 255, 255, 0.5)',
marginBottom: '40px',
}}
>
@{username || 'aniflix_user'}
</p>
</div>

<div
style={{
display: 'flex',
backgroundColor: 'rgba(239, 68, 68, 0.2)',
padding: '20px 40px',
borderRadius: '24px',
border: '1px solid rgba(239,68,68,0.3)',
marginBottom: '40px',
}}
>
<p
style={{
fontSize: '32px',
fontWeight: '500',
color: 'white',
textAlign: 'center',
margin: 0,
}}
>
Invited you to join Aniflix
</p>
</div>

<div style={{ display: 'flex', alignItems: 'center' }}>
<img src={`${appBaseUrl}/ios/180.png`} alt="ANIFLIX logo" style={{ width: '60px', height: '60px', marginRight: '20px' }} />
<div style={{ display: 'flex', flexDirection: 'column' }}>
<span style={{ fontSize: '32px', fontWeight: 'bold', color: 'white', letterSpacing: '2px' }}>ANIFLIX</span>
<span style={{ fontSize: '18px', color: '#f8b133', fontWeight: 'bold' }}>{appDisplayHost}</span>
</div>
</div>
</div>
</div>
),
{
width: 1200,
height: 630,
}
);
}

return new ImageResponse(

      (
        <div
          style={{
            height: '100%',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#050505',
            backgroundImage: 'radial-gradient(circle at 25% 25%, #ef4444 0%, transparent 50%), radial-gradient(circle at 75% 75%, #f8b133 0%, transparent 50%)',
            position: 'relative',
            padding: '40px',
            fontFamily: 'sans-serif',
          }}
        >
          {/* Main Card */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              backgroundColor: 'rgba(255, 255, 255, 0.05)',
              borderRadius: '32px',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              padding: '40px',
              width: '100%',
              height: '100%',
              alignItems: 'center',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            }}
          >
            {/* Left Side: Image */}
            <div
              style={{
                display: 'flex',
                width: '300px',
                height: '400px',
                borderRadius: '24px',
                overflow: 'hidden',
                marginRight: '40px',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)',
                position: 'relative',
              }}
            >
                <img
                  src={image || `${appBaseUrl}/ios/180.png`}
                  alt="Anime cover"
                  style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                }}
              />
            </div>

            {/* Right Side: Content */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginBottom: '20px',
                }}
              >
                <div
                  style={{
                    backgroundColor: '#ef4444',
                    color: 'white',
                    padding: '4px 12px',
                    borderRadius: '8px',
                    fontSize: '14px',
                    fontWeight: 'bold',
                    marginRight: '12px',
                    textTransform: 'uppercase',
                  }}
                >
                  {type === 'profile' ? 'Profile' : 'Trending'}
                </div>
                {username && (
                  <div style={{ color: 'rgba(255, 255, 255, 0.5)', fontSize: '18px' }}>
                    @{username}
                  </div>
                )}
              </div>

              <h1
                style={{
                  fontSize: '48px',
                  fontWeight: 'bold',
                  color: 'white',
                  marginBottom: '20px',
                  lineHeight: '1.1',
                }}
              >
                {title}
              </h1>

              <p
                style={{
                  fontSize: '24px',
                  color: 'rgba(255, 255, 255, 0.7)',
                  lineHeight: '1.4',
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {description}
              </p>

              <div
                style={{
                  display: 'flex',
                  marginTop: 'auto',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: '20px',
                    fontWeight: 'bold',
                    color: '#f8b133',
                  }}
                >
                  {appDisplayHost}
                </div>
              </div>
            </div>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
      }
    );
  } catch (e) {
    console.log(`${e.message}`);
    return new Response(`Failed to generate the image`, {
      status: 500,
    });
  }
}


