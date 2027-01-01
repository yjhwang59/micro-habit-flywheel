import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import appletConfig from '../firebase-applet-config.json';

const envFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// 僅在明確提供自訂 .env 時才啟用舊版 Firestore 同步（預設雲端儲存統一走 Cloudflare D1）
export const isFirebaseConfigured = Boolean(
  envFirebaseConfig.apiKey &&
    envFirebaseConfig.authDomain &&
    envFirebaseConfig.projectId
);

let app = null;
let auth = null;
let db = null;
let googleProvider = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(envFirebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  googleProvider = new GoogleAuthProvider();
}

// 供 Cloudflare Worker + D1 進行 Google OAuth 2.0 彈跳登入並換發 HttpOnly Session 使用
const oauthConfig = isFirebaseConfigured ? envFirebaseConfig : appletConfig;
export const isGooglePopupReady = Boolean(
  oauthConfig?.apiKey && oauthConfig?.authDomain && oauthConfig?.projectId
);

let oauthFirebaseAuth = null;
let oauthGoogleProvider = null;

if (isGooglePopupReady) {
  const existingOauthApp = getApps().find((a) => a.name === 'mhf-google-oauth');
  const oauthApp = existingOauthApp || initializeApp(oauthConfig, 'mhf-google-oauth');
  oauthFirebaseAuth = getAuth(oauthApp);
  oauthGoogleProvider = new GoogleAuthProvider();
  oauthGoogleProvider.setCustomParameters({ prompt: 'select_account' });
}

export {
  app,
  auth,
  db,
  googleProvider,
  oauthFirebaseAuth,
  oauthGoogleProvider,
};
