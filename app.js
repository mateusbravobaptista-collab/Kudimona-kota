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
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

// Configuração do teu projeto Kudimona kota (cola a tua apiKey completa aqui)
const firebaseConfig = {
  apiKey: "AIzaSyDf0VtVofXCvdSsPkTC_lw9DLmXzmuIy80",
  authDomain: "kudimona-kota-8a6cc.firebaseapp.com",
  projectId: "kudimona-kota-8a6cc",
  storageBucket: "kudimona-kota-8a6cc.firebasestorage.app",
  messagingSenderId: "299185128160",
  appId: "1:299185128160:web:851729136087"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let usuarioLogado = null;
let perfilAtual = null;
let filtroAtual = "todos";

// Alternar entre Login e Registo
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

// Criar Conta
document.getElementById("btn-registar").onclick = async () => {
  const nome = document.getElementById("reg-nome").value.trim();
  const email = document.getElementById("reg-email").value.trim();
  const senha = document.getElementById("reg-senha").value;
  if (!nome || !email || senha.length < 6) return alert("Preenche nome, e-mail e senha (mín. 6 caracteres).");

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, senha);
    await setDoc(doc(db, "users", cred.user.uid), {
      nome,
      email,
      role: "user", // Todo novo utilizador entra como "user"
      banido: false,
      criadoEm: serverTimestamp()
    });
  } catch (err) {
    alert("Erro ao criar conta: " + err.message);
  }
};

// Entrar
document.getElementById("btn-entrar").onclick = async () => {
  const email = document.getElementById("login-email").value.trim();
  const senha = document.getElementById("login-senha").value;
  try {
    await signInWithEmailAndPassword(auth, email, senha);
  } catch (err) {
    alert("Erro ao entrar: " + err.message);
  }
};

// Sair
document.getElementById("btn-sair").onclick = () => signOut(auth);

// Observar estado de autenticação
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
  document.getElementById("saudacao-user").textContent =
    `Olá, ${perfilAtual.nome}${perfilAtual.role === "admin" ? " (Administrador)" : ""}`;

  // Mostra botão Admin apenas para ti
  if (perfilAtual.role === "admin") {
    document.getElementById("btn-admin").classList.remove("hidden");
  } else {
    document.getElementById("btn-admin").classList.add("hidden");
  }

  carregarFeed();
});

// Mostrar nome da foto selecionada
document.getElementById("post-foto").onchange = (e) => {
  const f = e.target.files[0];
  document.getElementById("nome-arquivo").textContent = f ? f.name : "";
};

// Comprimir foto para guardar direto no Firestore sem precisar do Storage pago
function comprimirImagem(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxW = 720;
        const scale = Math.min(1, maxW / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// Publicar Post
document.getElementById("btn-publicar").onclick = async () => {
  const texto = document.getElementById("post-texto").value.trim();
  const videoUrl = document.getElementById("post-video-url").value.trim();
  const fotoFile = document.getElementById("post-foto").files[0];

  if (!texto && !fotoFile && !videoUrl) return alert("Escreve algo, escolhe uma foto ou cola um link de vídeo.");

  const btn = document.getElementById("btn-publicar");
  btn.disabled = true;
  btn.textContent = "A publicar...";

  try {
    let imagemBase64 = null;
    if (fotoFile) {
      imagemBase64 = await comprimirImagem(fotoFile);
    }

    await addDoc(collection(db, "posts"), {
      autor: perfilAtual.nome,
      autorId: usuarioLogado.uid,
      texto,
      imagemBase64,
      videoUrl: videoUrl || null,
      patrocinado: false,
      likes: [],
      comentarios: [],
      criadoEm: serverTimestamp()
    });

    document.getElementById("post-texto").value = "";
    document.getElementById("post-video-url").value = "";
    document.getElementById("post-foto").value = "";
    document.getElementById("nome-arquivo").textContent = "";
    await carregarFeed();
  } catch (err) {
    alert("Erro ao publicar: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Publicar";
  }
};

// Filtros do topo
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    filtroAtual = btn.dataset.filtro;
    carregarFeed();
  };
});

// Painel Admin
document.getElementById("btn-admin").onclick = async () => {
  document.getElementById("painel-admin").classList.remove("hidden");
  await carregarPainelAdmin();
};
document.getElementById("btn-fechar-admin").onclick = () => {
  document.getElementById("painel-admin").classList.add("hidden");
};

