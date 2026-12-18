class Network {
  constructor(handlers) {
    this.handlers = handlers;
    this.ws = null;
    this.retryTimer = null;
    this.clientId = this.loadClientId();
  }

  loadClientId() {
    let id = null;
    try {
      id = localStorage.getItem('slime_client_id');
    } catch (err) {
      id = null;
    }

    if (!id) {
      id = `c_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
      try {
        localStorage.setItem('slime_client_id', id);
      } catch (err) {
        // Приватный режим: используем временный идентификатор.
      }
    }

    return id;
  }

  connect() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

    this.ws.onopen = () => this.handlers.onOpen?.();
    this.ws.onmessage = (event) => {
      try {
        this.handlers.onMessage?.(JSON.parse(event.data));
      } catch (err) {
        console.warn('[net] Некорректное сообщение:', err);
      }
    };
    this.ws.onclose = () => {
      this.handlers.onClose?.();
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => this.connect(), 1200);
    };
    this.ws.onerror = () => this.ws?.close();
  }

  send(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  join(name) {
    this.send({ type: 'join', name, clientId: this.clientId });
  }
}
