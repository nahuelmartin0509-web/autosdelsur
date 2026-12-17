/* ============================================================
   Firebase - Autos del Sur RC
   1) Firebase Console > Configuración del proyecto > Tus apps > Web (</>)
   2) Copiá los valores de "firebaseConfig" y pegalos abajo.
   3) Authentication > Sign-in method: habilitar "Correo electrónico/contraseña"
      y crear los usuarios del staff (Authentication > Users).
   4) Firestore Database: crear la base y pegar el contenido de firestore.rules.
   5) Crear el documento config/roles (ver firestore.rules) con los emails.
   ============================================================ */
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
