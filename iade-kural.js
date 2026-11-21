// Mükellef Kasası — İadem Nerede kuralları (saf fonksiyonlar, tarayıcı API'si yok).
// IVD yanıtları ivd.js'te sadeleştirilir; burada sıralama, durum, aşama çizgisi, gün ve tutar hesapları yapılır.
//  - Tarihler "YYYYMMDD". Dönem "06/2025-06/2025".
//  - GİB süreleri DAKİKA gelir; GİB ekranı gibi güne yukarı yuvarlanır.
//  - Tutar satırları dönem sorgusuyla gelir; iade dosya no'nun ilk 8 hanesi dilekçe tarihi olduğundan
//    takip dosyasına dilekçe tarihiyle eşlenir (aynı gün iki dilekçe varsa eşlenmez, dönemde kalır).

const IADE_ASAMALAR = ["MEMUR", "MÜDÜR YRD", "MÜDÜR", "MUHASEBE", "DEFTERDARLIK", "MUHASEBE2", "İADE"];
const ASAMA_ETIKETI = { MUHASEBE2: "MUHASEBE", "MÜDÜR YRD": "MÜDÜR YRD.", MÜKELLEF: "MÜKELLEF" };

// "1633525.79" → 1633525.79; "" → 0. Türkçe biçim ("1.633.525,79") de okunur.
function tutarSayi(x) {
  let s = String(x ?? "").trim();
  if (!s) return 0;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
const tutarMetni = (n) => (Number(n) || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// "20251015" → "15.10.2025"; "15/10/2025" de kabul edilir
function tarihMetni(t) {
  const s = String(t || "");
  if (/^\d{8}$/.test(s)) return `${s.slice(6, 8)}.${s.slice(4, 6)}.${s.slice(0, 4)}`;
  if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) return s.slice(0, 10).replace(/\//g, ".");
  return s;
}
// "15/10/2025 13:20" ya da "20251015" → "20251015"
function tarihAnahtar(t) {
  const s = String(t || "");
  if (/^\d{8}$/.test(s)) return s;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  return m ? m[3] + m[2] + m[1] : "";
}
function gunFarki(a, b) {
  const t = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
  if (!/^\d{8}$/.test(a) || !/^\d{8}$/.test(b)) return null;
  return Math.round((t(b) - t(a)) / 864e5);
}
const dakikaGun = (dk) => Math.ceil((Number(dk) || 0) / 1440);
const bugunAnahtar = (d = new Date()) =>
  d.toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" }).replace(/-/g, "");

// ---------- Dönem ----------
// "06/2025-06/2025" → { bas: "202506", bit: "202506" }
function donemParca(d) {
  const m = /^(\d{2})\/(\d{4})-(\d{2})\/(\d{4})$/.exec(String(d || ""));
  return m ? { bas: m[2] + m[1], bit: m[4] + m[3] } : { bas: "", bit: "" };
}
// "06/2025-06/2025" → "06/2025"; "01/2026-03/2026" → "01–03/2026"
function donemKisa(d) {
  const p = donemParca(d);
  if (!p.bas) return String(d || "");
  const ay = (x) => x.slice(4), yil = (x) => x.slice(0, 4);
  if (p.bas === p.bit) return `${ay(p.bas)}/${yil(p.bas)}`;
  if (yil(p.bas) === yil(p.bit)) return `${ay(p.bas)}–${ay(p.bit)}/${yil(p.bit)}`;
  return `${ay(p.bas)}/${yil(p.bas)}–${ay(p.bit)}/${yil(p.bit)}`;
}
// Dosya adı için: "2025-06" / "2026-01_2026-03"
function donemDosyaAdi(d) {
  const p = donemParca(d);
  const f = (x) => `${x.slice(0, 4)}-${x.slice(4)}`;
  return !p.bas ? "donem" : p.bas === p.bit ? f(p.bas) : `${f(p.bas)}_${f(p.bit)}`;
}
// GİB dönemleri sırasız döndürüyor: yeniden eskiye
const donemSirala = (liste) => [...liste].sort((a, b) => donemParca(b).bas.localeCompare(donemParca(a).bas) || String(b).localeCompare(String(a)));

// ---------- Durum ----------
function durumSinifi(sonIslem) {
  const s = String(sonIslem || "").toLocaleUpperCase("tr");
  if (s.includes("TAMAMLANDI")) return "ok";
  if (s.includes("RED")) return "red";
  return "devam";
}
function durumMetni(sonIslem) {
  const s = durumSinifi(sonIslem);
  return s === "ok" ? "Tamamlandı" : s === "red" ? "Reddedildi" : `Devam · ${sonIslem || "?"}`;
}

// ---------- Tutar eşleme ----------
// dosyalar: [{ takipNo, dilekceTarihi }], tutarlar: [{ iadeDosyaNo, … }] → Map(takipNo → tutar)
function tutarEsle(dosyalar, tutarlar) {
  const sonuc = new Map();
  const gun = new Map(); // dilekçe tarihi → dosya sayısı
  for (const d of dosyalar) gun.set(d.dilekceTarihi, (gun.get(d.dilekceTarihi) || 0) + 1);
  for (const d of dosyalar) {
    if (gun.get(d.dilekceTarihi) !== 1) continue;
    const aday = tutarlar.filter((t) => String(t.iadeDosyaNo).slice(0, 8) === d.dilekceTarihi);
    if (aday.length === 1) sonuc.set(d.takipNo, aday[0]);
  }
  return sonuc;
}

// Dönem toplamları. beyanToplam dönemin her tutar satırında aynı gelir.
function donemOzeti(tutarlar) {
  const top = (f) => tutarlar.reduce((a, t) => a + tutarSayi(t[f]), 0);
  const beyanToplam = Math.max(0, ...tutarlar.map((t) => tutarSayi(t.beyanToplam)));
  const talep = top("talep"), iade = top("reddiyat"), bloke = top("bloke"), tenzil = top("tenzil");
  const kalan = Math.max(0, Math.round((beyanToplam - talep) * 100) / 100);
  return { beyanToplam, talep, iade, bloke, tenzil, kalan };
}

// ---------- Aşamalar ----------
const asamaKodu = (a) => {
  const s = String(a || "").toLocaleUpperCase("tr").trim();
  if (s.includes("DEFTERDARLIK")) return "DEFTERDARLIK";
  return s;
};
const UYARI_RE = /Bilgi\s*İsteme|Eksiklik/i;
const MUKELLEF_RE = /Eksiklik/i;

// bilgi: ivd.js iadeBilgi; durum: "ok" | "red" | "devam"; sonTarih: dosyanın son işlem tarihi
// → [{ kod, ad, tarih, hal }] hal: "d" geçti · "s" uğramadı · "c" şu an burada · "x" burada red · "" henüz değil
function asamaCizgisi(bilgi, durum, sonTarih) {
  const sira = [...IADE_ASAMALAR];
  const detay = bilgi?.detay || [];
  const bayrak = bilgi?.bayrak || {};
  const ilk = {};
  const eksik = detay.find((x) => MUKELLEF_RE.test(x.aciklama));
  // Eksiklik yazısında MÜKELLEF bayrağı 0 gelebiliyor; yazı ya da mükellef süresi varsa adım eklenir.
  if (eksik || bayrak["MÜKELLEF"] || (bilgi?.sure?.muk || 0) > 0) {
    const once = asamaKodu(bilgi?.mukelleftenOnceki);
    const i = sira.indexOf(once);
    sira.splice(i >= 0 ? i + 1 : 1, 0, "MÜKELLEF");
    if (eksik) ilk["MÜKELLEF"] = eksik.tarih;
  }
  for (const x of detay) {
    const k = asamaKodu(x.aciklama);
    if (sira.includes(k) && !ilk[k]) ilk[k] = x.tarih;
  }
  if (durum === "ok" && !ilk["İADE"]) ilk["İADE"] = sonTarih || bilgi?.son || "";
  const ulasti = (a) => !!ilk[a] || !!bayrak[a];
  let son = -1;
  sira.forEach((a, i) => { if (ulasti(a)) son = i; });
  if (son < 0) son = 0;
  return sira.map((kod, i) => ({
    kod, ad: ASAMA_ETIKETI[kod] || kod, tarih: ilk[kod] || "",
    hal: i < son ? (ulasti(kod) ? "d" : "s") : i === son ? (durum === "ok" ? "d" : durum === "red" ? "x" : "c") : ""
  }));
}

// İşlem geçmişi: adımlar arası gün; en uzun bekleme (30 günü aşıyorsa) ve bilgi isteme/eksiklik satırları işaretli.
function islemGecmisi(detay, dilekceTarihi) {
  const satirlar = (detay || []).map((x, i, a) => ({
    ...x, ara: gunFarki(i ? a[i - 1].tarih : dilekceTarihi, x.tarih), uyari: UYARI_RE.test(x.aciklama)
  }));
  const enUzun = Math.max(0, ...satirlar.map((x) => x.ara || 0));
  for (const x of satirlar) x.enUzun = enUzun > 30 && x.ara === enUzun;
  return satirlar;
}

function gecenGun(dosya, bugun) {
  const bitis = durumSinifi(dosya.sonIslem) === "devam" ? bugun : dosya.sonIslemTarihi;
  return gunFarki(dosya.dilekceTarihi, bitis);
}

// GİB süreleri (gün) ve dilekçeden son işleme toplamla farkı
function sureOzeti(bilgi, toplamGun) {
  const s = bilgi?.sure || {};
  const g = { vd: dakikaGun(s.vd), def: dakikaGun(s.def), muk: dakikaGun(s.muk), inc: dakikaGun(s.inc) };
  const gib = g.vd + g.def + g.muk + g.inc;
  return { ...g, gib, fark: toplamGun == null ? 0 : toplamGun - gib };
}

// ---------- Dilekçe / mahsup ----------
// kayitNo "1 - 16/05/2026 15:01" → tarih anahtarı
function mahsupDokumu(dilekce) {
  const satirlar = (dilekce?.mahsupSatirlari || []).map((x) => {
    const m = /(\d{2}\/\d{2}\/\d{4})/.exec(x.kayitNo || "");
    return { ...x, tarih: m ? tarihAnahtar(m[1]) : "", tutarN: tutarSayi(x.tutar), tur: String(x.vergiKodu || "").replace(/^\d+-/, "").trim() };
  }).sort((a, b) => (a.tarih || "99999999").localeCompare(b.tarih || "99999999"));
  const turler = new Map();
  for (const x of satirlar) turler.set(x.tur, (turler.get(x.tur) || 0) + x.tutarN);
  const toplam = Math.round(satirlar.reduce((a, x) => a + x.tutarN, 0) * 100) / 100;
  return { satirlar, toplam, turler: [...turler.entries()].sort((a, b) => b[1] - a[1]) };
}

const dilekcePdfAdi = (vkn, donem, iadeDosyaNo) => `IadeDilekce_${vkn}_${donemDosyaAdi(donem)}_${iadeDosyaNo}.pdf`;

// ---------- Excel ----------
const EXCEL_SUTUNLARI = [
  ["Dönem", "metin", 12], ["İade takip no", "metin", 30], ["Dilekçe tarihi", "metin", 13], ["Durum", "metin", 14],
  ["Son işlem", "metin", 24], ["Son işlem tarihi", "metin", 14], ["Geçen gün", "sayi", 10],
  ["İade dosya no", "metin", 24], ["Talep türü", "metin", 16], ["İade talep", "para", 16], ["İade edilen (reddiyat)", "para", 18],
  ["Bloke", "para", 14], ["Tenzil", "para", 14], ["Dönemin beyan toplamı", "para", 18], ["Dönemde talep edilmemiş", "para", 18],
  ["VD süresi (gün)", "sayi", 12], ["Defterdarlık (gün)", "sayi", 12], ["Mükellef (gün)", "sayi", 12], ["İnceleme (gün)", "sayi", 12]
];
// satir: { donem, dosya, tutar, ozet, bilgi, gecen }
function excelSatiri(x) {
  const t = x.tutar, s = x.bilgi ? sureOzeti(x.bilgi, x.gecen) : null;
  const durum = durumSinifi(x.dosya.sonIslem);
  return [
    donemKisa(x.donem), x.dosya.takipNo, tarihMetni(x.dosya.dilekceTarihi),
    durum === "ok" ? "Tamamlandı" : durum === "red" ? "Reddedildi" : "Devam ediyor",
    x.dosya.sonIslem, tarihMetni(x.dosya.sonIslemTarihi), x.gecen ?? "",
    t ? t.iadeDosyaNo : "", t ? t.talepTuru : "",
    t ? tutarSayi(t.talep) : "", t ? tutarSayi(t.reddiyat) : "", t ? tutarSayi(t.bloke) : "", t ? tutarSayi(t.tenzil) : "",
    x.ozet ? x.ozet.beyanToplam : "", x.ozet ? x.ozet.kalan : "",
    s ? s.vd : "", s ? s.def : "", s ? s.muk : "", s ? s.inc : ""
  ];
}

if (typeof module !== "undefined") {
  module.exports = {
    IADE_ASAMALAR, tutarSayi, tutarMetni, tarihMetni, tarihAnahtar, gunFarki, dakikaGun, bugunAnahtar,
    donemParca, donemKisa, donemDosyaAdi, donemSirala, durumSinifi, durumMetni, tutarEsle, donemOzeti,
    asamaCizgisi, islemGecmisi, gecenGun, sureOzeti, mahsupDokumu, dilekcePdfAdi, EXCEL_SUTUNLARI, excelSatiri
  };
}
