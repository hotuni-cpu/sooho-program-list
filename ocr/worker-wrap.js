/* 글자 읽기 작업자: 언어 자료(.traineddata)는 이 프로그램 안에 base64 글로 들어 있으므로 fetch를 가로채서 바꿔 준다 */
(function(){
  var realFetch = self.fetch.bind(self);
  self.fetch = function(url, opt){
    var u = String(url && url.url || url);
    if (/\.traineddata(\.gz)?$/.test(u)) {
      return realFetch(u.replace(/\.gz$/, '') + '.txt').then(function(r){
        if (!r.ok) return r;
        return r.text().then(function(t){
          var bin = atob(t.replace(/\s+/g, '')), n = bin.length, a = new Uint8Array(n);
          for (var i = 0; i < n; i++) a[i] = bin.charCodeAt(i);
          return new Response(a.buffer, { status: 200 });
        });
      });
    }
    return realFetch(url, opt);
  };
  importScripts('worker.min.js');
})();
