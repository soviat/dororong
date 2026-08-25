const listings = [
  ["42324064", 16800000],
  ["42205972", 16900000],
  ["42463989", 17500000],
  ["41519889", 17800000],
  ["41236517", 18000000],
  ["40439376", 19500000],
  ["42357511", 19500000],
  ["41728706", 19800000],
  ["41898048", 19800000],
  ["42362370", 15500000],
  ["42258404", 14500000],
  ["42072603", 15500000],
  ["42163391", 15800000],
  ["40366343", 16500000],
  ["42314947", 17000000],
  ["42014483", 17500000],
  ["42516640", 17900000],
  ["41531210", 17900000],
  ["39176034", 17980000],
  ["42069621", 18000000],
  ["42121259", 18000000],
  ["42415530", 18500000],
  ["42467773", 18500000],
  ["41618578", 18600000],
  ["42211979", 18900000],
  ["42458474", 18900000],
  ["42252682", 19000000],
  ["42562823", 14500000],
  ["41835760", 18800000],
  ["42570704", 15000000],
  ["42562855", 17900000],
  ["42562792", 15000000],
  ["42568178", 12490000],
];

const headers = {
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
  Origin: "https://www.encar.com",
  Referer: "https://www.encar.com/",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
};

const PRICE_KEYS = [
  ["advertisement", "price"],
  ["advertisement", "sellPrice"],
  ["ad", "price"],
  ["price"],
  ["vehicle", "price"],
];

function readPath(obj, path) {
  let value = obj;
  for (const key of path) value = value?.[key];
  return value;
}

function normalizeWon(raw) {
  const n = Number(String(raw ?? "").replace(/[^0-9.-]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 100000 ? Math.round(n * 10000) : Math.round(n);
}

function collectSignals(value, path = "", out = []) {
  if (!value || typeof value !== "object") return out;
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (child && typeof child === "object") {
      if (out.length < 120) collectSignals(child, childPath, out);
      continue;
    }
    if (/(^|\.)(price|sellPrice|vehicleId|queryCarId|carId|status|state|saleStatus|displayStatus|hidden|sold|reserved|available|advertiseStatus|advertisementStatus)$/i.test(childPath)) {
      out.push([childPath, child]);
    }
  }
  return out;
}

function choosePrice(data) {
  for (const path of PRICE_KEYS) {
    const raw = readPath(data, path);
    const won = normalizeWon(raw);
    if (won) return { path: path.join("."), raw, won };
  }
  const signal = collectSignals(data).find(([path, raw]) => /price$/i.test(path) && normalizeWon(raw));
  if (!signal) return { path: null, raw: null, won: null };
  return { path: signal[0], raw: signal[1], won: normalizeWon(signal[1]) };
}

async function checkOne([id, suppliedPrice]) {
  const url = `https://api.encar.com/v1/readside/vehicle/${id}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(url, { headers, redirect: "follow", signal: controller.signal });
    const text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    const chosen = data ? choosePrice(data) : { path: null, raw: null, won: null };
    const signals = data ? collectSignals(data) : [];
    return {
      id,
      suppliedPrice,
      httpStatus: response.status,
      ok: response.ok,
      finalUrl: response.url,
      contentType: response.headers.get("content-type"),
      bodyLength: text.length,
      chosenPrice: chosen,
      signals,
      bodyPreview: data ? null : text.slice(0, 500),
    };
  } catch (error) {
    return { id, suppliedPrice, error: String(error?.stack || error) };
  } finally {
    clearTimeout(timer);
  }
}

const results = [];
for (let i = 0; i < listings.length; i += 4) {
  const batch = listings.slice(i, i + 4);
  results.push(...await Promise.all(batch.map(checkOne)));
}

for (const result of results) {
  console.log(`PRICECHECK ${JSON.stringify(result)}`);
}

const compact = results.map((r) => ({
  id: r.id,
  suppliedPrice: r.suppliedPrice,
  httpStatus: r.httpStatus ?? null,
  currentPrice: r.chosenPrice?.won ?? null,
  pricePath: r.chosenPrice?.path ?? null,
  error: r.error ?? null,
}));
console.log(`PRICECHECK_SUMMARY ${JSON.stringify(compact)}`);
