// Mükellef Kasası — popup: İnternet Vergi Dairesi ekranı
// Simgeye IVD sekmesindeyken basıldıysa popup kasa yerine IVD işlemlerini gösterir.
// ivd.js bu sekmeye ancak popup ya da beyanname sayfası açıldığında yüklenir; sayfaya kendiliğinden
// çalışan bir betik konmaz (manifest'te intvrg için content_scripts yok).

const IVD_ADRES = "https://intvrg.gib.gov.tr/intvrg_side/";

async function ivdSekmesi() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab && typeof tab.url === "string" && tab.url.startsWith(IVD_ADRES) ? tab : null;
}

function ivdKimlikHarfleri(unvan) {
  const h = unvan.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toLocaleUpperCase("tr")).join("");
  return h || "IVD";
}

function ivdOturumYok(baslik, aciklama) {
  $("ivdAv").textContent = "!";
  $("ivdAv").classList.add("uyari");
  $("ivdAd").textContent = "IVD oturumu bulunamadı";
  $("ivdDot").className = "dot off";
  $("ivdAlt").textContent = "Bu sekmedeki oturum kullanılamıyor";
  const u = $("ivdUyari");
  u.replaceChildren();
  const b = document.createElement("b"); b.textContent = baslik;
  u.append(b, aciklama);
  u.classList.remove("hidden");
  $("ivdBeyanname").disabled = true;
  $("ivdBeyAlt").textContent = "Oturum açılınca kullanılabilir";
  $("ivdIade").disabled = true;
  $("ivdIadeAlt").textContent = "Oturum açılınca kullanılabilir";
}

// Açık (bu sekmeye bağlı) bir işlem sayfası varsa ona geçer, yoksa yenisini açar.
async function sayfaAc(dosya, tab, acik) {
  if (acik?.sayfa != null) {
    await chrome.tabs.update(acik.sayfa, { active: true });
    if (acik.pencere != null) await chrome.windows.update(acik.pencere, { focused: true });
  } else {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`${dosya}?sekme=${tab.id}`) });
  }
  window.close();
}

// IVD sekmesindeyse ekranı gösterir ve true döner; değilse false (kasa ekranı açılır).
async function ivdEkrani() {
  const tab = await ivdSekmesi();
  if (!tab) return false;
  show("viewIvd");
  let acikSayfa = null, acikIade = null; // bu sekmeye bağlanan, zaten açık beyanname / iade sayfası
  $("ivdBeyanname").onclick = () => sayfaAc("beyanname.html", tab, acikSayfa);
  $("ivdIade").onclick = () => sayfaAc("iade.html", tab, acikIade);

  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["ivd.js"] });
  } catch {
    ivdOturumYok("Sayfaya erişilemedi.", "Sekmeyi yenileyip eklenti simgesine yeniden basın.");
    return true;
  }
  // durum: oturum var mı, kime ait (kimlik bilgileri sorgusu). Oturum düşmüşse burada anlaşılır.
  const durum = await chrome.tabs.sendMessage(tab.id, { tip: "durum" }).catch(() => null);
  if (!durum?.ok || !durum.oturum) {
    ivdOturumYok("Oturum süresi dolmuş ya da başka yerden yeni bir IVD oturumu açılmış.",
      "Dijital Vergi Dairesi'nde İnternet Vergi Dairesi kartına yeniden tıklayın; açılan sekmede eklenti simgesine basın.");
    return true;
  }

  // Bağlantısı kopmuş bir beyanname / iade sayfası açıksa bu sekmeye bağlansın; kaldığı yerden devam eder.
  // Her sayfa türü yalnızca kendi mesajını yanıtlar (tek mesajı ilk yanıtlayan alırdı).
  [acikSayfa, acikIade] = await Promise.all(["beyanname", "iade"].map((sayfa) =>
    chrome.runtime.sendMessage({ tip: "ivdHazir", sayfa, sekme: tab.id }).then((c) => (c?.kabul ? c : null)).catch(() => null)));

  const vkn = durum.vkn || "";
  $("ivdAv").textContent = ivdKimlikHarfleri(durum.unvan || "");
  $("ivdAd").textContent = durum.unvan || "İnternet Vergi Dairesi";
  $("ivdDot").className = "dot on";
  $("ivdAlt").textContent = vkn
    ? `${vkn.length === 11 ? "TCKN" : "VKN"} ${vkn} · bu sekmede açık`
    : "Bu sekmede açık · VKN'yi beyanname sayfasında yazabilirsiniz";
  if (acikSayfa) $("ivdBeyAlt").textContent = "Açık beyanname sayfası bu sekmeye bağlandı";
  if (acikIade) $("ivdIadeAlt").textContent = "Açık İadem Nerede sayfası bu sekmeye bağlandı";
  return true;
}
