// Mükellef Kasası — İadem Nerede sayfası
// Bu sayfa eklentinin kendi sayfasıdır; IVD'ye doğrudan istek atmaz ve oturum anahtarını (token) hiç görmez.
// Her sorgu IVD sekmesine yüklenmiş ivd.js'e mesajla iletilir. Hepsi yalnızca okumadır.
// Hesaplar iade-kural.js'te; vergi daireleri vergi-daireleri.js'te; Excel xlsxwrite.js'te.
//
// Vergi dairesi sırası: kasadaki kayıt (ihtisas VD doluysa o, yoksa normal VD) → IVD sicilindeki bağlı
// vergi dairesi → kullanıcının seçtiği. Kasa kilitliyse kilit açtırılmaz; sicil kullanılır.

const $ = (id) => document.getElementById(id);
let ivdSekme = Number(new URLSearchParams(location.search).get("sekme"));
const ISTEK_ARASI_MS = 250; // istekler sırayla, kısa aralıklarla (elle tıklamaktan yoğun değil)

const IKON = {
  asagi: '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tik: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>',
  saat: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  liste: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.3" fill="currentColor"/><circle cx="4.5" cy="12" r="1.3" fill="currentColor"/><circle cx="4.5" cy="18" r="1.3" fill="currentColor"/></svg>',
  para: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  belge: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 3v5h5M9 13h6M9 17h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  indir: '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  kaydet: '<svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 4v5h7V4M8 20v-6h8v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  goz: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  bilgi: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.2" fill="currentColor"/></svg>',
  uyari: '<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17" r="1.2" fill="currentColor"/></svg>'
};
const AY_ADLARI = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

// ---------- Durum (yalnızca bellekte) ----------
let vkn = "", unvan = "";
let baglanti = "bekliyor";
let sorguVergiDairesi = "";     // son sorgunun VD'si (dilekçe/PDF istekleri bununla)
let donemler = [];              // [{ donem, dosyalar, tutarlar, ozet, durum }]
const dosyaBilgi = new Map();   // takipNo → { bilgi, durum: "bekliyor"|"tamam"|"hata" }
const dilekceler = new Map();   // iadeDosyaNo → Promise<dilekce>
const acik = new Set();
let suzgec = "hepsi";
let nesil = 0, sorguda = false, durdur = false;
let ilerleme = { yapilan: 0, toplam: 0 };
let kasa = { durum: "bilinmiyor" }; // "yok" | "kilitli" | "kayitYok" | "var"
let sicil = null;               // IVD'deki bağlı daireler
let vdKaynak = "";              // "kasa" | "kasa-ihtisas" | "sicil" | "elle"
let sicilAcik = false;          // bağlı dairelerin hepsi gösterilsin mi
const SICIL_GORUNEN = 5;
let bugun = bugunAnahtar();

// ---------- Yardımcılar ----------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function ikonlu(tag, cls, ikon, text) { const e = el(tag, cls); e.innerHTML = ikon; if (text != null) e.append(text); return e; }
function toast(text) {
  const t = $("toast");
  t.textContent = text; t.classList.remove("hidden");
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add("hidden"), 2600);
}
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
function base64Coz(s) {
  const ikili = atob(s);
  const u8 = new Uint8Array(ikili.length);
  for (let i = 0; i < ikili.length; i++) u8[i] = ikili.charCodeAt(i);
  return u8;
}
function blobIndir(blob, ad) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u; a.download = ad;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
const vdAdi = (kod) => VergiDaireleri.bul(kod)?.ad || kod;

// ---------- Bağlantı (beyanname sayfasıyla aynı düzen) ----------
function seritGoster(tur) {
  baglanti = tur;
  const s = $("serit");
  if (tur === "oturum") {
    s.className = "strip err2";
    $("seritBaslik").textContent = "IVD oturumu sona ermiş.";
    $("seritMetin").textContent = "Süre dolmuş ya da başka yerden yeni bir IVD oturumu açılmış. Dijital Vergi Dairesi'nde İnternet Vergi Dairesi kartına yeniden tıklayın; yeni oturum açılınca bu sayfa kendiliğinden bağlanır.";
  } else {
    s.className = "strip";
    $("seritBaslik").textContent = "IVD sekmesiyle bağlantı koptu.";
    $("seritMetin").textContent = "Sekme kapanmış ya da yenilenmiş. İnternet Vergi Dairesi'ni yeniden açın; bu sayfa kendiliğinden bağlanır.";
  }
  $("oturumNokta").className = "dot off";
}
async function gonder(msg) {
  if (!Number.isInteger(ivdSekme)) return null;
  try { return (await chrome.tabs.sendMessage(ivdSekme, msg)) || null; } catch { return null; }
}
async function ivdSekmesiniBul() {
  const sekmeler = (await chrome.tabs.query({ url: "https://intvrg.gib.gov.tr/intvrg_side/*" }))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  for (const t of sekmeler) {
    try { await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["ivd.js"] }); } catch { continue; }
    let d = null;
    try { d = await chrome.tabs.sendMessage(t.id, { tip: "durum" }); } catch { /* yanıt yok */ }
    if (d?.ok && d.oturum) {
      ivdSekme = t.id;
      history.replaceState(null, "", `?sekme=${ivdSekme}`);
      return true;
    }
  }
  return false;
}
async function ivd(msg) {
  let c = await gonder(msg);
  if ((!c || (!c.ok && c.hata === "oturum")) && await baglan({ sessiz: true })) c = await gonder(msg);
  if (!c) { seritGoster("kopuk"); return { ok: false, hata: "kopuk" }; }
  if (!c.ok && c.hata === "oturum") seritGoster("oturum");
  return c;
}
chrome.tabs.onRemoved.addListener((id) => { if (id === ivdSekme) seritGoster("kopuk"); });

// İstekler sırayla ve aralıklı
let kuyruk = Promise.resolve();
function sirayla(is) {
  const p = kuyruk.then(is);
  kuyruk = p.catch(() => {}).then(() => bekle(ISTEK_ARASI_MS));
  return p;
}

