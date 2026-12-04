/**
 * backend/db.js — Supabase PostgreSQL & HTTPS API Edition
 *
 * Uses @supabase/supabase-js over HTTPS (port 443) when SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_KEY) are set — ideal when outbound
 * PostgreSQL TCP ports (5432/6543) are blocked by a firewall.
 *
 * Falls back to direct pg (node-postgres) Pool using DATABASE_URL / DB_*
 * when Supabase HTTPS credentials are not configured.
 */

import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import pkg from 'pg';
import { createClient } from '@supabase/supabase-js';

const { Pool, types } = pkg;

// Ensure node-postgres parses TIMESTAMP WITHOUT TIME ZONE (OID 1114) as UTC
// so clients always receive an unambiguous UTC ISO string rather than local-shifted time.
types.setTypeParser(1114, (str) => (str ? `${str.replace(' ', 'T')}Z` : str));

function cleanValue(val) {
  if (val === undefined || val === null) return '';
  return String(val).trim().replace(/^["']|["']$/g, '').trim();
}

function parseJsonField(val, fallback) {
  if (val == null) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val || JSON.stringify(fallback));
    } catch {
      return fallback;
    }
  }
  return val;
}

function normalizeUtcTimestamp(val) {
  if (val == null) return val;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  const s = String(val).trim();
  if (!s) return s;
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) {
    return `${s.replace(' ', 'T')}Z`;
  }
  return s;
}

// ----------------------------------------------------------------------------
// Transport selection: Supabase HTTPS client vs direct pg Pool
// ----------------------------------------------------------------------------
const supabaseUrl = cleanValue(process.env.SUPABASE_URL);
const supabaseKey = cleanValue(
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY
);
const useSupabaseHttp = Boolean(supabaseUrl && supabaseKey);

export const supabase = useSupabaseHttp
  ? createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

let host = cleanValue(process.env.DB_HOST);
let portRaw = cleanValue(process.env.DB_PORT);
let database = cleanValue(process.env.DB_NAME);
let user = cleanValue(process.env.DB_USER);
let password = cleanValue(process.env.DB_PASSWORD);