async function carregarPainelAdmin() {
  const usersSnap = await getDocs(collection(db, "users"));
  const postsSnap = await getDocs(collection(db, "posts"));
  const anuncios = postsSnap.docs.filter((d) => d.data().patrocinado).length;

  document.getElementById("admin-stats").textContent =
    `Utilizadores: ${usersSnap.size} | Publicações: ${postsSnap.size} | Anúncios ativos: ${anuncios}`;

  const listaEl = document.getElementById("admin-users-list");
  listaEl.innerHTML = "";
  usersSnap.forEach((uDoc) => {
    const u = uDoc.data();
    const row = document.createElement("div");
    row.className = "admin-user-row";
    row.innerHTML = `
      <span><strong>${u.nome}</strong> (${u.email}) — ${u.role}</span>
      ${uDoc.id !== usuarioLogado.uid ? `<button class="btn-small" data-uid="${uDoc.id}" data-ban="${!!u.banido}">${u.banido ? "Desbanir" : "Suspender"}</button>` : ""}
    `;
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

// Carregar Feed do Firestore
async function carregarFeed() {
  const feedEl = document.getElementById("feed");
  feedEl.innerHTML = "<p style='text-align:center;color:#65676b;'>A carregar feed...</p>";

  const q = query(collection(db, "posts"), orderBy("criadoEm", "desc"));
  const snap = await getDocs(q);
  let lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

  if (filtroAtual === "anuncio") {
    lista = lista.filter((p) => p.patrocinado);
  }

  // Anúncios aparecem primeiro
  lista.sort((a, b) => (b.patrocinado === a.patrocinado ? 0 : b.patrocinado ? 1 : -1));

  feedEl.innerHTML = "";
  lista.forEach((post) => {
    const likes = post.likes || [];
    const curtiu = likes.includes(usuarioLogado.uid);
    const podeApagar = perfilAtual.role === "admin" || post.autorId === usuarioLogado.uid;
    const podePromover = (post.autorId === usuarioLogado.uid || perfilAtual.role === "admin") && !post.patrocinado;

    const card = document.createElement("article");
    card.className = "card";

    let midiaHTML = "";
    if (post.imagemBase64) {
      midiaHTML += `<img class="post-media" src="${post.imagemBase64}" alt="Foto" />`;
    }
    if (post.videoUrl) {
      midiaHTML += `<p style="margin-top:8px;"><a href="${post.videoUrl}" target="_blank">🎬 Ver vídeo anexado</a></p>`;
    }

    const comentariosHTML = (post.comentarios || [])
      .map((c) => `<div class="comment-item"><strong>${c.autor}:</strong> ${c.texto}</div>`)
      .join("");

    card.innerHTML = `
      <div class="post-header">
        <div>
          <span class="author-name">${post.autor}</span>
          <span class="post-meta">${post.patrocinado ? '<span class="sponsored-tag">Patrocinado · Anúncio</span>' : 'Kudimona Kota'}</span>
        </div>
        ${podeApagar ? `<button class="btn-delete">Remover</button>` : ""}
      </div>
      <p class="post-text">${post.texto || ""}</p>
      ${midiaHTML}
      <div class="post-footer">
        <button class="action-btn btn-like ${curtiu ? "liked" : ""}">👍 Curtir (${likes.length})</button>
        ${podePromover ? `<button class="action-btn btn-boost">🚀 Promover</button>` : ""}
      </div>
      <div class="comments-box">
        ${comentariosHTML}
        <div class="comment-input-row">
          <input type="text" placeholder="Escreve um comentário..." />
          <button class="btn-primary btn-send-comment">Enviar</button>
        </div>
      </div>
    `;

    // Ações dos botões
    card.querySelector(".btn-like").onclick = async () => {
      const refPost = doc(db, "posts", post.id);
      await updateDoc(refPost, {
        likes: curtiu ? arrayRemove(usuarioLogado.uid) : arrayUnion(usuarioLogado.uid)
      });
      carregarFeed();
    };

    const btnDel = card.querySelector(".btn-delete");
    if (btnDel) {
      btnDel.onclick = async () => {
        if (!confirm("Apagar esta publicação?")) return;
        await deleteDoc(doc(db, "posts", post.id));
        carregarFeed();
      };
    }

    const btnBoost = card.querySelector(".btn-boost");
    if (btnBoost) {
      btnBoost.onclick = async () => {
        if (!confirm("Marcar esta publicação como Anúncio Patrocinado?")) return;
        await updateDoc(doc(db, "posts", post.id), { patrocinado: true });
        carregarFeed();
      };
    }

    card.querySelector(".btn-send-comment").onclick = async () => {
      const input = card.querySelector(".comment-input-row input");
      const txt = input.value.trim();
      if (!txt) return;
      await updateDoc(doc(db, "posts", post.id), {
        comentarios: arrayUnion({ autor: perfilAtual.nome, texto: txt })
      });
      carregarFeed();
    };

    feedEl.appendChild(card);
  });
}