// ---------- Vergi dairesi ----------
const vdSec = vdSecici($("vd"), { ihtisasOnce: true, degisince: (kod) => { if (kod && vdKaynak !== "yukleniyor") { vdKaynak = "elle"; vdNotu(); } } });

// ---------- Vergi türü (IVD'nin listesi; aranabilir) ----------
let vergiTurListesi = [{ kod: "0015", ad: "GERÇEK USULDE KATMA DEĞER VERGİSİ" }];
const vtKayit = (t) => (t ? { kod: t.kod, ad: t.ad, alt: "" } : null);
const vtSec = secici($("vergiKodu"), {
  ara: (q) => {
    const s = seciciSade(q), k = q.trim();
    return vergiTurListesi.map((t) => ({ t, p: t.kod.startsWith(k) ? 0 : seciciSade(t.ad).startsWith(s) ? 1 : seciciSade(t.ad).includes(s) ? 2 : 9 }))
      .filter((x) => x.p < 9).sort((a, b) => a.p - b.p || a.t.kod.localeCompare(b.t.kod)).slice(0, 10).map((x) => vtKayit(x.t));
  },
  bul: (kod) => vtKayit(vergiTurListesi.find((t) => t.kod === kod)),
  coz: (yazi) => {
    const k = yazi.trim().match(/^\d{4}/)?.[0];
    if (k) return vtKayit(vergiTurListesi.find((t) => t.kod === k));
    const s = seciciSade(yazi), ayni = vergiTurListesi.filter((t) => seciciSade(t.ad) === s);
    return ayni.length === 1 ? vtKayit(ayni[0]) : null;
  },
  degisince: (kod) => { if (kod && !vtProgram) chrome.storage.local.set({ iadeSonVergiKodu: kod }); } // yalnızca kod saklanır
});
let vtProgram = false; // sayfanın kendi ayarlaması "son seçilen" olarak saklanmasın
function vtAyarla(kod) { vtProgram = true; vtSec.ayarla(kod); vtProgram = false; }
vtAyarla("0015");

// Kasadan bu VKN'nin kaydı. Kilidi açmaz, oturum süresini uzatmaz; yalnızca açık kasayı okur.
async function kasaOku() {
  if (!vkn) return { durum: "bilinmiyor" };
  if (!(await getVault())) return { durum: "yok" };
  const s = (await chrome.storage.session.get("sessionKey")).sessionKey;
  if (!s || Date.now() - s.lastActive >= AUTO_LOCK_MS) return { durum: "kilitli" };
  try {
    const key = await importKey(s.raw);
    const liste = await loadEntries(key);
    const ayni = liste.filter((e) => e.vkn === vkn);
    const e = ayni.find((x) => sorguVd(x)) || ayni[0];
    return e ? { durum: "var", key, entry: e } : { durum: "kayitYok", key };
  } catch { return { durum: "kilitli" }; }
}

async function vdBelirle() {
  vdKaynak = "yukleniyor";
  kasa = await kasaOku();
  if (kasa.durum === "var" && sorguVd(kasa.entry)) {
    vdSec.ayarla(sorguVd(kasa.entry));
    vdKaynak = kasa.entry.ihtisasVd ? "kasa-ihtisas" : "kasa";
  } else {
    const c = await ivd({ tip: "bagliVd", vkn });
    sicil = c.ok ? c.daireler : null;
    const ana = sicilSirala(sicil || [])[0];
    if (ana) { vdSec.ayarla(ana.vd); vdKaynak = "sicil"; } else vdKaynak = "elle";
  }
  vdNotu();
}

function vdNotu() {
  const n = $("vdNot");
  n.replaceChildren();
  const kod = vdSec.kod();
  const etiket = { kasa: ["Kasadan", ""], "kasa-ihtisas": ["İhtisas VD · kasadan", ""], sicil: ["IVD sicilinden", "ivd"], elle: ["Elle seçildi", "elle"] }[vdKaynak];
  if (kod && etiket) n.append(el("span", `kay ${etiket[1]}`, etiket[0]));
  if (vdKaynak === "kasa-ihtisas" && kasa.entry?.vd) n.append(`Kasadaki normal VD: ${vdAdi(kasa.entry.vd)} · ihtisas VD dolu olduğu için sorgu ihtisas VD ile yapılır.`);
  if (vdKaynak === "sicil" || (sicil?.length > 1 && vdKaynak === "elle")) {
    // Kaynak cümlesi yalnızca daire gerçekten sicilden geldiyse
    if (vdKaynak === "sicil") {
      if (kasa.durum === "kilitli") n.append("Kasa kilitli olduğu için vergi dairesi IVD'deki sicil kaydından alındı.");
      else if (kasa.durum === "var" && !sorguVd(kasa.entry)) n.append("Kasadaki kayıtta vergi dairesi yok; IVD sicil kaydından alındı.");
      else if (kasa.durum === "kayitYok") n.append("Bu mükellef kasada yok; vergi dairesi IVD sicil kaydından alındı.");
    }
    if (sicil?.length > 1) {
      // Sicilde geçmiş daireler ve şubeler de geliyor: merkez, ihtisas/kurumlar, faal olanlar önce; ilk 5 görünür
      const sirali = sicilSirala(sicil);
      const gorunen = sicilAcik ? sirali : sirali.filter((d, i) => i < SICIL_GORUNEN || d.vd === kod);
      const s = el("div", "satir");
      s.append(el("span", null, `Bağlı daireler (${sicil.length}):`));
      const kap = el("span", "sicil");
      for (const d of gorunen) {
        const b = el("button", d.vd === kod ? "on" : "", sicilEtiket(d));
        b.type = "button"; b.title = d.vd;
        b.addEventListener("click", () => { vdSec.ayarla(d.vd); vdKaynak = "sicil"; vdNotu(); });
        kap.append(b);
      }
      if (sirali.length > gorunen.length || sicilAcik) {
        const d = el("button", "daha", sicilAcik ? "Daha az göster" : `+${sirali.length - gorunen.length} daha`);
        d.type = "button";
        d.addEventListener("click", () => { sicilAcik = !sicilAcik; vdNotu(); });
        kap.append(d);
      }
      s.append(kap);
      n.append(s);
    }
  }
  if (!kod && vdKaynak !== "yukleniyor") n.append("Vergi dairesi bulunamadı; listeden seçin. İhtisas vergi dairesine bağlıysanız onu seçin.");
  // Kasaya kaydet: kasa açık, kayıt var ve seçilen VD kasadakinden farklı
  if (kod && kasa.key && kasa.entry && sorguVd(kasa.entry) !== kod) {
    const ihtisas = VergiDaireleri.bul(kod)?.tur !== "normal";
    const b = ikonlu("button", "kaydet", IKON.kaydet, "Kasaya kaydet");
    b.append(el("small", null, ihtisas ? "· ihtisas VD olarak" : "· vergi dairesi olarak"));
    b.type = "button";
    b.addEventListener("click", () => kasayaKaydet(kod, ihtisas, b));
    n.append(b);
  }
}

