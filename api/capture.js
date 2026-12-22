import { createClient } from '@supabase/supabase-js';
import { createCaptureHandler } from './_lib/capture.js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const db = url && serviceKey
  ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

export default createCaptureHandler(db);
