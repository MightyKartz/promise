const app = getApp();
const store = require('../../utils/store');

Page({
  data: {
    mode: 'self',
    title: '',
    date: '',
    canSave: false,
    saving: false
  },

  onLoad() {
    const draft = app.globalData.draft || store.blankDraft();
    this.setData({
      mode: draft.mode || 'self',
      title: draft.title || '',
      date: draft.date || '',
      canSave: !!(draft.title && draft.title.trim())
    });
  },

  goBack() {
    wx.navigateBack();
  },

  setMode(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ mode });
    app.globalData.draft.mode = mode;
  },

  onTitleInput(e) {
    const title = e.detail.value;
    this.setData({ title, canSave: !!title.trim() });
    app.globalData.draft.title = title;
  },

  onDateChange(e) {
    const date = e.detail.value;
    this.setData({ date });
    app.globalData.draft.date = date;
  },

  async savePromise() {
    const { mode, title, date, canSave, saving } = this.data;
    if (!canSave || saving) return;
    this.setData({ saving: true });
    wx.showLoading({ title: '立约中', mask: true });
    try {
      const record = await store.createPromise({ title, mode, date });
      app.upsertRecord(record);
      app.globalData.draft = store.blankDraft();
      wx.hideLoading();
      this.setData({ saving: false });
      if (mode === 'friend') {
        // 和朋友的约定：进入详情页准备转发
        wx.redirectTo({ url: '/pages/detail/detail?id=' + record.id });
      } else {
        // 给自己的约定：首页列表已能看到，直接回首页
        wx.showToast({ title: '约定已立下', icon: 'success', duration: 1200 });
        setTimeout(() => {
          wx.navigateBack({ delta: 1, fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
        }, 800);
      }
    } catch (err) {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '立约失败，请重试', icon: 'none', duration: 2500 });
    }
  }
});