// Sicil kaydındaki işyeri türü (gerçek IVD yanıtlarından): 4 = ihtisas vergi dairesi, 1 = merkez, 3 = şube.
// faalKodu 2: artık faal olmayan (eski) kayıt — ör. ihtisas dairesi değişmiş mükellefte eski daire 2 gelir.
// İade dosyaları ihtisas dairesinde (yoksa merkezde) izlenir; eski dairede de eski dosyalar kalır.
const sicilIhtisas = (d) => d.isyeriTuru === "4";
const sicilMerkez = (d) => d.isyeriTuru === "1";
const sicilEski = (d) => d.faal === "2";
function sicilEtiket(d) {
  const tur = sicilIhtisas(d) ? "ihtisas" : sicilMerkez(d) ? "merkez" : "";
  const ek = [tur, sicilEski(d) ? "eski" : ""].filter(Boolean).join(" · ");
  return `${vdAdi(d.vd)}${ek ? ` (${ek})` : ""}`;
}
// Sıra: ihtisas → merkez → adı ihtisas/kurumlar olan → şubeler; her grupta faal olan önce; eşitse sicildeki sıra
function sicilSirala(liste) {
  const puan = (d) => {
    const ad = VergiDaireleri.bul(d.vd)?.tur;
    const grup = sicilIhtisas(d) ? 0 : sicilMerkez(d) ? 1 : ad && ad !== "normal" ? 2 : 3;
    return grup * 2 + (sicilEski(d) ? 1 : 0);
  };
  return liste.map((d, i) => ({ d, i, p: puan(d) })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.d);
}

async function kasayaKaydet(kod, ihtisas, btn) {
  btn.disabled = true;
  try {
    const liste = await loadEntries(kasa.key);
    const i = liste.findIndex((e) => e.id === kasa.entry.id);
    if (i < 0) throw new Error("kayıt");
    liste[i] = { ...liste[i], [ihtisas ? "ihtisasVd" : "vd"]: kod };
    await saveEntries(kasa.key, liste);
    kasa.entry = liste[i];
    vdKaynak = ihtisas ? "kasa-ihtisas" : "kasa";
    toast("Vergi dairesi kasaya kaydedildi");
  } catch { toast("Kasaya kaydedilemedi; kasa kilitlenmiş olabilir"); }
  vdNotu();
}

// ---------- Sorgu formu ----------
function aralikKutulari() {
  const simdi = new Date();
  for (const id of ["basAy", "bitAy"]) $(id).replaceChildren(...AY_ADLARI.map((a, i) => new Option(a, i + 1)));
  for (const id of ["basYil", "bitYil"]) {
    const y = [];
    for (let x = simdi.getFullYear(); x >= 2010; x--) y.push(new Option(x, x));
    $(id).replaceChildren(...y);
  }
  $("basAy").value = 1; $("basYil").value = simdi.getFullYear() - 1;
  $("bitAy").value = simdi.getMonth() + 1; $("bitYil").value = simdi.getFullYear();
}
function donemModu(aralik) {
  $("donemTum").classList.toggle("on", !aralik); $("donemTum").setAttribute("aria-checked", String(!aralik));
  $("donemAralik").classList.toggle("on", aralik); $("donemAralik").setAttribute("aria-checked", String(aralik));
  $("aralikAlan").classList.toggle("hidden", !aralik);
}
function hizli(tur) {
  const s = new Date(), y = s.getFullYear(), a = s.getMonth() + 1;
  const ayarla = (by, ba, sy, sa) => { $("basYil").value = by; $("basAy").value = ba; $("bitYil").value = sy; $("bitAy").value = sa; };
  if (tur === "buYil") ayarla(y, 1, y, a);
  if (tur === "gecenYil") ayarla(y - 1, 1, y - 1, 12);
  if (tur === "son3") { const b = new Date(y, a - 3, 1); ayarla(b.getFullYear(), b.getMonth() + 1, y, a); }
  if (tur === "son2Yil") ayarla(y - 1, 1, y, a);
}
document.querySelectorAll("[data-hizli]").forEach((b) => b.addEventListener("click", () => hizli(b.dataset.hizli)));
$("donemTum").addEventListener("click", () => donemModu(false));
$("donemAralik").addEventListener("click", () => donemModu(true));

async function vergiTurleri() {
  const c = await ivd({ tip: "iadeVergiTurleri" });
  if (!c.ok || !c.turler.length) return;
  // "0015-GERÇEK USULDE KATMA DEĞER VERGİSİ" → ad kodsuz
  vergiTurListesi = c.turler.map((t) => ({ kod: t.kod, ad: t.ad.replace(/^\d{4}\s*-\s*/, "").trim() || t.kod }));
  const { iadeSonVergiKodu: son } = await chrome.storage.local.get("iadeSonVergiKodu");
  const var_ = (k) => vergiTurListesi.some((t) => t.kod === k);
  if (document.activeElement !== $("vergiKodu")) vtAyarla(var_(son) ? son : var_("0015") ? "0015" : vergiTurListesi[0].kod);
}

