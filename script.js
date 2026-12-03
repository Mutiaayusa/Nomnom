/* ========================================================
   NomNom Web - Full Application Logic
   (Terhubung ke Backend PHP & Database MySQL dengan Fallback Lokal)
   ======================================================== */

// ====== 1. KONFIGURASI TOKO & API ======
const API_URL = {
  auth: 'auth.php',
  pesanan: 'pesanan.php',
  katalog: 'katalog.php',
  pengaturan: 'pengaturan.php'
};

const DELIVERY_FEE = 10000;
const WHATSAPP_BUSINESS_NUMBER = "6281546021604";

const DEFAULT_CONFIG = {
  storeName: "NomNom",
  instagram: "nomnom.yummee",
  poClose: "Jumat, 20.00 WITA",
  pickup: "Sabtu, 10.00 - 15.00",
  poOpenSchedule: "", // teks hari & jam buka PO, mis. "Senin, 08.00 WITA" (opsional)
  poOpenDate: "",    // format YYYY-MM-DD (opsional, diatur admin)
  poCloseDate: "",   // format YYYY-MM-DD (opsional, diatur admin)
  pickupDate: "",    // format YYYY-MM-DD (opsional, diatur admin)
  poOpen: true,
  contactPhone: "+62 815-4602-1604",
  outletAddress: "Kota Mataram (konfirmasi titik ambil via WA toko)"
};

const ALLOWED_TILES = new Set([
  "var(--tile-k)",
  "var(--tile-b)",
  "var(--tile-s)",
  "var(--tile-p)"
]);

const sanitizeTile = tile => ALLOWED_TILES.has(tile) ? tile : "var(--tile-k)";

function escapeHtml(val){
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let CONFIG = { ...DEFAULT_CONFIG };
try {
  const savedCfg = localStorage.getItem("nomnom_config");
  if(savedCfg){
    const parsedCfg = JSON.parse(savedCfg);
    if(parsedCfg && typeof parsedCfg === "object" && !Array.isArray(parsedCfg)){
      const hadLegacyAdminConfig = Object.prototype.hasOwnProperty.call(parsedCfg, "admin");
      if(hadLegacyAdminConfig) delete parsedCfg.admin;
      CONFIG = { ...DEFAULT_CONFIG, ...parsedCfg };
      if(hadLegacyAdminConfig) localStorage.setItem("nomnom_config", JSON.stringify(parsedCfg));
    }
  }
} catch(e){}

const saveConfig = () => {
  try { localStorage.setItem("nomnom_config", JSON.stringify(CONFIG)); } catch(e){}
};

// ====== 2. HELPER API & KEAMANAN SESI ======
let csrfToken = "";
let isAdminLoggedIn = false;
let adminSetupRequired = false;
let adminStatusKnown = false;

async function apiPost(url, payload, options = {}){
  if(!csrfToken && !options.skipCsrfPrefetch){
    await checkAdminSessionFromDB(false);
  }
  const headers = { "Content-Type": "application/json" };
  if(csrfToken){
    headers["X-CSRF-Token"] = csrfToken;
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });

  let json = {};
  try {
    json = await res.json();
  } catch(e){
    json = {};
  }

  if(json && json.data && typeof json.data.csrfToken === "string"){
    csrfToken = json.data.csrfToken;
  }

  if(res.status === 403 && options.adminProtected && isAdminLoggedIn){
    isAdminLoggedIn = false;
    updateAdminUI();
  }

  return { res, json };
}

// ====== 3. KATALOG MENU (PRODUK & PAKET) ======
const rp = n => "Rp" + Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

const ART = {
  kimbab:`<svg viewBox="0 0 120 120" role="img" aria-label="Irisan kimbab"><circle cx="60" cy="60" r="52" fill="#173b2c"/><circle cx="60" cy="60" r="43" fill="#fbfaf5"/><circle cx="46" cy="50" r="9" fill="#f08a24"/><circle cx="72" cy="48" r="8" fill="#ffc83d"/><circle cx="60" cy="72" r="9" fill="#4c9a52"/><circle cx="76" cy="70" r="6" fill="#d92d20"/><circle cx="42" cy="72" r="5" fill="#8a5a3c"/></svg>`,
  kebab:`<svg viewBox="0 0 120 120" role="img" aria-label="Kebab"><g transform="rotate(-28 60 60)"><rect x="34" y="14" width="52" height="92" rx="22" fill="#f1c98a"/><rect x="34" y="62" width="52" height="44" rx="14" fill="#c9cdd2"/><ellipse cx="60" cy="22" rx="20" ry="9" fill="#d92d20"/><ellipse cx="52" cy="20" rx="9" ry="5" fill="#4c9a52"/><ellipse cx="70" cy="21" rx="8" ry="4" fill="#ffc83d"/></g></svg>`,
  sate:`<svg viewBox="0 0 120 120" role="img" aria-label="Sate pusut"><g transform="rotate(-35 60 60)"><rect x="8" y="57" width="104" height="5" rx="2.5" fill="#a9763f"/><rect x="30" y="42" width="60" height="36" rx="18" fill="#a45a2a"/><circle cx="44" cy="52" r="3" fill="#f6e7c8"/><circle cx="62" cy="48" r="3" fill="#f6e7c8"/><circle cx="76" cy="58" r="3" fill="#f6e7c8"/><circle cx="52" cy="68" r="3" fill="#f6e7c8"/><circle cx="70" cy="70" r="3" fill="#f6e7c8"/></g></svg>`,
  duo:`<svg viewBox="0 0 120 120" role="img" aria-label="Kimbab dan kebab"><circle cx="40" cy="62" r="28" fill="#173b2c"/><circle cx="40" cy="62" r="23" fill="#fbfaf5"/><circle cx="33" cy="56" r="5" fill="#f08a24"/><circle cx="47" cy="58" r="4" fill="#ffc83d"/><circle cx="40" cy="70" r="5" fill="#4c9a52"/><g transform="rotate(-25 84 58)"><rect x="68" y="26" width="32" height="64" rx="14" fill="#f1c98a"/><rect x="68" y="58" width="32" height="32" rx="10" fill="#c9cdd2"/><ellipse cx="84" cy="32" rx="12" ry="6" fill="#d92d20"/></g></svg>`,
  komplit:`<svg viewBox="0 0 150 120" role="img" aria-label="Kimbab, kebab, dan sate pusut"><circle cx="38" cy="66" r="24" fill="#173b2c"/><circle cx="38" cy="66" r="19" fill="#fbfaf5"/><circle cx="32" cy="61" r="4" fill="#f08a24"/><circle cx="44" cy="63" r="4" fill="#ffc83d"/><circle cx="38" cy="73" r="4" fill="#4c9a52"/><g transform="rotate(-25 78 58)"><rect x="64" y="30" width="28" height="58" rx="12" fill="#f1c98a"/><rect x="64" y="58" width="28" height="30" rx="9" fill="#c9cdd2"/><ellipse cx="78" cy="35" rx="10" ry="5" fill="#d92d20"/></g><g transform="rotate(-35 116 62)"><rect x="88" y="60" width="56" height="4" rx="2" fill="#a9763f"/><rect x="100" y="48" width="32" height="28" rx="14" fill="#a45a2a"/><circle cx="110" cy="58" r="2.5" fill="#f6e7c8"/><circle cx="122" cy="56" r="2.5" fill="#f6e7c8"/><circle cx="118" cy="68" r="2.5" fill="#f6e7c8"/></g></svg>`,
  default:`<svg viewBox="0 0 120 120" role="img" aria-label="Makanan"><circle cx="60" cy="60" r="45" fill="#d92d20"/><circle cx="60" cy="60" r="36" fill="#ffc83d"/><circle cx="60" cy="60" r="24" fill="#ffffff"/></svg>`
};

const ART_IMAGES = {
  kimbab: "asset/kimbab.jpeg",
  kebab: "asset/kebab.jpeg",
  sate: "asset/sate.jpg",
  duo: "asset/duo.jpg",
  komplit: "asset/komplit.jpg"
};

const DEFAULT_PRODUCTS = [
  {id:"kimbab", name:"Kimbab", tag:"Gaya Korea", price:15000, tile:"var(--tile-k)", art:"kimbab", outOfStock:false,
   desc:"Nasi gulung berbalut nori dengan isian sayur dan lauk. Dipotong rapi, enak buat camilan atau pengganti makan siang."},
  {id:"kebab", name:"Kebab", tag:"Gaya Timur Tengah", price:15000, tile:"var(--tile-b)", art:"kebab", outOfStock:false,
   desc:"Tortilla gulung berisi daging, sayur segar, dan saus. Mengenyangkan dan gampang dibawa ke mana saja."},
  {id:"sate", name:"Sate Pusut", tag:"Khas Lombok", price:10000, tile:"var(--tile-s)", art:"sate", outOfStock:false,
   desc:"Adonan daging berbumbu dan kelapa parut yang dililit di tusuk lalu dipanggang. Gurih, harum bumbu."}
];

const DEFAULT_PAKETS = [
  {id:"duo", name:"Paket Hemat Duo", tag:"Kimbab + Kebab", price:28000, tile:"var(--tile-p)", art:"duo", outOfStock:false,
   desc:"Satu kimbab dan satu kebab, plus bonus saus atau sambal tambahan.", bonus:"Bonus saus"},
  {id:"komplit", name:"Paket Hemat Komplit", tag:"Kimbab + Kebab + Sate Pusut", price:38000, tile:"var(--tile-p)", art:"komplit", outOfStock:false,
   desc:"Ketiga menu NomNom dalam satu paket, plus bonus saus atau sambal tambahan.", bonus:"Bonus saus"}
];

