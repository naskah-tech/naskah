import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://dcxcwcmfirejpkidfxaq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_lw-Ls_kBEvKRKUuV1-isWA_eoF1DO3s";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);