$("sorguForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  $("hata").textContent = "";
  if (sorguda) return;
  if (!$("vknAlan").classList.contains("hidden")) {
    const v = $("vkn").value.replace(/\s+/g, "");
    if (!/^\d{10,11}$/.test(v)) return ($("hata").textContent = "Geçerli bir VKN (10 hane) ya da TCKN (11 hane) yazın.");
    if (v !== vkn) {
      vkn = v; unvan = "";
      const k = await ivd({ tip: "kimlik", vkn: v });
      if (k.ok) { vkn = k.vkn; unvan = k.unvan; }
      oturumCipi();
      await vdBelirle();
    }
  }
  if (!vkn) return ($("hata").textContent = "VKN/TCKN bulunamadı.");
  const vd = vdSec.kod();
  if (!vd) return ($("hata").textContent = "Vergi dairesini seçin. GİB sorgusu vergi dairesi olmadan yapılamıyor.");
  const vergiKodu = vtSec.kod();
  if (!vergiKodu) return ($("hata").textContent = "Vergi türünü listeden seçin.");
  let aralik = null;
  if ($("donemAralik").classList.contains("on")) {
    aralik = { basAy: +$("basAy").value, basYil: +$("basYil").value, bitAy: +$("bitAy").value, bitYil: +$("bitYil").value };
    if (aralik.basYil * 12 + aralik.basAy > aralik.bitYil * 12 + aralik.bitAy) return ($("hata").textContent = "Başlangıç dönemi bitişten sonra olamaz.");
  }
  await sorgula(vd, vergiKodu, aralik);
});

function hataMetni(c) {
  if (c.hata === "sunucu") return `IVD beklenmeyen bir yanıt verdi. ${c.mesaj || ""}`;
  if (c.hata === "ag") return `IVD'ye ulaşılamadı: ${c.mesaj || ""}`;
  if (c.hata === "istek") return "İstek bilgileri hatalı (VKN, vergi dairesi ya da vergi kodu).";
  return "";
}

// ---------- Sorgu ----------
async function sorgula(vd, vergiKodu, aralik) {
  const benim = ++nesil;
  sorguda = true; durdur = false;
  bugun = bugunAnahtar();
  sorguVergiDairesi = vd;
  donemler = []; dosyaBilgi.clear(); dilekceler.clear(); acik.clear(); suzgec = "hepsi";
  $("bilgiler").replaceChildren(); $("bos").classList.add("hidden");
  $("sorgulaBtn").disabled = true; $("excelBtn").disabled = true;
  ilerleme = { yapilan: 0, toplam: 1 };
  ilerlemeCiz();
  try {
    const c = await sirayla(() => ivd({ tip: "iadeDonemleri", vkn, vd, vergiKodu, aralik, unvan }));
    ilerleme.yapilan++;
    if (benim !== nesil) return;
    if (!c.ok) { $("hata").textContent = hataMetni(c); $("sonuc").classList.add("hidden"); return; }
    if (!c.donemler.length) {
      $("sonuc").classList.add("hidden");
      const b = $("bos");
      b.replaceChildren(el("b", null, `${vdAdi(vd)} için iade dönemi bulunamadı.`), el("br"),
        "İade başka bir vergi dairesinde (ör. ihtisas vergi dairesinde) takip ediliyor olabilir. Vergi dairesini kontrol edin.");
      // Sicilde ihtisas / kurumlar / büyük mükellefler dairesi varsa tek tıkla onunla sorgula
      const oneri = sicilSirala((sicil || []).filter((d) => d.vd !== vd &&
        (sicilIhtisas(d) || sicilMerkez(d) || (VergiDaireleri.bul(d.vd) && VergiDaireleri.bul(d.vd).tur !== "normal"))));
      if (oneri.length) {
        const kap = el("div", "bos-btn");
        for (const d of oneri.slice(0, 4)) {
          const btn = el("button", "btn ghost sm", `${sicilEtiket(d)} ile sorgula`);
          btn.type = "button";
          btn.addEventListener("click", () => { vdSec.ayarla(d.vd); vdKaynak = "sicil"; vdNotu(); $("sorguForm").requestSubmit(); });
          kap.append(btn);
        }
        b.append(kap);
      }
      b.classList.remove("hidden");
      return;
    }
    donemler = donemSirala(c.donemler).map((donem) => ({ donem, dosyalar: [], tutarlar: [], ozet: null, durum: "bekliyor" }));
    ilerleme.toplam = 1 + donemler.length * 2;
    $("sonuc").classList.remove("hidden");
    $("kaynak").textContent = `Kaynak: İnternet Vergi Dairesi · ${new Date().toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}`;
    ciz();

    // 1) Her dönemin takip dosyaları ve tutarları
    for (const p of donemler) {
      if (durdur || benim !== nesil) break;
      const d = await sirayla(() => ivd({ tip: "iadeDosyalari", vkn, vd, vergiKodu, donem: p.donem }));
      ilerleme.yapilan++;
      const t = await sirayla(() => ivd({ tip: "iadeTutarlari", vkn, vd, vergiKodu, donem: p.donem }));
      ilerleme.yapilan++;
      if (benim !== nesil) return;
      if (!d.ok && (d.hata === "oturum" || d.hata === "kopuk")) break;
      p.dosyalar = d.ok ? d.dosyalar : [];
      p.tutarlar = t.ok ? t.tutarlar : [];
      p.durum = d.ok ? "tamam" : "hata";
      p.ozet = donemOzeti(p.tutarlar);
      const esle = tutarEsle(p.dosyalar, p.tutarlar);
      for (const x of p.dosyalar) { x.tutar = esle.get(x.takipNo) || null; dosyaBilgi.set(x.takipNo, { bilgi: null, durum: "bekliyor" }); }
      ilerleme.toplam += p.dosyalar.length;
      ciz();
    }
    vdKontrol(vd);

    // 2) Her dosyanın aşama bilgisi (yeniden eskiye)
    for (const p of donemler) {
      for (const x of [...p.dosyalar].sort((a, b) => b.dilekceTarihi.localeCompare(a.dilekceTarihi))) {
        if (durdur || benim !== nesil) break;
        const b = await sirayla(() => ivd({ tip: "iadeBilgi", vkn, vd, takipNo: x.takipNo }));
        ilerleme.yapilan++;
        if (benim !== nesil) return;
        dosyaBilgi.set(x.takipNo, b.ok ? { bilgi: b.bilgi, durum: "tamam" } : { bilgi: null, durum: "hata" });
        if (!b.ok && (b.hata === "oturum" || b.hata === "kopuk")) { durdur = true; break; }
        ciz();
      }
    }
    if (durdur) bilgiEkle("Sorgu durduruldu; listede o ana kadar alınan bilgiler var. Yeniden Sorgula ile tamamlayabilirsiniz.", true);
  } finally {
    if (benim === nesil) {
      sorguda = false;
      $("sorgulaBtn").disabled = false;
      $("excelBtn").disabled = !donemler.some((p) => p.dosyalar.length);
      ilerlemeCiz(); ciz();
    }
  }
}
$("durdurBtn").addEventListener("click", () => { durdur = true; $("durdurBtn").disabled = true; });

