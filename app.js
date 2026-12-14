import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  getDoc,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDf0VtVofXCvdSsPkTC_lw9DLmXzmuIy80",
  authDomain: "kudimona-kota-8a6cc.firebaseapp.com",
  projectId: "kudimona-kota-8a6cc",
  storageBucket: "kudimona-kota-8a6cc.firebasestorage.app",
  messagingSenderId: "299185128160",
  appId: "1:299185128160:web:851729136087"
};

const WHATSAPP_ADMIN = "24493378019";
const VALOR_DESTAQUE = "1.000 Kz";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let usuarioLogado = null;
let perfilAtual = null;
let filtroAtual = "todos";
let unsubscribeFeed = null;

function escaparHTML(str) {
  if (!str) return "";
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

function normalizarWhatsApp(valor) {
  if (!valor) return null;
  const limpo = valor.trim();
  if (/^https?:\/\//i.test(limpo)) return limpo;
  let digitos = limpo.replace(/\D/g, "");
  if (!digitos) return null;
  if (digitos.length === 9) digitos = "244" + digitos;
  return `https://wa.me/${digitos}`;
}

function gerarPlayerVideo(url) {
  if (!url) return "";
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (ytMatch) {
    return `<div style="margin-top:10px;position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:8px;">
      <iframe src="https://www.youtube.com/embed/${ytMatch[1]}" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" allowfullscreen></iframe>
    </div>`;
  }
  if (url.match(/\.(mp4|webm|ogg)(\?.*)?$/i)) {
    return `<video class="post-media" controls style="margin-top:10px;width:100%;border-radius:8px;"><source src="${escaparHTML(url)}"></video>`;
  }
  return `<p style="margin-top:8px;"><a href="${escaparHTML(url)}" target="_blank" rel="noopener">🎬 Ver vídeo anexado</a></p>`;
}

const checkAnuncio = document.getElementById("post-is-anuncio");
const adFields = document.getElementById("ad-fields");
checkAnuncio.onchange = () => adFields.classList.toggle("hidden", !checkAnuncio.checked);

document.getElementById("link-ir-registo").onclick = (e) => {
  e.preventDefault();
  document.getElementById("box-login").classList.add("hidden");
  document.getElementById("box-registo").classList.remove("hidden");
};
document.getElementById("link-ir-login").onclick = (e) => {
  e.preventDefault();
  document.getElementById("box-registo").classList.add("hidden");
  document.getElementById("box-login").classList.remove("hidden");
};

document.getElementById("btn-registar").onclick = async () => {
  const nome = document.getElementById("reg-nome").value.trim();
  const email = document.getElementById("reg-email").value.trim();
  const senha = document.getElementById("reg-senha").value;
  if (!nome || !email || senha.length < 6) return alert("Preenche nome, e-mail e senha (mín. 6 caracteres).");
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, senha);
    await setDoc(doc(db, "users", cred.user.uid), { nome, email, role: "user", banido: false, criadoEm: serverTimestamp() });
  } catch (err) {
    alert("Erro ao criar conta: " + err.message);
  }
};

document.getElementById("btn-entrar").onclick = async () => {
  try {
    await signInWithEmailAndPassword(auth, document.getElementById("login-email").value.trim(), document.getElementById("login-senha").value);
  } catch (err) {
    alert("Erro ao entrar: " + err.message);
  }
};

document.getElementById("btn-sair").onclick = () => {
  if (unsubscribeFeed) unsubscribeFeed();
  signOut(auth);
};

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    usuarioLogado = null;
    perfilAtual = null;
    document.getElementById("auth-screen").classList.remove("hidden");
    document.getElementById("app-screen").classList.add("hidden");
    return;
  }
  usuarioLogado = user;
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) {
    perfilAtual = snap.data();
  } else {
    perfilAtual = { nome: user.email.split("@")[0], email: user.email, role: "user", banido: false };
    await setDoc(userRef, { ...perfilAtual, criadoEm: serverTimestamp() });
  }
  if (perfilAtual.banido) {
    alert("A tua conta foi suspensa pela administração do Kudimona Kota.");
    await signOut(auth);
    return;
  }
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  document.getElementById("saudacao-user").textContent = `Olá, ${perfilAtual.nome}${perfilAtual.role === "admin" ? " (Administrador)" : ""}`;
  document.getElementById("btn-admin").classList.toggle("hidden", perfilAtual.role !== "admin");
  iniciarFeedTempoReal();
});

document.getElementById("post-foto").onchange = (e) => {
  const f = e.target.files[0];
  document.getElementById("nome-arquivo").textContent = f ? f.name : "";
};

