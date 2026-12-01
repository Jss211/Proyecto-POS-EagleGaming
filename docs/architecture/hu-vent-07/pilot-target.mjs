import { pathToFileURL } from "node:url"

const original = "ixniekgyypunwpsuotbl"
const refPattern = /^[a-z0-9]{20}$/

export function verifyPilotTarget(env) {
  const ref = env.VENT_PILOT_REF
  const backup = env.VENT_BACKUP_REF
  if (!refPattern.test(ref ?? "") || !refPattern.test(backup ?? "")
      || ref === original || ref === backup || backup === original) throw new Error("PILOT_REF_REJECTED")
  const api = `https://${ref}.supabase.co`
  const host = `db.${ref}.supabase.co`
  if (env.VITE_SUPABASE_URL !== api || env.VENT_PILOT_DB_HOST !== host) throw new Error("PILOT_TARGET_MISMATCH")
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? "") || env.VITE_SUPABASE_ANON_KEY) {
    throw new Error("PILOT_PUBLIC_KEY_REQUIRED")
  }
  return { ref, api, host, port: 5432 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(JSON.stringify(verifyPilotTarget(process.env)) + "\n")
  } catch (error) {
    process.stderr.write(error.message + "\n")
    process.exitCode = 1
  }
}
