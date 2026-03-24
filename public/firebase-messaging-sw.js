importScripts('https://www.gstatic.com/firebasejs/9.x/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.x/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyBVoSnDKtVoLfjazYKBHBlDviB0JP59IVw",
  authDomain: "arise-crew.firebaseapp.com",
  projectId: "arise-crew",
  storageBucket: "arise-crew.firebasestorage.app",
  messagingSenderId: "202354692040",
  appId: "1:202354692040:web:67c6822d828321e1dafafd"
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