// Takip no'nun ilk 6 hanesi vergi dairesi kodudur.
function vdKontrol(vd) {
  const farkli = new Set(donemler.flatMap((p) => p.dosyalar.map((x) => x.takipNo.slice(0, 6))).filter((k) => /^\d{6}$/.test(k) && k !== vd));
  if (farkli.size) bilgiEkle(`Bazı takip numaraları başka bir vergi dairesi koduyla başlıyor: ${[...farkli].map(vdAdi).join(", ")}.`, true);
}
function bilgiEkle(metin, sari) {
  const b = ikonlu("div", `bilgi${sari ? " sari" : ""}`, sari ? IKON.uyari : IKON.bilgi);
  b.append(el("span", null, metin));
  $("bilgiler").append(b);
}

function ilerlemeCiz() {
  const { yapilan, toplam } = ilerleme;
  $("ilerSpin").classList.toggle("hidden", !sorguda);
  $("durdurBtn").classList.toggle("hidden", !sorguda); $("durdurBtn").disabled = false;
  $("ilerMetin").textContent = sorguda ? `${yapilan} / ${toplam} istek` : `${donemler.length} dönem · ${tumDosyalar().length} dosya · ${yapilan} istek`;
  $("ilerCubuk").style.width = `${toplam ? Math.round((yapilan / toplam) * 100) : 0}%`;
}

// ---------- Görünüm ----------
function tumDosyalar() {
  return donemler.flatMap((p) => [...p.dosyalar].sort((a, b) => b.dilekceTarihi.localeCompare(a.dilekceTarihi)).map((x) => ({ p, x })));
}
const sinif = (x) => durumSinifi(x.sonIslem);

function ciz() {
  ilerlemeCiz();
  ozetKutulari();
  tablo();
}

function ozetKutulari() {
  const hep = tumDosyalar();
  const say = (s) => hep.filter(({ x }) => sinif(x) === s).length;
  const ozet = donemler.filter((p) => p.ozet).map((p) => p.ozet);
  const top = (f) => ozet.reduce((a, o) => a + o[f], 0);
  const enUzun = hep.filter(({ x }) => sinif(x) === "devam").map((r) => ({ ...r, g: gecenGun(r.x, bugun) })).sort((a, b) => b.g - a.g)[0];
  const kutu = (cls, baslik, deger, alt, k) => {
    const d = el("div", `tile ${cls}`);
    d.append(el("small", null, baslik), el("b", k ? "k" : "", deger), el("div", "alt", alt));
    return d;
  };
  $("tiles").replaceChildren(
    kutu("sari", "Devam eden", String(say("devam")), "dosya"),
    kutu("yesil", "Tamamlanan", String(say("ok")), "dosya"),
    kutu("kirmizi", "Reddedilen", String(say("red")), "dosya"),
    kutu("", "Talep edilen", tutarMetni(top("talep")), `${tutarMetni(top("iade"))} ₺ iade edildi · ${tutarMetni(top("kalan"))} ₺ talep edilmedi`, true),
    kutu("", "En uzun bekleyen", enUzun ? `${enUzun.g} gün` : "—", enUzun ? `${donemKisa(enUzun.p.donem)} · ${enUzun.x.sonIslem}` : "devam eden dosya yok")
  );
  const f = [["hepsi", "Tümü", hep.length], ["devam", "Devam eden", say("devam")], ["ok", "Tamamlanan", say("ok")], ["red", "Reddedilen", say("red")]];
  $("suzgec").replaceChildren(...f.map(([k, ad, n]) => {
    const b = el("button", k === suzgec ? "on" : "", ad);
    b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(k === suzgec));
    b.append(el("i", null, String(n)));
    b.addEventListener("click", () => { suzgec = k; ciz(); });
    return b;
  }));
}

function rozet(x) {
  const s = sinif(x);
  return ikonlu("span", `st ${s}`, s === "ok" ? IKON.tik : s === "red" ? IKON.x : IKON.saat,
    s === "ok" ? "Tamamlandı" : s === "red" ? "Reddedildi" : `Devam · ${x.sonIslem}`);
}

