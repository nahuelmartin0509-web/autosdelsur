export const firebaseConfig = {
  apiKey: "AIzaSyA2hPFqflY2dEaDFR4uN7I3jY05QcGM_OY",
  authDomain: "autos-del-sur-9cc51.firebaseapp.com",
  projectId: "autos-del-sur-9cc51",
  storageBucket: "autos-del-sur-9cc51.firebasestorage.app",
  messagingSenderId: "461729592303",
  appId: "1:461729592303:web:154868364f2d5a05527c1a"
};

export const FIREBASE_READY = !Object.values(firebaseConfig).some(v => String(v).startsWith("PEGAR"));
export const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.12.2/";