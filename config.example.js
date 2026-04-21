// Copy to config.js and fill in your Supabase project details.
// This file is loaded before Supabase / shared.js, so keep it tiny.
//
// The anon key is safe to expose (it's designed to be public and
// constrained by your RLS policies).
window.QB_CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT-REF.supabase.co",
  SUPABASE_ANON_KEY: "YOUR-ANON-KEY",
};
