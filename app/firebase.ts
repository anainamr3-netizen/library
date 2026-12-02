// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyBcgXrr-dwAO5zw1JEBXJMM2csC9Ol3CqU",
  authDomain: "openshelf-30c35.firebaseapp.com",
  projectId: "openshelf-30c35",
  storageBucket: "openshelf-30c35.firebasestorage.app",
  messagingSenderId: "624543097961",
  appId: "1:624543097961:web:2010a4ac59fc9293736ef8",
  measurementId: "G-HP0FBM9H2L"
};
import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const db = getFirestore(app);
import { getAuth, GoogleAuthProvider } from "firebase/auth";

// Keep your existing initializeApp and getFirestore(app) lines, then add:
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();