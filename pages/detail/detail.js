const app = getApp();
const store = require('../../utils/store');
const calendar = require('../../utils/calendar');

const MAX_PHOTOS = 3;

Page({
  data: {
    record: null,
    statusText: '',
    metaText: '',
    completedText: '',
    isSuccess: false,
    celebrating: false,
    editing: false,
    note: '',
    photos: [],
    uploading: false,
    submitting: false,
    showActions: false,
    isMine: false,
    tagClass: '',
    canAddCalendar: false,
    calendarAdded: false
  },

  shareCode: '',

  async onLoad(options) {
    this.shareCode = options.id || '';
    this.pendingSuccess = options.success === '1';
    this.pendingCelebrate = options.celebrate === '1';
    // 先用本地缓存渲染，再拉云端
    const cached = (app.globalData.records || []).find(r => r.id === this.shareCode);
    if (cached) this.applyRecord(cached);
    await this.refresh();
  },

  onShow() {
    if (this.hasLoaded) this.refresh();
    this.hasLoaded = true;
  },

  async refresh() {
    if (!this.shareCode) return;
    const record = await store.fetchByShareCode(this.shareCode);
    if (!record) {
      const cached = (app.globalData.records || []).find(r => r.id === this.shareCode);
      if (!cached) wx.showToast({ title: '约定不存在', icon: 'none' });
      return;
    }
    app.upsertRecord(record);
    this.applyRecord(record);
  },

  applyRecord(record) {
    const isSuccess = this.pendingSuccess === true;
    const celebrating = this.pendingCelebrate === true && record.status === 'complete';
    this.pendingSuccess = false;
    this.pendingCelebrate = false;
    const dateText = store.displayDate(record.date);
    const modeText = record.mode === 'friend' ? '和朋友的约定' : '仅自己可见';
    const session = store.getCachedSessionSync();
    const myId = session && session.user ? session.user.id : null;
    // 「已约好」是约定的终点、实现的起点，单独给一个标签色，和「已兑现」区分开
    let tagClass = '';
    if (record.status === 'active') tagClass = 'agreed';
    else if (record.status === 'pending') tagClass = 'waiting';
    this.setData({
      record,
      isMine: !!(myId && record.ownerId === myId),
      tagClass,
      statusText: store.statusLabel(record),
      metaText: dateText ? modeText + ' · ' + dateText : modeText,
      completedText: store.displayDate(record.completedAt),
      isSuccess,
      celebrating,
      photos: record.photos || [],
      showActions: ['pending', 'active'].indexOf(record.status) >= 0,
      // 只有约好了、且有日期、且本机支持，才提供加日历
      canAddCalendar: record.status === 'active' && !!record.date && calendar.isSupported()
    });
  },

  // 加到手机系统日历，到点由系统日历自己弹提醒
  async addToCalendar() {
    const record = this.data.record;
    if (!record || this.data.calendarAdded) return;
    const result = await calendar.addToCalendar(record);
    if (result.ok) {
      this.setData({ calendarAdded: true });
      wx.showToast({ title: '已加到日历', icon: 'success' });
      return;
    }
    if (result.reason === 'cancelled') return;
    if (result.reason === 'unsupported') {
      wx.showToast({ title: '当前微信版本不支持，请升级微信', icon: 'none', duration: 2500 });
      return;
    }
    if (result.reason === 'no-date' || result.reason === 'bad-date') {
      wx.showToast({ title: '这个约定没有日期', icon: 'none' });
      return;
    }
    wx.showToast({ title: '加日历失败，请检查日历权限', icon: 'none', duration: 2500 });
  },

  onShareAppMessage() {
    const record = this.data.record;
    return {
      title: record ? '「' + record.title + '」我们拉钩约好了' : '我们约好',
      path: '/pages/invite/invite?id=' + this.shareCode,
      imageUrl: '/images/share.png'
    };
  },

  async cancelInvite() {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    try {
      const record = await store.cancelInvite(this.shareCode);
      app.upsertRecord(record);
      this.applyRecord(record);
      wx.showToast({ title: '已撤回', icon: 'none' });
    } catch (err) {
      wx.showToast({ title: err.message || '撤回失败', icon: 'none', duration: 2500 });
    } finally {
      this.setData({ submitting: false });
    }
  },

  startComplete() {
    this.setData({ editing: true, note: '', photos: [] });
  },

  closeComplete() {
    this.setData({ editing: false });
  },

  onNoteInput(e) {
    this.setData({ note: e.detail.value });
  },

  choosePhoto() {
    const remain = MAX_PHOTOS - this.data.photos.length;
    if (remain <= 0 || this.data.uploading) return;
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const picked = (res.tempFiles || []).map(f => f.tempFilePath);
        this.setData({ photos: this.data.photos.concat(picked).slice(0, MAX_PHOTOS) });
      },
      fail: () => {}
    });
  },

  removePhoto(e) {
    const index = Number(e.currentTarget.dataset.index);
    const photos = this.data.photos.slice();
    photos.splice(index, 1);
    this.setData({ photos });
  },

  previewPhoto(e) {
    const current = e.currentTarget.dataset.src;
    wx.previewImage({ current, urls: this.data.photos });
  },

  async confirmComplete() {
    if (this.data.submitting) return;
    const note = this.data.note.trim();
    const tempPhotos = this.data.photos.slice();
    this.setData({ submitting: true, uploading: tempPhotos.length > 0 });
    wx.showLoading({ title: tempPhotos.length ? '上传照片中' : '记录中', mask: true });
    try {
      // 照片先传到云端，拿到可访问链接
      let photoUrls = [];
      if (tempPhotos.length) {
        photoUrls = await store.uploadPhotos(tempPhotos);
      }
      const record = await store.completePromise(this.shareCode, note, photoUrls);
      app.upsertRecord(record);
      wx.hideLoading();
      this.setData({ editing: false, submitting: false, uploading: false });
      // 留在当前页播放小红花盖章动画
      this.pendingCelebrate = true;
      this.applyRecord(record);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false, uploading: false });
      wx.showToast({ title: err.message || '兑现失败，请重试', icon: 'none', duration: 2500 });
    }
  },

  goMemories() {
    wx.redirectTo({ url: '/pages/memories/memories' });
  }
});
