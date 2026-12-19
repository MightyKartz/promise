const app = getApp();
const store = require('../../utils/store');

Page({
  data: {
    memories: []
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const memories = (app.globalData.records || [])
      .filter(r => r.status === 'complete')
      .sort((a, b) => (b.completionOrder || 0) - (a.completionOrder || 0))
      .map(r => ({
        id: r.id,
        title: r.title,
        statusText: store.statusLabel(r),
        completedText: store.displayDate(r.completedAt),
        note: r.note || '',
        cover: (r.photos && r.photos.length) ? r.photos[0] : ''
      }));
    this.setData({ memories });
  },

  goView(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
  },

  goHome() {
    wx.navigateBack({ delta: 1, fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  }
});
