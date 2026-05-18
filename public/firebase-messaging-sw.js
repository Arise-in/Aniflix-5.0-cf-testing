importScripts('https://www.gstatic.com/firebasejs/9.x/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.x/firebase-messaging-compat.js');

const params = new URL(self.location.href).searchParams;
const firebaseConfig = {
  apiKey: params.get('apiKey') || '',
  authDomain: params.get('authDomain') || '',
  projectId: params.get('projectId') || '',
  storageBucket: params.get('storageBucket') || '',
  messagingSenderId: params.get('messagingSenderId') || '',
  appId: params.get('appId') || '',
};

const hasFirebaseConfig = Object.values(firebaseConfig).every(
  (value) => typeof value === 'string' && value.trim().length > 0,
);

const messaging = hasFirebaseConfig
  ? (() => {
      firebase.initializeApp(firebaseConfig);
      return firebase.messaging();
    })()
  : null;

function buildNotificationOptions(payload) {
  const notification = payload && payload.notification ? payload.notification : {};
  const data = payload && payload.data ? payload.data : {};

  return {
    title: notification.title || data.title || 'Aniflix',
    options: {
      body: notification.body || data.body || data.message || 'You have a new notification.',
      icon: notification.icon || data.icon || '/aniflix.svg',
      badge: '/aniflix.svg',
      tag: data.tag || undefined,
      data: {
        link: data.link || '/user/notifications',
        notificationId: data.notificationId || null,
      },
    },
  };
}

if (messaging) {
  messaging.onBackgroundMessage((payload) => {
    const { title, options } = buildNotificationOptions(payload);
    self.registration.showNotification(title, options);
  });
}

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
