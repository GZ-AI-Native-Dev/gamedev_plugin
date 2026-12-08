mergeInto(LibraryManager.library, {
  GA_Frame: function (revision) {
    var json = window.GAEngine.frame(revision);
    if (!json) return 0;
    var length = lengthBytesUTF8(json) + 1;
    var result = _malloc(length);
    stringToUTF8(json, result, length);
    return result;
  },
  GA_Paint: function (revision, px, py, wx, wy, ex, ey) {
    window.GAEngine.paint(revision, px, py, wx, wy, ex, ey);
  }
});