function comprimirImagem(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 600 / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.65));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

document.getElementById("btn-publicar").onclick = async () => {
  const texto = document.getElementById("post-texto").value.trim();
  const videoUrl = document.getElementById("post-video-url").value.trim();
  const fotoFile = document.getElementById("post-foto").files[0];
  const isAdmin = perfilAtual.role === "admin";
  const patrocinado = isAdmin ? checkAnuncio.checked : false;
  const preco = document.getElementById("post-preco").value.trim();
  const whatsappUrl = normalizarWhatsApp(document.getElementById("post-whatsapp").value);

  if (!texto && !fotoFile && !videoUrl) return alert("Escreve algo, escolhe uma foto ou cola um link de vídeo.");
  const btn = document.getElementById("btn-publicar");
  btn.disabled = true;
  btn.textContent = "A publicar...";

  try {
    const imagemBase64 = fotoFile ? await comprimirImagem(fotoFile) : null;
    await addDoc(collection(db, "posts"), {
      autor: perfilAtual.nome,
      autorId: usuarioLogado.uid,
      texto,
      imagemBase64,
      videoUrl: videoUrl || null,
      patrocinado,
      preco: preco || null,
      whatsappUrl,
      likes: [],
      comentarios: [],
      criadoEm: serverTimestamp()
    });
    if (!isAdmin && checkAnuncio.checked) {
      alert(`Publicação criada! Para destacar (${VALOR_DESTAQUE}), clica em "Destacar" no teu post e envia o comprovativo.`);
    }
    document.getElementById("post-texto").value = "";
    document.getElementById("post-video-url").value = "";
    document.getElementById("post-foto").value = "";
    document.getElementById("post-preco").value = "";
    document.getElementById("post-whatsapp").value = "";
    document.getElementById("nome-arquivo").textContent = "";
    checkAnuncio.checked = false;
    adFields.classList.add("hidden");
  } catch (err) {
    alert("Erro ao publicar: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Publicar";
  }
};

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    filtroAtual = btn.dataset.filtro;
    iniciarFeedTempoReal();
  };
});

document.getElementById("btn-admin").onclick = async () => {
  document.getElementById("painel-admin").classList.remove("hidden");
  await carregarPainelAdmin();
};
document.getElementById("btn-fechar-admin").onclick = () => document.getElementById("painel-admin").classList.add("hidden");

async function carregarPainelAdmin() {
  const usersSnap = await getDocs(collection(db, "users"));
  const postsSnap = await getDocs(collection(db, "posts"));
  const anuncios = postsSnap.docs.filter((d) => d.data().patrocinado).length;
  document.getElementById("admin-stats").textContent = `Utilizadores: ${usersSnap.size} | Publicações: ${postsSnap.size} | Anúncios ativos: ${anuncios}`;
  const listaEl = document.getElementById("admin-users-list");
  listaEl.innerHTML = "";
  usersSnap.forEach((uDoc) => {
    const u = uDoc.data();
    const row = document.createElement("div");
    row.className = "admin-user-row";
    row.innerHTML = `<span><strong>${escaparHTML(u.nome)}</strong> (${escaparHTML(u.email)}) — ${u.role}</span>
      ${uDoc.id !== usuarioLogado.uid ? `<button class="btn-small">${u.banido ? "Desbanir" : "Suspender"}</button>` : ""}`;
    const btnBan = row.querySelector("button");
    if (btnBan) {
      btnBan.onclick = async () => {
        await updateDoc(doc(db, "users", uDoc.id), { banido: !u.banido });
        carregarPainelAdmin();
      };
    }
    listaEl.appendChild(row);
  });
}