let PRODUCTS = [...DEFAULT_PRODUCTS];
let PAKETS = [...DEFAULT_PAKETS];

try {
  const savedProds = localStorage.getItem("nomnom_products");
  if(savedProds) PRODUCTS = JSON.parse(savedProds);
  const savedPakets = localStorage.getItem("nomnom_pakets");
  if(savedPakets) PAKETS = JSON.parse(savedPakets);
} catch(e){}

const getAllCatalog = () => [...PRODUCTS, ...PAKETS];

const saveCatalogLocal = () => {
  try {
    localStorage.setItem("nomnom_products", JSON.stringify(PRODUCTS));
    localStorage.setItem("nomnom_pakets", JSON.stringify(PAKETS));
  } catch(e){}
};

// Ambil Katalog dari API Database PHP (MySQL)
async function syncCatalogFromDB(){
  try {
    const res = await fetch(API_URL.katalog);
    if(res.ok){
      const json = await res.json();
      if(json.success && json.data){
        if(Array.isArray(json.data.products)) PRODUCTS = json.data.products;
        if(Array.isArray(json.data.pakets)) PAKETS = json.data.pakets;
        saveCatalogLocal();
        renderMenu();
        update();
        if(isAdminLoggedIn) renderAdminCatalogList();
      }
    }
  } catch(err){
    // Tetap berjalan memakai cache lokal jika server php belum aktif
  }
}

// Ambil Pengaturan Toko dari Database PHP
async function syncSettingsFromDB(){
  try {
    const res = await fetch(API_URL.pengaturan);
    if(res.ok){
      const json = await res.json();
      if(json.success && json.data){
        CONFIG = { ...CONFIG, ...json.data };
        saveConfig();
        applyConfigToUI();
        update();
      }
    }
  } catch(err){}
}

// "2026-12-05" -> "5 Desember 2026" (tanpa Date() agar tidak bergeser zona waktu)
const BULAN_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
function formatTanggalID(iso){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if(!m) return "";
  const bulan = BULAN_ID[Number(m[2]) - 1];
  return bulan ? `${Number(m[3])} ${bulan} ${m[1]}` : "";
}

// Isi baris info PO: teks jadwal + (opsional) tanggal di baris bawahnya
function setPoRow(id, text, isoDate){
  const el = $(id);
  if(!el) return;
  const tgl = formatTanggalID(isoDate);
  // Jika teks jadwal kosong tapi tanggal ada, tampilkan tanggalnya saja (tanpa "-")
  el.textContent = text || (tgl ? "" : "-");
  if(tgl){
    const span = document.createElement("span");
    span.className = "po-date";
    span.textContent = tgl;
    el.appendChild(span);
  }
}

function applyConfigToUI(){
  $("poStatus").textContent = CONFIG.poOpen ? "PO sedang dibuka" : "PO sedang ditutup";
  // Baris "PO dibuka" hanya tampil jika admin mengisi tanggalnya
  // Baris "PO dibuka" (format sama dengan "PO ditutup") hanya tampil jika jadwal/tanggalnya diisi admin
  if($("poOpenRow")){
    const adaBuka = !!(CONFIG.poOpenSchedule || formatTanggalID(CONFIG.poOpenDate));
    $("poOpenRow").hidden = !adaBuka;
    setPoRow("poOpenInfo", CONFIG.poOpenSchedule, CONFIG.poOpenDate);
  }
  setPoRow("poClose", CONFIG.poClose, CONFIG.poCloseDate);
  setPoRow("poPick", CONFIG.pickup, CONFIG.pickupDate);
  // Jadwal pengambilan di form pemesanan: teks jadwal + tanggal (jika diatur admin)
  setPoRow("checkoutPoPick", CONFIG.pickup || "Sesuai jadwal PO", CONFIG.pickupDate);
  const outletText = CONFIG.outletAddress || DEFAULT_CONFIG.outletAddress;
  if($("poOutlet")) $("poOutlet").textContent = outletText;
  if($("checkoutOutletAddress")) $("checkoutOutletAddress").textContent = outletText;

  const waShow = $("waShow");
  const phoneDisplay = CONFIG.contactPhone || "+62 815-4602-1604";
  waShow.textContent = phoneDisplay;
  if(waShow.tagName === "A"){
    const waNum = formatWhatsAppNumber(
      phoneDisplay !== "081234567890" ? phoneDisplay : WHATSAPP_BUSINESS_NUMBER
    );
    waShow.href = `https://wa.me/${waNum}`;
  }

  const igShow = $("igShow");
  const igHandle = (CONFIG.instagram || "nomnom.yummee").replace(/^@/, "").trim() || "nomnom.yummee";
  igShow.textContent = "@" + igHandle;
  if(igShow.tagName === "A"){
    igShow.href = `https://www.instagram.com/${encodeURIComponent(igHandle)}/`;
  }
}

// ====== 4. KERANJANG BELANJA (CART) ======
const cart = {};
try {
  const s = JSON.parse(localStorage.getItem("nomnom-cart") || "{}");
  const all = getAllCatalog();
  for(const k in s){
    if(all.some(p => p.id === k) && s[k] > 0) cart[k] = Math.min(99, s[k] | 0);
  }
} catch(e){}

const saveCart = () => {
  try { localStorage.setItem("nomnom-cart", JSON.stringify(cart)); } catch(e){}
};

const $ = id => document.getElementById(id);

// Render Kartu Menu
function card(p, isPaket){
  const q = cart[p.id] || 0;
  const art = ART_IMAGES[p.art]
    ? `<img src="${ART_IMAGES[p.art]}" alt="${escapeHtml(p.name)}" loading="lazy">`
    : (ART[p.art] || ART.default);
  const isHabis = !!p.outOfStock;
  const safeId = escapeHtml(p.id);
  const safeTile = sanitizeTile(p.tile);

  return `<article class="card${isPaket ? " paket" : ""}">
    ${isHabis ? `<span class="badge" style="background:#71717a">Stok Habis</span>` : (isPaket && p.bonus ? `<span class="badge">${escapeHtml(p.bonus)}</span>` : "")}
    <div class="tilewrap">
      <div class="tile" style="background:${safeTile}">${art}</div>
    </div>
    <div class="body">
      <span class="tag">${escapeHtml(p.tag)}</span>
      <h3>${escapeHtml(p.name)}</h3>
      <p>${escapeHtml(p.desc)}</p>
      <div class="buy">
        <span class="price rp">${rp(p.price)}</span>
        <div data-ctl="${safeId}">
          ${isHabis
            ? `<button class="add" disabled style="opacity:0.45;cursor:not-allowed">Habis</button>`
            : (q ? stepper(p.id, q) : `<button class="add" type="button" data-add="${safeId}">Tambah</button>`)}
        </div>
      </div>
    </div>
  </article>`;
}

function stepper(id, q){
  const safeId = escapeHtml(id);
  return `<div class="step">
    <button type="button" data-dec="${safeId}" aria-label="Kurangi">&minus;</button>
    <output aria-live="polite">${Number(q) || 0}</output>
    <button type="button" data-inc="${safeId}" aria-label="Tambah">+</button>
  </div>`;
}

function renderMenu(){
  $("menuGrid").innerHTML = PRODUCTS.map(p => card(p, false)).join("");
  $("paketGrid").innerHTML = PAKETS.map(p => card(p, true)).join("");
}

function changeQty(id, d){
  const prod = getAllCatalog().find(p => p.id === id);
  if(prod && prod.outOfStock) return;
  const n = Math.max(0, Math.min(99, (cart[id] || 0) + d));
  if(n) cart[id] = n; else delete cart[id];
  saveCart();
  update();
}

let inOrder = false;
let isSubmittingOrder = false;
function update(){
  const all = getAllCatalog();
  document.querySelectorAll("[data-ctl]").forEach(el => {
    const id = el.dataset.ctl;
    const prod = all.find(p => p.id === id);
    if(prod && prod.outOfStock){
      el.innerHTML = `<button class="add" disabled style="opacity:0.45;cursor:not-allowed">Habis</button>`;
      return;
    }
    const q = cart[id] || 0;
    el.innerHTML = q ? stepper(id, q) : `<button class="add" type="button" data-add="${escapeHtml(id)}">Tambah</button>`;
  });

  const antarEl = document.querySelector('input[name="cara"]:checked');
  const isAntar = !!(antarEl && antarEl.value === "Antar");

  const items = all.filter(p => cart[p.id]);
  const subtotal = items.reduce((s, p) => s + p.price * cart[p.id], 0);
  const count = items.reduce((s, p) => s + cart[p.id], 0);
  const ongkir = (isAntar && count > 0) ? DELIVERY_FEE : 0;
  const total = subtotal + ongkir;

  $("cnt").textContent = count;
  $("total").textContent = rp(total);
  $("ftotal").textContent = rp(total);
  $("float").hidden = !count || inOrder;

  $("lines").innerHTML = items.length
    ? items.map(p => `<div class="line">
        <div><b>${escapeHtml(p.name)}</b><br><small class="rp">${rp(p.price)} &times; ${cart[p.id]}</small></div>
        <span class="sub rp">${rp(p.price * cart[p.id])}</span>
        ${stepper(p.id, cart[p.id])}
      </div>`).join("")
    : `<p class="empty">Belum ada pesanan. Silakan pilih menu di atas terlebih dahulu.</p>`;

  const ongkirLine = $("ongkirLine");
  if(ongkirLine){
    ongkirLine.hidden = !isAntar;
    const ongkirAmount = $("ongkirAmount");
    if(ongkirAmount) ongkirAmount.textContent = rp(DELIVERY_FEE);
  }

  const btnOrder = $("btnOrder");
  if(isSubmittingOrder){
    btnOrder.disabled = true;
    btnOrder.textContent = "Mengirim pesanan...";
  } else if(!CONFIG.poOpen){
    btnOrder.disabled = true;
    btnOrder.textContent = "PO Sedang Ditutup";
  } else if(!count){
    btnOrder.disabled = true;
    btnOrder.textContent = "Pilih Menu Terlebih Dahulu";
  } else {
    btnOrder.disabled = false;
    btnOrder.textContent = `Kirim Pesanan • ${rp(total)}`;
  }

  const outletBox = $("outletInfoBox");
  if(outletBox) outletBox.hidden = isAntar;

  const alamatBox = $("alamatBox");
  const alamatInput = $("alamat");
  alamatBox.hidden = !isAntar;
  if(isAntar) alamatInput.setAttribute("required", "");
  else alamatInput.removeAttribute("required");

  const bayarEl = document.querySelector('input[name="bayar"]:checked');
  const proofBox = $("paymentProofBox");
  if(proofBox) proofBox.hidden = (bayarEl && bayarEl.value === "tunai");

  checkLastOrder();
}