function tablo() {
  const govde = $("govde");
  govde.replaceChildren();
  for (const { p, x } of tumDosyalar()) {
    if (suzgec !== "hepsi" && sinif(x) !== suzgec) continue;
    const a = acik.has(x.takipNo), dn = donemKisa(p.donem);
    const b = dosyaBilgi.get(x.takipNo);
    const tr = el("tr", `row${a ? " open" : ""}`);
    tr.tabIndex = 0;
    tr.setAttribute("aria-expanded", String(a));
    const ch = el("td", "ch"); ch.innerHTML = IKON.asagi;
    const dur = el("td"); dur.append(rozet(x)); dur.title = x.sonIslem;
    const gun = el("td", "gun"); gun.append(String(gecenGun(x, bugun) ?? "—"), el("small", null, " gün"));
    const asama = el("td");
    if (b?.bilgi) {
      const m = el("div", "mini");
      for (const s of asamaCizgisi(b.bilgi, sinif(x), x.sonIslemTarihi)) { const i = el("i", s.hal); i.title = s.ad; m.append(i); }
      asama.append(m);
    } else if (b?.durum === "hata") asama.append(el("span", "kucuk", "okunamadı"));
    else asama.append(el("span", "spin"));
    tr.append(ch, el("td", "dn", dn), el("td", "tn", x.takipNo), el("td", null, tarihMetni(x.dilekceTarihi)), dur, gun,
      el("td", `r${x.tutar ? "" : " bos"}`, x.tutar ? tutarMetni(tutarSayi(x.tutar.talep)) : "—"),
      el("td", `r${x.tutar ? "" : " bos"}`, x.tutar ? tutarMetni(tutarSayi(x.tutar.reddiyat)) : "—"), asama);
    tr.querySelector(".tn").title = x.takipNo;
    const ac = () => { acik.has(x.takipNo) ? acik.delete(x.takipNo) : acik.add(x.takipNo); tablo(); };
    tr.addEventListener("click", ac);
    tr.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ac(); } });
    govde.append(tr);
    if (a) {
      const d = el("tr", "drow"), td = el("td");
      td.colSpan = 9;
      td.append(ayrinti(p, x));
      d.append(td);
      govde.append(d);
    }
  }
}

// ---------- Ayrıntı ----------
function ayrinti(p, x) {
  const kap = el("div", "det");
  const b = dosyaBilgi.get(x.takipNo);
  if (!b?.bilgi) {
    kap.append(el("div", "not", b?.durum === "hata" ? "Bu dosyanın aşama bilgisi alınamadı." : "Aşama bilgisi okunuyor…"));
    kap.append(tutarDilekce(p, x));
    return kap;
  }
  const durum = sinif(x);
  const adimlar = el("div", "steps");
  for (const s of asamaCizgisi(b.bilgi, durum, x.sonIslemTarihi)) {
    const st = el("div", `step ${s.hal}`);
    const c = el("div", "cir");
    if (s.hal === "x") c.innerHTML = IKON.x; else if (s.hal === "d" || s.hal === "c") c.innerHTML = IKON.tik;
    st.append(c, el("b", null, s.ad), el("small", null, s.tarih ? tarihMetni(s.tarih) : s.hal === "s" ? "uğramadı" : ""));
    adimlar.append(st);
  }
  kap.append(adimlar);

  const izgara = el("div", "dgrid");
  // İşlem geçmişi
  const gk = el("div", "kutu");
  const h = ikonlu("h4", null, IKON.liste, "İşlem geçmişi ");
  h.append(el("small", null, `· dilekçe ${tarihMetni(x.dilekceTarihi)}`));
  const ul = el("ul", "hist");
  for (const s of islemGecmisi(b.bilgi.detay, x.dilekceTarihi)) {
    const li = el("li", [s.uyari ? "uyari" : "", s.enUzun ? "uzun" : ""].join(" ").trim());
    li.append(el("span", "dt", tarihMetni(s.tarih)),
      el("span", "ac", s.aciklama + (s.uyari && durum === "devam" ? " — yanıt gerekebilir" : "")),
      el("span", "ara", s.ara == null ? "" : s.ara === 0 ? "aynı gün" : `+${s.ara} gün${s.enUzun ? " · en uzun" : ""}`));
    ul.append(li);
  }
  if (!b.bilgi.detay.length) ul.append(el("li", null, "İşlem kaydı yok."));
  gk.append(h, ul);

  // Süreler + tutar/dilekçe
  const sag = el("div");
  sag.style.display = "flex"; sag.style.flexDirection = "column"; sag.style.gap = "12px";
  const toplam = gecenGun(x, bugun);
  const so = sureOzeti(b.bilgi, toplam);
  const sk = el("div", "kutu");
  sk.append(ikonlu("h4", null, IKON.saat, "Süreler"));
  const sg = el("div", "sure");
  const hucre = (cls, ad, deger) => { const d = el("div", cls, ad); d.append(el("b", null, deger)); return d; };
  sg.append(hucre("tot", `Dilekçeden ${durum === "devam" ? "bugüne" : "son işleme"}`, `${toplam ?? "—"} gün`),
    hucre("", "Vergi dairesinde (GİB)", `${so.vd} gün`), hucre("", "Defterdarlıkta (GİB)", `${so.def} gün`),
    hucre("", "Mükellefte (GİB)", `${so.muk} gün`), hucre("", "İncelemede (GİB)", `${so.inc} gün`));
  sk.append(sg);
  if (durum !== "devam" && so.fark > 30) sk.append(el("div", "not sari", `GİB sürelerinin toplamı ${so.gib} gün; dilekçeden son işleme ${toplam} gün geçti. ${so.fark} gün hiçbir başlıkta görünmüyor.`));
  else sk.append(el("div", "not", "GİB süreleri dakika olarak gelir, güne yukarı yuvarlanır. Toplam gün dilekçe ve işlem tarihlerinden hesaplanır."));
  sag.append(sk);
  izgara.append(gk, sag);
  kap.append(izgara, tutarDilekce(p, x, sag));
  return kap;
}

