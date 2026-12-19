const store = require('./utils/store');

App({
  globalData: {
    records: [],
    draft: store.blankDraft(),
    session: null,
    ready: false
  },

  onLaunch() {
    // 启动时先恢复本地缓存，随后拉取云端数据
    this.globalData.records = store.loadCache();
    this.refreshFromCloud();
  },

  // 拉取云端约定并刷新本地缓存
  async refreshFromCloud() {
    const records = await store.fetchMyPromises();
    this.globalData.records = records;
    this.globalData.ready = true;
    // 通知当前页面刷新
    const pages = getCurrentPages();
    pages.forEach(page => {
      if (page && typeof page.refresh === 'function') page.refresh();
    });
    return records;
  },

  // 写操作成功后同步到内存
  upsertRecord(record) {
    if (!record) return;
    const list = this.globalData.records;
    const index = list.findIndex(r => r.id === record.id);
    if (index >= 0) list[index] = record;
    else list.unshift(record);
  }
});