function checkLastOrder(){
  try {
    const last = localStorage.getItem("nomnom-last-order");
    const btn = $("btnViewLastOrder");
    if(btn) btn.hidden = !last;
  } catch(e){}
}

function formatOrderSchedule(slot){
  const pickup = (CONFIG.pickup || "").trim();
  if(!slot || slot === "Sesuai jadwal PO"){
    return pickup || "Sesuai jadwal PO";
  }
  const poDay = pickup.replace(/,?\s*\d{1,2}[.:]\d{2}\s*[-–]\s*\d{1,2}[.:]\d{2}.*$/i, "").trim();
  return poDay ? `${poDay} • ${slot}` : slot;
}

$("form").addEventListener("input", () => update());
$("form").addEventListener("change", () => update());

// ====== 5. DATABASE PESANAN (MYSQL & LOCAL SYNC) ======
let ALL_ORDERS = [];
try {
  const savedOrders = localStorage.getItem("nomnom_orders");
  ALL_ORDERS = savedOrders ? JSON.parse(savedOrders) : [];
} catch(e){}

const saveAllOrdersLocal = () => {
  try { localStorage.setItem("nomnom_orders", JSON.stringify(ALL_ORDERS)); } catch(e){}
};

function normalizeOrder(raw){
  if(!raw || typeof raw !== "object") return null;
  const items = Array.isArray(raw.items) ? raw.items.map(it => ({
    id: it.id || it.produk_id || "",
    name: it.name || it.nama_produk || "",
    price: Number(it.price ?? it.harga_satuan) || 0,
    qty: Number(it.qty ?? it.jumlah) || 1,
    subtotal: Number(it.subtotal) || 0
  })) : [];

  const itemsTotal = items.reduce((s, it) => s + (Number(it.subtotal) || 0), 0);
  const cara = raw.cara || raw.metode_pengiriman || "";
  const total = Number(raw.total ?? raw.total_tagihan) || 0;
  const ongkir = (raw.ongkir !== undefined && raw.ongkir !== null)
    ? (Number(raw.ongkir) || 0)
    : (cara === "Antar" ? (Math.max(0, total - itemsTotal) || DELIVERY_FEE) : 0);

  return {
    id: raw.id || "",
    dateTime: raw.dateTime || raw.created_at || "",
    nama: raw.nama || raw.nama_pemesan || "",
    telp: raw.telp || raw.telepon || "",
    cara,
    alamat: raw.alamat || raw.alamat_antar || "",
    jadwal: raw.jadwal || "Sesuai jadwal PO",
    bayar: raw.bayar || raw.metode_pembayaran || "",
    pengirimNama: raw.pengirimNama ?? raw.nama_pengirim ?? "",
    cat: raw.cat ?? raw.catatan ?? "",
    status: raw.status || "menunggu_bayar",
    ongkir,
    total,
    items
  };
}

function upsertLocalHistory(order){
  try {
    localStorage.setItem("nomnom-last-order", JSON.stringify(order));
    const history = JSON.parse(localStorage.getItem("nomnom-orders-history") || "[]");
    const filtered = history.filter(item => item && item.id !== order.id);
    filtered.unshift(order);
    localStorage.setItem("nomnom-orders-history", JSON.stringify(filtered.slice(0, 30)));
  } catch(err){}
}

// Customer Submit Checkout
$("form").addEventListener("submit", async e => {
  e.preventDefault();
  if(!CONFIG.poOpen){
    showToast("Mohon maaf, pemesanan PO saat ini sedang ditutup.");
    return;
  }

  const all = getAllCatalog();
  const items = all.filter(p => cart[p.id]);
  const subtotal = items.reduce((s, p) => s + p.price * cart[p.id], 0);
  if(isSubmittingOrder) return;
  if(!items.length || subtotal <= 0){
    showToast("Keranjang kamu masih kosong. Silakan pilih menu terlebih dahulu!");
    return;
  }

  const nama = $("nama").value.trim();
  const telp = $("telp").value.trim();
  const cara = document.querySelector('input[name="cara"]:checked').value;
  const ongkir = cara === "Antar" ? DELIVERY_FEE : 0;
  const total = subtotal + ongkir;
  const alamat = cara === "Antar" ? $("alamat").value.trim() : "";
  const slotJam = $("slotJam").value;
  const bayar = document.querySelector('input[name="bayar"]:checked').value;
  const pengirimNama = $("pengirimNama") ? $("pengirimNama").value.trim() : "";
  const cat = $("cat").value.trim();

  if(!slotJam){
    showToast("Pilih slot jam ambil/antar terlebih dahulu.");
    $("slotJam").focus();
    return;
  }

  const orderPayload = {
    nama,
    telp,
    cara,
    alamat,
    jadwal: formatOrderSchedule(slotJam),
    bayar,
    pengirimNama,
    cat,
    displayedTotal: total,
    items: items.map(p => ({ id: p.id, qty: cart[p.id] }))
  };

  isSubmittingOrder = true;
  $("btnOrder").disabled = true;
  $("btnOrder").textContent = "Mengirim pesanan...";
  let orderData;
  try {
    const res = await fetch(API_URL.pesanan, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(orderPayload)
    });
    const json = await res.json();
    if(!res.ok || !json.success || !json.data || !json.data.id || !Array.isArray(json.data.items)){
      showToast(json.message || "Pesanan belum berhasil dikirim. Coba lagi.");
      return;
    }
    orderData = normalizeOrder(json.data);
  } catch(err){
    showToast("Tidak dapat menghubungi server. Pesanan belum dikirim; coba lagi.");
    return;
  } finally {
    isSubmittingOrder = false;
    update();
  }

  ALL_ORDERS = [orderData, ...ALL_ORDERS.filter(o => o.id !== orderData.id)];
  saveAllOrdersLocal();
  upsertLocalHistory(orderData);

  await renderReceipt(orderData, { skipFetch: true });

  // Kosongkan cart
  for(const k in cart) delete cart[k];
  saveCart();
  update();

  openOrderModal({ resetOnClose: true });

  const waUrl = buildWhatsAppOrderUrl(orderData);
  if(waUrl){
    // Tanpa "noopener" di fitur window.open agar hasilnya bisa dideteksi
    // (dengan "noopener" browser selalu mengembalikan null). Opener diputus manual.
    const waWin = window.open(waUrl, "_blank");
    if(waWin){
      try { waWin.opener = null; } catch(e){}
      showToast("Pesanan tersimpan! Mengarahkan ke WhatsApp Bisnis...");
    } else {
      // Cadangan: WhatsApp gagal terbuka otomatis (diblokir pop-up), tampilkan tombol manual.
      showWhatsAppButton(orderData);
      showToast("Pesanan tersimpan! Klik 'Kirim Data Pesanan ke WhatsApp' untuk mengirim ke toko.");
    }
  }

  if(isAdminLoggedIn) renderAdminOrders();
});

// ====== 6. RENDER STRUK DIGITAL & TRACKING PELANGGAN ======
let currentReceiptOrderId = null;
// Tombol "Kirim Data Pesanan ke WhatsApp" hanya untuk struk pesanan yang BARU dibuat
// (setelah submit form Data Pemesan & Pembayaran), bukan untuk riwayat/Pesanan Saya.
let currentReceiptShowWhatsApp = false;

function formatStatusLabel(status, cara = ""){
  const labels = {
    menunggu_bayar: "Menunggu Pembayaran",
    terverifikasi: "Terverifikasi",
    dimasak: "Sedang Disiapkan",
    siap: cara === "Antar" ? "Siap Diantar" : "Siap Diambil",
    selesai: "Selesai",
    batal: "Dibatalkan"
  };
  return labels[status] || status;
}

function formatWhatsAppNumber(phone){
  const digits = String(phone || "").replace(/\D/g, "");
  if(!digits) return WHATSAPP_BUSINESS_NUMBER;
  if(digits.startsWith("0")) return "62" + digits.slice(1);
  if(digits.startsWith("8")) return "62" + digits;
  return digits.length >= 8 ? digits : WHATSAPP_BUSINESS_NUMBER;
}

function formatPaymentLabel(bayar){
  if(bayar === "qris") return "QRIS";
  if(bayar === "tunai") return "Bayar Tunai";
  if(bayar === "transfer") return "Transfer Bank (Riwayat Lama)";
  return bayar || "-";
}

