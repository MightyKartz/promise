const store = require('../../utils/store');

Page({
  data: {
    // loading | invalid | mine | valid | accepted | completed | declined | cancelled
    state: 'loading',
    record: null,
    statusText: '',
    dateText: '',
    isMine: false,
    acting: false
  },

  shareCode: '',

  async onLoad(options) {
    this.shareCode = options.id || '';
    await this.refresh();
  },

  onShow() {
    if (this.hasLoaded) this.refresh();
    this.hasLoaded = true;
  },

  async refresh() {
    if (!this.shareCode) {
      this.setData({ state: 'invalid' });
      return;
    }
    // 先用本地缓存快速渲染，再拉云端
    const cached = (getApp().globalData.records || []).find(r => r.id === this.shareCode);
    if (cached) this.applyRecord(cached);

    const record = await store.fetchByShareCode(this.shareCode);
    if (!record) {
      // 云端拿不到：有缓存就保持缓存渲染，没有就判失效
      if (!cached) this.setData({ state: 'invalid' });
      return;
    }
    getApp().upsertRecord(record);
    this.applyRecord(record);
  },

  applyRecord(record) {
    const session = store.getCachedSessionSync ? store.getCachedSessionSync() : null;
    const myId = session && session.user ? session.user.id : null;
    const isMine = !!(myId && record.ownerId === myId);

    let state = 'valid';
    if (record.mode !== 'friend') state = 'invalid';
    else if (record.status === 'pending') state = isMine ? 'mine' : 'valid';
    else if (record.status === 'active') state = 'accepted';
    else if (record.status === 'complete') state = 'completed';
    else if (record.status === 'declined') state = 'declined';
    else if (record.status === 'cancelled') state = 'cancelled';
    else state = 'invalid';

    this.setData({
      state,
      record,
      isMine,
      statusText: store.statusLabel(record),
      dateText: store.displayDate(record.date)
    });
  },

  onShareAppMessage() {
    const record = this.data.record;
    return {
      title: record ? '「' + record.title + '」我们拉钩约好了' : '我们约好',
      path: '/pages/invite/invite?id=' + this.shareCode,
      imageUrl: '/images/share.png'
    };
  },

  goHome() {
    wx.reLaunch({ url: '/pages/index/index' });
  },

  goView() {
    wx.redirectTo({ url: '/pages/detail/detail?id=' + this.shareCode });
  },

  goMemories() {
    wx.redirectTo({ url: '/pages/memories/memories' });
  },

  async cancelInvite() {
    if (this.data.acting) return;
    this.setData({ acting: true });
    wx.showLoading({ title: '处理中', mask: true });
    try {
      const record = await store.cancelInvite(this.shareCode);
      getApp().upsertRecord(record);
      wx.hideLoading();
      this.setData({ acting: false });
      this.applyRecord(record);
      wx.showToast({ title: '已撤回', icon: 'none' });
    } catch (err) {
      wx.hideLoading();
      this.setData({ acting: false });
      wx.showToast({ title: err.message || '撤回失败，请重试', icon: 'none', duration: 2500 });
    }
  },

  async respond(action) {
    if (this.data.acting) return;
    this.setData({ acting: true });
    wx.showLoading({ title: action === 'accept' ? '拉钩中' : '处理中', mask: true });
    try {
      const record = await store.respondToInvite(this.shareCode, action);
      getApp().upsertRecord(record);
      wx.hideLoading();
      this.setData({ acting: false });
      // 跳到详情页看拉钩成功动画
      wx.redirectTo({ url: '/pages/detail/detail?id=' + this.shareCode + (action === 'accept' ? '&success=1' : '') });
    } catch (err) {
      wx.hideLoading();
      this.setData({ acting: false });
      wx.showToast({ title: err.message || '操作失败，请重试', icon: 'none', duration: 2500 });
    }
  },

  accept() {
    this.respond('accept');
  },

  decline() {
    this.respond('decline');
  }
});