function iniciarFeedTempoReal() {
  if (unsubscribeFeed) unsubscribeFeed();
  const feedEl = document.getElementById("feed");
  feedEl.innerHTML = "<p style='text-align:center;color:#65676b;'>A carregar feed...</p>";

  const q = query(collection(db, "posts"), orderBy("criadoEm", "desc"));
  unsubscribeFeed = onSnapshot(q, (snap) => {
    let lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (filtroAtual === "anuncio") lista = lista.filter((p) => p.patrocinado);
    lista.sort((a, b) => (b.patrocinado === a.patrocinado ? 0 : b.patrocinado ? 1 : -1));
    feedEl.innerHTML = lista.length === 0 ? "<p style='text-align:center;color:#65676b;'>Ainda não há publicações aqui.</p>" : "";

    lista.forEach((post) => {
      const likes = post.likes || [];
      const curtiu = likes.includes(usuarioLogado.uid);
      const isAdmin = perfilAtual.role === "admin";
      const isAutor = post.autorId === usuarioLogado.uid;
      const card = document.createElement("article");
      card.className = "card";

      let midiaHTML = post.imagemBase64 ? `<img class="post-media" src="${post.imagemBase64}" alt="Foto" />` : "";
      if (post.videoUrl) midiaHTML += gerarPlayerVideo(post.videoUrl);

      const precoHTML = post.preco ? `<span class="price-tag">${escaparHTML(post.preco)}</span>` : "";
      const whatsappHTML = post.whatsappUrl ? `<a class="btn-whatsapp" href="${escaparHTML(post.whatsappUrl)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : "";

      let botaoDestaqueHTML = "";
      if (!post.patrocinado) {
        if (isAdmin) botaoDestaqueHTML = `<button class="action-btn btn-boost">🚀 Aprovar Anúncio</button>`;
        else if (isAutor) botaoDestaqueHTML = `<button class="action-btn btn-request-boost">💰 Destacar (${VALOR_DESTAQUE})</button>`;
      } else if (isAdmin) {
        botaoDestaqueHTML = `<button class="action-btn btn-unboost">⏸ Remover Destaque</button>`;
      }

      const comentariosHTML = (post.comentarios || []).map((c) => `<div class="comment-item"><strong>${escaparHTML(c.autor)}:</strong> ${escaparHTML(c.texto)}</div>`).join("");

      card.innerHTML = `
        <div class="post-header">
          <div>
            <span class="author-name">${escaparHTML(post.autor)}</span>
            <span class="post-meta">${post.patrocinado ? '<span class="sponsored-tag">Patrocinado · Anúncio</span>' : 'Kudimona Kota'} ${precoHTML}</span>
          </div>
          ${(isAdmin || isAutor) ? `<button class="btn-delete">Remover</button>` : ""}
        </div>
        <p class="post-text">${escaparHTML(post.texto)}</p>
        ${midiaHTML}
        ${whatsappHTML ? `<div class="ad-cta-row">${whatsappHTML}</div>` : ""}
        <div class="post-footer">
          <button class="action-btn btn-like ${curtiu ? "liked" : ""}">👍 Curtir (${likes.length})</button>
          ${botaoDestaqueHTML}
        </div>
        <div class="comments-box">
          ${comentariosHTML}
          <div class="comment-input-row">
            <input type="text" placeholder="Escreve um comentário..." />
            <button class="btn-primary btn-send-comment">Enviar</button>
          </div>
        </div>
      `;

      card.querySelector(".btn-like").onclick = () => updateDoc(doc(db, "posts", post.id), { likes: curtiu ? arrayRemove(usuarioLogado.uid) : arrayUnion(usuarioLogado.uid) });
      const btnDel = card.querySelector(".btn-delete");
      if (btnDel) btnDel.onclick = () => { if (confirm("Apagar esta publicação?")) deleteDoc(doc(db, "posts", post.id)); };
      const btnBoost = card.querySelector(".btn-boost");
      if (btnBoost) btnBoost.onclick = () => { if (confirm("Confirmar pagamento e ativar Anúncio Patrocinado?")) updateDoc(doc(db, "posts", post.id), { patrocinado: true }); };
      const btnUnboost = card.querySelector(".btn-unboost");
      if (btnUnboost) btnUnboost.onclick = () => { if (confirm("Remover o destaque patrocinado?")) updateDoc(doc(db, "posts", post.id), { patrocinado: false }); };
      const btnReq = card.querySelector(".btn-request-boost");
      if (btnReq) btnReq.onclick = () => {
        const msg = encodeURIComponent(`Olá! Quero destacar a minha publicação no Kudimona Kota (${VALOR_DESTAQUE}).\nID: ${post.id}\nAutor: ${perfilAtual.nome}`);
        if (confirm(`Para destacar por ${VALOR_DESTAQUE}, envia o comprovativo no WhatsApp da administração. Abrir WhatsApp?`)) window.open(`https://wa.me/${WHATSAPP_ADMIN}?text=${msg}`, "_blank", "noopener");
      };
      card.querySelector(".btn-send-comment").onclick = () => {
        const txt = card.querySelector(".comment-input-row input").value.trim();
        if (txt) updateDoc(doc(db, "posts", post.id), { comentarios: arrayUnion({ autor: perfilAtual.nome, texto: txt }) });
      };

      feedEl.appendChild(card);
    });
  });
}