function buildWhatsAppOrderUrl(order){
  const o = normalizeOrder(order);
  if(!o) return "";
  const rawPhone = (CONFIG.contactPhone && CONFIG.contactPhone !== "081234567890")
    ? CONFIG.contactPhone
    : WHATSAPP_BUSINESS_NUMBER;
  const waNumber = formatWhatsAppNumber(rawPhone);

  const itemLines = o.items.map(it => `- ${it.name} (${it.qty}x) = ${rp(it.subtotal)}`);
  if(o.ongkir > 0){
    itemLines.push(`- Ongkos Kirim (Kurir) = ${rp(o.ongkir)}`);
  }

  const lines = [
    `*PESANAN BARU - ${CONFIG.storeName || "NomNom"}*`,
    `No. Pesanan: #${o.id}`,
    `Waktu: ${o.dateTime || "-"}`,
    "",
    `Nama: ${o.nama}`,
    `No. HP: ${o.telp}`,
    `Pengiriman: ${o.cara}`,
    ...(o.alamat ? [`Alamat Antar: ${o.alamat}`] : []),
    `Jadwal: ${o.jadwal || "Sesuai jadwal PO"}`,
    `Pembayaran: ${formatPaymentLabel(o.bayar)}`,
    ...(o.bayar !== "tunai" && o.pengirimNama && o.pengirimNama !== "-" ? [`Nama Pengirim: ${o.pengirimNama}`] : []),
    ...(o.cat && o.cat !== "-" ? [`Catatan: ${o.cat}`] : []),
    "",
    "*Rincian Pesanan:*",
    ...itemLines,
    "",
    `*Total Tagihan: ${rp(o.total)}*`
  ];

  return `https://wa.me/${waNumber}?text=${encodeURIComponent(lines.join("\n"))}`;
}

// Menampilkan tombol WhatsApp manual (hanya dipakai bila pembukaan otomatis gagal)
function showWhatsAppButton(order){
  const waBtn = $("btnSendWhatsApp");
  const waUrl = buildWhatsAppOrderUrl(order);
  if(!waBtn || !waUrl) return;
  currentReceiptShowWhatsApp = true;
  waBtn.href = waUrl;
  waBtn.hidden = false;
}

async function renderReceipt(rawOrder, options = {}){
  let o = normalizeOrder(rawOrder);
  if(!o) return false;
  currentReceiptOrderId = o.id;
  currentReceiptShowWhatsApp = options.showWhatsApp === true;

  let statusRefreshed = false;
  if(!options.skipFetch && o.id && o.telp){
    try {
      const res = await fetch(`${API_URL.pesanan}?id=${encodeURIComponent(o.id)}&telp=${encodeURIComponent(o.telp)}`);
      if(res.ok){
        const json = await res.json();
        if(json.success && json.data){
          o = normalizeOrder(json.data);
          statusRefreshed = true;
        }
      }
    } catch(e){
      const live = ALL_ORDERS.find(item => item.id === o.id);
      if(live) o.status = live.status;
    }
  }

  const status = o.status || "menunggu_bayar";
  updateTrackingBar(status);

  let bayarBadge = "";
  let payDetailHtml = "";

  if(status === "selesai"){
    bayarBadge = `<span class="receipt-badge done">Pesanan Selesai ✓</span>`;
  } else if(status === "siap"){
    bayarBadge = `<span class="receipt-badge ready">Siap Diambil/Diantar</span>`;
  } else if(status === "dimasak"){
    bayarBadge = `<span class="receipt-badge cooking">Sedang Disiapkan Dapur</span>`;
  } else if(status === "terverifikasi"){
    bayarBadge = `<span class="receipt-badge success">Lunas / Terverifikasi</span>`;
  } else if(status === "batal"){
    bayarBadge = `<span class="receipt-badge cancel">Dibatalkan</span>`;
  } else {
    bayarBadge = `<span class="receipt-badge pending">Menunggu Pembayaran</span>`;
  }

  const pengirimHtml = (o.pengirimNama && o.pengirimNama !== "-")
    ? `<small style="color:var(--muted)">Pengirim: <b>${escapeHtml(o.pengirimNama)}</b></small>`
    : "";

  if(o.bayar === "qris"){
    payDetailHtml = `
      <div class="receipt-paybox">
        <span class="receipt-section-title">Pembayaran QRIS</span>
        <div class="qris-box">
          <img class="qris-img" src="asset/qris.jpeg" alt="Kode QRIS NomNom">
          <small style="color:var(--muted)">Scan QRIS di atas dan bayar tepat sebesar <b style="color:var(--ink)">${rp(o.total)}</b>.</small>
        </div>
        ${pengirimHtml}
        <small style="color:var(--muted)">Status pembayaran diperbarui setelah diverifikasi oleh admin.</small>
      </div>`;
  } else if(o.bayar === "transfer"){
    payDetailHtml = `
      <div class="receipt-paybox">
        <span class="receipt-section-title">Pembayaran Transfer Bank (Riwayat Lama)</span>
        ${pengirimHtml}
        <p style="margin:0;font-size:.88rem">Total tagihan: <b>${rp(o.total)}</b>. Metode transfer bank sudah dinonaktifkan untuk pesanan baru; gunakan QRIS atau hubungi toko bila memerlukan bantuan.</p>
      </div>`;
  } else if(o.bayar === "tunai"){
    const tunaiTitle = o.cara === "Antar"
      ? "Metode Bayar Tunai saat Diantar (COD)"
      : "Metode Bayar Tunai di Outlet";
    const tunaiDesc = o.cara === "Antar"
      ? `Silakan siapkan uang tunai sebesar <b>${rp(o.total)}</b> saat pesanan diantar kurir ke alamatmu.`
      : `Silakan siapkan uang tunai sebesar <b>${rp(o.total)}</b> saat pengambilan pesanan di outlet NomNom.`;
    payDetailHtml = `
      <div class="receipt-paybox">
        <span class="receipt-section-title">${tunaiTitle}</span>
        <p style="margin:0;font-size:.88rem">${tunaiDesc}</p>
      </div>`;
  } else {
    payDetailHtml = `
      <div class="receipt-paybox">
        <span class="receipt-section-title">Metode pembayaran tidak tersedia</span>
        <p style="margin:0;font-size:.88rem">Hubungi toko untuk memastikan instruksi pembayaran pesanan ini.</p>
      </div>`;
  }

  const itemsHtml = o.items.map(it => `
    <div class="receipt-item">
      <div>
        <div class="receipt-item-title">${escapeHtml(it.name)}</div>
        <div class="receipt-item-qty">${rp(it.price)} &times; ${Number(it.qty) || 1}</div>
      </div>
      <div class="val rp">${rp(it.subtotal)}</div>
    </div>
  `).join("");

  const ongkirReceiptHtml = o.ongkir > 0
    ? `<div class="receipt-item">
        <div>
          <div class="receipt-item-title">Ongkos Kirim (Diantar Kurir)</div>
          <div class="receipt-item-qty">Tarif flat pengantaran</div>
        </div>
        <div class="val rp">${rp(o.ongkir)}</div>
      </div>`
    : "";

  $("receiptContent").innerHTML = `
    <div class="receipt-top">
      <div>
        <div class="receipt-id">#${escapeHtml(o.id)}</div>
        <small style="color:var(--muted)">${escapeHtml(o.dateTime)}</small>
      </div>
      <div>${bayarBadge}</div>
    </div>

    <div class="receipt-section">
      <span class="receipt-section-title">Data Pemesan</span>
      <div class="receipt-row"><span class="label">Nama:</span><span class="val">${escapeHtml(o.nama)}</span></div>
      <div class="receipt-row"><span class="label">No. Telp / HP:</span><span class="val">${escapeHtml(o.telp)}</span></div>
      <div class="receipt-row"><span class="label">Pengiriman:</span><span class="val">${escapeHtml(o.cara)}</span></div>
      ${o.cara === "Ambil di tempat" ? `<div class="receipt-row"><span class="label">Lokasi Outlet:</span><span class="val">${escapeHtml(CONFIG.outletAddress || DEFAULT_CONFIG.outletAddress)}</span></div>` : ""}
      ${o.alamat ? `<div class="receipt-row"><span class="label">Alamat Antar:</span><span class="val">${escapeHtml(o.alamat)}</span></div>` : ""}
      <div class="receipt-row"><span class="label">Jadwal:</span><span class="val">${escapeHtml(o.jadwal)}</span></div>
      ${o.cat && o.cat !== "-" ? `<div class="receipt-row"><span class="label">Catatan:</span><span class="val">${escapeHtml(o.cat)}</span></div>` : ""}
    </div>

    <div class="receipt-items">
      <span class="receipt-section-title">Rincian Menu</span>
      ${itemsHtml}
      ${ongkirReceiptHtml}
    </div>

    <div class="receipt-total">
      <span>Total Pembayaran</span>
      <span class="rp" style="color:var(--accent)">${rp(o.total)}</span>
    </div>

    <div>${payDetailHtml}</div>
  `;

  const waBtn = $("btnSendWhatsApp");
  if(waBtn){
    const waUrl = buildWhatsAppOrderUrl(o);
    if(waUrl && currentReceiptShowWhatsApp){
      waBtn.href = waUrl;
      waBtn.hidden = false;
    } else {
      waBtn.href = "#";
      waBtn.hidden = true;
    }
  }

  return statusRefreshed;
}

