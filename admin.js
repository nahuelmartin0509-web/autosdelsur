/* CRM Autos del Sur RC - lógica principal (Firebase Auth + Firestore) */
import { firebaseConfig, FIREBASE_READY, FIREBASE_SDK } from "./firebase-config.js";
import { AGENCIA, DOCS, ESTADOS, TIPOS, TRANS, COMB, CUOTAS, MAX_FILE, fmtN, fmtM, toNum, hoy, fmtFecha, cotizarProgresivo, compressImage, waNum, conv } from "./admin-data.js";
import { pdfStock, pdfCotizacion } from "./admin-pdf.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = (m, err) => { const t = $("#toast"); t.textContent = m; t.className = "on" + (err ? " err" : ""); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ""), 3400); };
const show = id => ["setup", "login", "norole", "app"].forEach(x => ($("#" + x).hidden = x !== id));

if (!FIREBASE_READY) { show("setup"); } else { main(); }

async function main() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FIREBASE_SDK + "firebase-app.js"), import(FIREBASE_SDK + "firebase-auth.js"), import(FIREBASE_SDK + "firebase-firestore.js")
  ]);
  const { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } = A;
  const { getFirestore, collection, doc, getDoc, setDoc, onSnapshot, writeBatch, serverTimestamp, deleteDoc } = F;
  const app = initializeApp(firebaseConfig), auth = getAuth(app), db = getFirestore(app);

  const S = { user: null, role: null, veh: [], ops: [], deu: [], cos: {}, cfg: { dolar: 1200, pctBase: 55 }, tab: "stock", q: "", fe: "", unsub: [], autoImportDone: false };
  const isAdmin = () => S.role === "admin";
  const vehById = id => S.veh.find(v => v.id === id);
  const newId = col => doc(collection(db, col)).id;
  const stamp = () => serverTimestamp();

  /* ------------------------------ AUTH ------------------------------ */
  $("#loginForm").onsubmit = async e => {
    e.preventDefault(); const f = e.target; $("#loginErr").hidden = true;
    try { await signInWithEmailAndPassword(auth, f.email.value.trim(), f.pass.value); }
    catch { $("#loginErr").textContent = "Email o contraseña incorrectos."; $("#loginErr").hidden = false; }
  };
  $("#resetPass").onclick = async () => {
    const em = $("#loginForm").email.value.trim(); if (!em) return toast("Escribí tu email primero.", true);
    try { await sendPasswordResetEmail(auth, em); toast("Te enviamos un correo para restablecer la contraseña."); } catch { toast("No se pudo enviar el correo.", true); }
  };
  const logout = () => signOut(auth);
  $("#btnOut").onclick = logout; $("#noroleOut").onclick = logout;
  $("#btnCotTop").onclick = () => openCot();

  onAuthStateChanged(auth, async user => {
    S.unsub.forEach(u => u()); S.unsub = [];
    if (!user) { S.user = null; show("login"); return; }
    S.user = user;
    try {
      const r = await getDoc(doc(db, "config", "roles"));
      const d = r.exists() ? r.data() : {}, em = user.email.toLowerCase();
      S.role = (d.admins || []).map(x => x.toLowerCase()).includes(em) ? "admin" : (d.staff || []).map(x => x.toLowerCase()).includes(em) ? "staff" : null;
    } catch { S.role = null; }
    if (!S.role) {
      $("#noroleMsg").textContent = `El usuario ${user.email} no tiene permisos. Agregalo a "admins" o "staff" en el documento config/roles de Firestore.`;
      show("norole"); return;
    }
    $("#userChip").textContent = `${user.email} · ${isAdmin() ? "Administrador" : "Staff"}`;
    show("app"); startData(); buildTabs(); render();
  });

  /* ------------------------------ DATOS ------------------------------ */
  function listen(col, key, map) {
    S.unsub.push(onSnapshot(collection(db, col), snap => {
      const arr = []; snap.forEach(d => { if (d.id !== "_meta") arr.push({ id: d.id, ...d.data() }); });
      if (map) map(arr); else S[key] = arr;
      refresh();
    }, err => { console.error(col, err); toast(`Sin acceso a "${col}". Revisá las reglas de Firestore.`, true); }));
  }
  function startData() {
    listen("vehiculos", "veh", a => {
      S.veh = a.sort((x, y) => (x.orden ?? 0) - (y.orden ?? 0));
      if (!S.veh.length && !S.autoImportDone) {
        S.autoImportDone = true;
        importCatalog({ silent: true });
      }
    });
    listen("operaciones", "ops", a => (S.ops = a.sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)))));
    listen("deudas", "deu", a => (S.deu = a.sort((x, y) => (y.saldo > 0) - (x.saldo > 0))));
    if (isAdmin()) listen("costos", "cos", a => { S.cos = {}; a.forEach(c => (S.cos[c.id] = c)); });
    getDoc(doc(db, "config", "general")).then(r => { if (r.exists()) S.cfg = { ...S.cfg, ...r.data() }; });
  }
  let rt; const refresh = () => { clearTimeout(rt); rt = setTimeout(() => { if (!$("#modal").hidden) return; if (S.tab === "stock") renderStockList(); else render(); }, 60); };

  /* ------------------------------ UI base ------------------------------ */
  function buildTabs() {
    const tabs = [["stock", "Stock"], ["ops", "Operaciones"], ["deu", "Cuentas y deudas"]];
    if (isAdmin()) tabs.push(["rent", "Rentabilidad"]);
    tabs.push(["cfg", "Configuración"]);
    $("#tabs").innerHTML = tabs.map(([k, l]) => `<button data-t="${k}" class="${S.tab === k ? "on" : ""}">${l}</button>`).join("");
    $$("#tabs button").forEach(b => (b.onclick = () => { S.tab = b.dataset.t; buildTabs(); render(); window.scrollTo(0, 0); }));
  }
  function render() {
    ({ stock: viewStock, ops: viewOps, deu: viewDeu, rent: viewRent, cfg: viewCfg }[S.tab] || viewStock)();
  }
  function modal(title, body, foot, opts = {}) {
    const m = $("#modal");
    m.innerHTML = `<div class="sheet"><div class="sh-head"><h2>${title}</h2><button class="sh-x" data-close aria-label="Cerrar">×</button></div>${opts.tabs || ""}<div class="sh-body">${body}</div><div class="sh-foot">${foot}</div></div>`;
    m.hidden = false; document.body.classList.add("noscroll");
    $$("[data-close]", m).forEach(b => (b.onclick = closeModal));
    return $(".sheet", m);
  }
  function closeModal() { $("#modal").hidden = true; $("#modal").innerHTML = ""; document.body.classList.remove("noscroll"); render(); }
  const opt = (arr, sel) => arr.map(x => `<option ${x === sel ? "selected" : ""}>${esc(x)}</option>`).join("");

  /* ------------------------------ catálogo público ------------------------------ */
  function projCat(v) {
    const auto = [v.anio && String(v.anio), v.km && `${fmtN(v.km)} km`, v.transmision, v.combustible].filter(Boolean);
    const web = v.specsWeb ? v.specsWeb.split(",").map(s => s.trim()).filter(Boolean) : auto;
    return { name: v.nombre, price: Number(v.precio) || 0, cur: v.moneda === "USD" ? "USD" : "ARS", specs: web, desc: v.desc || "", imgs: v.fotos || [], folder: "", estado: v.estado, orden: v.orden ?? 999, publicado: true, updatedAt: stamp() };
  }
  function syncCat(b, id, v) {
    const ref = doc(db, "catalogo", id);
    if (v.publicado && v.estado !== "Vendido") b.set(ref, projCat(v)); else b.delete(ref);
    b.set(doc(db, "catalogo", "_meta"), { activo: true, updatedAt: stamp() }, { merge: true });
  }

  /* ------------------------------ STOCK ------------------------------ */
  function viewStock() {
    $("#view").innerHTML = `<div class="toolbar">
      <button class="btn red" id="bNew">+ NUEVO INGRESO</button>
      <button class="btn red" id="bFicha">DESCARGAR FICHA</button>
      <button class="btn ghost" id="bCot">COTIZADOR</button>
      <input class="grow" id="q" type="search" placeholder="Buscar marca, modelo, dominio…" value="${esc(S.q)}">
      <select id="fe" style="width:auto"><option value="">Todos</option>${ESTADOS.map(e => `<option ${S.fe === e ? "selected" : ""}>${e}</option>`).join("")}</select>
    </div><div id="list" class="grid"></div>`;
    $("#bNew").onclick = () => openVeh();
    $("#bCot").onclick = () => openCot();
    $("#bFicha").onclick = async () => {
      const d = S.veh.filter(v => v.estado === "Disponible");
      if (!d.length) return toast("No hay unidades disponibles para la ficha.", true);
      if (!window.jspdf) return toast("El generador de PDF todavía está cargando, probá de nuevo.", true);
      try { await pdfStock(d); } catch (e) { console.error(e); toast("No se pudo generar el PDF.", true); }
    };
    $("#q").oninput = e => { S.q = e.target.value; renderStockList(); };
    $("#fe").onchange = e => { S.fe = e.target.value; renderStockList(); };
    renderStockList();
  }
  function renderStockList() {
    const el = $("#list"); if (!el) return;
    const q = S.q.toLowerCase();
    const arr = S.veh.filter(v => (!S.fe || v.estado === S.fe) && (!q || `${v.nombre} ${v.dominio} ${v.anio} ${v.color}`.toLowerCase().includes(q)));
    if (!arr.length) { el.innerHTML = `<div class="empty" style="grid-column:1/-1">${S.veh.length ? "Sin resultados." : "Todavía no hay unidades. Usá “+ NUEVO INGRESO” o importá el catálogo actual desde Configuración."}</div>`; return; }
    el.innerHTML = arr.map(v => {
      const ok = DOCS.filter(d => v.docs?.[d.k]).length;
      return `<article class="item"><h3><span>${esc(v.nombre)}</span><span class="badge ${v.estado}">${v.estado}</span></h3>
      <div class="meta">${[v.anio, v.km ? fmtN(v.km) + " km" : "", v.dominio, v.transmision].filter(Boolean).map(esc).join(" · ")}</div>
      <div class="price">${v.precio ? fmtM(v.precio, v.moneda) : "Sin precio"}</div>
      <div class="meta">Documentación ${ok}/${DOCS.length}${v.publicado ? " · 🌐 En la web" : ""}</div>
      <div class="bar-prog"><i style="width:${(ok / DOCS.length) * 100}%"></i></div>
      <div class="acts"><button class="btn ghost sm" data-e="${v.id}">Editar</button><button class="btn ghost sm" data-c="${v.id}">Cotizar</button>${v.estado === "Disponible" ? `<button class="btn red sm" data-o="${v.id}">Registrar operación</button>` : ""}</div></article>`;
    }).join("");
    $$("[data-e]", el).forEach(b => (b.onclick = () => openVeh(b.dataset.e)));
    $$("[data-c]", el).forEach(b => (b.onclick = () => openCot(b.dataset.c)));
    $$("[data-o]", el).forEach(b => (b.onclick = () => { S.tab = "ops"; buildTabs(); render(); openOpMenu(b.dataset.o); }));
  }

  /* ------------------------------ FORMULARIO VEHÍCULO ------------------------------ */
  async function openVeh(id) {
    const v0 = id ? vehById(id) : null, vid = id || newId("vehiculos");
    const d = { estado: "Disponible", moneda: "ARS", tipo: "Auto", transmision: "Manual", combustible: "Nafta", publicado: true, ...v0 };
    let docs = { ...(d.docs || {}) }, docFiles = { ...(d.docFiles || {}) };
    const pend = {}, rem = new Set();
    let fotos = [...(d.fotos || [])];
    const fotoPend = {}, fotoCache = {}, fotoRem = new Set();
    const cs = S.cos[vid] || { compra: 0, compraMoneda: "ARS", items: [] };
    let items = (cs.items || []).map(x => ({ ...x }));
    const admin = isAdmin();

    const tabs = `<div class="sh-tabs"><button data-s="datos" class="on">Datos</button><button data-s="docs">Documentación</button>${admin ? `<button data-s="gastos">Gastos y costos</button>` : ""}<button data-s="web">Web y fotos</button></div>`;
    const body = `
    <div class="sec" data-sec="datos">
      <label>Marca y modelo<input name="nombre" value="${esc(d.nombre)}" placeholder="Ej: Fiat Palio Fire 1.4"></label>
      <div class="f3"><label>Año<input name="anio" inputmode="numeric" value="${esc(d.anio)}"></label><label>Kilometraje<input name="km" inputmode="numeric" value="${d.km ? fmtN(d.km) : ""}"></label><label>Dominio<input name="dominio" value="${esc(d.dominio)}" style="text-transform:uppercase"></label></div>
      <div class="f3"><label>Tipo<select name="tipo">${opt(TIPOS, d.tipo)}</select></label><label>Transmisión<select name="transmision">${opt(TRANS, d.transmision)}</select></label><label>Combustible<select name="combustible">${opt(COMB, d.combustible)}</select></label></div>
      <div class="f3"><label>Color<input name="color" value="${esc(d.color)}"></label><label>Precio de venta<input name="precio" inputmode="decimal" value="${d.precio ? fmtN(d.precio) : ""}"></label><label>Moneda<select name="moneda">${opt(["ARS", "USD"], d.moneda)}</select></label></div>
      <label>Estado<select name="estado">${opt(ESTADOS, d.estado)}</select></label>
      <label>Notas internas<textarea name="notas">${esc(d.notas)}</textarea></label>
    </div>
    <div class="sec" data-sec="docs" hidden><div id="docs" class="sec"></div><p class="muted">Adjuntos: PDF, PNG o JPG de hasta ${Math.round(MAX_FILE / 1024)} KB (límite de Firestore por documento).</p></div>
    ${admin ? `<div class="sec" data-sec="gastos" hidden>
      <div class="f2"><label>Costo de compra<input name="compra" inputmode="decimal" value="${cs.compra ? fmtN(cs.compra) : ""}"></label><label>Moneda de compra<select name="compraMoneda">${opt(["ARS", "USD"], cs.compraMoneda || "ARS")}</select></label></div>
      <div class="sect-h" style="margin:6px 0"><h3>Gastos de la unidad</h3><button type="button" class="btn ghost sm" id="addG">+ Agregar gasto</button></div>
      <div id="gRows" class="sec"></div><div id="gTot"></div></div>` : ""}
    <div class="sec" data-sec="web" hidden>
      <label class="chk"><input type="checkbox" name="publicado" ${d.publicado ? "checked" : ""}> Publicar esta unidad en la web</label>
      <div class="upbar">
        <label class="btn red sm">+ Subir fotos (JPG, PNG, WEBP)<input hidden type="file" id="upFotos" accept="image/jpeg,image/png,image/webp" multiple></label>
        <span class="muted" id="upInfo">Se comprimen automáticamente antes de guardar.</span>
      </div>
      <div id="upGrid" class="upgrid"></div>
      <details><summary class="link" style="text-align:left">Agregar URL o ruta manual</summary>
        <div class="sec" style="margin-top:8px">
          <div class="f2"><input id="fotoUrlIn" placeholder="https://… o CATALOGO/CARPETA/foto.jpg"><button type="button" class="btn ghost sm" id="addFotoUrl">+ Agregar</button></div>
        </div>
      </details>
      <label>Datos destacados (separados por coma; vacío = automático)<input name="specsWeb" value="${esc(d.specsWeb)}" placeholder="2018, 128.000 km, Manual"></label>
      <label>Descripción / equipamiento<textarea name="desc" style="min-height:120px">${esc(d.desc)}</textarea></label>
      <p class="muted">La primera foto es la portada en la web. Solo se muestran unidades publicadas y no vendidas.</p>
    </div>`;
    const foot = `<button class="btn red" id="vSave">GUARDAR CAMBIOS</button><button class="btn ghost" id="vCot">COTIZAR FINANCIACIÓN</button>${id ? `<button class="btn danger" id="vDel">ELIMINAR</button>` : ""}<button class="btn ghost" data-close>CANCELAR</button>`;
    const sh = modal(id ? "Editar unidad" : "Nuevo ingreso", body, foot, { tabs });
    const g = n => sh.querySelector(`[name="${n}"]`);

    $$(".sh-tabs button", sh).forEach(b => (b.onclick = () => {
      $$(".sh-tabs button", sh).forEach(x => x.classList.toggle("on", x === b));
      $$("[data-sec]", sh).forEach(s => (s.hidden = s.dataset.sec !== b.dataset.s));
    }));

    /* documentación */
    const accept = ".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg";
    function drawDocs() {
      $("#docs", sh).innerHTML = DOCS.map(dc => {
        const f = docFiles[dc.k];
        const acts = !dc.file ? "" : `<div class="fileact">${f ? `<span class="fname" title="${esc(f.name)}">${esc(f.name)}</span><button type="button" class="btn-s" data-ver="${dc.k}">Ver</button><label class="btn-s">Reemplazar<input hidden type="file" accept="${accept}" data-file="${dc.k}"></label><button type="button" class="btn-s" data-del="${dc.k}">Quitar</button>` : `<label class="btn-s">Adjuntar<input hidden type="file" accept="${accept}" data-file="${dc.k}"></label>`}</div>`;
        return `<div class="docrow ${docs[dc.k] ? "ok" : ""}"><label class="chk"><input type="checkbox" data-doc="${dc.k}" ${docs[dc.k] ? "checked" : ""}>${dc.l}</label>${acts}</div>`;
      }).join("");
    }
    drawDocs();
    sh.addEventListener("change", async e => {
      const t = e.target;
      if (t.dataset.doc) { docs[t.dataset.doc] = t.checked; drawDocs(); }
      if (t.dataset.file) {
        const file = t.files[0]; if (!file) return;
        if (!/^(application\/pdf|image\/png|image\/jpeg)$/.test(file.type)) return toast("Solo se permiten PDF, PNG o JPG.", true);
        if (file.size > MAX_FILE) return toast(`El archivo pesa ${Math.round(file.size / 1024)} KB. Máximo ${Math.round(MAX_FILE / 1024)} KB.`, true);
        const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
        const k = t.dataset.file;
        pend[k] = { name: file.name, type: file.type, size: file.size, data }; rem.delete(k);
        docFiles[k] = { name: file.name, type: file.type, size: file.size }; docs[k] = true; drawDocs();
      }
    });
    sh.addEventListener("click", async e => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.dataset.del) { const k = t.dataset.del; delete pend[k]; delete docFiles[k]; docs[k] = false; rem.add(k); drawDocs(); }
      if (t.dataset.ver) {
        const k = t.dataset.ver, w = window.open("", "_blank");
        try {
          const a = pend[k] || (await getDoc(doc(db, "archivos", `${vid}_${k}`))).data();
          const blob = await (await fetch(a.data)).blob(); w.location = URL.createObjectURL(blob);
        } catch { if (w) w.close(); toast("No se pudo abrir el archivo.", true); }
      }
    });

    /* gastos */
    if (admin) {
      const gRows = $("#gRows", sh);
      const drawG = () => {
        gRows.innerHTML = items.map((it, i) => `<div class="grow-row"><input data-g="${i}" data-f="concepto" placeholder="Gasto (ej: DETAILING)" value="${esc(it.concepto)}"><input data-g="${i}" data-f="detalle" placeholder="Detalles" value="${esc(it.detalle)}"><input data-g="${i}" data-f="valor" inputmode="decimal" placeholder="Valor" value="${it.valor ? fmtN(it.valor) : ""}"><select data-g="${i}" data-f="moneda">${opt(["ARS", "USD"], it.moneda || "ARS")}</select><button type="button" class="x" data-rm="${i}" aria-label="Quitar">×</button></div>`).join("") || `<p class="muted">Sin gastos cargados.</p>`;
        totG();
      };
      const sums = () => { const t = { ARS: 0, USD: 0 }; items.forEach(i => (t[i.moneda || "ARS"] += toNum(i.valor))); return t; };
      const totG = () => { const t = sums(); $("#gTot", sh).innerHTML = `<div class="total"><span>Total de gastos</span><span>${fmtM(t.ARS, "ARS")}${t.USD ? " + " + fmtM(t.USD, "USD") : ""}</span></div>`; };
      drawG();
      $("#addG", sh).onclick = () => { items.push({ concepto: "", detalle: "", valor: 0, moneda: "ARS" }); drawG(); };
      gRows.addEventListener("input", e => { const t = e.target; if (t.dataset.g == null) return; const it = items[+t.dataset.g]; it[t.dataset.f] = t.dataset.f === "valor" ? toNum(t.value) : t.value; totG(); });
      gRows.addEventListener("change", e => { const t = e.target; if (t.dataset.f === "moneda") { items[+t.dataset.g].moneda = t.value; totG(); } });
      gRows.addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (b) { items.splice(+b.dataset.rm, 1); drawG(); } });
      sh.sums = sums;
    }

    /* fotos web (subida comprimida + galería) */
    const upGrid = $("#upGrid", sh), upInfo = $("#upInfo", sh);
    function drawFotos() {
      upGrid.innerHTML = fotos.map((f, i) => {
        const src = f.startsWith("archivo:") ? (fotoCache[f] || "") : (/^(https?:|data:)/.test(f) ? f : encodeURI(f));
        return `<div class="upcard ${i === 0 ? "portada" : ""}">
          ${i === 0 ? `<span class="ptag">PORTADA</span>` : ""}
          ${src ? `<img src="${src}" alt="Foto ${i + 1}">` : `<div style="aspect-ratio:4/3;display:grid;place-items:center;color:#777;font-size:.75rem">Cargando…</div>`}
          <div class="upacts">${i > 0 ? `<button type="button" data-fport="${i}">Portada</button>` : ""}<button type="button" data-fdel="${i}">Quitar</button></div>
        </div>`;
      }).join("") || `<p class="muted" style="grid-column:1/-1">Sin fotos cargadas.</p>`;
    }
    drawFotos();
    Promise.all(fotos.filter(f => f.startsWith("archivo:")).map(async f => {
      try {
        const r = await getDoc(doc(db, "archivos", f.slice(8)));
        if (r.exists() && r.data().data) fotoCache[f] = r.data().data;
      } catch {}
    })).then(drawFotos);

    $("#upFotos", sh).onchange = async e => {
      const files = [...e.target.files]; e.target.value = "";
      if (!files.length) return;
      upInfo.textContent = `Comprimiendo ${files.length} foto(s)…`;
      let ok = 0;
      for (const file of files) {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast(`${file.name}: solo JPG, PNG o WEBP.`, true); continue; }
        try {
          const comp = await compressImage(file);
          const docId = `${vid}_img_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
          const refKey = `archivo:${docId}`;
          fotoPend[docId] = comp;
          fotoCache[refKey] = comp.data;
          fotos.push(refKey);
          ok++;
        } catch (err) { toast(`${file.name}: ${err.message}`, true); }
      }
      upInfo.textContent = ok ? `${ok} foto(s) lista(s). Tocá GUARDAR CAMBIOS.` : "Se comprimen automáticamente antes de guardar.";
      drawFotos();
    };
    $("#addFotoUrl", sh).onclick = () => {
      const u = $("#fotoUrlIn", sh).value.trim(); if (!u) return;
      fotos.push(u); $("#fotoUrlIn", sh).value = ""; drawFotos();
    };
    upGrid.addEventListener("click", e => {
      const p = e.target.closest("[data-fport]"), r = e.target.closest("[data-fdel]");
      if (p) { const i = +p.dataset.fport; fotos.unshift(fotos.splice(i, 1)[0]); drawFotos(); }
      if (r) {
        const i = +r.dataset.fdel, removed = fotos.splice(i, 1)[0];
        if (removed && removed.startsWith("archivo:")) {
          const docId = removed.slice(8);
          delete fotoPend[docId];
          if (!v0?.fotos || v0.fotos.includes(removed)) fotoRem.add(docId);
        }
        drawFotos();
      }
    });

    $("#vCot", sh).onclick = () => { const snap = { nombre: g("nombre").value, precio: toNum(g("precio").value), moneda: g("moneda").value }; closeModal(); openCot(null, snap); };
    if (id) $("#vDel", sh).onclick = async () => {
      if (!confirm("¿Eliminar esta unidad y sus archivos?")) return;
      const b = writeBatch(db);
      b.delete(doc(db, "vehiculos", vid)); b.delete(doc(db, "catalogo", vid)); b.delete(doc(db, "costos", vid));
      DOCS.filter(x => x.file).forEach(x => b.delete(doc(db, "archivos", `${vid}_${x.k}`)));
      (v0?.fotos || []).filter(f => f.startsWith("archivo:")).forEach(f => b.delete(doc(db, "archivos", f.slice(8))));
      try { await b.commit(); toast("Unidad eliminada."); closeModal(); } catch (e) { console.error(e); toast("No se pudo eliminar.", true); }
    };
    $("#vSave", sh).onclick = async () => {
      const nombre = g("nombre").value.trim(); if (!nombre) return toast("Ingresá marca y modelo.", true);
      const v = {
        nombre, anio: g("anio").value.trim(), km: toNum(g("km").value), dominio: g("dominio").value.trim().toUpperCase(), tipo: g("tipo").value,
        transmision: g("transmision").value, combustible: g("combustible").value, color: g("color").value.trim(), precio: toNum(g("precio").value),
        moneda: g("moneda").value, estado: g("estado").value, notas: g("notas").value.trim(), docs, docFiles,
        publicado: g("publicado").checked, fotos,
        specsWeb: g("specsWeb").value.trim(), desc: g("desc").value.trim(), orden: v0?.orden ?? -Date.now(), updatedAt: stamp()
      };
      const b = writeBatch(db);
      b.set(doc(db, "vehiculos", vid), v, { merge: true });
      Object.entries(pend).forEach(([k, a]) => b.set(doc(db, "archivos", `${vid}_${k}`), { vehiculoId: vid, docKey: k, ...a, updatedAt: stamp() }));
      rem.forEach(k => b.delete(doc(db, "archivos", `${vid}_${k}`)));
      Object.entries(fotoPend).forEach(([docId, a]) => b.set(doc(db, "archivos", docId), { vehiculoId: vid, publico: true, ...a, updatedAt: stamp() }));
      fotoRem.forEach(docId => b.delete(doc(db, "archivos", docId)));
      if (admin) {
        const t = sh.sums();
        b.set(doc(db, "costos", vid), { vehiculoId: vid, compra: toNum(g("compra").value), compraMoneda: g("compraMoneda").value, items: items.filter(i => i.concepto || i.valor), totales: t, updatedAt: stamp() });
      }
      syncCat(b, vid, v);
      try { await b.commit(); toast("Unidad guardada y sincronizada."); closeModal(); } catch (e) { console.error(e); toast("No se pudo guardar: " + (e.code || e.message), true); }
    };
  }

  /* ------------------------------ OPERACIONES ------------------------------ */
  const OPT = { sena: ["Seña", "El cliente deja una seña y la unidad queda reservada."], reserva: ["Reserva", "Reservá la unidad a un cliente por un plazo."], operacion: ["Crear operación", "Venta concretada: entrega, saldo y cuenta a cobrar."] };
  function opCards(vehId) {
    return `<div class="op3">${Object.entries(OPT).map(([k, [t, d]]) => `<div class="item"><h3>${t}</h3><p class="meta">${d}</p><button class="btn red" data-op="${k}" data-v="${vehId || ""}">+ ${t}</button></div>`).join("")}</div>`;
  }
  function bindOpCards(root) { $$("[data-op]", root).forEach(b => (b.onclick = () => { if (!$("#modal").hidden) { $("#modal").hidden = true; $("#modal").innerHTML = ""; document.body.classList.remove("noscroll"); } openOp(b.dataset.op, { vehId: b.dataset.v || null }); })); }
  function openOpMenu(vehId) { const sh = modal("Registrar operación", opCards(vehId), `<button class="btn ghost" data-close>CANCELAR</button>`); bindOpCards(sh); }

  function viewOps() {
    $("#view").innerHTML = `<div class="sect-h"><h2>Registrar operación</h2></div>${opCards()}<div class="sect-h"><h2>Historial</h2></div><div class="grid" id="opList"></div>`;
    bindOpCards($("#view"));
    const el = $("#opList");
    if (!S.ops.length) { el.innerHTML = `<div class="empty" style="grid-column:1/-1">Todavía no hay operaciones.</div>`; return; }
    el.innerHTML = S.ops.map(o => `<article class="item"><h3><span>${OPT[o.tipo]?.[0] || o.tipo}</span><span class="badge ${o.estado}">${o.estado}</span></h3>
      <div class="meta">${esc(o.vehiculoNombre)}<br>${esc(o.cliente)}${o.tel ? " · " + esc(o.tel) : ""}</div>
      <div class="price">${fmtM(o.precio, o.moneda)}</div>
      <div class="meta">Entrega ${fmtM(o.entrega, o.moneda)} · Saldo ${fmtM(o.saldo, o.moneda)}<br>${fmtFecha(o.fecha)}${o.vence ? " · vence " + fmtFecha(o.vence) : ""}</div>
      ${o.estado === "Activa" ? `<div class="acts">${o.tipo !== "operacion" ? `<button class="btn ghost sm" data-conv="${o.id}">Pasar a operación</button>` : ""}<button class="btn danger sm" data-anu="${o.id}">Anular</button></div>` : ""}</article>`).join("");
    $$("[data-conv]", el).forEach(b => (b.onclick = () => { const o = S.ops.find(x => x.id === b.dataset.conv); openOp("operacion", { vehId: o.vehiculoId, prev: o }); }));
    $$("[data-anu]", el).forEach(b => (b.onclick = () => anular(S.ops.find(x => x.id === b.dataset.anu))));
  }

  function openOp(tipo, { vehId, prev } = {}) {
    const disp = S.veh.filter(v => v.estado === "Disponible" || v.id === vehId);
    if (!disp.length) return toast("No hay unidades disponibles.", true);
    const v0 = vehById(vehId) || disp[0];
    const labEntrega = { sena: "Seña recibida", reserva: "Importe de reserva (opcional)", operacion: "Entrega / anticipo" }[tipo];
    const body = `
      <label>Unidad<select name="veh">${disp.map(v => `<option value="${v.id}" ${v.id === v0.id ? "selected" : ""}>${esc(v.nombre)}${v.dominio ? " · " + esc(v.dominio) : ""}</option>`).join("")}</select></label>
      <div class="f2"><label>Cliente<input name="cliente" value="${esc(prev?.cliente)}" placeholder="Nombre y apellido"></label><label>Teléfono<input name="tel" type="tel" value="${esc(prev?.tel)}"></label></div>
      <div class="f2"><label>DNI<input name="dni" inputmode="numeric" value="${esc(prev?.dni)}"></label><label>Fecha<input name="fecha" type="date" value="${hoy()}"></label></div>
      <div class="f3"><label>${tipo === "operacion" ? "Precio final" : "Precio acordado"}<input name="precio" inputmode="decimal" value="${prev?.precio ? fmtN(prev.precio) : v0.precio ? fmtN(v0.precio) : ""}"></label><label>${labEntrega}<input name="entrega" inputmode="decimal" value="${prev?.entrega ? fmtN(prev.entrega) : ""}"></label><label>Moneda<select name="moneda">${opt(["ARS", "USD"], prev?.moneda || v0.moneda)}</select></label></div>
      ${tipo === "reserva" ? `<label>Reserva vence el<input name="vence" type="date"></label>` : ""}
      <label>Forma de pago / notas<textarea name="notas" placeholder="Ej: entrega usado + saldo financiado">${esc(prev?.notas)}</textarea></label>
      <div class="total"><span>Saldo a cobrar</span><span id="oSaldo">-</span></div>`;
    const sh = modal(`${OPT[tipo][0]}`, body, `<button class="btn red" id="oSave">+ GUARDAR ${OPT[tipo][0].toUpperCase()}</button><button class="btn ghost" data-close>CANCELAR</button>`);
    const g = n => sh.querySelector(`[name="${n}"]`);
    const calcSaldo = () => { const s = Math.max(toNum(g("precio").value) - toNum(g("entrega").value), 0); $("#oSaldo", sh).textContent = fmtM(s, g("moneda").value); return s; };
    sh.addEventListener("input", calcSaldo); calcSaldo();
    g("veh").onchange = () => { const v = vehById(g("veh").value); g("precio").value = v.precio ? fmtN(v.precio) : ""; g("moneda").value = v.moneda || "ARS"; calcSaldo(); };
    $("#oSave", sh).onclick = async () => {
      const vid = g("veh").value, v = vehById(vid), cliente = g("cliente").value.trim();
      if (!cliente) return toast("Ingresá el nombre del cliente.", true);
      const precio = toNum(g("precio").value), entrega = toNum(g("entrega").value), moneda = g("moneda").value, fecha = g("fecha").value || hoy();
      if (tipo === "operacion" && !precio) return toast("Ingresá el precio final.", true);
      const saldo = Math.max(precio - entrega, 0), id = newId("operaciones"), tel = g("tel").value.trim();
      const b = writeBatch(db);
      b.set(doc(db, "operaciones", id), { tipo, vehiculoId: vid, vehiculoNombre: v.nombre, cliente, tel, dni: g("dni").value.trim(), precio, entrega, saldo, moneda, fecha, vence: g("vence")?.value || "", notas: g("notas").value.trim(), estado: "Activa", por: S.user.email, createdAt: stamp() });
      const estado = tipo === "operacion" ? "Vendido" : "Reservado";
      const upd = { estado, ultimaOp: id, ...(tipo === "operacion" ? { precioVenta: precio, monedaVenta: moneda, fechaVenta: fecha } : {}) };
      b.set(doc(db, "vehiculos", vid), upd, { merge: true });
      syncCat(b, vid, { ...v, ...upd });
      if (prev) { b.set(doc(db, "operaciones", prev.id), { estado: "Convertida" }, { merge: true }); b.delete(doc(db, "deudas", prev.id)); }
      if (saldo > 0) b.set(doc(db, "deudas", id), { tipo: "cobrar", opId: id, cliente, tel, concepto: `${OPT[tipo][0]} · ${v.nombre}`, total: precio, pagado: entrega, saldo, moneda, pagos: entrega > 0 ? [{ fecha, monto: entrega, nota: tipo === "sena" ? "Seña" : "Entrega inicial" }] : [], estado: "Pendiente", createdAt: stamp() });
      try { await b.commit(); toast(`${OPT[tipo][0]} registrada.`); closeModal(); } catch (e) { console.error(e); toast("No se pudo guardar: " + (e.code || e.message), true); }
    };
  }
  async function anular(o) {
    if (!confirm("¿Anular esta operación? La unidad vuelve a Disponible y se elimina su cuenta a cobrar.")) return;
    const v = vehById(o.vehiculoId), b = writeBatch(db);
    b.set(doc(db, "operaciones", o.id), { estado: "Anulada" }, { merge: true });
    b.delete(doc(db, "deudas", o.id));
    if (v) { const upd = { estado: "Disponible", ultimaOp: null, precioVenta: null, fechaVenta: null }; b.set(doc(db, "vehiculos", v.id), upd, { merge: true }); syncCat(b, v.id, { ...v, ...upd }); }
    try { await b.commit(); toast("Operación anulada."); } catch (e) { console.error(e); toast("No se pudo anular.", true); }
  }

  /* ------------------------------ CUENTAS Y DEUDAS ------------------------------ */
  function viewDeu() {
    const tot = (tipo, m) => S.deu.filter(d => d.tipo === tipo && d.moneda === m).reduce((a, d) => a + (d.saldo || 0), 0);
    $("#view").innerHTML = `<div class="kpis">
      <div class="kpi"><small>A cobrar (ARS)</small><b class="pos">${fmtM(tot("cobrar", "ARS"), "ARS")}</b></div>
      <div class="kpi"><small>A cobrar (USD)</small><b class="pos">${fmtM(tot("cobrar", "USD"), "USD")}</b></div>
      <div class="kpi"><small>A pagar (ARS)</small><b class="neg">${fmtM(tot("pagar", "ARS"), "ARS")}</b></div>
      <div class="kpi"><small>A pagar (USD)</small><b class="neg">${fmtM(tot("pagar", "USD"), "USD")}</b></div></div>
      <div class="toolbar"><button class="btn red" id="dNew">+ NUEVA CUENTA</button></div><div class="grid" id="dList"></div>`;
    $("#dNew").onclick = openDeuNueva;
    const el = $("#dList");
    if (!S.deu.length) { el.innerHTML = `<div class="empty" style="grid-column:1/-1">No hay cuentas ni deudas registradas.</div>`; return; }
    el.innerHTML = S.deu.map(d => `<article class="item"><h3><span>${esc(d.cliente)}</span><span class="badge ${d.saldo > 0 ? "Pendiente" : "Cobrada"}">${d.saldo > 0 ? (d.tipo === "cobrar" ? "A COBRAR" : "A PAGAR") : "SALDADA"}</span></h3>
      <div class="meta">${esc(d.concepto)}</div><div class="price">Saldo ${fmtM(d.saldo, d.moneda)}</div>
      <div class="meta">Total ${fmtM(d.total, d.moneda)} · Pagado ${fmtM(d.pagado, d.moneda)}</div>
      <div class="bar-prog"><i style="width:${d.total ? Math.min(100, (d.pagado / d.total) * 100) : 0}%"></i></div>
      <div class="acts">${d.saldo > 0 ? `<button class="btn red sm" data-p="${d.id}">Registrar pago</button>` : ""}${d.tel && d.tipo === "cobrar" && d.saldo > 0 ? `<button class="btn ghost sm" data-w="${d.id}">Recordar por WhatsApp</button>` : ""}<button class="btn danger sm" data-x="${d.id}">Eliminar</button></div></article>`).join("");
    $$("[data-p]", el).forEach(b => (b.onclick = () => registrarPago(S.deu.find(x => x.id === b.dataset.p))));
    $$("[data-w]", el).forEach(b => (b.onclick = () => { const d = S.deu.find(x => x.id === b.dataset.w); window.open(`https://wa.me/${waNum(d.tel)}?text=${encodeURIComponent(`Hola ${d.cliente}! Te escribimos de ${AGENCIA.nombre}. Te recordamos que tenés un saldo pendiente de ${fmtM(d.saldo, d.moneda)} por ${d.concepto}. ¡Gracias!`)}`, "_blank"); }));
    $$("[data-x]", el).forEach(b => (b.onclick = async () => { if (confirm("¿Eliminar esta cuenta?")) { await deleteDoc(doc(db, "deudas", b.dataset.x)); toast("Cuenta eliminada."); } }));
  }
  async function registrarPago(d) {
    const r = prompt(`Monto del pago (${d.moneda}). Saldo: ${fmtM(d.saldo, d.moneda)}`); if (r == null) return;
    const m = toNum(r); if (m <= 0) return toast("Monto inválido.", true);
    const pagado = (d.pagado || 0) + m, saldo = Math.max(d.total - pagado, 0);
    await setDoc(doc(db, "deudas", d.id), { pagado, saldo, estado: saldo ? "Pendiente" : "Cobrada", pagos: [...(d.pagos || []), { fecha: hoy(), monto: m, nota: "Pago" }] }, { merge: true });
    toast(saldo ? "Pago registrado." : "Cuenta saldada.");
  }
  function openDeuNueva() {
    const sh = modal("Nueva cuenta", `<label>Tipo<select name="tipo"><option value="cobrar">A cobrar (cliente)</option><option value="pagar">A pagar (proveedor)</option></select></label>
      <label>Nombre<input name="cliente"></label><label>Concepto<input name="concepto" placeholder="Ej: saldo de financiación"></label>
      <div class="f3"><label>Total<input name="total" inputmode="decimal"></label><label>Ya pagado<input name="pagado" inputmode="decimal"></label><label>Moneda<select name="moneda"><option>ARS</option><option>USD</option></select></label></div>
      <label>Teléfono (opcional)<input name="tel" type="tel"></label>`, `<button class="btn red" id="dSave">GUARDAR CAMBIOS</button><button class="btn ghost" data-close>CANCELAR</button>`);
    const g = n => sh.querySelector(`[name="${n}"]`);
    $("#dSave", sh).onclick = async () => {
      const total = toNum(g("total").value), pagado = toNum(g("pagado").value); if (!g("cliente").value.trim() || !total) return toast("Completá nombre y total.", true);
      const saldo = Math.max(total - pagado, 0);
      await setDoc(doc(db, "deudas", newId("deudas")), { tipo: g("tipo").value, cliente: g("cliente").value.trim(), concepto: g("concepto").value.trim(), total, pagado, saldo, moneda: g("moneda").value, tel: g("tel").value.trim(), pagos: pagado ? [{ fecha: hoy(), monto: pagado, nota: "Inicial" }] : [], estado: saldo ? "Pendiente" : "Cobrada", createdAt: stamp() });
      toast("Cuenta creada."); closeModal();
    };
  }

  /* ------------------------------ RENTABILIDAD (solo Administrador) ------------------------------ */
  function viewRent() {
    if (!isAdmin()) { $("#view").innerHTML = `<div class="empty">Solo disponible para Administradores.</div>`; return; }
    const dolar = Number(S.cfg.dolar) || 1;
    const rows = S.ops.filter(o => o.tipo === "operacion" && o.estado === "Activa").map(o => {
      const c = S.cos[o.vehiculoId] || {}, m = o.moneda;
      const compra = conv(c.compra || 0, c.compraMoneda || "ARS", m, dolar);
      const gastos = (c.items || []).reduce((a, i) => a + conv(toNum(i.valor), i.moneda || "ARS", m, dolar), 0);
      const gan = o.precio - compra - gastos;
      return { o, m, compra, gastos, gan, pct: o.precio ? (gan / o.precio) * 100 : 0 };
    });
    const tot = m => rows.filter(r => r.m === m).reduce((a, r) => a + r.gan, 0);
    const stockCosto = S.veh.filter(v => v.estado !== "Vendido").reduce((a, v) => { const c = S.cos[v.id]; if (!c) return a; return a + conv(c.compra || 0, c.compraMoneda || "ARS", "ARS", dolar) + (c.items || []).reduce((s, i) => s + conv(toNum(i.valor), i.moneda || "ARS", "ARS", dolar), 0); }, 0);
    $("#view").innerHTML = `<div class="kpis">
      <div class="kpi"><small>Ganancia ventas ARS</small><b class="${tot("ARS") >= 0 ? "pos" : "neg"}">${fmtM(tot("ARS"), "ARS")}</b></div>
      <div class="kpi"><small>Ganancia ventas USD</small><b class="${tot("USD") >= 0 ? "pos" : "neg"}">${fmtM(tot("USD"), "USD")}</b></div>
      <div class="kpi"><small>Capital en stock (costo+gastos, ARS)</small><b>${fmtM(stockCosto, "ARS")}</b></div>
      <div class="kpi"><small>Dólar usado</small><b>$${fmtN(dolar)}</b></div></div>
      <div class="tw"><table><thead><tr><th>Unidad</th><th>Cliente</th><th class="r">Venta</th><th class="r">Compra</th><th class="r">Gastos</th><th class="r">Ganancia</th><th class="r">%</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(r.o.vehiculoNombre)}</td><td>${esc(r.o.cliente)}</td><td class="r">${fmtM(r.o.precio, r.m)}</td><td class="r">${fmtM(r.compra, r.m)}</td><td class="r">${fmtM(r.gastos, r.m)}</td><td class="r ${r.gan >= 0 ? "pos" : "neg"}">${fmtM(r.gan, r.m)}</td><td class="r">${r.pct.toFixed(1)}%</td></tr>`).join("") || `<tr><td colspan="7" class="muted">Todavía no hay ventas concretadas.</td></tr>`}
      </tbody></table></div><p class="muted" style="margin-top:10px">Compra y gastos se cargan en la pestaña “Gastos y costos” de cada unidad. Los montos en otra moneda se convierten con el dólar de Configuración.</p>`;
  }

  /* ------------------------------ CONFIGURACIÓN ------------------------------ */
  async function viewCfg() {
    const c = S.cfg;
    $("#view").innerHTML = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
      <div class="item"><h3>Parámetros</h3>
        <label>Cotización del dólar ($)<input id="cDolar" inputmode="decimal" value="${fmtN(c.dolar)}"></label>
        <label>Porcentaje base por defecto (12 cuotas, %)<input id="cPct" inputmode="decimal" value="${c.pctBase ?? 55}"></label>
        ${isAdmin() ? `<button class="btn red" id="cSave">GUARDAR CAMBIOS</button>` : `<p class="muted">Solo un Administrador puede modificarlos.</p>`}</div>
      <div class="item"><h3>Catálogo de la web</h3><p class="meta">Las unidades marcadas como “Publicar en la web” se sincronizan solas al guardar.</p>
        <button class="btn ghost" id="cImport">Importar catálogo actual de la web</button><button class="btn ghost" id="cResync">Republicar catálogo</button></div>
      ${isAdmin() ? `<div class="item"><h3>Usuarios y roles</h3><label>Administradores (un email por línea)<textarea id="rAdm"></textarea></label><label>Staff / vendedores<textarea id="rStf"></textarea></label><button class="btn red" id="rSave">GUARDAR ROLES</button><p class="muted">Los usuarios se crean en Firebase Authentication.</p></div>` : ""}</div>`;
    $("#cResync").onclick = async () => {
      const b = writeBatch(db); S.veh.forEach(v => syncCat(b, v.id, v));
      try { await b.commit(); toast("Catálogo republicado."); } catch (e) { toast("No se pudo republicar.", true); }
    };
    $("#cImport").onclick = () => importCatalog({ silent: false });
    if (isAdmin()) {
      $("#cSave").onclick = async () => {
        S.cfg = { dolar: toNum($("#cDolar").value) || 1, pctBase: toNum($("#cPct").value) };
        await setDoc(doc(db, "config", "general"), S.cfg, { merge: true }); toast("Configuración guardada.");
      };
      try { const r = (await getDoc(doc(db, "config", "roles"))).data() || {}; $("#rAdm").value = (r.admins || []).join("\n"); $("#rStf").value = (r.staff || []).join("\n"); } catch {}
      $("#rSave").onclick = async () => {
        const L = id => $(id).value.split("\n").map(s => s.trim().toLowerCase()).filter(Boolean);
        const admins = L("#rAdm"), staff = L("#rStf"), me = S.user.email.toLowerCase();
        if (!admins.includes(me)) return toast("Tu email debe seguir en Administradores.", true);
        await setDoc(doc(db, "config", "roles"), { admins, staff }); toast("Roles guardados.");
      };
    }
  }
  function parseCatalogUnit(c, i) {
    const sp = c.specs || [], joined = `${c.name} ${sp.join(" ")} ${c.desc || ""}`.toLowerCase();
    const tipo = /cuatriciclo/i.test(c.name) ? "Cuatriciclo"
      : /yamaha|honda|bmw gs/i.test(c.name) ? "Moto"
      : /fiorino|kangoo/i.test(c.name) ? "Utilitario"
      : /ranger|hilux|territory/i.test(c.name) ? "Camioneta" : "Auto";
    const transmision = /autom[aá]tic|\bat\b/i.test(joined) ? "Automática" : "Manual";
    const combustible = /hdi|di[eé]sel|tdi/i.test(joined) ? "Diésel"
      : /gnc/i.test(joined) ? (/nafta/i.test(joined) ? "Nafta/GNC" : "GNC")
      : /h[ií]brido/i.test(joined) ? "Híbrido" : "Nafta";
    const anio = (sp.find(s => /^\d{4}$/.test(s.trim())) || "").trim();
    const kmStr = sp.find(s => /km/i.test(s)) || "";
    return {
      nombre: c.name, anio, km: kmStr ? toNum(kmStr) : 0, dominio: "", tipo, transmision, combustible, color: "",
      precio: c.price || 0, moneda: c.cur || "ARS", estado: "Disponible", notas: "", docs: {}, docFiles: {},
      publicado: true, fotos: (c.imgs || []).map(f => `CATALOGO/${c.folder}/${f}`),
      specsWeb: sp.join(", "), desc: c.desc || "", orden: i, origenFolder: c.folder || "", updatedAt: stamp()
    };
  }
  async function importCatalog({ silent = false } = {}) {
    const base = window.CATALOGO_BASE || [];
    if (!base.length) { if (!silent) toast("No se encontró el catálogo base (catalog-data.js).", true); return; }
    if (!silent && !confirm(`Se importarán las unidades del catálogo actual que falten (hasta ${base.length}, sin duplicar).`)) return;
    const b = writeBatch(db); let n = 0;
    base.forEach((c, i) => {
      if (S.veh.some(v => (c.folder && v.origenFolder === c.folder) || v.nombre.toLowerCase() === c.name.toLowerCase())) return;
      const slug = (c.folder || c.name).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      const id = `cat_${slug}`;
      const v = parseCatalogUnit(c, i);
      b.set(doc(db, "vehiculos", id), v, { merge: true }); syncCat(b, id, v); n++;
    });
    if (!n) { if (!silent) toast("Todo el catálogo ya estaba importado."); return; }
    try {
      await b.commit();
      toast(silent ? `Se importaron ${n} unidades de la web al Stock.` : `${n} unidades importadas.`);
    } catch (e) { console.error(e); if (!silent) toast("No se pudo importar: " + (e.code || e.message), true); }
  }

  /* ------------------------------ COTIZADOR DE FINANCIACIÓN ------------------------------ */
  function openCot(vehId, snap) {
    const v0 = vehId ? vehById(vehId) : null, base = v0 || snap || {};
    const dolar0 = Number(S.cfg.dolar) || 1, pct0 = S.cfg.pctBase ?? 55;
    const initMonto = base.precio ? (base.moneda === "USD" ? base.precio * dolar0 : base.precio) : 0;
    const body = `
      <div class="f2"><label>Cliente<input name="cliente" placeholder="Nombre"></label><label>Teléfono (WhatsApp)<input name="tel" type="tel" placeholder="11 1234-5678"></label></div>
      <label>Vehículo<select name="sel"><option value="">— Otro / manual —</option>${S.veh.filter(v => v.estado !== "Vendido").map(v => `<option value="${v.id}" ${v0 && v.id === v0.id ? "selected" : ""}>${esc(v.nombre)}</option>`).join("")}</select></label>
      <label>Descripción del vehículo<input name="vehiculo" value="${esc(base.nombre)}"></label>
      <div class="f3"><label>Precio<input name="precio" inputmode="decimal" value="${base.precio ? fmtN(base.precio) : ""}"></label><label>Moneda<select name="moneda">${opt(["ARS", "USD"], base.moneda || "ARS")}</select></label><label>Entrega / anticipo<input name="entrega" inputmode="decimal" placeholder="0"></label></div>
      <label id="dolarL" hidden>Cotización del dólar ($)<input name="dolar" inputmode="decimal" value="${fmtN(dolar0)}"></label>
      <div class="f2">
        <label>Nombre de la financiación<input name="nombreFin" value="Financiación" placeholder="Ej: Crédito banco, Financiación casa, Plan propio"></label>
        <label>Porcentaje (%) base (12 cuotas)<input name="pctBase" inputmode="decimal" value="${pct0}"></label>
      </div>
      <label>Monto a financiar ($)<input name="montoFin" inputmode="decimal" value="${initMonto ? fmtN(initMonto) : ""}" placeholder="Se calcula solo o ingresalo manual"></label>
      <div><label style="margin-bottom:6px">Cuotas (escala progresiva: cuotas / 12)</label><div class="chips"><label><input type="checkbox" id="cAll" checked> Todas</label>${CUOTAS.map(n => `<label><input type="checkbox" class="cq" value="${n}" checked> ${n}</label>`).join("")}</div></div>
      <div id="qOut" class="qres"></div>`;
    const sh = modal("Cotizador de financiación", body, `<button class="btn red" id="qPdf">DESCARGAR PDF</button><button class="btn red" id="qWa">ENVIAR POR WHATSAPP</button><button class="btn ghost" data-close>CANCELAR</button>`);
    const g = n => sh.querySelector(`[name="${n}"]`);
    let last = null, manualMonto = false, overrides = {};

    function syncMonto() {
      const moneda = g("moneda").value, precio = toNum(g("precio").value), entrega = toNum(g("entrega").value), dolar = toNum(g("dolar").value) || 1;
      $("#dolarL", sh).hidden = moneda !== "USD";
      const saldoVeh = Math.max(precio - entrega, 0), saldoARS = moneda === "USD" ? saldoVeh * dolar : saldoVeh;
      if (!manualMonto) g("montoFin").value = saldoARS ? fmtN(Math.round(saldoARS)) : "";
    }
    function calc() {
      const moneda = g("moneda").value, precio = toNum(g("precio").value), entrega = toNum(g("entrega").value), dolar = toNum(g("dolar").value) || 1;
      $("#dolarL", sh).hidden = moneda !== "USD";
      const montoBase = toNum(g("montoFin").value);
      const montoVeh = moneda === "USD" ? montoBase / dolar : montoBase;
      const nombreFin = g("nombreFin").value.trim() || "Financiación", pctBase = toNum(g("pctBase").value);
      const ns = $$(".cq", sh).filter(c => c.checked).map(c => +c.value);
      const rows = ns.map(n => cotizarProgresivo(montoBase, pctBase, n, overrides[n] != null ? overrides[n] : null));
      last = { cliente: g("cliente").value.trim(), tel: g("tel").value.trim(), vehiculo: g("vehiculo").value.trim(), moneda, precio, entrega, montoBase, montoVeh, dolar, nombreFin, pctBase, rows };
      $("#qOut", sh).innerHTML = !montoBase ? `<p class="muted">Ingresá el precio o el monto a financiar.</p>` : !ns.length ? `<p class="muted">Elegí al menos una cantidad de cuotas.</p>` :
        `<h4>${esc(nombreFin)} · ${pctBase}% base</h4>` + rows.map(r => `<div class="qrow">
          <div class="qm"><span>${r.n} cuotas</span><small>Total: ${fmtM(r.totalFinanciado, "ARS")}</small></div>
          <label style="gap:2px;font-size:.7rem">%<input class="qpct" data-n="${r.n}" inputmode="decimal" value="${Number(r.pctTotal.toFixed(2))}"></label>
          <b>${fmtM(r.valorCuota, "ARS")}</b>
        </div>`).join("");
      return montoBase > 0 && ns.length > 0;
    }
    function updateRowsInPlace() {
      const montoBase = toNum(g("montoFin").value), pctBase = toNum(g("pctBase").value);
      const ns = $$(".cq", sh).filter(c => c.checked).map(c => +c.value);
      const rows = ns.map(n => cotizarProgresivo(montoBase, pctBase, n, overrides[n] != null ? overrides[n] : null));
      last = { ...last, montoBase, pctBase, nombreFin: g("nombreFin").value.trim() || "Financiación", rows };
      rows.forEach(r => {
        const inp = $(`.qpct[data-n="${r.n}"]`, sh); if (!inp) return;
        const rowEl = inp.closest(".qrow");
        rowEl.querySelector(".qm small").textContent = "Total: " + fmtM(r.totalFinanciado, "ARS");
        rowEl.querySelector("b").textContent = fmtM(r.valorCuota, "ARS");
      });
    }

    sh.addEventListener("input", e => {
      const t = e.target;
      if (t.classList.contains("qpct")) { overrides[+t.dataset.n] = toNum(t.value); updateRowsInPlace(); return; }
      if (t.name === "montoFin") { manualMonto = true; calc(); return; }
      if (t.name === "pctBase") { overrides = {}; calc(); return; }
      if (["precio", "entrega", "dolar"].includes(t.name)) { manualMonto = false; syncMonto(); }
      calc();
    });
    sh.addEventListener("change", e => {
      const t = e.target;
      if (t.id === "cAll") $$(".cq", sh).forEach(c => (c.checked = t.checked));
      else if (t.classList.contains("cq")) $("#cAll", sh).checked = $$(".cq", sh).every(c => c.checked);
      if (t.name === "sel") {
        const v = vehById(t.value);
        if (v) { g("vehiculo").value = v.nombre; g("precio").value = v.precio ? fmtN(v.precio) : ""; g("moneda").value = v.moneda || "ARS"; manualMonto = false; syncMonto(); }
      }
      if (t.name === "moneda") { manualMonto = false; syncMonto(); }
      calc();
    });
    syncMonto(); calc();
    $("#qPdf", sh).onclick = async () => {
      if (!calc()) return toast("Completá el monto a financiar y las cuotas.", true);
      if (!window.jspdf) return toast("El generador de PDF todavía está cargando.", true);
      try { await pdfCotizacion(last); } catch (e) { console.error(e); toast("No se pudo generar el PDF.", true); }
    };
    $("#qWa", sh).onclick = () => {
      if (!calc()) return toast("Completá el monto a financiar y las cuotas.", true);
      const q = last;
      const lines = q.rows.map(r => `• ${r.n} cuotas de ${fmtM(r.valorCuota, "ARS")} (${Number(r.pctTotal.toFixed(1))}% · Total ${fmtM(r.totalFinanciado, "ARS")})`).join("\n");
      const txt = `Hola${q.cliente ? " " + q.cliente : ""}! Te paso la cotización de financiación de ${AGENCIA.nombre}:\n\n🚗 ${q.vehiculo || "Vehículo"}${q.precio ? `\nPrecio: ${fmtM(q.precio, q.moneda)}` : ""}\nEntrega: ${fmtM(q.entrega, q.moneda)}\nMonto a financiar: ${fmtM(q.montoBase, "ARS")}\n\n*${q.nombreFin} (${q.pctBase}% base)*\n${lines}\n\nCotización orientativa, sujeta a aprobación crediticia.\n📍 ${AGENCIA.direccion} · ${AGENCIA.telefono}`;
      const n = waNum(q.tel); window.open(`https://wa.me/${n}?text=${encodeURIComponent(txt)}`, "_blank");
      if (!n) toast("Sin teléfono: elegí el contacto en WhatsApp.");
    };
  }
}
