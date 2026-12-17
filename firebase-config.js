export const firebaseConfig = {
  apiKey: "PEGAR_API_KEY",
  authDomain: "PEGAR_PROJECT_ID.firebaseapp.com",
  projectId: "PEGAR_PROJECT_ID",
  storageBucket: "PEGAR_PROJECT_ID.appspot.com",
  messagingSenderId: "PEGAR_SENDER_ID",
  appId: "PEGAR_APP_ID"
};

export const FIREBASE_READY = !Object.values(firebaseConfig).some(v => String(v).startsWith("PEGAR"));
export const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.12.2/";

// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyA2hPFqflY2dEaDFR4uN7I3jY05QcGM_OY",
  authDomain: "autos-del-sur-9cc51.firebaseapp.com",
  projectId: "autos-del-sur-9cc51",
  storageBucket: "autos-del-sur-9cc51.firebasestorage.app",
  messagingSenderId: "461729592303",
  appId: "1:461729592303:web:154868364f2d5a05527c1a"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);