// Tutar kutusu (sağ sütuna) ve dilekçe kutusu (alta)
function tutarDilekce(p, x, sag) {
  const T = x.tutar, o = p.ozet || donemOzeti([]);
  const tk = el("div", "kutu");
  tk.append(ikonlu("h4", null, IKON.para, "Bu dosyanın tutarları"));
  const kv = (cift) => { const d = el("div", "kv"); for (const [a, v, cls] of cift) d.append(el("span", null, a), el("b", cls || "", v)); return d; };
  if (T) {
    tk.append(kv([["İade talep", tutarMetni(tutarSayi(T.talep))], ["İade edilen (reddiyat)", tutarMetni(tutarSayi(T.reddiyat))],
      ["Bloke / tenzil", `${tutarMetni(tutarSayi(T.bloke))} / ${tutarMetni(tutarSayi(T.tenzil))}`], ["Talep türü", T.talepTuru || "—"],
      ["Dilekçe tipi · işlem", `${T.dilekceTipi || "—"} · ${T.islemTuru || "—"}`]]));
  } else {
    tk.append(el("div", "not", x.sonIslem && sinif(x) === "red"
      ? "Reddedilen dosyalarda GİB tutar satırı döndürmüyor."
      : "Bu dosyaya ait tutar satırı dilekçe tarihiyle eşlenemedi; dönem toplamları aşağıda."));
  }
  const ust = kv([[`Dönem ${donemKisa(p.donem)} beyan toplamı`, tutarMetni(o.beyanToplam)],
    [`Dönemde talep edilen (${p.dosyalar.length} dosya)`, tutarMetni(o.talep)],
    ["Talep edilmemiş", `${tutarMetni(o.kalan)}${o.bloke ? ` · ${tutarMetni(o.bloke)} bloke` : ""}`, o.kalan ? "turuncu" : ""]]);
  ust.classList.add("ust");
  tk.append(ust);
  if (sag) sag.append(tk);

  const dk = el("div", "kutu dkutu");
  const h = ikonlu("h4", null, IKON.belge, "İade talep dilekçesi");
  if (T) h.append(el("small", null, `· ${T.iadeDosyaNo}`));
  h.append(el("span", "sp"));
  dk.append(h);
  if (!T) {
    dk.append(el("div", "not", "İade dosya no yok (tutar satırı gelmedi); dilekçe sorgulanamıyor."));
    return sag ? dk : (() => { const f = document.createDocumentFragment(); f.append(tk, dk); return f; })();
  }
  const goster = ikonlu("button", "btn ghost sm", IKON.goz, "Görüntüle"); goster.type = "button";
  const indir = ikonlu("button", "btn ghost sm", IKON.indir, "Dilekçe PDF'ini indir"); indir.type = "button";
  goster.addEventListener("click", (e) => { e.stopPropagation(); dilekcePdf(p, x, goster, false); });
  indir.addEventListener("click", (e) => { e.stopPropagation(); dilekcePdf(p, x, indir, true); });
  const btns = el("span", "kucukbtn"); btns.append(goster, indir);
  h.append(btns);
  const icerik = el("div", null);
  icerik.append(el("div", "kucuk", "Dilekçe okunuyor…"));
  dk.append(icerik);
  dilekceGetir(T.iadeDosyaNo, dosyaVd(x)).then((d) => mahsupCiz(icerik, d, T)).catch((e) => {
    icerik.replaceChildren(el("div", "not", e.message === "oturum" || e.message === "kopuk" ? "IVD bağlantısı yok."
      : `Dilekçe bilgisi alınamadı.${e.mesaj ? ` GİB: ${e.mesaj}` : ""}`));
  });
  return sag ? dk : (() => { const f = document.createDocumentFragment(); f.append(tk, dk); return f; })();
}

// Dosyanın vergi dairesi: takip no'nun ilk 6 hanesi; okunamazsa sorgudaki daire.
const dosyaVd = (x) => (/^\d{6}/.test(x?.takipNo || "") ? x.takipNo.slice(0, 6) : sorguVergiDairesi);

function dilekceGetir(no, vd) {
  if (!dilekceler.has(no)) {
    const p = sirayla(async () => {
      const c = await ivd({ tip: "iadeDilekce", vkn, vd, iadeDosyaNo: no });
      if (!c.ok) { const h = new Error(c.hata || "dilekce"); h.mesaj = c.mesaj || ""; throw h; }
      return c.dilekce;
    });
    dilekceler.set(no, p);
    p.catch(() => dilekceler.delete(no));
  }
  return dilekceler.get(no);
}

function mahsupCiz(kap, d, T) {
  kap.replaceChildren();
  const ust = [d.baslikAciklama, [T.talepTuru, d.talepSekli.join(", ")].filter(Boolean).join(": ")].filter(Boolean).join(" · ");
  if (ust) kap.append(el("div", "kucuk", ust));
  const m = mahsupDokumu(d);
  if (!m.satirlar.length) {
    const tur = String(T.talepTuru || "");
    kap.append(el("div", "not", /^\s*nakden\s*$/i.test(tur) ? "Nakden iade: mahsup dökümü yok."
      : /nakden/i.test(tur) ? "Dilekçede mahsup kaydı yok; iade nakden yapılmış olabilir." : "Dilekçede mahsup kaydı yok."));
    return;
  }
  const c = el("div", "chips");
  for (const [tur, tutar] of m.turler) { const s = el("span", "chip2", tur); s.append(el("b", null, tutarMetni(tutar))); c.append(s); }
  kap.append(c);
  const t = el("table", "mahsup");
  const hr = el("tr");
  for (const [a, cls] of [["Mahsup tarihi"], ["Vergi türü"], ["Dönem"], ["Vade"], ["Durum"], ["Tutar ₺", "r"]]) hr.append(el("th", cls || "", a));
  t.append(hr);
  for (const s of m.satirlar) {
    const tr = el("tr");
    tr.append(el("td", null, s.tarih ? tarihMetni(s.tarih) : "—"), el("td", null, s.vergiKodu), el("td", null, s.vergiDonem),
      el("td", null, tarihMetni(s.vade)), el("td", null, s.durum), el("td", "r", tutarMetni(s.tutarN)));
    t.append(tr);
  }
  const son = el("tr", "toplam");
  const a = el("td", null, "Toplam mahsup"); a.colSpan = 5;
  a.append(el("span", "kucuk", ` · iade edilen (reddiyat) ${tutarMetni(tutarSayi(T.reddiyat))}`));
  son.append(a, el("td", "r", tutarMetni(m.toplam)));
  t.append(son);
  kap.append(t);
}

