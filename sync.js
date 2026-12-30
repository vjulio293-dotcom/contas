import config from "./firebase-config.js";
const KEY = "contas-e-gastos-html.v1", META = KEY + ".sync";
const $ = id => document.getElementById(id);
const status = t => $("syncStatus").textContent = t;

const ler = () => { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : { bills: [], expenses: [], incomes: {} }; };
function achatar(d) {
  const m = {};
  d.bills.forEach(x => m["b_" + x.id] = window.estavel(x));
  d.expenses.forEach(x => m["e_" + x.id] = window.estavel(x));
  Object.keys(d.incomes || {}).forEach(k => m["i_" + k] = window.estavel(d.incomes[k]));
  return m;
}
function montar(m, ordem) {
  const d = { bills: [], expenses: [], incomes: {} };
  const pos = {}; [...ordem.bills, ...ordem.expenses].forEach((x, i) => pos[x.id] = i);
  Object.keys(m).forEach(k => {
    const v = JSON.parse(m[k]);
    if (k[0] === "i") d.incomes[k.slice(2)] = v; else d[k[0] === "b" ? "bills" : "expenses"].push(v);
  });
  const por = (a, b) => (pos[a.id] ?? 1e9) - (pos[b.id] ?? 1e9);
  d.bills.sort(por); d.expenses.sort(por);
  return d;
}

async function iniciar() {
  if (!config) return;
  const v = "https://www.gstatic.com/firebasejs/10.12.2/";
  const [A, Au, F] = await Promise.all(["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map(f => import(v + f)));
  const app = A.initializeApp(config), auth = Au.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  let parar = null;
  $("btnLogin").onclick = () => Au.signInWithPopup(auth, new Au.GoogleAuthProvider()).catch(e => status("Falha no login: " + e.code));
  $("btnLogout").onclick = () => Au.signOut(auth);

  Au.onAuthStateChanged(auth, user => {
    if (parar) parar();
    parar = null; window.aoSalvar = null;
    $("btnLogin").hidden = !!user; $("btnLogout").hidden = !user;
    if (!user) return status("Desconectado. Entre para sincronizar.");

    let meta = JSON.parse(localStorage.getItem(META) || "null");
    if (meta && meta.uid !== user.uid) return status("Este aparelho está ligado a outra conta Google. Saia e entre com a conta anterior.");
    if (!meta || !localStorage.getItem(KEY)) {
      window.backupAutomatico("antes-de-sincronizar");
      meta = { uid: user.uid, base: {} };
    }
    const base = meta.base, col = F.collection(db, "users", user.uid, "items");
    const guardar = () => localStorage.setItem(META, JSON.stringify(meta));
    const falha = e => status("Erro ao sincronizar: " + e.code + ". Os dados continuam salvos neste aparelho.");
    let pronto = false;

    function enviar() {
      if (!pronto) return;
      const cur = achatar(ler());
      new Set([...Object.keys(cur), ...Object.keys(base)]).forEach(k => {
        if (cur[k] === base[k]) return;
        F.setDoc(F.doc(col, k), { data: cur[k] ?? null, deleted: cur[k] === undefined, updatedAt: F.serverTimestamp() }).catch(falha);
        if (cur[k] === undefined) delete base[k]; else base[k] = cur[k];
      });
      guardar();
    }

    status("Conectando…");
    parar = F.onSnapshot(col, { includeMetadataChanges: true }, snap => {
      // só mescla depois de conhecer o que há no servidor
      if (!pronto && snap.metadata.fromCache) return status("Sem conexão. Alterações serão enviadas quando voltar.");
      let dados;
      try { dados = ler(); } catch (e) { return status("Dados locais ilegíveis; sincronização parada para não sobrescrever."); }
      const cur = achatar(dados);
      let mudou = false;
      snap.docs.forEach(doc => {
        const k = doc.id, x = doc.data(), r = x.deleted ? undefined : x.data;
        if (r === base[k]) return;
        const local = cur[k];
        if (local !== r && (local === base[k] || (base[k] === undefined && r !== undefined))) {
          if (r === undefined) delete cur[k]; else cur[k] = r;
          mudou = true;
        }
        if (r === undefined) delete base[k]; else base[k] = r;
      });
      if (mudou) window.receberDaNuvem(montar(cur, dados));
      pronto = true;
      enviar();
      status((snap.metadata.hasPendingWrites ? "Enviando… " : "✓ Sincronizado ") + "(" + user.email + ")");
    }, falha);
    window.aoSalvar = enviar;
  });
}
iniciar().catch(() => status("Sincronização indisponível agora (sem internet?). O app segue funcionando."));
