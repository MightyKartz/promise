// 数据层：云端存储（数据库 + 文件存储），带本地缓存兜底
const { cloud } = require('./cloud');

const CACHE_KEY = 'womenuhao.cache.v1';
const SESSION_KEY = 'womenuhao.session.v1';

// 状态分两个阶段：
//   约 —— pending（等朋友回应）/ active（约定成立）/ declined / cancelled
//   做 —— complete（已兑现）
// active 只代表「约好了」，不代表「做到了」，文案上必须区分。
const STATUS_LABELS = {
  pending: '等朋友回应',
  active: '已约好',
  complete: '已兑现',
  declined: '没约成',
  cancelled: '已撤回'
};

// ---------- 会话 ----------

function getCachedSession() {
  try {
    return wx.getStorageSync(SESSION_KEY) || null;
  } catch (e) {
    return null;
  }
}

function setCachedSession(session) {
  try {
    wx.setStorageSync(SESSION_KEY, session || null);
  } catch (e) {}
}

async function getSession() {
  try {
    const { data, error } = await cloud.auth.getSession();
    if (error) return getCachedSession();
    if (data) setCachedSession(data);
    return data || getCachedSession();
  } catch (e) {
    return getCachedSession();
  }
}

// 微信登录：小程序只能用 wx.login 换取会话
function loginWithWechat() {
  return new Promise((resolve) => {
    wx.login({
      async success({ code }) {
        try {
          const appid = wx.getAccountInfoSync().miniProgram.appId;
          const { data, error } = await cloud.auth.signInWithWechat(code, appid);
          if (error) {
            console.error('[拉钩钩] login failed', JSON.stringify({
              stage: 'wechat-login-handler',
              message: error.message
            }));
            resolve(null);
            return;
          }
          setCachedSession(data);
          resolve(data);
        } catch (err) {
          console.error('[拉钩钩] login failed', JSON.stringify({
            stage: 'wechat-login-handler',
            message: err && err.message ? err.message : '微信登录失败，请重试'
          }));
          resolve(null);
        }
      },
      fail(err) {
        console.error('[拉钩钩] login failed', JSON.stringify({
          stage: 'wx.login',
          message: err && err.errMsg ? err.errMsg : 'wx.login failed'
        }));
        resolve(null);
      }
    });
  });
}

async function ensureSession() {
  const existing = await getSession();
  if (existing && existing.user) return existing;
  return loginWithWechat();
}

function currentUserName(session) {
  if (!session || !session.user) return null;
  return session.user.name || null;
}

// ---------- 工具 ----------

function makeShareCode() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function blankDraft() {
  return { title: '', mode: 'self', date: '' };
}

function statusLabel(record) {
  if (!record) return '';
  // 自己的约定没有「约」这一步，立下即成立，所以 active 直接说还没做到
  if (record.mode === 'self' && record.status === 'active') return '还没做到';
  return STATUS_LABELS[record.status] || '';
}

function displayDate(date) {
  if (!date) return '';
  const parts = String(date).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return '';
  return parts[0] + '年' + parts[1] + '月' + parts[2] + '日';
}

function todayString() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(v => String(v).padStart(2, '0')).join('-');
}

// 数据库行 → 页面用的记录对象
function fromRow(row) {
  if (!row) return null;
  return {
    id: row.share_code,
    shareCode: row.share_code,
    title: row.title,
    mode: row.mode,
    date: row.promise_date || '',
    status: row.status,
    note: row.note || '',
    photos: Array.isArray(row.photos) ? row.photos : [],
    completedAt: row.completed_at || '',
    completionOrder: row.completion_order || 0,
    ownerId: row.owner_id,
    ownerName: row.owner_name || '',
    partnerId: row.partner_id || '',
    partnerName: row.partner_name || '',
    createdAt: row.created_at
  };
}

// ---------- 缓存 ----------

function loadCache() {
  try {
    const saved = wx.getStorageSync(CACHE_KEY);
    if (Array.isArray(saved)) return saved;
  } catch (e) {}
  return [];
}

function saveCache(records) {
  try {
    wx.setStorageSync(CACHE_KEY, records);
  } catch (e) {}
}

// ---------- 约定：读 ----------

// 我发起的 + 别人发给我的（我参与的）
async function fetchMyPromises() {
  const session = await ensureSession();
  if (!session || !session.user) return loadCache();
  try {
    const { data, error } = await cloud.database
      .from('promises')
      .select('*')
      .or('owner_id.eq.' + session.user.id + ',partner_id.eq.' + session.user.id)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      console.error('[拉钩钩] fetch failed', JSON.stringify({ stage: 'fetchMyPromises', message: error.message }));
      return loadCache();
    }
    const records = (data || []).map(fromRow);
    saveCache(records);
    return records;
  } catch (e) {
    return loadCache();
  }
}

