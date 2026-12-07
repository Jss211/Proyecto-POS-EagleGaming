const { existsSync, readFileSync } = require("node:fs")
const { dirname, resolve } = require("node:path")
const ts = require("typescript")

// Carga módulos TS/TSX del frontend sin Vite. El cliente Supabase queda bloqueado: cualquier uso falla.
function createLoader({ overrides = {} } = {}) {
  const loaded = new Map()
  const stats = { remoteCalls: 0 }
  function load(file) {
    if (loaded.has(file)) return loaded.get(file).exports
    const module = { exports: {} }
    loaded.set(file, module)
    const compiled = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: {
      target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    }, fileName: file }).outputText
    const localRequire = id => {
      if (Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id]
      if (id.endsWith(".css")) return {}
      if (id === "@/lib/company") return { COMPANY_LOGO_URL: "data:image/png;base64,", DEMO_COMPANY: {} }
      if (id === "@/lib/supabase") return { supabaseUrl: "http://127.0.0.1:9", supabase: new Proxy({}, { get() {
        stats.remoteCalls++
        throw new Error("Acceso remoto inesperado")
      } }) }
      if (id.startsWith("@/")) {
        const target = resolve(__dirname, "../src", id.slice(2))
        return load(target + (existsSync(target + ".ts") ? ".ts" : ".tsx"))
      }
      if (!id.startsWith(".")) return require(id)
      const target = resolve(dirname(file), id)
      return load(target + (existsSync(target + ".ts") ? ".ts" : ".tsx"))
    }
    new Function("module", "exports", "require", compiled)(module, module.exports, localRequire)
    return module.exports
  }
  return { load, stats, src: (...parts) => load(resolve(__dirname, "../src", ...parts)) }
}

module.exports = { createLoader }