function updateTrackingBar(status){
  const s1 = $("trackStep1");
  const s2 = $("trackStep2");
  const s3 = $("trackStep3");
  const s4 = $("trackStep4");

  const s2Dot = s2.querySelector(".track-dot");
  const s2Label = s2.querySelector(".track-label");
  s2Dot.textContent = "2";
  s2Label.textContent = "Verifikasi";

  if(status === "batal"){
    s1.className = "track-step done";
    s2.className = "track-step cancel";
    s2Dot.textContent = "✕";
    s2Label.textContent = "Dibatalkan";
    s3.className = "track-step";
    s4.className = "track-step";
  } else if(status === "selesai"){
    s1.className = "track-step done";
    s2.className = "track-step done";
    s2Dot.textContent = "✓";
    s3.className = "track-step done";
    s4.className = "track-step done";
  } else if(status === "siap"){
    s1.className = "track-step done";
    s2.className = "track-step done";
    s2Dot.textContent = "✓";
    s3.className = "track-step done";
    s4.className = "track-step active";
  } else if(status === "dimasak" || status === "terverifikasi"){
    s1.className = "track-step done";
    s2.className = "track-step done";
    s2Dot.textContent = "✓";
    s3.className = "track-step active";
    s4.className = "track-step";
  } else {
    s1.className = "track-step done";
    s2.className = "track-step active";
    s3.className = "track-step";
    s4.className = "track-step";
  }
}

// Tombol perbarui status di struk pelanggan
$("btnRefreshTracking").addEventListener("click", async () => {
  if(!currentReceiptOrderId) return;
  let o = ALL_ORDERS.find(item => item.id === currentReceiptOrderId);
  if(!o){
    try {
      const history = JSON.parse(localStorage.getItem("nomnom-orders-history") || "[]");
      o = history.find(item => item && item.id === currentReceiptOrderId);
    } catch(e){}
  }
  if(!o){
    showToast("Data pesanan tidak ditemukan untuk diperbarui.");
    return;
  }
  const refreshed = await renderReceipt(o, { showWhatsApp: currentReceiptShowWhatsApp });
  showToast(refreshed ? "Status pesanan diperbarui." : "Status belum dapat diperbarui. Coba lagi.");
});

function copyTextValue(text, btn){
  navigator.clipboard.writeText(text).then(()=>{
    const old = btn.textContent;
    btn.textContent = "Tersalin!";
    setTimeout(()=>btn.textContent = old, 1800);
  }).catch(()=>{
    showToast("Nomor rekening: " + text);
  });
}

let shouldResetFormOnOrderClose = false;

function syncBodyScrollLock(){
  const hasOpenModal = !$("orderModal").hidden
    || !$("historyModal").hidden
    || !$("adminLoginModal").hidden
    || !$("adminDashboardModal").hidden;
  document.body.style.overflow = hasOpenModal ? "hidden" : "";
}

function openOrderModal(options = {}){
  shouldResetFormOnOrderClose = Boolean(options.resetOnClose);
  $("btnCloseModal").textContent = shouldResetFormOnOrderClose ? "Selesai & Pesan Baru" : "Tutup";
  $("orderModal").hidden = false;
  syncBodyScrollLock();
}

function closeOrderModal(){
  $("orderModal").hidden = true;
  syncBodyScrollLock();
}

$("btnCloseModal").addEventListener("click", () => {
  const shouldReset = shouldResetFormOnOrderClose;
  closeOrderModal();
  if(shouldReset){
    $("form").reset();
    update();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

$("btnCloseOrderModalX").addEventListener("click", closeOrderModal);
$("orderModal").addEventListener("click", e => {
  if(e.target === $("orderModal")) closeOrderModal();
});

$("btnPrintReceipt").addEventListener("click", () => window.print());

$("btnViewLastOrder").addEventListener("click", async () => {
  try {
    const last = JSON.parse(localStorage.getItem("nomnom-last-order") || "null");
    if(last){
      await renderReceipt(last);
      openOrderModal({ resetOnClose: false });
    }
  } catch(e){}
});

// ====== 7. RIWAYAT PESANAN SAYA & LACAK PESANAN ======
function openHistoryModal(){
  const m = $("historyModal");
  const container = $("historyListContent");
  $("lookupError").hidden = true;
  $("lookupError").textContent = "";

  let history = [];
  try {
    history = JSON.parse(localStorage.getItem("nomnom-orders-history") || "[]");
  } catch(e){}

  if(!history.length){
    container.innerHTML = `<p class="empty" style="text-align:center">Belum ada riwayat transaksi di browser ini.</p>`;
  } else {
    container.innerHTML = history.map((raw, idx) => {
      const o = normalizeOrder(raw);
      const live = ALL_ORDERS.find(it => it.id === o.id);
      const st = live ? live.status : o.status;
      return `
        <div class="history-card" role="button" tabindex="0" data-history-idx="${idx}">
          <div class="history-card-top">
            <span class="history-card-id">#${escapeHtml(o.id)}</span>
            <span class="history-card-total rp">${rp(o.total)}</span>
          </div>
          <div style="font-size:.85rem;color:var(--muted);display:flex;justify-content:space-between;align-items:center;gap:.5rem">
            <span>${escapeHtml(o.dateTime)} &bull; ${escapeHtml(o.cara)}</span>
            <span class="pill" style="font-size:.7rem;padding:.15rem .5rem">${escapeHtml(formatStatusLabel(st, o.cara))}</span>
          </div>
        </div>
      `;
    }).join("");
  }

  m.hidden = false;
  syncBodyScrollLock();
}

async function viewHistoryItem(idx){
  try {
    const history = JSON.parse(localStorage.getItem("nomnom-orders-history") || "[]");
    if(history[idx]){
      $("historyModal").hidden = true;
      await renderReceipt(history[idx]);
      openOrderModal({ resetOnClose: false });
    }
  } catch(e){}
}

$("trackLookupForm").addEventListener("submit", async e => {
  e.preventDefault();
  const orderId = $("lookupOrderId").value.trim().replace(/^#/, "");
  const phone = $("lookupOrderPhone").value.trim();
  const errEl = $("lookupError");
  const btn = $("btnLookupOrder");

  errEl.hidden = true;
  if(!orderId || !phone){
    errEl.textContent = "ID pesanan dan nomor telepon wajib diisi.";
    errEl.hidden = false;
    return;
  }

  btn.disabled = true;
  btn.textContent = "Mencari pesanan...";
  try {
    const res = await fetch(`${API_URL.pesanan}?id=${encodeURIComponent(orderId)}&telp=${encodeURIComponent(phone)}`);
    const json = await res.json();
    if(!res.ok || !json.success || !json.data){
      errEl.textContent = json.message || "Pesanan tidak ditemukan. Periksa kembali ID dan nomor telepon.";
      errEl.hidden = false;
      return;
    }
    const order = normalizeOrder(json.data);
    ALL_ORDERS = [order, ...ALL_ORDERS.filter(o => o.id !== order.id)];
    saveAllOrdersLocal();
    upsertLocalHistory(order);
    $("historyModal").hidden = true;
    await renderReceipt(order, { skipFetch: true });
    openOrderModal({ resetOnClose: false });
  } catch(err){
    errEl.textContent = "Tidak dapat menghubungi server. Coba lagi.";
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = "Cek Status Pesanan";
  }
});

$("btnOpenHistory").addEventListener("click", openHistoryModal);
$("btnCloseHistory").addEventListener("click", () => {
  $("historyModal").hidden = true;
  syncBodyScrollLock();
});
$("btnCloseHistoryX").addEventListener("click", () => {
  $("historyModal").hidden = true;
  syncBodyScrollLock();
});
$("historyModal").addEventListener("click", e => {
  if(e.target === $("historyModal")){
    $("historyModal").hidden = true;
    syncBodyScrollLock();
  }
});

// ====== 8. SISTEM ADMIN (LOGIN & MYSQL AUTH) ======
function updateAdminUI(){
  const banner = $("adminBanner");
  banner.hidden = !isAdminLoggedIn;
  syncAdminBarHeight();
}

// Header utama menempel tepat di bawah bar admin: tinggi bar dibaca & dipasang ke CSS var
function syncAdminBarHeight(){
  const banner = $("adminBanner");
  const h = (banner && !banner.hidden) ? banner.offsetHeight : 0;
  document.documentElement.style.setProperty("--admin-bar-h", h + "px");
}
if(window.ResizeObserver){
  new ResizeObserver(syncAdminBarHeight).observe($("adminBanner"));
}
window.addEventListener("resize", syncAdminBarHeight);

function updateAdminLoginMode(){
  const setupMode = adminSetupRequired;
  $("loginTitle").textContent = setupMode ? "Buat Akun Admin" : "Login Admin Toko";
  $("loginSubtitle").textContent = setupMode
    ? "Masukkan kunci setup server, lalu buat password minimal 12 karakter."
    : "Masuk untuk mengelola katalog menu dan memproses pesanan masuk.";
  $("adminPassConfirmGroup").hidden = !setupMode;
  $("adminSetupKeyGroup").hidden = !setupMode;
  $("adminPassConfirm").required = setupMode;
  $("adminSetupKey").required = setupMode;
  $("adminPass").autocomplete = setupMode ? "new-password" : "current-password";
  if(setupMode){
    $("adminPass").minLength = 12;
    $("adminPass").maxLength = 72;
    $("adminPassConfirm").maxLength = 72;
  } else {
    $("adminPass").removeAttribute("minlength");
    $("adminPass").removeAttribute("maxlength");
    $("adminPassConfirm").removeAttribute("maxlength");
  }
  $("adminLoginSubmit").textContent = setupMode ? "Buat Akun Admin" : "Masuk Admin";
}

// Cek sesi admin dari database PHP
async function checkAdminSessionFromDB(showError){
  if(showError) $("adminLoginSubmit").disabled = true;
  try {
    const res = await fetch(`${API_URL.auth}?action=check`);
    const json = await res.json();
    if(!res.ok || !json.success || !json.data || typeof json.data.hasAdmin !== "boolean"){
      throw new Error(json && json.message ? json.message : "Status admin tidak tersedia.");
    }

    if(typeof json.data.csrfToken === "string"){
      csrfToken = json.data.csrfToken;
    }
    adminSetupRequired = !json.data.hasAdmin;
    adminStatusKnown = true;
    isAdminLoggedIn = Boolean(json.data.isLoggedIn);
    updateAdminLoginMode();
    updateAdminUI();
    if(showError){
      $("loginError").hidden = true;
      $("adminLoginSubmit").disabled = false;
      if(isAdminLoggedIn){
        closeAdminLoginModal();
        openAdminDashboard();
      }
    }
  } catch(err){
    if(showError){
      const msg = err && err.message && err.message !== "Failed to fetch" && !err.message.includes("JSON")
        ? err.message
        : "Tidak dapat memeriksa status server. Coba lagi.";
      $("loginError").textContent = msg;
      $("loginError").hidden = false;
      $("adminLoginSubmit").disabled = false;
    }
  }
}

function openAdminLoginModal(){
  $("adminUser").value = "";
  $("adminPass").value = "";
  $("adminPassConfirm").value = "";
  $("adminSetupKey").value = "";
  $("loginError").textContent = "Username atau password salah!";
  $("loginError").hidden = true;
  $("adminLoginModal").hidden = false;
  syncBodyScrollLock();
  checkAdminSessionFromDB(true);
}

function closeAdminLoginModal(){
  $("adminLoginModal").hidden = true;
  $("adminPass").value = "";
  $("adminPassConfirm").value = "";
  $("adminSetupKey").value = "";
  syncBodyScrollLock();
}

$("linkFooterAdmin").addEventListener("click", (e) => {
  e.preventDefault();
  if(isAdminLoggedIn) openAdminDashboard();
  else openAdminLoginModal();
});

$("btnCloseLoginModal").addEventListener("click", closeAdminLoginModal);
$("btnCancelLogin").addEventListener("click", closeAdminLoginModal);

// Submit Login Admin ke Database PHP (MySQL)
$("adminLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const u = $("adminUser").value.trim();
  const p = $("adminPass").value;
  const setupMode = adminSetupRequired;
  const loginError = $("loginError");

  if(!adminStatusKnown){
    loginError.textContent = "Status admin belum dapat dipastikan. Muat ulang halaman dan coba lagi.";
    loginError.hidden = false;
    return;
  }

  if(setupMode && p !== $("adminPassConfirm").value){
    loginError.textContent = "Konfirmasi password tidak cocok.";
    loginError.hidden = false;
    return;
  }

  try {
    const { res, json } = await apiPost(`${API_URL.auth}?action=${setupMode ? "setup" : "login"}`, {
      username: u,
      password: p,
      confirm_password: $("adminPassConfirm").value,
      setup_key: $("adminSetupKey").value
    });
    if(!res.ok || !json.success){
      if(setupMode && res.status === 409) await checkAdminSessionFromDB(false);
      loginError.textContent = json.message || "Login admin gagal.";
      loginError.hidden = false;
      return;
    }

    isAdminLoggedIn = true;
    adminSetupRequired = false;
    adminStatusKnown = true;
    closeAdminLoginModal();
    updateAdminUI();
    openAdminDashboard();
    showToast(setupMode ? "Akun admin berhasil dibuat!" : "Login Admin Berhasil!");
  } catch(err){
    loginError.textContent = "Tidak dapat menghubungi server. Coba lagi.";
    loginError.hidden = false;
  }
});

// Logout Admin
$("btnAdminLogout").addEventListener("click", async () => {
  try {
    const { res, json } = await apiPost(`${API_URL.auth}?action=logout`);
    if(!res.ok || !json.success){
      showToast(json.message || "Gagal mengakhiri sesi admin.");
      return;
    }
  } catch(err){
    showToast("Tidak dapat menghubungi server untuk logout.");
    return;
  }
  isAdminLoggedIn = false;
  updateAdminUI();
  closeAdminDashboard();
  showToast("Anda telah keluar dari mode admin.");
});

// ====== 9. DASHBOARD ADMIN (KELOLA PESANAN & KATALOG) ======
let currentOrderFilter = "all";

async function openAdminDashboard(){
  $("adminDashboardModal").hidden = false;
  syncBodyScrollLock();
  await fetchAdminOrdersFromDB();
  renderAdminOrders();
  renderAdminCatalogList();
  loadStoreSettingsIntoForm();
}

function closeAdminDashboard(){
  $("adminDashboardModal").hidden = true;
  syncBodyScrollLock();
}

$("btnCloseDashboard").addEventListener("click", closeAdminDashboard);
$("btnOpenDashboard").addEventListener("click", openAdminDashboard);
$("adminDashboardModal").addEventListener("click", e => {
  if(e.target === $("adminDashboardModal")) closeAdminDashboard();
});
$("adminLoginModal").addEventListener("click", e => {
  if(e.target === $("adminLoginModal")) closeAdminLoginModal();
});

// Tab switching
const tabBtns = [
  { btn: $("tabBtnOrders"), pane: $("paneOrders") },
  { btn: $("tabBtnCatalog"), pane: $("paneCatalog") },
  { btn: $("tabBtnSettings"), pane: $("paneSettings") }
];

tabBtns.forEach(({ btn, pane }) => {
  btn.addEventListener("click", () => {
    tabBtns.forEach(t => {
      t.btn.classList.remove("active");
      t.pane.hidden = true;
    });
    btn.classList.add("active");
    pane.hidden = false;
  });
});

// Ambil semua pesanan dari Database MySQL via PHP API
async function fetchAdminOrdersFromDB(){
  try {
    const res = await fetch(`${API_URL.pesanan}?action=admin_all`);
    if(res.status === 403){
      isAdminLoggedIn = false;
      updateAdminUI();
      closeAdminDashboard();
      showToast("Sesi admin berakhir. Silakan login kembali.");
      return;
    }
    if(res.ok){
      const json = await res.json();
      if(json.success && Array.isArray(json.data)){
        ALL_ORDERS = json.data.map(normalizeOrder).filter(Boolean);
        saveAllOrdersLocal();
      }
    }
  } catch(e){}
}

// Filter status, slot, dan pencarian pesanan
document.querySelectorAll(".admin-filter-btn").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".admin-filter-btn").forEach(btn => btn.classList.remove("active"));
    b.classList.add("active");
    currentOrderFilter = b.dataset.filter;
    renderAdminOrders();
  });
});

