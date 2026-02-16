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

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: '/arise.png', // Update with your logo path
    data: payload.data
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
