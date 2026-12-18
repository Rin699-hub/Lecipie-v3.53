(() => {
    if (!('serviceWorker' in navigator)) {
      return;
    }

    const SW_URL = './s2132.js';
    const SW_SCOPE = './';
    const RELOAD_GUARD_KEY = 'lecipie_sw_reloaded';

    function showUpdateBanner(onReload) {
      if (document.getElementById('lecipie-sw-banner')) {
        return;
      }

      const banner = document.createElement('div');
      banner.id = 'lecipie-sw-banner';
      banner.style.cssText = [
        'position:fixed',
        'right:16px',
        'bottom:16px',
        'z-index:99999',
        'display:flex',
        'align-items:center',
        'gap:12px',
        'padding:12px 16px',
        'border-radius:12px',
        'background:#111',
        'color:#fff',
        'font-family: outfit,noto-sans,sans-serif',
        'font-size:13px',
        'box-shadow:0 8px 24px rgba(0,0,0,0.22)'
      ].join(';');

      const text = document.createElement('span');
      text.textContent = '新しいバージョンが利用可能です';

      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '更新';
      button.style.cssText = [
        'padding:6px 12px',
        'border:0',
        'border-radius:8px',
        'background:#fff',
        'color:#111',
        'font-weight:600',
        'cursor:pointer'
      ].join(';');

      button.addEventListener('click', () => {
        button.disabled = true;
        onReload();
      });

      banner.append(text, button);
      document.body.appendChild(banner);
    }

    function sendMessageToSW(worker, message) {
      return new Promise((resolve, reject) => {
        const target = worker || navigator.serviceWorker.controller;
        if (!target) {
          reject(new Error('Active Service Worker controller not found'));
          return;
        }

        const channel = new MessageChannel();
        channel.port1.onmessage = (event) => resolve(event.data);
        target.postMessage(message, [channel.port2]);
      });
    }

    function bindRegistrationEvents(registration) {
      if (registration.waiting && navigator.serviceWorker.controller) {
        showUpdateBanner(() => {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        });
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) {
          return;
        }

        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            showUpdateBanner(() => {
              installing.postMessage({ type: 'SKIP_WAITING' });
            });
          }
        });
      });

      window.addEventListener('online', () => {
        registration.update().catch((err) => {
          console.warn('Service Worker 更新確認失敗:', err);
        });
      });
    }

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (sessionStorage.getItem(RELOAD_GUARD_KEY) === '1') {
        sessionStorage.removeItem(RELOAD_GUARD_KEY);
        return;
      }
      sessionStorage.setItem(RELOAD_GUARD_KEY, '1');
      window.location.reload();
    });

    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data;
      if (!data || typeof data.type !== 'string') {
        return;
      }

      switch (data.type) {
        case 'SW_INSTALLED':
          console.info('[SW] インストール完了:', data.version);
          break;
        case 'SW_ACTIVATED':
          console.info('[SW] 有効化完了:', data.version);
          break;
        case 'CACHES_CLEARED':
          console.info('[SW] キャッシュを削除しました');
          break;
        default:
          break;
      }
    });

    window.lecipieSW = {
      async getStats() {
        const reg = await navigator.serviceWorker.ready;
        return sendMessageToSW(reg.active, { type: 'GET_CACHE_STATS' });
      },
      async clearCaches() {
        const reg = await navigator.serviceWorker.ready;
        reg.active?.postMessage({ type: 'CLEAR_ALL_CACHES' });
      }
    };

    window.addEventListener('load', async () => {
      try {
        const registration = await navigator.serviceWorker.register(SW_URL, {
          scope: SW_SCOPE,
          updateViaCache: 'none'
        });
        bindRegistrationEvents(registration);
      } catch (err) {
        console.error('Service Worker 登録失敗:', err);
      }
    });
  })();