if($("adminOrderSearch")){
  $("adminOrderSearch").addEventListener("input", () => renderAdminOrders());
}
if($("adminSlotFilter")){
  $("adminSlotFilter").addEventListener("change", () => renderAdminOrders());
}

function renderAdminSummary(){
  const paidStatuses = new Set(["terverifikasi", "dimasak", "siap", "selesai"]);
  const kitchenStatuses = new Set(["terverifikasi", "dimasak"]);

  let confirmedOmzet = 0;
  let confirmedOrders = 0;
  let pendingOmzet = 0;
  let pendingOrders = 0;
  const kitchenMap = {};

  ALL_ORDERS.forEach(o => {
    if(paidStatuses.has(o.status)){
      confirmedOmzet += Number(o.total) || 0;
      confirmedOrders += 1;
    } else if(o.status === "menunggu_bayar"){
      pendingOmzet += Number(o.total) || 0;
      pendingOrders += 1;
    }

    if(kitchenStatuses.has(o.status)){
      (o.items || []).forEach(it => {
        const name = it.name || "Menu";
        kitchenMap[name] = (kitchenMap[name] || 0) + (Number(it.qty) || 0);
      });
    }
  });

  if($("adminOmzetConfirmed")){
    $("adminOmzetConfirmed").textContent = rp(confirmedOmzet);
  }
  if($("adminOmzetSub")){
    const pendingNote = pendingOrders > 0
      ? ` &bull; ${pendingOrders} menunggu bayar (${rp(pendingOmzet)})`
      : "";
    $("adminOmzetSub").innerHTML = `${confirmedOrders} pesanan terverifikasi/aktif${pendingNote}`;
  }

  const kitchenBox = $("adminKitchenSummary");
  if(kitchenBox){
    const entries = Object.entries(kitchenMap).sort((a, b) => b[1] - a[1]);
    kitchenBox.innerHTML = entries.length
      ? entries.map(([name, qty]) => `<span class="kitchen-chip">${escapeHtml(name)}: <b>${qty}x</b></span>`).join("")
      : `<span class="admin-summary-sub">Belum ada pesanan aktif untuk dimasak.</span>`;
  }
}

function matchesSlotFilter(jadwal, slotFilter){
  if(!slotFilter || slotFilter === "all") return true;
  const text = String(jadwal || "").toLowerCase();
  if(slotFilter === "fleksibel"){
    return !text.includes("pagi") && !text.includes("siang") && !text.includes("sore");
  }
  return text.includes(slotFilter.toLowerCase());
}

