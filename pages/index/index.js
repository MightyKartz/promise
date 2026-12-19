const app = getApp();
const store = require('../../utils/store');

Page({
  data: {
    ongoing: [],
    ended: [],
    loading: true
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const records = app.globalData.records || [];
    const decorate = (record) => {
      // 标签色跟着阶段走：等回应 / 已约好 / 已兑现
      let tagClass = '';
      if (record.status === 'pending') tagClass = 'waiting';
      else if (record.status === 'active') tagClass = 'agreed';
      return {
        id: record.id,
        title: record.title,
        statusText: store.statusLabel(record),
        tagClass
      };
    };
    const ongoing = records
      .filter(r => r.status === 'pending' || r.status === 'active')
      .map(decorate);
    const ended = records
      .filter(r => r.status === 'declined' || r.status === 'cancelled')
      .map(decorate);
    this.setData({ ongoing, ended, loading: false });
  },

  goNew() {
    app.globalData.draft = store.blankDraft();
    wx.navigateTo({ url: '/pages/write/write' });
  },

  goView(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
  },

  goMemories() {
    wx.navigateTo({ url: '/pages/memories/memories' });
  }
});
