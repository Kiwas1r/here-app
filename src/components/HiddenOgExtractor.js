import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

let WebViewComponent = null;
try {
  WebViewComponent = require('react-native-webview').WebView;
} catch {
  WebViewComponent = null;
}

const EXTRACT_SCRIPT = `
(function() {
  function sendResult() {
    try {
      var metas = document.getElementsByTagName('meta');
      function getMeta(attr, val) {
        for (var i = 0; i < metas.length; i++) {
          var a = metas[i].getAttribute(attr);
          if (a && a.toLowerCase() === val.toLowerCase()) {
            var c = metas[i].getAttribute('content');
            if (c) return c.trim();
          }
        }
        return null;
      }

      var img = getMeta('property', 'og:image:secure_url')
        || getMeta('property', 'og:image')
        || getMeta('name', 'twitter:image')
        || getMeta('name', 'twitter:image:src');

      if (!img) {
        var linkImg = document.querySelector('link[rel="image_src"]');
        if (linkImg && linkImg.getAttribute('href')) img = linkImg.getAttribute('href');
      }

      if (!img) {
        var ld = document.querySelectorAll('script[type="application/ld+json"]');
        for (var j = 0; j < ld.length; j++) {
          try {
            var parsed = JSON.parse(ld[j].textContent || '{}');
            var arr = Array.isArray(parsed) ? parsed : [parsed];
            for (var k = 0; k < arr.length; k++) {
              var cand = arr[k] && arr[k].image;
              if (typeof cand === 'string' && cand.indexOf('http') === 0) { img = cand; break; }
              if (Array.isArray(cand) && cand[0] && typeof cand[0] === 'string') { img = cand[0]; break; }
              if (cand && cand.url) { img = cand.url; break; }
            }
            if (img) break;
          } catch (e) {}
        }
      }

      var badImg = function(u) {
        if (!u) return true;
        var l = u.toLowerCase();
        return l.indexOf('data:') === 0
          || l.indexOf('.svg') !== -1
          || l.indexOf('rsrc.php') !== -1
          || l.indexOf('favicon') !== -1
          || l.indexOf('1x1') !== -1;
      };

      if (badImg(img)) img = null;

      if (!img) {
        var best = null;
        var bestArea = 0;
        var imgs = document.getElementsByTagName('img');
        for (var m = 0; m < imgs.length; m++) {
          var el = imgs[m];
          var src = el.currentSrc || el.src || el.getAttribute('data-src') || '';
          if (badImg(src)) continue;
          var w = el.naturalWidth || el.width || 0;
          var h = el.naturalHeight || el.height || 0;
          if (w >= 180 && h >= 140 && (w * h) > bestArea) {
            bestArea = w * h;
            best = src;
          }
        }
        if (best) img = best;
      }

      if (img && img.indexOf('//') === 0) img = 'https:' + img;

      var title = getMeta('property', 'og:title')
        || getMeta('name', 'twitter:title')
        || document.title
        || '';
      title = (title || '').trim();
      if (/^(antibot|access denied|just a moment|доступ ограничен|attention required|cloudflare|login)/i.test(title)) {
        title = '';
      }

      var desc = getMeta('property', 'og:description')
        || getMeta('name', 'description')
        || getMeta('name', 'twitter:description')
        || '';

      window.ReactNativeWebView.postMessage(JSON.stringify({
        image: img || null,
        title: title || null,
        description: (desc || '').trim() || null
      }));
    } catch (e) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ image: null, title: null, description: null }));
    }
  }
  setTimeout(sendResult, 1300);
})();
true;
`;

export default function HiddenOgExtractor({ queue = [], onExtracted }) {
  const [currentTask, setCurrentTask] = useState(null);
  const doneIdsRef = useRef(new Set());
  const timerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const attemptRef = useRef(0);
  const webViewRef = useRef(null);

  useEffect(() => {
    if (currentTask || !Array.isArray(queue) || queue.length === 0) return;
    const next = queue.find(
      (q) => q && q.itemId && q.url && (q.force || !doneIdsRef.current.has(q.itemId))
    );
    if (next) {
      attemptRef.current = 0;
      // A manual «Обновить превью» must retry even if this item already timed out once.
      if (next.force) doneIdsRef.current.delete(next.itemId);
      setCurrentTask(next);
    }
  }, [queue, currentTask]);

  useEffect(() => {
    if (!currentTask) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    timerRef.current = setTimeout(() => {
      doneIdsRef.current.add(currentTask.itemId);
      setCurrentTask(null);
    }, 14000);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [currentTask]);

  if (!WebViewComponent || !currentTask || Platform.OS === 'web') {
    return null;
  }

  const targetUrl = /^https?:\/\//i.test(currentTask.url)
    ? currentTask.url
    : `https://${currentTask.url}`;

  const finishTask = (payload) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    doneIdsRef.current.add(currentTask.itemId);
    if (payload && (payload.image || payload.title || payload.description) && onExtracted) {
      onExtracted({ itemId: currentTask.itemId, ...payload });
    }
    setCurrentTask(null);
  };

  // SPA pages navigate after the first load: inject the extractor on every load end and retry
  // instead of giving up after one attempt.
  const scheduleInject = () => {
    attemptRef.current += 1;
    if (attemptRef.current > 3) {
      finishTask(null);
      return;
    }
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = setTimeout(() => {
      try {
        webViewRef.current?.injectJavaScript(EXTRACT_SCRIPT);
      } catch {
        finishTask(null);
      }
    }, 700 + attemptRef.current * 400);
  };

  const retryLoad = () => {
    if (attemptRef.current >= 3) {
      finishTask(null);
      return;
    }
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = setTimeout(() => {
      try {
        webViewRef.current?.reload();
      } catch {
        finishTask(null);
      }
    }, 1500);
  };

  return (
    <View style={styles.hiddenWrap} pointerEvents="none">
      <WebViewComponent
        ref={webViewRef}
        key={currentTask.itemId}
        source={{ uri: targetUrl }}
        javaScriptEnabled
        domStorageEnabled
        thirdPartyCookiesEnabled
        sharedCookiesEnabled
        mixedContentMode="always"
        userAgent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
        onLoadEnd={scheduleInject}
        onHttpError={retryLoad}
        onError={retryLoad}
        onMessage={(ev) => {
          try {
            const parsed = JSON.parse(ev.nativeEvent.data || '{}');
            // Too early: JS is still hydrating and the real og:image may not be in the DOM yet.
            if (!parsed?.image && attemptRef.current < 3) {
              retryLoad();
              return;
            }
            finishTask(parsed);
          } catch {
            finishTask(null);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hiddenWrap: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    left: -9999,
    top: -9999,
  },
});
