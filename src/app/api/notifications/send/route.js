import { NextResponse } from 'next/server';
import { getAuthSessionEdge } from '@/lib/auth-edge';

export const runtime = 'edge';

export async function POST(request) {
  try {
    const session = await getAuthSessionEdge();

    if (!session || !session.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const FIREBASE_CLIENT_EMAIL = process.env.FIREBASE_CLIENT_EMAIL;
    const FIREBASE_PRIVATE_KEY = process.env.FIREBASE_PRIVATE_KEY;
    const NEXT_PUBLIC_FIREBASE_PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

    if (!FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
      return NextResponse.json({ error: 'Missing Firebase Service Account credentials for Edge REST push' }, { status: 500 });
    }

    // 1. Create a JWT for Google OAuth2
    const crypto = globalThis.crypto;
    const header = {
      alg: 'RS256',
      typ: 'JWT'
    };

    const now = Math.floor(Date.now() / 1000);
    const claim = {
      iss: FIREBASE_CLIENT_EMAIL,
      scope: 'https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now
    };

    const base64UrlEncode = (str) => btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    const encodedHeader = base64UrlEncode(JSON.stringify(header));
    const encodedClaim = base64UrlEncode(JSON.stringify(claim));
    const signatureInput = `${encodedHeader}.${encodedClaim}`;

    // Import the private key using Web Crypto API
    const pemHeader = "-----BEGIN PRIVATE KEY-----";
    const pemFooter = "-----END PRIVATE KEY-----";
    // Handle both actual newlines and escaped newlines
    const pemContents = FIREBASE_PRIVATE_KEY.substring(pemHeader.length, FIREBASE_PRIVATE_KEY.length - pemFooter.length).replace(/\\n/g, "").replace(/\n/g, "");

    const binaryDerString = atob(pemContents);
    const binaryDer = new Uint8Array(binaryDerString.length);
    for (let i = 0; i < binaryDerString.length; i++) {
        binaryDer[i] = binaryDerString.charCodeAt(i);
    }

    const privateKey = await crypto.subtle.importKey(
        "pkcs8",
        binaryDer.buffer,
        {
            name: "RSASSA-PKCS1-v1_5",
            hash: "SHA-256"
        },
        false,
        ["sign"]
    );

    const signatureBytes = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        privateKey,
        new TextEncoder().encode(signatureInput)
    );

    const encodedSignature = base64UrlEncode(String.fromCharCode(...new Uint8Array(signatureBytes)));
    const jwt = `${signatureInput}.${encodedSignature}`;

    // 2. Exchange JWT for access token
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: jwt
      })
    });

    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) {
        return NextResponse.json({ error: 'Failed to generate access token for FCM' }, { status: 500 });
    }

    const accessToken = tokenData.access_token;

    // Auth header for Firestore
    const authHeaders = {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
    };

    // Check if the user is an admin or superadmin via REST API to avoid firebase-admin bundle size issues on Edge
    const userDocRes = await fetch(`https://firestore.googleapis.com/v1/projects/${NEXT_PUBLIC_FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${session.user.id}`, { headers: authHeaders });

    if (!userDocRes.ok) {
        return NextResponse.json({ error: 'Failed to fetch user permissions' }, { status: 500 });
    }

    const userDoc = await userDocRes.json();

    const role = userDoc.fields?.role?.stringValue;

    if (role !== 'admin' && role !== 'super_admin' && role !== 'moderator') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { targetUid, fcmTokens, title, body: notificationBody, data } = body;

    let targetTokens = [];

    if (fcmTokens && Array.isArray(fcmTokens) && fcmTokens.length > 0) {
      targetTokens = fcmTokens;
    } else if (targetUid) {
      const targetUserDocRes = await fetch(`https://firestore.googleapis.com/v1/projects/${NEXT_PUBLIC_FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${targetUid}`, { headers: authHeaders });
      if (targetUserDocRes.ok) {
         const targetUserData = await targetUserDocRes.json();
         const fcmTokensArr = targetUserData.fields?.fcmTokens?.arrayValue?.values;
         if (fcmTokensArr) {
            targetTokens = fcmTokensArr.map(v => v.stringValue).filter(Boolean);
         }
      }
    }

    if (targetTokens.length === 0) {
      return NextResponse.json({ error: 'No tokens found for target' }, { status: 400 });
    }

    if (!title || !notificationBody) {
      return NextResponse.json({ error: 'Notification title and body are required' }, { status: 400 });
    }

    // 3. Send the notification to each token via REST API
    let successCount = 0;
    let failureCount = 0;

    const sendPromises = targetTokens.map(async (token) => {
        const messagePayload = {
            message: {
                token: token,
                notification: {
                    title: title,
                    body: notificationBody
                },
                data: data || {}
            }
        };

        const fcmRes = await fetch(`https://fcm.googleapis.com/v1/projects/${NEXT_PUBLIC_FIREBASE_PROJECT_ID}/messages:send`, {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify(messagePayload)
        });

        if (fcmRes.ok) {
            successCount++;
        } else {
            failureCount++;
        }
    });

    await Promise.all(sendPromises);

    return NextResponse.json({
      success: true,
      successCount: successCount,
      failureCount: failureCount,
    });
  } catch (error) {
    console.error('Error sending push notification via REST:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
