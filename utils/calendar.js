// 手机系统日历：把约定写进系统日历，由系统自己弹提醒
// iPhone 和安卓都走系统自带日历，不依赖微信推送

const REMIND_HOUR = 9;        // 约定当天上午 9 点提醒
const REMIND_MINUTE = 0;

// 把 YYYY-MM-DD 解析成本地时间（不能用 Date 字符串解析，会按 UTC 算）
function parseDate(dateStr) {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const [y, m, d] = parts;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, m - 1, d, REMIND_HOUR, REMIND_MINUTE, 0, 0);
  if (isNaN(date.getTime())) return null;
  // JS 会把 2月30日 进位成 3月2日，这里拦掉
  if (date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

// 基础库 2.15.0 起支持
function isSupported() {
  return typeof wx.addPhoneCalendar === 'function';
}

// 加到系统日历
function addToCalendar(record) {
  return new Promise((resolve) => {
    if (!record || !record.date) {
      resolve({ ok: false, reason: 'no-date' });
      return;
    }
    if (!isSupported()) {
      resolve({ ok: false, reason: 'unsupported' });
      return;
    }
    const start = parseDate(record.date);
    if (!start) {
      resolve({ ok: false, reason: 'bad-date' });
      return;
    }
    const startTime = Math.floor(start.getTime() / 1000);
    // 留一小时，避免日程在日历里显示成一个点
    const endTime = startTime + 3600;
    const isFriend = record.mode === 'friend';
    wx.addPhoneCalendar({
      title: record.title || '约定',
      startTime,
      endTime,
      allDay: false,
      description: isFriend
        ? '和朋友的约定。做到了就回「我们约好」标记兑现。'
        : '给自己的约定。做到了就回「我们约好」标记兑现。',
      alarm: true,
      alarmOffset: 0,
      success: () => resolve({ ok: true }),
      fail: (err) => {
        const msg = err && err.errMsg ? String(err.errMsg) : '';
        // 用户在系统弹窗里点了取消
        if (msg.indexOf('cancel') >= 0) resolve({ ok: false, reason: 'cancelled' });
        else resolve({ ok: false, reason: 'failed', message: msg });
      }
    });
  });
}

module.exports = { addToCalendar, isSupported, parseDate };
