const FUNCTIONS_BASE =
  import.meta.env.VITE_SUPABASE_FUNCTIONS_URL ||
  "https://xtvuwjwfwpqnlpnlbrlw.supabase.co/functions/v1";

const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_UdsiaPPSdSSmIhQo0WBc1g_H30vRWYx";

export async function ragFetch(fnPath, options = {}) {
  const url = `${FUNCTIONS_BASE}/${fnPath}`;
  const headers = {
    "Content-Type": "application/json",
    apikey: SUPABASE_PUBLISHABLE_KEY,
    ...(options.headers || {}),
  };
  return fetch(url, { ...options, headers });
}