async function dilekcePdf(p, x, btn, indir) {
  const T = x.tutar;
  btn.disabled = true;
  try {
    const c = await sirayla(() => ivd({ tip: "iadePdf", vkn, vd: dosyaVd(x), iadeDosyaNo: T.iadeDosyaNo }));
    if (!c.ok) { if (c.hata !== "oturum" && c.hata !== "kopuk") toast("Dilekçe PDF'i alınamadı"); return; }
    const blob = new Blob([base64Coz(c.base64)], { type: "application/pdf" });
    if (indir) blobIndir(blob, dilekcePdfAdi(vkn, p.donem, T.iadeDosyaNo));
    else {
      const url = URL.createObjectURL(blob);
      await chrome.tabs.create({ url });
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    }
  } finally { btn.disabled = false; }
}

// ---------- Excel ----------
$("excelBtn").addEventListener("click", () => {
  const satirlar = tumDosyalar().map(({ p, x }) => excelSatiri({
    donem: p.donem, dosya: x, tutar: x.tutar, ozet: p.ozet, bilgi: dosyaBilgi.get(x.takipNo)?.bilgi || null, gecen: gecenGun(x, bugun)
  }));
  if (!satirlar.length) return;
  const blob = xlsxYaz("İadem Nerede", EXCEL_SUTUNLARI, satirlar);
  const t = new Date(), p2 = (n) => String(n).padStart(2, "0");
  blobIndir(blob, `IademNerede_${vkn}_${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}.xlsx`);
  toast(`${satirlar.length} dosya Excel'e aktarıldı`);
});

// ---------- Başlangıç ----------
function oturumCipi() {
  const m = $("oturumMetin");
  m.replaceChildren();
  if (unvan) m.append(el("b", null, unvan), el("span", "sep", " | "));
  m.append(vkn ? `${vkn.length === 11 ? "TCKN" : "VKN"} ${vkn}` : "IVD bağlı");
}

let baglaniyor = null;
function baglan(ops = {}) {
  if (!baglaniyor) baglaniyor = baglanIc(ops).finally(() => { baglaniyor = null; });
  return baglaniyor;
}
async function baglanIc({ sessiz = false } = {}) {
  let d = await gonder({ tip: "durum" });
  if (!(d?.ok && d.oturum) && await ivdSekmesiniBul()) d = await gonder({ tip: "durum" });
  if (!d) { seritGoster("kopuk"); return false; }
  if (!d.ok || !d.oturum) { seritGoster("oturum"); return false; }
  const oncekiDurum = baglanti;
  baglanti = "tamam";
  $("serit").classList.add("hidden");
  $("oturumNokta").className = "dot on";
  let ayniMukellef = true, yeniVkn = false;
  if (d.vkn) {
    if (vkn && d.vkn !== vkn) {
      ayniMukellef = false;
      nesil++; sorguda = false; donemler = []; dosyaBilgi.clear(); dilekceler.clear(); acik.clear();
      $("sonuc").classList.add("hidden"); $("bos").classList.add("hidden"); $("bilgiler").replaceChildren();
      $("sorgulaBtn").disabled = false; $("excelBtn").disabled = true;
      toast("Farklı bir mükellefin oturumu: liste temizlendi");
    }
    yeniVkn = d.vkn !== vkn;
    vkn = d.vkn; unvan = d.unvan || "";
    $("vknAlan").classList.add("hidden");
  } else if (!vkn) {
    $("vknAlan").classList.remove("hidden");
    $("vkn").value = d.adaylar?.[0] || "";
  }
  oturumCipi();
  if (yeniVkn) await vdBelirle();
  if (ayniMukellef && oncekiDurum !== "tamam" && oncekiDurum !== "bekliyor" && donemler.length && !sessiz) toast("IVD sekmesine yeniden bağlandı");
  return ayniMukellef;
}

chrome.runtime.onMessage.addListener((msg, sender, cevap) => {
  if (sender.id !== chrome.runtime.id || !(sender.url || "").startsWith(chrome.runtime.getURL("popup.html"))) return;
  if (msg?.tip !== "ivdHazir" || msg.sayfa !== "iade" || !Number.isInteger(msg.sekme)) return;
  if (baglanti === "tamam" && msg.sekme !== ivdSekme) return;
  (async () => {
    const eski = ivdSekme;
    ivdSekme = msg.sekme;
    history.replaceState(null, "", `?sekme=${ivdSekme}`);
    const tamam = await baglan();
    if (!tamam && baglanti !== "tamam") { ivdSekme = eski; history.replaceState(null, "", `?sekme=${eski}`); }
    const ben = await chrome.tabs.getCurrent();
    cevap({ kabul: baglanti === "tamam", sayfa: ben?.id, pencere: ben?.windowId });
  })();
  return true;
});

window.addEventListener("focus", () => {
  if (baglanti === "kopuk" || baglanti === "oturum") baglan();
  // Kasa bu arada açılmış ya da VD eklenmiş olabilir: sorgu yokken VD'yi yeniden belirle
  else if (baglanti === "tamam" && !sorguda && vkn && (vdKaynak === "sicil" || vdKaynak === "elle" || !vdSec.kod())) {
    kasaOku().then((k) => { if (k.durum === "var" && sorguVd(k.entry)) vdBelirle(); });
  }
});
$("seritBtn").addEventListener("click", async () => {
  if (!(await baglan()) && baglanti !== "tamam") toast("Oturumu açık bir İnternet Vergi Dairesi sekmesi bulunamadı");
});

async function baslat() {
  aralikKutulari();
  if (await baglan()) vergiTurleri();
}
baslat();