// 通过分享码读单条（朋友点开邀请用）
async function fetchByShareCode(shareCode) {
  if (!shareCode) return null;
  try {
    const { data, error } = await cloud.database
      .from('promises')
      .select('*')
      .eq('share_code', shareCode)
      .maybeSingle();
    if (error) {
      console.error('[拉钩钩] fetch failed', JSON.stringify({ stage: 'fetchByShareCode', message: error.message }));
      return null;
    }
    return fromRow(data);
  } catch (e) {
    return null;
  }
}

// ---------- 约定：写 ----------

async function createPromise(draft) {
  const session = await ensureSession();
  if (!session || !session.user) throw new Error('请先登录');
  const row = {
    share_code: makeShareCode(),
    owner_name: currentUserName(session),
    title: String(draft.title || '').trim(),
    mode: draft.mode === 'friend' ? 'friend' : 'self',
    promise_date: draft.date || null,
    status: draft.mode === 'friend' ? 'pending' : 'active'
  };
  const { data, error } = await cloud.database.from('promises').insert(row).select();
  if (error) throw new Error(error.message);
  return fromRow(data && data[0]);
}

async function cancelInvite(shareCode) {
  const { data, error } = await cloud.database
    .from('promises')
    .update({ status: 'cancelled' })
    .eq('share_code', shareCode)
    .select();
  if (error) throw new Error(error.message);
  const affected = Array.isArray(data) ? data : [];
  if (affected.length === 0) throw new Error('这个约定不是你的，无法撤回');
  return fromRow(affected[0]);
}

// 朋友回应邀请（走 SECURITY DEFINER 函数，只允许改状态）
async function respondToInvite(shareCode, action) {
  const session = await ensureSession();
  if (!session || !session.user) throw new Error('请先登录');
  const { data, error } = await cloud.database.rpc('respond_to_promise', {
    p_share_code: shareCode,
    p_action: action,
    p_partner_name: currentUserName(session)
  });
  if (error) throw new Error(error.message);
  return fromRow(data);
}

async function completePromise(shareCode, note, photos) {
  const session = await ensureSession();
  if (!session || !session.user) throw new Error('请先登录');
  // 走 SECURITY DEFINER 函数：发起人和朋友都能标记兑现
  const { data, error } = await cloud.database.rpc('complete_promise', {
    p_share_code: shareCode,
    p_note: note || '',
    p_photos: photos || [],
    p_completed_at: todayString()
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('这个约定现在不能标记兑现');
  return fromRow(data);
}

// ---------- 照片上传 ----------

function readFileAsArrayBuffer(path) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath: path,
      success: res => resolve(res.data),
      fail: reject
    });
  });
}

function guessContentType(path) {
  const lower = String(path || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

// 上传到 shared 目录：所有登录用户可读，兑现的照片对方也能看到
async function uploadPhoto(tempPath) {
  const session = await ensureSession();
  if (!session || !session.user) throw new Error('请先登录');
  const buffer = await readFileAsArrayBuffer(tempPath);
  const path = cloud.storage.sharedPath(
    session.user.id,
    'photos/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg'
  );
  const result = await cloud.storage.upload(path, buffer, {
    contentType: guessContentType(tempPath),
    upsert: false
  });
  if (result.error) throw new Error(result.error.message);
  return path;
}

// 批量上传，返回可访问的签名 URL
async function uploadPhotos(tempPaths) {
  const paths = [];
  for (const p of tempPaths) {
    paths.push(await uploadPhoto(p));
  }
  if (!paths.length) return [];
  const signed = await cloud.storage.createSignedUrls(paths, 3600);
  if (signed.error) throw new Error(signed.error.message);
  const list = Array.isArray(signed.data) ? signed.data : [];
  return list.map(item => (item && item.signedUrl) ? item.signedUrl : '').filter(Boolean);
}

module.exports = {
  getSession, ensureSession, loginWithWechat, currentUserName,
  getCachedSessionSync: getCachedSession,
  blankDraft, statusLabel, displayDate, todayString, makeShareCode,
  fetchMyPromises, fetchByShareCode, loadCache,
  createPromise, cancelInvite, respondToInvite, completePromise,
  uploadPhotos,
  STATUS_LABELS
};
