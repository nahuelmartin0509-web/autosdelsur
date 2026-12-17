/* Catálogo en vivo: reemplaza el catálogo estático por el publicado desde el CRM (Firestore, colección "catalogo").
   Si Firebase no está configurado o no hay datos publicados, la web sigue mostrando el catálogo estático. */
import { firebaseConfig, FIREBASE_READY, FIREBASE_SDK } from "./firebase-config.js";

(async () => {
  if (!FIREBASE_READY || typeof window.applyLiveCatalog !== "function") return;
  try {
    const [{ initializeApp }, { getFirestore, collection, doc, getDoc, getDocs }] = await Promise.all([
      import(FIREBASE_SDK + "firebase-app.js"),
      import(FIREBASE_SDK + "firebase-firestore.js")
    ]);
    const db = getFirestore(initializeApp(firebaseConfig));
    const snap = await getDocs(collection(db, "catalogo"));
    let activo = false;
    const list = [];
    snap.forEach(d => {
      if (d.id === "_meta") { activo = true; return; }
      const v = d.data();
      if (v.publicado === false) return;
      list.push({
        name: v.name, price: v.price || 0, cur: v.cur || "ARS", specs: v.specs || [], desc: v.desc || "",
        imgs: v.imgs || [], folder: v.folder || "", estado: v.estado || "Disponible", orden: v.orden ?? 999
      });
    });
    if (!activo) return; // el CRM todavía no publicó nada: se mantiene el catálogo estático

    // Resuelve imágenes subidas desde el CRM (referencias "archivo:<docId>" en la colección "archivos")
    const ids = [...new Set(list.flatMap(v => v.imgs).filter(s => typeof s === "string" && s.startsWith("archivo:")).map(s => s.slice(8)))];
    if (ids.length) {
      const cache = {};
      await Promise.all(ids.map(async id => {
        try {
          const r = await getDoc(doc(db, "archivos", id));
          if (r.exists() && r.data().data) cache["archivo:" + id] = r.data().data;
        } catch {}
      }));
      list.forEach(v => {
        v.imgs = v.imgs.map(s => (typeof s === "string" && s.startsWith("archivo:")) ? cache[s] : s).filter(Boolean);
      });
    }

    list.sort((a, b) => a.orden - b.orden);
    window.applyLiveCatalog(list);
  } catch (e) {
    console.warn("Catálogo en vivo no disponible, se usa el estático.", e);
  }
})();
