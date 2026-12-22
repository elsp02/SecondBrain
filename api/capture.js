import { createClient } from '@supabase/supabase-js';
import { createCaptureHandler } from './_lib/capture.js';

// Toleriert versehentlich mitkopiertes /rest/v1/ am Ende
const url = process.env.SUPABASE_URL?.trim().replace(/\/(rest\/v1\/?)?$/, '').replace(/\/+$/, '');
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const db = url && serviceKey
  ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

export default createCaptureHandler(db);
