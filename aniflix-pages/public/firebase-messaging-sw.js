importScripts('https://www.gstatic.com/firebasejs/9.x/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.x/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "NEXT_PUBLIC_FIREBASE_API_KEY",
  authDomain: "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  projectId: "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  storageBucket: "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  messagingSenderId: "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  appId: "NEXT_PUBLIC_FIREBASE_APP_ID"
});

const messaging = firebase.messaging();

function buildNotificationOptions(payload) {
  const notification = payload && payload.notification ? payload.notification : {};
  const data = payload && payload.data ? payload.data : {};

  return {
    title: notification.title || data.title || 'Aniflix',
    options: {
      body: notification.body || data.body || data.message || 'You have a new notification.',
      icon: notification.icon || data.icon || '/favicon.ico',
      badge: '/favicon.ico',
      tag: data.tag || undefined,
      data: {
        link: data.link || '/user/notifications',
        notificationId: data.notificationId || null,
      },
    },
  };
}

messaging.onBackgroundMessage((payload) => {
  const { title, options } = buildNotificationOptions(payload);
  self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const target = event.notification && event.notification.data && event.notification.data.link
    ? event.notification.data.link
    : '/user/notifications';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'aniflix-notification-click',
            link: target,
          });
          return client.navigate ? client.navigate(target) : client;
        }
      }

      if (clients.openWindow) {
        return clients.openWindow(target);
      }

      return null;
    }),
  );
});
