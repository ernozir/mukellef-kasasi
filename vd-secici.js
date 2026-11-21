// Mükellef Kasası — aranabilir seçici (vergi dairesi ve vergi türü; kasa formu ve İadem Nerede sayfası ortak kullanır)
// Yazdıkça liste açılır (Türkçe harf duyarsız). Seçilen kaydın kodu saklanır, kutunun sağında görünür.
//
// const s = secici(inputEl, { ara, bul, coz, metin, degisince });
//   ara(q) → [{ kod, ad, alt }]   bul(kod) → kayıt | null   coz(yazı) → kayıt | null (elle tam yazılmışsa)
// s.kod() → "…" | ""   s.ayarla(kod)   s.gecerli() → yazı boş ya da listeden seçilmiş
// vdSecici(inputEl, { ihtisasOnce, degisince }) — vergi daireleri listesiyle (vergi-daireleri.js)

const SECICI_HARF = { "ç": "c", "ğ": "g", "ı": "i", "i̇": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u" };
const seciciSade = (s) => String(s || "").toLocaleLowerCase("tr").replace(/i̇|[çğıöşüâîû]/g, (h) => SECICI_HARF[h]).replace(/\s+/g, " ").trim();

function secici(input, { ara, bul, coz = () => null, metin = (k) => k.ad, degisince = null }) {
  const kutu = input.parentElement;
  kutu.classList.add("vds");
  const rozet = document.createElement("span");
  rozet.className = "vds-kod";
  const liste = document.createElement("ul");
  liste.className = "vds-liste hidden";
  liste.setAttribute("role", "listbox");
  kutu.append(rozet, liste);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.autocomplete = "off";
  input.spellcheck = false;

  let kod = "", sonuclar = [], secili = -1;

  function yaz(k) {
    kod = k ? k.kod : "";
    input.value = k ? metin(k) : "";
    input.title = input.value; // uzun ad kutuya sığmazsa üzerine gelince tamamı görünür
    rozet.textContent = kod;
    kutu.classList.remove("vds-hata");
    kapat();
    if (degisince) degisince(kod);
  }
  function kapat() { liste.classList.add("hidden"); secili = -1; input.setAttribute("aria-expanded", "false"); }
  function ciz() {
    liste.replaceChildren();
    sonuclar.forEach((k, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.className = i === secili ? "on" : "";
      const ad = document.createElement("span");
      ad.textContent = k.ad;
      if (k.alt) { const a = document.createElement("small"); a.textContent = ` ${k.alt}`; ad.append(a); }
      const kd = document.createElement("code");
      kd.textContent = k.kod;
      li.append(ad, kd);
      li.addEventListener("mousedown", (ev) => { ev.preventDefault(); yaz(k); }); // odağı kaybetmeden seç
      liste.append(li);
    });
    const acik = sonuclar.length > 0;
    liste.classList.toggle("hidden", !acik);
    input.setAttribute("aria-expanded", String(acik));
  }

  // Seçili kutuya tıklayınca yazı seçilir: yazmaya başlayınca yenisi aranır.
  // Tıklamada tarayıcı fare bırakılınca seçimi kaldırdığı için o ilk mouseup engellenir.
  let yeniOdak = false;
  input.addEventListener("focus", () => { if (kod) { input.select(); yeniOdak = true; } });
  input.addEventListener("mouseup", (ev) => { if (yeniOdak) { ev.preventDefault(); yeniOdak = false; } });
  input.addEventListener("input", () => {
    kod = ""; rozet.textContent = ""; kutu.classList.remove("vds-hata");
    sonuclar = input.value.trim() ? ara(input.value) : [];
    secili = sonuclar.length ? 0 : -1;
    ciz();
    if (degisince) degisince("");
  });
  input.addEventListener("keydown", (ev) => {
    if (liste.classList.contains("hidden")) return;
    if (ev.key === "ArrowDown") { ev.preventDefault(); secili = Math.min(sonuclar.length - 1, secili + 1); ciz(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); secili = Math.max(0, secili - 1); ciz(); }
    else if (ev.key === "Enter" && secili >= 0) { ev.preventDefault(); yaz(sonuclar[secili]); }
    else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); kapat(); }
  });
  input.addEventListener("blur", () => {
    yeniOdak = false;
    kapat();
    const s = input.value.trim();
    if (!s) { if (kod) yaz(null); return; }
    if (kod) return;
    const k = coz(s);
    if (k) yaz(k); else kutu.classList.add("vds-hata");
  });

  return { kod: () => kod, ayarla: (k) => yaz(bul(k)), gecerli: () => !input.value.trim() || !!kod };
}

function vdSecici(input, { ihtisasOnce = false, degisince = null } = {}) {
  const V = VergiDaireleri;
  const kayit = (k) => (k ? { kod: k.kod, ad: k.ad, alt: k.il } : null);
  return secici(input, {
    ara: (q) => V.ara(q, { limit: 8, ihtisasOnce }).map(kayit),
    // Listede olmayan (ör. sonradan açılmış) bir kod da korunur, kodla gösterilir.
    bul: (k) => kayit(V.bul(k)) || (/^\d{6}$/.test(String(k || "")) ? { kod: k, ad: "Vergi dairesi", alt: k } : null),
    coz: (s) => kayit(V.bul(V.cozumle(s))), // "006280", "Anadolu İhtisas" gibi tam yazılmışsa
    metin: (k) => `${k.ad} (${k.alt})`,
    degisince
  });
}
