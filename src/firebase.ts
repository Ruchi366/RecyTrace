
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: "AIzaSyDFlWGE9Hf9CxjnLlIpRpzfbw1p5_CP9uY",
  authDomain: "recytrace.firebaseapp.com",
  projectId: "recytrace",
  storageBucket: "recytrace.firebasestorage.app",
  messagingSenderId: "575072285794",
  appId: "1:575072285794:web:f8d027cb96ee905a784d3b",
  measurementId: "G-S6FTK87FXZ"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const firebaseProjectId = firebaseConfig.projectId;
export const firebaseStorageBucket = firebaseConfig.storageBucket;

export default app;