function renderAdminOrders(){
  renderAdminSummary();

  const container = $("adminOrdersContainer");
  const countAll = ALL_ORDERS.length;
  const countWait = ALL_ORDERS.filter(o => o.status === "menunggu_bayar").length;
  const countVerif = ALL_ORDERS.filter(o => o.status === "terverifikasi").length;
  const countCook = ALL_ORDERS.filter(o => o.status === "dimasak").length;
  const countReady = ALL_ORDERS.filter(o => o.status === "siap").length;
  const countDone = ALL_ORDERS.filter(o => o.status === "selesai").length;
  const countCancel = ALL_ORDERS.filter(o => o.status === "batal").length;

  $("countAll").textContent = countAll;
  $("countWait").textContent = countWait;
  $("countVerif").textContent = countVerif;
  $("countCook").textContent = countCook;
  $("countReady").textContent = countReady;
  $("countDone").textContent = countDone;
  if($("countCancel")) $("countCancel").textContent = countCancel;
  $("orderCountPill").textContent = countAll;

  const searchQuery = ($("adminOrderSearch")?.value || "").trim().toLowerCase();
  const slotFilter = $("adminSlotFilter")?.value || "all";

  let filtered = ALL_ORDERS;
  if(currentOrderFilter !== "all"){
    filtered = filtered.filter(o => o.status === currentOrderFilter);
  }
  if(slotFilter !== "all"){
    filtered = filtered.filter(o => matchesSlotFilter(o.jadwal, slotFilter));
  }
  if(searchQuery){
    filtered = filtered.filter(o => {
      const id = String(o.id || "").toLowerCase();
      const nama = String(o.nama || "").toLowerCase();
      const telp = String(o.telp || "").toLowerCase();
      return id.includes(searchQuery) || nama.includes(searchQuery) || telp.includes(searchQuery);
    });
  }

  if(!filtered.length){
    container.innerHTML = `<p class="empty" style="text-align:center;padding:2rem">Tidak ada pesanan yang cocok dengan filter saat ini.</p>`;
    return;
  }

  container.innerHTML = filtered.map(o => {
    const safeId = escapeHtml(o.id);
    const telHref = encodeURIComponent(String(o.telp || "").replace(/[^0-9+]/g, ""));
    const itemsText = o.items.map(it => `${escapeHtml(it.name)} (${Number(it.qty) || 1}x)`).join(", ");
    let statusBadge = "";
    if(o.status === "selesai") statusBadge = `<span class="receipt-badge done">Selesai</span>`;
    else if(o.status === "siap") statusBadge = `<span class="receipt-badge ready">Siap Diantar/Ambil</span>`;
    else if(o.status === "dimasak") statusBadge = `<span class="receipt-badge cooking">Sedang Dimasak</span>`;
    else if(o.status === "terverifikasi") statusBadge = `<span class="receipt-badge success">Terverifikasi</span>`;
    else if(o.status === "batal") statusBadge = `<span class="receipt-badge cancel">Dibatalkan</span>`;
    else statusBadge = `<span class="receipt-badge pending">Menunggu Bayar</span>`;

    const senderInfo = (o.bayar !== "tunai" && o.pengirimNama && o.pengirimNama !== "-")
      ? `<div><b>Pengirim:</b> ${escapeHtml(o.pengirimNama)}</div>`
      : "";

    return `
      <div class="admin-order-card">
        <div class="admin-order-header">
          <div>
            <b style="font-family:monospace;font-size:1.05rem;color:var(--accent)">#${safeId}</b>
            <span style="color:var(--muted);font-size:.82rem;margin-left:.4rem">${escapeHtml(o.dateTime)}</span>
          </div>
          <div>${statusBadge}</div>
        </div>

        <div class="admin-order-details">
          <div>
            <div><b>Pemesan:</b> ${escapeHtml(o.nama)} (<a href="tel:${telHref}" style="text-decoration:underline;color:var(--ink)">${escapeHtml(o.telp)}</a>)</div>
            <div><b>Metode:</b> ${escapeHtml(o.cara)} ${o.alamat ? `&bull; <i>${escapeHtml(o.alamat)}</i>` : ""}</div>
            <div><b>Jadwal:</b> ${escapeHtml(o.jadwal)}</div>
          </div>
          <div>
            <div><b>Menu:</b> ${itemsText}</div>
            ${o.ongkir > 0 ? `<div><b>Ongkir:</b> <span class="rp">${rp(o.ongkir)}</span></div>` : ""}
            <div><b>Total Tagihan:</b> <b class="rp" style="color:var(--accent)">${rp(o.total)}</b> (${escapeHtml(o.bayar.toUpperCase())})</div>
            ${senderInfo}
            ${o.cat && o.cat !== "-" ? `<div><b>Catatan:</b> ${escapeHtml(o.cat)}</div>` : ""}
          </div>
        </div>

        <div class="admin-order-actions">
          <div class="admin-action-btn-group">
            ${o.status === "menunggu_bayar" ? `<button type="button" class="btn-action-status success" data-order-id="${safeId}" data-next-status="terverifikasi">✓ Verifikasi Pembayaran</button>` : ""}
            ${o.status === "terverifikasi" ? `<button type="button" class="btn-action-status" data-order-id="${safeId}" data-next-status="dimasak">🍳 Mulai Masak / Dapur</button>` : ""}
            ${o.status === "dimasak" ? `<button type="button" class="btn-action-status ready" data-order-id="${safeId}" data-next-status="siap">🛵 Siap Diambil/Antar</button>` : ""}
            ${o.status === "siap" ? `<button type="button" class="btn-action-status success" data-order-id="${safeId}" data-next-status="selesai">🎉 Selesaikan Pesanan</button>` : ""}
            ${o.status !== "selesai" && o.status !== "batal" ? `<button type="button" class="btn-action-status danger" data-order-id="${safeId}" data-next-status="batal">Batalkan</button>` : ""}
          </div>
          <button type="button" class="btn-action-status" data-view-receipt="${safeId}">Lihat Struk</button>
        </div>
      </div>
    `;
  }).join("");
}

// Update status pesanan ke Database MySQL & Local
async function adminSetStatus(orderId, newStatus){
  try {
    const { res, json } = await apiPost(`${API_URL.pesanan}?action=update_status`, {
      order_id: orderId,
      status: newStatus
    }, { adminProtected: true });
    if(!res.ok || !json.success){
      showToast(json.message || "Status pesanan gagal diperbarui.");
      return;
    }
  } catch(e){
    showToast("Tidak dapat menghubungi server untuk memperbarui status.");
    return;
  }

  const o = ALL_ORDERS.find(it => it.id === orderId);
  if(o){
    o.status = newStatus;
    saveAllOrdersLocal();
    renderAdminOrders();
    showToast(`Status pesanan #${orderId} diubah menjadi: ${formatStatusLabel(newStatus, o.cara)}`);
    if(currentReceiptOrderId === orderId) renderReceipt(o, { skipFetch: true });
  }
}

function adminViewReceipt(orderId){
  const o = ALL_ORDERS.find(it => it.id === orderId);
  if(o){
    renderReceipt(o, { skipFetch: true });
    openOrderModal({ resetOnClose: false });
  }
}

// --- Tab 2: Kelola Katalog Menu ---
function renderAdminCatalogList(){
  const container = $("adminCatalogList");
  const all = getAllCatalog();

  container.innerHTML = all.map(p => {
    const safeId = escapeHtml(p.id);
    const isPaket = p.isPaket || PAKETS.some(x => x.id === p.id);
    return `
      <div class="admin-catalog-card">
        <div class="admin-cat-top">
          <div>
            <b>${escapeHtml(p.name)}</b> <small>(${isPaket ? "Paket" : "Satuan"})</small>
            <div style="font-size:.82rem;color:var(--muted)">Tag: ${escapeHtml(p.tag)} &bull; <b class="rp">${rp(p.price)}</b></div>
          </div>
          <span class="pill" style="font-size:.72rem;background:${p.outOfStock ? "#71717a" : "var(--sun)"};color:${p.outOfStock ? "#fff" : "#2b1715"}">
            ${p.outOfStock ? "Habis" : "Tersedia"}
          </span>
        </div>
        <p style="font-size:.82rem;color:var(--muted);line-height:1.4">${escapeHtml(p.desc)}</p>
        <div class="admin-catalog-actions">
          <button type="button" class="btn-action-status" data-toggle-stock="${safeId}">
            ${p.outOfStock ? "Tandai Tersedia" : "Tandai Habis"}
          </button>
          <button type="button" class="btn-action-status" data-edit-cat="${safeId}">Edit</button>
          <button type="button" class="btn-action-status danger" data-delete-cat="${safeId}">Hapus</button>
        </div>
      </div>
    `;
  }).join("");
}

// Toggle status stok ke Database MySQL
async function toggleStockStatus(id){
  const target = PRODUCTS.find(p => p.id === id) || PAKETS.find(p => p.id === id);
  if(!target) return;

  try {
    const { res, json } = await apiPost(`${API_URL.katalog}?action=toggle_stock`, { id }, { adminProtected: true });
    if(!res.ok || !json.success || !json.data){
      showToast(json.message || "Gagal mengubah status stok di server.");
      return;
    }
    target.outOfStock = Boolean(json.data.outOfStock);
  } catch(e){
    showToast("Tidak dapat menghubungi server untuk mengubah stok.");
    return;
  }

  saveCatalogLocal();
  renderMenu();
  update();
  renderAdminCatalogList();
  showToast(`Status stok "${target.name}" diubah ke: ${target.outOfStock ? "Habis" : "Tersedia"}`);
}

function editCatalogItem(id){
  const prod = PRODUCTS.find(p => p.id === id);
  const paket = PAKETS.find(p => p.id === id);
  const target = prod || paket;
  if(!target) return;

  $("editProdId").value = target.id;
  $("prodName").value = target.name;
  $("prodTag").value = target.tag;
  $("prodPrice").value = target.price;
  $("prodType").value = (paket || target.isPaket) ? "paket" : "satuan";
  $("prodDesc").value = target.desc;
  $("prodColor").value = sanitizeTile(target.tile);
  $("prodBonus").value = target.bonus || "";

  $("catEditorTitle").textContent = `Edit Menu: ${target.name}`;
  $("btnCancelEditProd").style.display = "inline-flex";
  $("catalogForm").scrollIntoView({ behavior: "smooth" });
}

$("btnCancelEditProd").addEventListener("click", () => {
  resetCatalogForm();
});