if (process.env.DATABASE_URL) {
  try {
    const parsed = new URL(cleanValue(process.env.DATABASE_URL));
    if (!host) host = parsed.hostname;
    if (!portRaw) portRaw = parsed.port;
    if (!database && parsed.pathname) database = parsed.pathname.replace(/^\//, '');
    if (!user && parsed.username) user = decodeURIComponent(parsed.username);
    if (!password && parsed.password) password = decodeURIComponent(parsed.password);
  } catch (err) {
    console.warn('[db] Failed to parse DATABASE_URL:', err.message);
  }
}

const port = parseInt(portRaw || '5432', 10);
database = database || 'postgres';

const isLocalHost = host === '127.0.0.1' || host === 'localhost';
const useSsl = cleanValue(process.env.DB_SSL).toLowerCase() !== 'false' && !isLocalHost;
const sslConfig = useSsl ? { rejectUnauthorized: false } : false;

export const pool = useSupabaseHttp
  ? null
  : new Pool({
      host: host || undefined,
      port,
      database,
      user: user || undefined,
      password: password || undefined,
      ssl: sslConfig,
      max: parseInt(process.env.DB_POOL_MAX || '3', 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

if (pool) {
  pool.on('error', (err) => {
    console.error('[db] Unexpected pool error on idle client:', err.message);
  });
  if (!host || !user || !password) {
    console.warn('[db] Missing PostgreSQL configuration (set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, or DATABASE_URL / DB_* in backend/.env).');
  }
  console.log(`[db] PostgreSQL TCP pool configured for ${host || 'UNSET'}:${port}/${database} (ssl=${Boolean(sslConfig)})`);
} else {
  console.log(`[db] Supabase HTTPS client configured for ${supabaseUrl}`);
}

async function query(sql, params = []) {
  if (!pool) {
    throw new Error('pg Pool is disabled while running in Supabase HTTPS mode.');
  }
  const client = await pool.connect();
  try {
    const result = await client.query(sql, params);
    return result.rows;
  } finally {
    client.release();
  }
}

function assertSb({ data, error }, context) {
  if (error) {
    const err = new Error(`${context}: ${error.message}`);
    err.code = error.code;
    throw err;
  }
  return data;
}

function isMissingColumnError(err) {
  return err?.code === 'PGRST204' || /column .* does not exist|Could not find the .* column/i.test(err?.message || '');
}

function mapUserSummary(u) {
  if (!u) return null;
  return {
    id:            u.id,
    email:         u.email,
    role:          u.role,
    name:          u.full_name || u.name || '',
    businessGroup: u.business_group || '',
    employeeId:    u.employee_id || '',
    account:       u.account || '',
    createdAt:     normalizeUtcTimestamp(u.created_at),
  };
}

// ============================================================================
// SYSTEM & DIAGNOSTICS
// ============================================================================

export async function testDbConnection() {
  if (useSupabaseHttp) {
    const keyPreview = `${supabaseKey.slice(0, 6)}***${supabaseKey.slice(-4)} (length: ${supabaseKey.length})`;
    const config = {
      mode: 'supabase-https',
      url: supabaseUrl,
      keyPreview,
      ssl: true,
    };
    try {
      const { data, error } = await supabase.from('settings').select('id').limit(1);
      if (error) {
        return {
          success: false,
          config,
          error: { message: error.message, code: error.code, hint: error.hint },
        };
      }
      return {
        success: true,
        config,
        result: {
          connected: true,
          transport: 'HTTPS (443)',
          settingsRows: data?.length ?? 0,
        },
      };
    } catch (err) {
      return {
        success: false,
        config,
        error: { message: err.message, code: err.code },
      };
    }
  }

  const maskedPass = password
    ? `${password[0]}***${password.slice(-1)} (length: ${password.length})`
    : 'MISSING';
  const config = {
    mode: 'pg-tcp',
    host: host || 'MISSING',
    port,
    database,
    user: user || 'MISSING',
    passwordPreview: maskedPass,
    ssl: Boolean(sslConfig),
  };

  if (!host || !user || !password) {
    return {
      success: false,
      config,
      error: {
        message: 'Missing database credentials in environment variables (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, or DATABASE_URL / DB_*).',
        code: 'MISSING_CONFIG',
      },
    };
  }

  async function tryConnect(targetPort) {
    const testPool = new Pool({
      host,
      port: targetPort,
      database,
      user,
      password,
      ssl: sslConfig,
      connectionTimeoutMillis: 8000,
    });
    try {
      const client = await testPool.connect();
      try {
        const res = await client.query(
          'SELECT NOW() as now, current_user as "currentUser", current_database() as "currentDb"'
        );
        return { success: true, port: targetPort, result: res.rows[0] };
      } finally {
        client.release();
      }
    } catch (err) {
      return {
        success: false,
        port: targetPort,
        error: { message: err.message, code: err.code },
      };
    } finally {
      await testPool.end().catch(() => {});
    }
  }

  const primaryResult = await tryConnect(port);
  if (primaryResult.success) {
    return { success: true, config, result: primaryResult.result };
  }

  const alternatePort = port === 5432 ? 6543 : 5432;
  const altResult = await tryConnect(alternatePort);

  return {
    success: false,
    config,
    primaryPort: { port, ...primaryResult },
    alternatePort: { port: alternatePort, ...altResult },
    error: primaryResult.error,
  };
}

export async function writeAuditLog({ userId, action, entityType, entityId, oldValues, newValues, ipAddress, userAgent }) {
  try {
    if (useSupabaseHttp) {
      const { error } = await supabase.from('audit_log').insert({
        user_id:     userId || null,
        action:      action || 'UNKNOWN',
        entity_type: entityType || null,
        entity_id:   entityId ? String(entityId) : null,
        old_values:  oldValues || null,
        new_values:  newValues || null,
        ip_address:  ipAddress || null,
        user_agent:  userAgent || null,
      });
      if (error) console.warn('[audit] write failed:', error.message);
      return;
    }

    await query(
      `INSERT INTO audit_log (user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)`,
      [
        userId || null,
        action || 'UNKNOWN',
        entityType || null,
        entityId ? String(entityId) : null,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        ipAddress || null,
        userAgent || null,
      ]
    );
  } catch (err) {
    console.warn('[audit] write failed:', err.message);
  }
}

// ============================================================================
// USER METHODS
// ============================================================================

export async function getUsers() {
  if (useSupabaseHttp) {
    const rows = assertSb(
      await supabase.from('users').select('*').order('created_at', { ascending: false }),
      'getUsers'
    );
    return (rows || []).map((u) => ({
      id:             u.id,
      email:          u.email,
      role:           u.role,
      name:           u.name ?? u.full_name ?? '',
      full_name:      u.full_name ?? u.name ?? '',
      business_group: u.business_group ?? null,
      employee_id:    u.employee_id ?? null,
      account:        u.account ?? null,
      created_at:     normalizeUtcTimestamp(u.created_at),
    }));
  }
  const rows = await query('SELECT id, email, role, name, full_name, business_group, employee_id, account, created_at FROM users ORDER BY created_at DESC');
  return rows.map((u) => ({ ...u, created_at: normalizeUtcTimestamp(u.created_at) }));
}

export async function createUser(email, password, extraData = {}) {
  const normEmail = (email || '').toLowerCase().trim();
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);
  const id = 'user_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const name          = (extraData.name          || '').trim();
  const businessGroup = (extraData.businessGroup || '').trim();
  const employeeId    = (extraData.employeeId    || '').trim();
  const account       = (extraData.account       || '').trim();

  if (useSupabaseHttp) {
    const existing = assertSb(
      await supabase.from('users').select('id').ilike('email', normEmail).limit(1),
      'createUser lookup'
    );
    if (existing.length > 0) throw new Error('User already exists');

    assertSb(
      await supabase.from('users').insert({
        id,
        email:          normEmail,
        password_hash:  hashedPassword,
        role:           'user',
        full_name:      name || null,
        business_group: businessGroup || null,
        employee_id:    employeeId || null,
        account:        account || null,
        is_active:      true,
      }),
      'createUser insert'
    );
    return { id, email: normEmail, name, businessGroup, employeeId, account };
  }

  const existing = await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [normEmail]);
  if (existing.length > 0) throw new Error('User already exists');

  await query(
    `INSERT INTO users
       (id, email, password_hash, password, role, name, full_name, business_group, employee_id, account, is_active)
     VALUES ($1, $2, $3, $3, 'user', $4, $4, $5, $6, $7, true)`,
    [id, normEmail, hashedPassword, name || null, businessGroup || null, employeeId || null, account || null]
  );
  return { id, email: normEmail, name, businessGroup, employeeId, account };
}

export async function authenticateUser(email, password) {
  const normEmail = (email || '').toLowerCase().trim();

  if (useSupabaseHttp) {
    const rows = assertSb(
      await supabase.from('users').select('*').ilike('email', normEmail).eq('is_active', true).limit(1),
      'authenticateUser'
    );
    if (rows.length === 0) return null;
    const userRow = rows[0];

    const hashToCheck = userRow.password_hash || userRow.password;
    if (!hashToCheck) return null;
    const valid = await bcrypt.compare(password, hashToCheck);
    if (!valid) return null;

    await supabase
      .from('users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', userRow.id)
      .then(() => {}, () => {});

    return {
      id:            userRow.id,
      email:         userRow.email,
      role:          userRow.role,
      name:          userRow.full_name || userRow.name || '',
      businessGroup: userRow.business_group || '',
      employeeId:    userRow.employee_id || '',
      account:       userRow.account || '',
    };
  }

  const rows = await query('SELECT * FROM users WHERE LOWER(email) = LOWER($1) AND is_active = true', [normEmail]);
  if (rows.length === 0) return null;
  const userRow = rows[0];

  const hashToCheck = userRow.password_hash || userRow.password;
  if (!hashToCheck) return null;
  const valid = await bcrypt.compare(password, hashToCheck);
  if (!valid) return null;

  await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [userRow.id]).catch(() => {});

  return {
    id:            userRow.id,
    email:         userRow.email,
    role:          userRow.role,
    name:          userRow.full_name || userRow.name || '',
    businessGroup: userRow.business_group || '',
    employeeId:    userRow.employee_id || '',
    account:       userRow.account || '',
  };
}

export async function resetPasswordByEmailAndEmployeeId(email, employeeId, newPassword) {
  const normEmail = (email || '').toLowerCase().trim();
  const normEmpId = (employeeId || '').trim();
  if (!normEmail || !normEmpId || !newPassword) {
    return { success: false, message: 'Email, Employee ID, and new password are required' };
  }

  if (useSupabaseHttp) {
    const rows = assertSb(
      await supabase
        .from('users')
        .select('id, email, employee_id')
        .ilike('email', normEmail)
        .eq('is_active', true),
      'resetPassword lookup'
    );
    const matched = (rows || []).find(
      (r) => String(r.employee_id || '').trim().toLowerCase() === normEmpId.toLowerCase()
    );
    if (!matched) {
      return { success: false, message: 'No active account found matching that email and Employee ID' };
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    assertSb(
      await supabase
        .from('users')
        .update({ password_hash: hashedPassword, updated_at: new Date().toISOString() })
        .eq('id', matched.id),
      'resetPassword update'
    );

    await writeAuditLog({
      userId: matched.id,
      action: 'PASSWORD_RESET',
      entityType: 'user',
      entityId: matched.id,
      newValues: { email: matched.email, employeeId: matched.employee_id },
    });

    return { success: true, user: { id: matched.id, email: matched.email } };
  }

  const rows = await query(
    `SELECT id, email, employee_id
     FROM users
     WHERE LOWER(email) = LOWER($1)
       AND LOWER(TRIM(COALESCE(employee_id, ''))) = LOWER($2)
       AND is_active = true`,
    [normEmail, normEmpId]
  );

  if (rows.length === 0) {
    return { success: false, message: 'No active account found matching that email and Employee ID' };
  }

  const userRow = rows[0];
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(newPassword, salt);

  await query(
    `UPDATE users
     SET password_hash = $1,
         password = $1,
         updated_at = NOW()
     WHERE id = $2`,
    [hashedPassword, userRow.id]
  );

  await writeAuditLog({
    userId: userRow.id,
    action: 'PASSWORD_RESET',
    entityType: 'user',
    entityId: userRow.id,
    newValues: { email: userRow.email, employeeId: userRow.employee_id },
  });

  return { success: true, user: { id: userRow.id, email: userRow.email } };
}

export async function getUserById(id) {
  if (useSupabaseHttp) {
    const u = assertSb(
      await supabase.from('users').select('*').eq('id', id).maybeSingle(),
      'getUserById'
    );
    return mapUserSummary(u);
  }

  const rows = await query(
    'SELECT id, email, role, name, full_name, business_group, employee_id, account, created_at FROM users WHERE id = $1',
    [id]
  );
  return mapUserSummary(rows[0]);
}

export async function ensureAdminUser(passwordHash) {
  if (useSupabaseHttp) {
    const existing = assertSb(
      await supabase.from('users').select('*').eq('email', 'admin@sdlc.com').maybeSingle(),
      'ensureAdminUser lookup'
    );
    if (!existing) {
      assertSb(
        await supabase.from('users').insert({
          id:            'admin_user',
          email:         'admin@sdlc.com',
          password_hash: passwordHash,
          role:          'admin',
          full_name:     'System Administrator',
          is_active:     true,
        }),
        'ensureAdminUser insert'
      );
      return { id: 'admin_user', email: 'admin@sdlc.com', role: 'admin', name: 'System Administrator' };
    }
    return { id: existing.id, email: existing.email, role: existing.role, name: existing.full_name || existing.name || '' };
  }

  const rows = await query("SELECT * FROM users WHERE email = 'admin@sdlc.com'");
  if (rows.length === 0) {
    await query(
      `INSERT INTO users (id, email, password_hash, password, role, full_name, name, is_active)
       VALUES ('admin_user', 'admin@sdlc.com', $1, $1, 'admin', 'System Administrator', 'System Administrator', true)`,
      [passwordHash]
    );
    return { id: 'admin_user', email: 'admin@sdlc.com', role: 'admin', name: 'System Administrator' };
  }
  const row = rows[0];
  return { id: row.id, email: row.email, role: row.role, name: row.full_name || row.name || '' };
}

export async function updateUserProfile(userId, name) {
  if (useSupabaseHttp) {
    assertSb(
      await supabase
        .from('users')
        .update({ full_name: name, updated_at: new Date().toISOString() })
        .eq('id', userId),
      'updateUserProfile'
    );
    return getUserById(userId);
  }

  await query('UPDATE users SET name = $1, full_name = $1, updated_at = NOW() WHERE id = $2', [name, userId]);
  return getUserById(userId);
}

// ============================================================================
// ASSESSMENT METHODS
// ============================================================================

export async function getAssessments(userId = null) {
  if (useSupabaseHttp) {
    let req = supabase.from('assessments').select('*').order('created_at', { ascending: false });
    if (userId) req = req.eq('user_id', userId);
    const rows = assertSb(await req, 'getAssessments');
    return (rows || []).map(parseAssessmentRow);
  }

  const rows = userId
    ? await query('SELECT * FROM assessments WHERE user_id = $1 ORDER BY created_at DESC', [userId])
    : await query('SELECT * FROM assessments ORDER BY created_at DESC');
  return rows.map(parseAssessmentRow);
}

export async function getAssessmentById(id) {
  if (useSupabaseHttp) {
    const row = assertSb(
      await supabase.from('assessments').select('*').eq('id', id).maybeSingle(),
      'getAssessmentById'
    );
    return parseAssessmentRow(row);
  }

  const rows = await query('SELECT * FROM assessments WHERE id = $1', [id]);
  if (rows.length === 0) return null;
  return parseAssessmentRow(rows[0]);
}

export async function saveAssessment(assessmentData) {
  const id = assessmentData.id || 'asm_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const framework    = assessmentData.framework || 'SDLC';
  const overallScore = parseFloat(assessmentData.overallScore || 0);

  if (useSupabaseHttp) {
    const existing = assertSb(
      await supabase.from('assessments').select('id').eq('id', id).maybeSingle(),
      'saveAssessment lookup'
    );

    const answeredCount = Object.values(assessmentData.answers || {}).filter(
      (a) => a && a.level !== null && a.level !== undefined
    ).length;

    const corePayload = {
      user_id:          assessmentData.userId || assessmentData.user_id,
      project_name:     assessmentData.projectName || assessmentData.project_name || '',
      framework,
      answers:          assessmentData.answers || {},
      scores:           assessmentData.scores || {},
      overall_score:    overallScore,
      remarks:          assessmentData.remarks || null,
      remarks_provider: assessmentData.remarksProvider || assessmentData.remarks_provider || null,
    };
    const extendedPayload = {
      ...corePayload,
      user_email:   assessmentData.userEmail || assessmentData.user_email || '',
      feedback:     assessmentData.feedback || null,
      answer_count: answeredCount,
    };

    const writePayload = async (payload) => {
      if (existing) {
        return supabase
          .from('assessments')
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq('id', id);
      }
      return supabase.from('assessments').insert({ id, ...payload });
    };

    let res = await writePayload(extendedPayload);
    if (res.error && isMissingColumnError(res.error)) {
      res = await writePayload(corePayload);
    }
    assertSb(res, 'saveAssessment write');
    return getAssessmentById(id);
  }

  const answers  = JSON.stringify(assessmentData.answers  || {});
  const scores   = JSON.stringify(assessmentData.scores   || {});
  const feedback = JSON.stringify(assessmentData.feedback || null);

  const existing = await query('SELECT id FROM assessments WHERE id = $1', [id]);
  if (existing.length > 0) {
    await query(`
      UPDATE assessments
      SET user_id=$1, user_email=$2, project_name=$3, framework=$4, answers=$5::jsonb,
          scores=$6::jsonb, overall_score=$7, remarks=$8, remarks_provider=$9,
          feedback=$10::jsonb, updated_at=NOW()
      WHERE id=$11
    `, [
      assessmentData.userId || assessmentData.user_id,
      assessmentData.userEmail || assessmentData.user_email || '',
      assessmentData.projectName || assessmentData.project_name || '',
      framework, answers, scores, overallScore,
      assessmentData.remarks || null,
      assessmentData.remarksProvider || assessmentData.remarks_provider || null,
      feedback, id
    ]);
  } else {
    await query(`
      INSERT INTO assessments
        (id, user_id, user_email, project_name, framework, answers, scores, overall_score,
         remarks, remarks_provider, feedback)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11::jsonb)
    `, [
      id,
      assessmentData.userId || assessmentData.user_id,
      assessmentData.userEmail || assessmentData.user_email || '',
      assessmentData.projectName || assessmentData.project_name || '',
      framework, answers, scores, overallScore,
      assessmentData.remarks || null,
      assessmentData.remarksProvider || assessmentData.remarks_provider || null,
      feedback
    ]);
  }
  return getAssessmentById(id);
}

function parseAssessmentRow(row) {
  if (!row) return null;
  const scores = parseJsonField(row.scores, {});
  let overallScore = row.overall_score != null ? parseInt(row.overall_score, 10) : null;
  if (overallScore == null) {
    const vals = Object.values(scores);
    const avg  = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    overallScore = Math.round((avg / 5) * 100);
  }
  return {
    id:              row.id,
    userId:          row.user_id,
    userEmail:       row.user_email,
    projectName:     row.project_name,
    framework:       row.framework || 'SDLC',
    answers:         parseJsonField(row.answers, {}),
    scores,
    overallScore,
    remarks:         row.remarks,
    remarksProvider: row.remarks_provider,
    feedback:        parseJsonField(row.feedback, null),
    createdAt:       normalizeUtcTimestamp(row.created_at),
    updatedAt:       normalizeUtcTimestamp(row.updated_at)
  };
}

// ============================================================================
// FEEDBACK METHODS
// ============================================================================

export async function getFeedback() {
  let rows;
  if (useSupabaseHttp) {
    rows = assertSb(
      await supabase.from('feedback').select('*').order('created_at', { ascending: false }),
      'getFeedback'
    ) || [];
  } else {
    rows = await query('SELECT * FROM feedback ORDER BY created_at DESC');
  }
  return rows.map((f) => ({
    ...f,
    created_at: normalizeUtcTimestamp(f.created_at),
    updated_at: normalizeUtcTimestamp(f.updated_at),
  }));
}

export async function saveFeedback(feedbackData) {
  const id = 'fb_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const rating = parseInt(feedbackData.rating || 3, 10);

  if (useSupabaseHttp) {
    const corePayload = {
      id,
      assessment_id: feedbackData.assessmentId,
      user_id:       feedbackData.userId,
      rating,
      comments:      feedbackData.comments || '',
      updated_at:    new Date().toISOString(),
    };
    const extendedPayload = {
      ...corePayload,
      user_email: feedbackData.userEmail || '',
    };

    let res = await supabase
      .from('feedback')
      .upsert(extendedPayload, { onConflict: 'assessment_id,user_id' });
    if (res.error && isMissingColumnError(res.error)) {
      res = await supabase
        .from('feedback')
        .upsert(corePayload, { onConflict: 'assessment_id,user_id' });
    }
    assertSb(res, 'saveFeedback');
  } else {
    await query(
      `INSERT INTO feedback (id, assessment_id, user_id, user_email, rating, comments, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (assessment_id, user_id)
       DO UPDATE SET rating = EXCLUDED.rating,
                     comments = EXCLUDED.comments,
                     updated_at = NOW()`,
      [id, feedbackData.assessmentId, feedbackData.userId, feedbackData.userEmail || '', rating, feedbackData.comments || '']
    );
  }

  return {
    id,
    assessmentId: feedbackData.assessmentId,
    userId:       feedbackData.userId,
    userEmail:    feedbackData.userEmail,
    rating:       feedbackData.rating,
    comments:     feedbackData.comments,
    createdAt:    new Date().toISOString()
  };
}

// ============================================================================
// QUESTION METHODS
// ============================================================================

export async function getQuestions(framework = null) {
  let rows;
  if (useSupabaseHttp) {
    let req = supabase.from('questions').select('*').order('id', { ascending: true });
    if (framework) req = req.ilike('framework', framework);
    rows = assertSb(await req, 'getQuestions') || [];
  } else {
    rows = framework
      ? await query('SELECT * FROM questions WHERE UPPER(framework) = UPPER($1) ORDER BY id ASC', [framework])
      : await query('SELECT * FROM questions ORDER BY id ASC');
  }

  return rows.map((row) => ({
    id:           row.id,
    framework:    row.framework || 'SDLC',
    area:         row.area,
    subArea:      row.sub_area,
    practice:     row.practice,
    type:         row.type || row.question_type || 'extent',
    questionText: row.question_text
  }));
}

export async function saveQuestion(questionData) {
  const framework = (questionData.framework || 'SDLC').toUpperCase();
  const qType = questionData.type || 'extent';

  if (useSupabaseHttp) {
    const corePayload = {
      area:          questionData.area,
      sub_area:      questionData.subArea,
      practice:      questionData.practice,
      question_type: qType,
      question_text: questionData.questionText,
    };

    if (questionData.id) {
      const existing = assertSb(
        await supabase.from('questions').select('id').eq('id', questionData.id).maybeSingle(),
        'saveQuestion lookup'
      );
      if (existing) {
        assertSb(
          await supabase
            .from('questions')
            .update({ ...corePayload, updated_at: new Date().toISOString() })
            .eq('id', questionData.id),
          'saveQuestion update'
        );
        return true;
      }
    }

    assertSb(
      await supabase.from('questions').insert({ framework, ...corePayload }),
      'saveQuestion insert'
    );
    return true;
  }

  if (questionData.id) {
    const existing = await query('SELECT id FROM questions WHERE id = $1', [questionData.id]);
    if (existing.length > 0) {
      await query(
        `UPDATE questions
         SET area=$1, sub_area=$2, practice=$3, question_type=$4, type=$4, question_text=$5, updated_at=NOW()
         WHERE id=$6`,
        [questionData.area, questionData.subArea, questionData.practice,
         qType, questionData.questionText, questionData.id]
      );
      return true;
    }
  }
  await query(
    `INSERT INTO questions (framework, area, sub_area, practice, question_type, type, question_text)
     VALUES ($1, $2, $3, $4, $5, $5, $6)`,
    [framework, questionData.area, questionData.subArea, questionData.practice,
     qType, questionData.questionText]
  );
  return true;
}

export async function deleteQuestion(id) {
  const numId = parseInt(id, 10);
  if (useSupabaseHttp) {
    const rows = assertSb(
      await supabase.from('questions').delete().eq('id', numId).select('id'),
      'deleteQuestion'
    );
    return (rows || []).length > 0;
  }

  const rows = await query('DELETE FROM questions WHERE id = $1 RETURNING id', [numId]);
  return rows.length > 0;
}

// ============================================================================
// SETTINGS METHODS
// ============================================================================

export async function getSettings() {
  let row = null;
  if (useSupabaseHttp) {
    row = assertSb(
      await supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
      'getSettings'
    );
  } else {
    const rows = await query('SELECT * FROM settings WHERE id = 1');
    row = rows[0] || null;
  }

  const apiKeys      = row ? parseJsonField(row.api_keys, { openai: '', gemini: '', claude: '' }) : { openai: '', gemini: '', claude: '' };
  const apiEndpoints = row ? parseJsonField(row.api_endpoints, { openai: '', gemini: '', claude: '', ollama: '' }) : { openai: '', gemini: '', claude: '', ollama: '' };

  const activeAIProvider =
    process.env.ACTIVE_AI_PROVIDER ||
    (row ? row.active_ai_provider : null) ||
    'gemini';

  if (process.env.OPENAI_API_KEY) apiKeys.openai = process.env.OPENAI_API_KEY;
  if (process.env.GEMINI_API_KEY) apiKeys.gemini = process.env.GEMINI_API_KEY;
  if (process.env.CLAUDE_API_KEY) apiKeys.claude = process.env.CLAUDE_API_KEY;

  return {
    activeAIProvider,
    apiKeys,
    ollamaUrl:   (row ? row.ollama_url   : null) || process.env.OLLAMA_URL   || 'http://localhost:11434',
    ollamaModel: (row ? row.ollama_model : null) || process.env.OLLAMA_MODEL || 'llama3',
    apiEndpoints,
  };
}

export async function updateSettings(settingsData) {
  const current = await getSettings();
  const merged  = { ...current, ...settingsData };
  const apiKeysObj      = merged.apiKeys      || { openai: '', gemini: '', claude: '' };
  const apiEndpointsObj = merged.apiEndpoints || { openai: '', gemini: '', claude: '', ollama: '' };

  if (useSupabaseHttp) {
    assertSb(
      await supabase.from('settings').upsert(
        {
          id:                 1,
          active_ai_provider: merged.activeAIProvider || 'gemini',
          api_keys:           apiKeysObj,
          ollama_url:         merged.ollamaUrl || 'http://localhost:11434',
          ollama_model:       merged.ollamaModel || 'llama3',
          api_endpoints:      apiEndpointsObj,
          updated_at:         new Date().toISOString(),
        },
        { onConflict: 'id' }
      ),
      'updateSettings'
    );
    return getSettings();
  }

  await query(`
    INSERT INTO settings (id, active_ai_provider, api_keys, ollama_url, ollama_model, api_endpoints, updated_at)
    VALUES (1, $1, $2::jsonb, $3, $4, $5::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET
      active_ai_provider = EXCLUDED.active_ai_provider,
      api_keys           = EXCLUDED.api_keys,
      ollama_url         = EXCLUDED.ollama_url,
      ollama_model       = EXCLUDED.ollama_model,
      api_endpoints      = EXCLUDED.api_endpoints,
      updated_at         = NOW()
  `, [
    merged.activeAIProvider || 'gemini',
    JSON.stringify(apiKeysObj),
    merged.ollamaUrl || 'http://localhost:11434',
    merged.ollamaModel || 'llama3',
    JSON.stringify(apiEndpointsObj)
  ]);
  return getSettings();
}

export async function updateAssessmentRemarks(id, remarks, provider) {
  if (useSupabaseHttp) {
    assertSb(
      await supabase
        .from('assessments')
        .update({
          remarks,
          remarks_provider: provider || 'AI',
          updated_at:       new Date().toISOString(),
        })
        .eq('id', id),
      'updateAssessmentRemarks'
    );
    return getAssessmentById(id);
  }

  await query(
    'UPDATE assessments SET remarks = $1, remarks_provider = $2, updated_at = NOW() WHERE id = $3',
    [remarks, provider || 'AI', id]
  );
  return getAssessmentById(id);
}

// ============================================================================
// ASSESSMENT REPORT METHODS
// ============================================================================

export async function createReport(assessmentId, promptVersion = 'v1.0') {
  if (useSupabaseHttp) {
    const row = assertSb(
      await supabase
        .from('assessment_reports')
        .insert({
          assessment_id:     assessmentId,
          generation_status: 'pending',
          prompt_version:    promptVersion,
        })
        .select('*')
        .single(),
      'createReport'
    );
    return parseReportRow(row);
  }

  const rows = await query(`
    INSERT INTO assessment_reports (assessment_id, generation_status, prompt_version)
    VALUES ($1, 'pending', $2)
    RETURNING *
  `, [assessmentId, promptVersion]);
  return parseReportRow(rows[0]);
}

export async function updateReport(reportId, updates) {
  const allowed = ['generation_status', 'report_json', 'provider', 'model', 'prompt_version'];
  const fields  = Object.keys(updates).filter(k => allowed.includes(k));
  if (fields.length === 0) return getReportById(reportId);

  if (useSupabaseHttp) {
    const patch = { updated_at: new Date().toISOString() };
    for (const f of fields) {
      const v = updates[f];
      patch[f] = (f === 'report_json' && typeof v === 'string') ? parseJsonField(v, null) : v;
    }
    const row = assertSb(
      await supabase
        .from('assessment_reports')
        .update(patch)
        .eq('id', reportId)
        .select('*')
        .maybeSingle(),
      'updateReport'
    );
    return row ? parseReportRow(row) : getReportById(reportId);
  }

  const setClauses = fields.map((f, i) => f + ' = $' + (i + 1)).join(', ');
  const values = fields.map(f => {
    const v = updates[f];
    return (f === 'report_json' && typeof v === 'object') ? JSON.stringify(v) : v;
  });
  values.push(reportId);

  const rows = await query(
    'UPDATE assessment_reports SET ' + setClauses + ', updated_at = NOW() WHERE id = $' + values.length + ' RETURNING *',
    values
  );
  return rows.length > 0 ? parseReportRow(rows[0]) : getReportById(reportId);
}

export async function getLatestReport(assessmentId) {
  if (useSupabaseHttp) {
    const row = assertSb(
      await supabase
        .from('assessment_reports')
        .select('*')
        .eq('assessment_id', assessmentId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      'getLatestReport'
    );
    return parseReportRow(row);
  }

  const rows = await query(`
    SELECT * FROM assessment_reports
    WHERE assessment_id = $1
    ORDER BY created_at DESC
    LIMIT 1
  `, [assessmentId]);
  if (rows.length === 0) return null;
  return parseReportRow(rows[0]);
}

export async function getReportById(reportId) {
  if (useSupabaseHttp) {
    const row = assertSb(
      await supabase.from('assessment_reports').select('*').eq('id', reportId).maybeSingle(),
      'getReportById'
    );
    return parseReportRow(row);
  }

  const rows = await query('SELECT * FROM assessment_reports WHERE id = $1', [reportId]);
  if (rows.length === 0) return null;
  return parseReportRow(rows[0]);
}

function parseReportRow(row) {
  if (!row) return null;
  return {
    id:               row.id,
    assessmentId:     row.assessment_id,
    provider:         row.provider,
    model:            row.model,
    promptVersion:    row.prompt_version,
    reportJson:       parseJsonField(row.report_json, null),
    generationStatus: row.generation_status,
    createdAt:        normalizeUtcTimestamp(row.created_at),
    updatedAt:        normalizeUtcTimestamp(row.updated_at),
  };
}

// ============================================================================
// ASSESSMENT TRANSCRIPT METHODS (Backend & Admin-Only Audit Storage)
// ============================================================================

function parseTranscriptRow(row) {
  if (!row) return null;
  return {
    id:              row.id,
    assessmentId:    row.assessment_id,
    framework:       row.framework || 'SDLC',
    transcriptText:  row.transcript_text || '',
    segmentsJson:    parseJsonField(row.segments_json, []),
    whisperProvider: row.whisper_provider || '',
    whisperModel:    row.whisper_model || '',
    createdAt:       normalizeUtcTimestamp(row.created_at),
  };
}

export async function saveAssessmentTranscript({
  assessmentId,
  framework = 'SDLC',
  transcriptText,
  segmentsJson = [],
  whisperProvider,
  whisperModel = '',
}) {
  if (useSupabaseHttp) {
    const row = assertSb(
      await supabase
        .from('assessment_transcripts')
        .upsert(
          {
            assessment_id:    assessmentId,
            framework:        String(framework || 'SDLC').toUpperCase(),
            transcript_text:  String(transcriptText || ''),
            segments_json:    Array.isArray(segmentsJson) ? segmentsJson : [],
            whisper_provider: String(whisperProvider || 'unknown'),
            whisper_model:    whisperModel || null,
          },
          { onConflict: 'assessment_id' }
        )
        .select('*')
        .single(),
      'saveAssessmentTranscript'
    );
    return parseTranscriptRow(row);
  }

  const rows = await query(`
    INSERT INTO assessment_transcripts (
      assessment_id, framework, transcript_text, segments_json, whisper_provider, whisper_model
    )
    VALUES ($1, $2, $3, $4::jsonb, $5, $6)
    ON CONFLICT (assessment_id) DO UPDATE SET
      framework        = EXCLUDED.framework,
      transcript_text  = EXCLUDED.transcript_text,
      segments_json    = EXCLUDED.segments_json,
      whisper_provider = EXCLUDED.whisper_provider,
      whisper_model    = EXCLUDED.whisper_model
    RETURNING *
  `, [
    assessmentId,
    String(framework || 'SDLC').toUpperCase(),
    String(transcriptText || ''),
    JSON.stringify(Array.isArray(segmentsJson) ? segmentsJson : []),
    String(whisperProvider || 'unknown'),
    whisperModel || null,
  ]);
  return parseTranscriptRow(rows[0]);
}

export async function getAssessmentTranscripts(limit = 50) {
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
  if (useSupabaseHttp) {
    const rows = assertSb(
      await supabase
        .from('assessment_transcripts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(safeLimit),
      'getAssessmentTranscripts'
    );
    return (rows || []).map(parseTranscriptRow);
  }

  const rows = await query(
    'SELECT * FROM assessment_transcripts ORDER BY created_at DESC LIMIT $1',
    [safeLimit]
  );
  return rows.map(parseTranscriptRow);
}

export async function getAssessmentTranscriptByAssessmentId(assessmentId) {
  if (useSupabaseHttp) {
    const row = assertSb(
      await supabase
        .from('assessment_transcripts')
        .select('*')
        .eq('assessment_id', assessmentId)
        .maybeSingle(),
      'getAssessmentTranscriptByAssessmentId'
    );
    return parseTranscriptRow(row);
  }

  const rows = await query(
    'SELECT * FROM assessment_transcripts WHERE assessment_id = $1',
    [assessmentId]
  );
  if (rows.length === 0) return null;
  return parseTranscriptRow(rows[0]);
}
