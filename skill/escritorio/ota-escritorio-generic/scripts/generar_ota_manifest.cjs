// Genera el manifiesto OTA a partir de los ejecutables ya empaquetados.
//
// Uso:
//   OTA_CONFIG=ota.config.json OTA_BASE_URL="https://github.com/usuario/repo/releases/download/escritorio-v1.2.3" node scripts/generar_ota_manifest.cjs
//
// Variables opcionales: OTA_CONFIG, OTA_BASE_URL, OTA_NOTAS, OTA_PUBLICADO_EN,
// OTA_SALIDA. El manifiesto no se publica aqui: solo se escribe en disco.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const rutaConfig = path.resolve(process.env.OTA_CONFIG || "ota.config.json");
const dirConfig = path.dirname(rutaConfig);
if (!fs.existsSync(rutaConfig)) {
  throw new Error(`No existe la configuracion OTA: ${rutaConfig}.`);
}
const config = JSON.parse(fs.readFileSync(rutaConfig, "utf8"));

function resolverVersion() {
  if (config.version) return String(config.version).trim();
  if (config.paquete) {
    const rutaPaquete = path.resolve(dirConfig, config.paquete);
    const paquete = JSON.parse(fs.readFileSync(rutaPaquete, "utf8"));
    return String(paquete.version || "").trim();
  }
  throw new Error("La configuracion debe incluir version o paquete (package.json).");
}

const version = resolverVersion();
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`Version del escritorio invalida: ${version}.`);
}

function interpolar(texto) {
  return String(texto || "").replace(/\{\{version\}\}/g, version);
}

const baseUrl = String(process.env.OTA_BASE_URL || interpolar(config.base_url) || "").trim().replace(/\/+$/, "");
let urlBase;
try {
  urlBase = new URL(baseUrl);
} catch {
  throw new Error("Falta OTA_BASE_URL (o base_url en la configuracion) con la URL de la release.");
}
if (urlBase.protocol !== "https:" || urlBase.username || urlBase.password) {
  throw new Error("La URL base debe usar HTTPS y no incluir credenciales.");
}
if (/\{\{[^}]+\}\}/.test(baseUrl)) {
  throw new Error(`La URL base tiene variables sin resolver: ${baseUrl}.`);
}

const productos = config.productos;
if (!productos || typeof productos !== "object" || Object.keys(productos).length === 0) {
  throw new Error("La configuracion debe declarar al menos un producto.");
}

const MAX_BYTES = 512 * 1024 * 1024;

function artefacto(rutaPlantilla) {
  if (!rutaPlantilla) return undefined;
  const rutaRelativa = interpolar(rutaPlantilla);
  if (/\{\{[^}]+\}\}/.test(rutaRelativa)) {
    throw new Error(`Ruta de artefacto con variables sin resolver: ${rutaRelativa}.`);
  }
  const ruta = path.resolve(dirConfig, rutaRelativa);
  if (!fs.existsSync(ruta)) {
    throw new Error(`No existe el artefacto empaquetado: ${rutaRelativa}.`);
  }
  const datos = fs.readFileSync(ruta);
  if (datos.length <= 0) throw new Error(`El artefacto esta vacio: ${rutaRelativa}.`);
  if (datos.length > MAX_BYTES) throw new Error(`El artefacto supera el tope de 512 MB: ${rutaRelativa}.`);
  const nombre = path.basename(ruta);
  return {
    nombre,
    url: `${baseUrl}/${encodeURIComponent(nombre)}`,
    tamano: datos.length,
    sha256: crypto.createHash("sha256").update(datos).digest("hex"),
  };
}

const manifiesto = {
  version,
  publicado_en: process.env.OTA_PUBLICADO_EN || new Date().toISOString(),
  notas: (process.env.OTA_NOTAS || "Actualizacion del escritorio.").trim(),
  productos: {},
};

for (const [clave, patrones] of Object.entries(productos)) {
  const entrada = {};
  for (const tipo of ["instalador", "portable"]) {
    const datos = artefacto(patrones && patrones[tipo]);
    if (datos) entrada[tipo] = datos;
  }
  if (!entrada.instalador && !entrada.portable) {
    throw new Error(`El producto "${clave}" no tiene instalador ni portable.`);
  }
  manifiesto.productos[clave] = entrada;
}

const salida = path.resolve(dirConfig, interpolar(process.env.OTA_SALIDA || config.salida || "release/ota-escritorio.json"));
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, `${JSON.stringify(manifiesto, null, 2)}\n`, "utf8");
console.log(`Manifiesto OTA ${version} escrito en ${salida}`);
for (const [producto, datos] of Object.entries(manifiesto.productos)) {
  for (const [tipo, archivo] of Object.entries(datos)) {
    console.log(`  ${producto}/${tipo}: ${archivo.nombre} (${archivo.tamano} bytes, sha256 ${archivo.sha256.slice(0, 12)}...)`);
  }
}