function resetCatalogForm(){
  $("catalogForm").reset();
  $("editProdId").value = "";
  $("catEditorTitle").textContent = "Tambah Menu Baru";
  $("btnCancelEditProd").style.display = "none";
}

// Simpan produk ke Database MySQL via PHP API
$("catalogForm").addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("editProdId").value.trim();
  const name = $("prodName").value.trim();
  const tag = $("prodTag").value.trim();
  const price = parseInt($("prodPrice").value, 10) || 0;
  const type = $("prodType").value;
  const desc = $("prodDesc").value.trim();
  const tile = sanitizeTile($("prodColor").value);
  const bonus = $("prodBonus").value.trim();

  const payload = { id, name, tag, price, type, desc, tile, bonus };
  let savedItem;
  try {
    const { res, json } = await apiPost(`${API_URL.katalog}?action=save`, payload, { adminProtected: true });
    if(!res.ok || !json.success || !json.data){
      showToast(json.message || "Gagal menyimpan menu ke database.");
      return;
    }
    savedItem = json.data;
  } catch(err){
    showToast("Tidak dapat menghubungi server untuk menyimpan menu.");
    return;
  }

  PRODUCTS = PRODUCTS.filter(p => p.id !== savedItem.id);
  PAKETS = PAKETS.filter(p => p.id !== savedItem.id);
  if(savedItem.isPaket){
    PAKETS.push(savedItem);
  } else {
    PRODUCTS.push(savedItem);
  }

  saveCatalogLocal();
  renderMenu();
  update();
  renderAdminCatalogList();
  resetCatalogForm();
  showToast(id ? `Menu "${savedItem.name}" berhasil diperbarui!` : `Menu baru "${savedItem.name}" berhasil ditambahkan!`);
});

// Hapus menu dari Database MySQL
async function deleteCatalogItem(id){
  if(!confirm("Yakin ingin menghapus menu ini dari database?")) return;

  try {
    const { res, json } = await apiPost(`${API_URL.katalog}?action=delete`, { id }, { adminProtected: true });
    if(!res.ok || !json.success){
      showToast(json.message || "Gagal menghapus menu dari database.");
      return;
    }
  } catch(e){
    showToast("Tidak dapat menghubungi server untuk menghapus menu.");
    return;
  }

  PRODUCTS = PRODUCTS.filter(p => p.id !== id);
  PAKETS = PAKETS.filter(p => p.id !== id);
  delete cart[id];
  saveCart();
  saveCatalogLocal();
  renderMenu();
  update();
  renderAdminCatalogList();
  showToast("Menu berhasil dihapus dari database.");
}

// --- Tab 3: Pengaturan PO & Toko ---
function loadStoreSettingsIntoForm(){
  $("cfgPoOpen").checked = !!CONFIG.poOpen;
  $("cfgPoOpenLabel").textContent = CONFIG.poOpen ? "Buka (Pelanggan bisa memesan)" : "Tutup (Pemesanan dinonaktifkan)";
  $("cfgPoClose").value = CONFIG.poClose || "";
  $("cfgPickup").value = CONFIG.pickup || "";
  $("cfgPoOpenSchedule").value = CONFIG.poOpenSchedule || "";
  $("cfgPoOpenDate").value = CONFIG.poOpenDate || "";
  $("cfgPoCloseDate").value = CONFIG.poCloseDate || "";
  $("cfgPickupDate").value = CONFIG.pickupDate || "";
  $("cfgPhone").value = CONFIG.contactPhone || "";
  $("cfgInstagram").value = CONFIG.instagram || "";
  if($("cfgOutletAddress")) $("cfgOutletAddress").value = CONFIG.outletAddress || "";
  $("cfgCurrentPass").value = "";
  $("cfgNewPass").value = "";
  $("cfgNewPassConfirm").value = "";
}

$("cfgPoOpen").addEventListener("change", e => {
  $("cfgPoOpenLabel").textContent = e.target.checked ? "Buka (Pelanggan bisa memesan)" : "Tutup (Pemesanan dinonaktifkan)";
});

// Simpan Pengaturan Toko ke Database MySQL
$("storeSettingsForm").addEventListener("submit", async e => {
  e.preventDefault();
  const nextConfig = {
    poOpen: $("cfgPoOpen").checked,
    poClose: $("cfgPoClose").value.trim(),
    pickup: $("cfgPickup").value.trim(),
    poOpenSchedule: $("cfgPoOpenSchedule").value.trim(),
    poOpenDate: $("cfgPoOpenDate").value,
    poCloseDate: $("cfgPoCloseDate").value,
    pickupDate: $("cfgPickupDate").value,
    contactPhone: $("cfgPhone").value.trim(),
    instagram: $("cfgInstagram").value.trim().replace(/^@/, ""),
    outletAddress: $("cfgOutletAddress") ? $("cfgOutletAddress").value.trim() : (CONFIG.outletAddress || "")
  };

  try {
    const { res, json } = await apiPost(API_URL.pengaturan, nextConfig, { adminProtected: true });
    if(!res.ok || !json.success){
      showToast(json.message || "Gagal menyimpan pengaturan toko.");
      return;
    }
    if(json.data){
      CONFIG = { ...CONFIG, ...json.data };
    } else {
      CONFIG = { ...CONFIG, ...nextConfig };
    }
  } catch(err){
    showToast("Tidak dapat menghubungi server untuk menyimpan pengaturan.");
    return;
  }

  saveConfig();
  applyConfigToUI();
  update();

  const currentPass = $("cfgCurrentPass").value;
  const newPass = $("cfgNewPass").value;
  const confirmPass = $("cfgNewPassConfirm").value;
  let passwordMessage = "";

  if(newPass || confirmPass){
    if(!currentPass){
      showToast("Pengaturan disimpan, tetapi password saat ini wajib diisi untuk mengganti password.");
      return;
    }
    if(newPass !== confirmPass){
      showToast("Pengaturan disimpan, tetapi konfirmasi password baru tidak cocok.");
      return;
    }
    try {
      const { res, json } = await apiPost(`${API_URL.auth}?action=change_password`, {
        current_password: currentPass,
        new_password: newPass,
        confirm_password: confirmPass
      }, { adminProtected: true });
      if(!res.ok || !json.success){
        passwordMessage = json.message || "Gagal mengganti password admin.";
      } else {
        $("cfgCurrentPass").value = "";
        $("cfgNewPass").value = "";
        $("cfgNewPassConfirm").value = "";
        passwordMessage = "Pengaturan toko & password admin berhasil diperbarui.";
      }
    } catch(err){
      passwordMessage = "Pengaturan disimpan, tetapi gagal menghubungi server untuk mengganti password.";
    }
  }

  showToast(passwordMessage || "Pengaturan toko berhasil disimpan ke database!");
});

// ====== 10. EVENT DELEGATION TERPUSAT ======
document.addEventListener("click", e => {
  const btn = e.target.closest("button");
  if(btn){
    if(btn.dataset.add) return changeQty(btn.dataset.add, 1);
    if(btn.dataset.inc) return changeQty(btn.dataset.inc, 1);
    if(btn.dataset.dec) return changeQty(btn.dataset.dec, -1);
    if(btn.dataset.copy !== undefined) return copyTextValue(btn.dataset.copy, btn);
    if(btn.dataset.orderId && btn.dataset.nextStatus) return adminSetStatus(btn.dataset.orderId, btn.dataset.nextStatus);
    if(btn.dataset.viewReceipt) return adminViewReceipt(btn.dataset.viewReceipt);
    if(btn.dataset.toggleStock) return toggleStockStatus(btn.dataset.toggleStock);
    if(btn.dataset.editCat) return editCatalogItem(btn.dataset.editCat);
    if(btn.dataset.deleteCat) return deleteCatalogItem(btn.dataset.deleteCat);
  }

  const historyCard = e.target.closest("[data-history-idx]");
  if(historyCard){
    const idx = parseInt(historyCard.dataset.historyIdx, 10);
    if(!Number.isNaN(idx)) viewHistoryItem(idx);
  }
});

document.addEventListener("keydown", e => {
  if(e.key === "Escape"){
    if(!$("orderModal").hidden) return closeOrderModal();
    if(!$("historyModal").hidden){
      $("historyModal").hidden = true;
      return syncBodyScrollLock();
    }
    if(!$("adminLoginModal").hidden) return closeAdminLoginModal();
    if(!$("adminDashboardModal").hidden) return closeAdminDashboard();
    return;
  }
  if(e.key !== "Enter" && e.key !== " ") return;
  const historyCard = e.target.closest("[data-history-idx]");
  if(historyCard){
    e.preventDefault();
    const idx = parseInt(historyCard.dataset.historyIdx, 10);
    if(!Number.isNaN(idx)) viewHistoryItem(idx);
  }
});

// ====== 11. TOAST NOTIFICATION ======
function showToast(msg){
  const old = document.querySelector(".toast-notice");
  if(old) old.remove();

  const t = document.createElement("div");
  t.className = "toast-notice";
  t.textContent = msg;
  document.body.appendChild(t);

  setTimeout(() => {
    t.style.opacity = "0";
    t.style.transition = "opacity .3s ease";
    setTimeout(() => t.remove(), 300);
  }, 2600);
}

// Inisialisasi awal
new IntersectionObserver(es => {
  inOrder = es[0].isIntersecting;
  $("float").hidden = inOrder || !Object.keys(cart).length;
},{ threshold: .12 }).observe($("pesan"));

applyConfigToUI();

renderMenu();
update();
updateAdminUI();

// Sinkronisasi data awal dari database MySQL (jika dijalankan di XAMPP / web server)
syncCatalogFromDB();
syncSettingsFromDB();
checkAdminSessionFromDB(false);
