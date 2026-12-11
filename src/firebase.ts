import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: "AIzaSyBi3EgINyT1UUMcb6bZJvJeogutnLS7_AQ",
  authDomain: "easy2-speak.firebaseapp.com",
  projectId: "easy2-speak",
  storageBucket: "easy2-speak.firebasestorage.app",
  messagingSenderId: "1063946691099",
  appId: "1:1063946691099:web:337426c95ef848fc088ebe"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Motore Offline-First su IndexedDB (sincronizza in automatico al ritorno di internet)
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

export const storage = getStorage(app);